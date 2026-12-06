// Package auth turns a request into a caller (ADR 0003). It is the only
// place that verifies ID tokens or reads roles; handlers say which callers
// they accept through router.Gated and read the caller with router.CallerFrom.
//
// A request resolves to:
//   - Leader{UID, IsAdmin}: users/{uid}.role is leader or admin.
//   - Parent{UID, ScoutIDs}: signed in with any other role, or signing in for
//     the first time (users/{uid} is then created with role parent).
//   - Kiosk{SessionID, MeetingID}: a Kiosk custom-token sign-in whose
//     kioskSessions doc is still valid (see Authenticator.kiosk).
//   - rejected (router.ErrUnauthenticated): no token, an invalid one, a
//     password sign-in with an unverified email (see Authenticate), a token
//     from before users/{uid}.tokensValidAfter, or a
//     Kiosk session that is replaced, past 22:00 (session_expired) or idle
//     30 min (session_asleep).
//
// The role or session is read on every call, so a role change or a new Kiosk
// unlock applies to the next request.
package auth

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	fbauth "firebase.google.com/go/v4/auth"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/markgoho/troop-813/api/internal/clock"
	"github.com/markgoho/troop-813/api/internal/contract"
	"github.com/markgoho/troop-813/api/internal/router"
)

// Leader is a Leader caller; the Admin is a Leader with IsAdmin.
type Leader struct {
	UID     string
	IsAdmin bool
}

// Is implements router.Caller.
func (l Leader) Is(a router.Accept) bool {
	return a == router.Leader || (a == router.Admin && l.IsAdmin)
}

// Parent is a signed-in caller who isn't a Leader. ScoutIDs are the Scouts
// the Admin linked them to, read on every request: none means Waiting.
type Parent struct {
	UID      string
	ScoutIDs []string
}

// Is implements router.Caller.
func (Parent) Is(a router.Accept) bool { return a == router.Parent }

// Kiosk is the Meeting Kiosk tablet, signed in with the custom token Start
// Meeting issued. It may act only on MeetingID.
type Kiosk struct {
	SessionID string
	MeetingID string
}

// Is implements router.Caller.
func (Kiosk) Is(a router.Accept) bool { return a == router.Kiosk }

// KioskRole is the role claim in a Kiosk custom token (with kioskSessionId and meetingId).
const KioskRole = "kiosk"

// KioskSessions is the kioskSessions collection.
const KioskSessions = "kioskSessions"

// KioskIdle is how long a Kiosk session lives without a Kiosk write (or a Wake).
const KioskIdle = 30 * time.Minute

// UID returns the uid of a Leader or Parent caller, or "" for any other.
func UID(c router.Caller) string {
	switch c := c.(type) {
	case Leader:
		return c.UID
	case Parent:
		return c.UID
	default:
		return ""
	}
}

// Users is the users collection.
const Users = "users"

// Authenticator implements router.Authenticator against Firebase Auth and Firestore.
type Authenticator struct {
	auth   *fbauth.Client
	fs     *firestore.Client
	logger *slog.Logger
}

// New returns an Authenticator. logger may be nil.
func New(authClient *fbauth.Client, fs *firestore.Client, logger *slog.Logger) *Authenticator {
	return &Authenticator{auth: authClient, fs: fs, logger: router.Logger(logger)}
}

// Authenticate implements router.Authenticator.
func (a *Authenticator) Authenticate(r *http.Request) (router.Caller, error) {
	ctx := r.Context()
	raw, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || raw == "" {
		return nil, router.ErrUnauthenticated
	}
	// Token freshness is checked against wall time, never the injected clock.
	tok, err := a.auth.VerifyIDToken(ctx, raw)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", router.ErrUnauthenticated, err)
	}
	// Email-link sign-in (ADR 0007) needs Identity Platform's email provider,
	// which also lets anyone sign up with a password through the public API.
	// Both give sign_in_provider "password"; only an email link verifies the
	// email. An unverified one never reaches the API or the Waiting list. A
	// password set before the owner's first link sign-in survives it (same
	// uid, now verified), so linking a Parent replaces any password (#36).
	if verified, _ := tok.Claims["email_verified"].(bool); tok.Firebase.SignInProvider == "password" && !verified {
		return nil, fmt.Errorf("%w: password sign-in with an unverified email", router.ErrUnauthenticated)
	}
	if role, _ := tok.Claims["role"].(string); role == KioskRole {
		return a.kiosk(ctx, tok)
	}
	u, err := a.user(ctx, tok)
	if err != nil {
		return nil, err
	}
	// The Admin's first link to a Scout replaced the password and revoked
	// sessions (access.SetScouts); an ID token from before that is refused.
	if u.TokensValidAfter != nil && tok.AuthTime < u.TokensValidAfter.Unix() {
		return nil, fmt.Errorf("%w: signed in before tokensValidAfter", router.ErrUnauthenticated)
	}
	switch u.Role {
	case contract.RoleAdmin:
		return Leader{UID: tok.UID, IsAdmin: true}, nil
	case contract.RoleLeader:
		return Leader{UID: tok.UID}, nil
	case contract.RoleParent:
		return Parent{UID: tok.UID, ScoutIDs: u.ScoutIDs}, nil
	default:
		// An unknown role gets the least access: no links.
		return Parent{UID: tok.UID}, nil
	}
}

