package access

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	fbauth "firebase.google.com/go/v4/auth"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/markgoho/troop-813/api/internal/auth"
	"github.com/markgoho/troop-813/api/internal/contract"
	"github.com/markgoho/troop-813/api/internal/router"
)

// scouts is the scouts collection (roster.Scouts; roster imports this
// package's users collection, so the name is repeated, not imported).
const scouts = "scouts"

var (
	errNotParent    = errors.New("access: only a role parent user can be linked")
	errUnknownScout = errors.New("access: no such Scout")
)

// SetScouts is PUT /api/users/{uid}/scouts: replace the Scouts a role parent
// user is linked to (ADR 0007). Ids are deduped and must name existing
// Scouts, active or not (a deactivated Scout keeps its links). Linking clears
// dismissed; an empty list makes them Waiting again. A Leader or the Admin is
// 409 not_parent.
//
// The first link (none → some) also replaces the account's password with a
// random one and revokes its sessions, so a password someone signed up in
// this person's name before their first email-link sign-in stops working.
// tokensValidAfter makes Go and the rules refuse ID tokens from before it.
func (h Handlers) SetScouts(w http.ResponseWriter, r *http.Request) {
	var body contract.SetUserScouts
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		router.WriteError(w, http.StatusBadRequest, contract.ErrorCodeBadRequest)
		return
	}
	ids := slices.Compact(slices.Sorted(slices.Values(body.ScoutIDs)))
	for _, id := range ids {
		if id == "" || strings.Contains(id, "/") {
			router.WriteError(w, http.StatusBadRequest, contract.ErrorCodeBadRequest)
			return
		}
	}
	uid := r.PathValue("uid")
	ctx := r.Context()
	ref := h.FS.Collection(auth.Users).Doc(uid)

	// Signing out happens before (and outside) the transaction, which may
	// retry: Auth calls aren't transactional, and refusing old tokens early
	// is harmless if the write then fails.
	var validAfter *time.Time
	before, err := readUser(ctx, ref)
	if err == nil && len(before.ScoutIDs) == 0 && len(ids) > 0 && before.Role == contract.RoleParent {
		validAfter, err = h.signOut(ctx, uid)
	}
	if err == nil {
		err = h.FS.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
			snap, err := tx.Get(ref)
			if err != nil {
				return err
			}
			if role, _ := snap.DataAt("role"); role != string(contract.RoleParent) {
				return errNotParent
			}
			for _, id := range ids {
				if _, err := tx.Get(h.FS.Collection(scouts).Doc(id)); status.Code(err) == codes.NotFound {
					return errUnknownScout
				} else if err != nil {
					return err
				}
			}
			links := firestore.Update{Path: "scoutIds", Value: ids}
			if len(ids) == 0 {
				links.Value = firestore.Delete
			}
			updates := []firestore.Update{links, {Path: "dismissed", Value: firestore.Delete}}
			if validAfter != nil {
				updates = append(updates, firestore.Update{Path: "tokensValidAfter", Value: *validAfter})
			}
			return tx.Update(ref, updates)
		})
	}
	switch {
	case err == nil:
		w.WriteHeader(http.StatusNoContent)
	case errors.Is(err, errNotParent):
		router.WriteError(w, http.StatusConflict, contract.ErrorCodeNotParent)
	case errors.Is(err, errUnknownScout):
		router.WriteError(w, http.StatusBadRequest, contract.ErrorCodeBadRequest)
	case status.Code(err) == codes.NotFound:
		router.WriteError(w, http.StatusNotFound, contract.ErrorCodeNotFound)
	default:
		router.InternalError(ctx, h.Logger, w, "set scouts failed", err)
	}
}

func readUser(ctx context.Context, ref *firestore.DocumentRef) (contract.User, error) {
	snap, err := ref.Get(ctx)
	if err != nil {
		return contract.User{}, err
	}
	var u contract.User
	err = snap.DataTo(&u)
	return u, err
}

// signOut sets a random, never-shown password on uid's Auth account, revokes
// its refresh tokens and returns the time from which ID tokens are valid. An
// account with no Auth user (deleted since) has nothing to sign out.
func (h Handlers) signOut(ctx context.Context, uid string) (*time.Time, error) {
	secret := make([]byte, 32)
	if _, err := rand.Read(secret); err != nil {
		return nil, err
	}
	pw := (&fbauth.UserToUpdate{}).Password(base64.RawURLEncoding.EncodeToString(secret))
	if _, err := h.Auth.UpdateUser(ctx, uid, pw); fbauth.IsUserNotFound(err) {
		return nil, nil
	} else if err != nil {
		return nil, fmt.Errorf("access: replace password of %s: %w", uid, err)
	}
	if err := h.Auth.RevokeRefreshTokens(ctx, uid); err != nil {
		return nil, fmt.Errorf("access: revoke %s: %w", uid, err)
	}
	rec, err := h.Auth.GetUser(ctx, uid)
	if err != nil {
		return nil, fmt.Errorf("access: get user %s: %w", uid, err)
	}
	// Whole seconds, like auth_time: a sign-in in the same second stays valid.
	at := time.Unix(rec.TokensValidAfterMillis/1000, 0).UTC()
	return &at, nil
}