// kiosk resolves a Kiosk token to its session, if the session is still valid:
// not replaced, for the token's Meeting, and now < min(22:00 on the Meeting
// date, lastActivityAt + KioskIdle). A Kiosk never gets a users doc.
func (a *Authenticator) kiosk(ctx context.Context, tok *fbauth.Token) (router.Caller, error) {
	sessionID, _ := tok.Claims["kioskSessionId"].(string)
	meetingID, _ := tok.Claims["meetingId"].(string)
	if sessionID == "" || meetingID == "" {
		return nil, fmt.Errorf("%w: kiosk token without session or meeting", router.ErrUnauthenticated)
	}
	snap, err := a.fs.Collection(KioskSessions).Doc(sessionID).Get(ctx)
	if status.Code(err) == codes.NotFound {
		return nil, fmt.Errorf("%w: no kioskSessions/%s", router.ErrUnauthenticated, sessionID)
	}
	if err != nil {
		return nil, fmt.Errorf("auth: read kioskSessions/%s: %w", sessionID, err)
	}
	var s contract.KioskSession
	if err := snap.DataTo(&s); err != nil {
		return nil, fmt.Errorf("auth: decode kioskSessions/%s: %w", sessionID, err)
	}
	if s.MeetingID != meetingID {
		return nil, fmt.Errorf("%w: kioskSessions/%s is not for %s", router.ErrUnauthenticated, sessionID, meetingID)
	}
	ends, err := clock.MeetingEnds(s.MeetingID)
	if err != nil {
		return nil, fmt.Errorf("auth: kioskSessions/%s: %w", sessionID, err)
	}
	now := clock.Now(ctx)
	switch {
	case s.Replaced:
		return nil, &router.UnauthenticatedError{Code: contract.ErrorCodeSessionExpired, Reason: "kiosk session replaced"}
	case !now.Before(ends):
		return nil, &router.UnauthenticatedError{Code: contract.ErrorCodeSessionExpired, Reason: "kiosk session past 22:00"}
	case !now.Before(s.LastActivityAt.Add(KioskIdle)):
		return nil, &router.UnauthenticatedError{Code: contract.ErrorCodeSessionAsleep, Reason: "kiosk session idle"}
	}
	return Kiosk{SessionID: sessionID, MeetingID: s.MeetingID}, nil
}

// user reads users/{uid}, creating it as a Parent on first sign-in.
func (a *Authenticator) user(ctx context.Context, tok *fbauth.Token) (contract.User, error) {
	ref := a.fs.Collection(Users).Doc(tok.UID)
	snap, err := ref.Get(ctx)
	if status.Code(err) == codes.NotFound {
		return a.createParent(ctx, ref, tok)
	}
	if err != nil {
		return contract.User{}, fmt.Errorf("auth: read users/%s: %w", tok.UID, err)
	}
	var u contract.User
	if err := snap.DataTo(&u); err != nil {
		return contract.User{}, fmt.Errorf("auth: decode users/%s: %w", tok.UID, err)
	}
	return u, nil
}

func (a *Authenticator) createParent(ctx context.Context, ref *firestore.DocumentRef, tok *fbauth.Token) (contract.User, error) {
	email, _ := tok.Claims["email"].(string)
	name, _ := tok.Claims["name"].(string)
	if email == "" || name == "" {
		// Emulator and some providers leave these out of the token; the user record has them.
		rec, err := a.auth.GetUser(ctx, tok.UID)
		if err != nil {
			return contract.User{}, fmt.Errorf("auth: get user %s: %w", tok.UID, err)
		}
		email, name = rec.Email, rec.DisplayName
	}
	doc := contract.User{Email: email, DisplayName: name, Role: contract.RoleParent, CreatedAt: clock.Now(ctx)}
	// Create, not Set: if a concurrent first request won, keep its doc and re-read the role.
	_, err := ref.Create(ctx, doc)
	if status.Code(err) == codes.AlreadyExists {
		return a.user(ctx, tok)
	}
	if err != nil {
		return contract.User{}, fmt.Errorf("auth: create users/%s: %w", tok.UID, err)
	}
	a.logger.InfoContext(ctx, "first sign-in", "uid", tok.UID)
	return doc, nil
}

var _ router.Authenticator = (*Authenticator)(nil)
