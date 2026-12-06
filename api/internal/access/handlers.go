package access

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"cloud.google.com/go/firestore"
	fbauth "firebase.google.com/go/v4/auth"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/markgoho/troop-813/api/internal/auth"
	"github.com/markgoho/troop-813/api/internal/contract"
	"github.com/markgoho/troop-813/api/internal/router"
)

// Handlers serves the Access tab. Mount List, SetRole, SetScouts and
// Dismiss Admin-only.
type Handlers struct {
	FS     *firestore.Client
	Auth   *fbauth.Client
	Logger *slog.Logger // nil discards; log IDs, never names
}

// List is GET /api/users: everyone who has signed in, newest first, minus
// Waiting requests the Admin dismissed.
func (h Handlers) List(w http.ResponseWriter, r *http.Request) {
	snaps, err := h.FS.Collection(auth.Users).OrderBy("createdAt", firestore.Desc).Documents(r.Context()).GetAll()
	if err != nil {
		router.WriteError(w, http.StatusInternalServerError, contract.ErrorCodeInternal)
		return
	}
	out := contract.UserList{Users: make([]contract.UserSummary, 0, len(snaps))}
	for _, s := range snaps {
		var u contract.User
		if err := s.DataTo(&u); err != nil {
			router.WriteError(w, http.StatusInternalServerError, contract.ErrorCodeInternal)
			return
		}
		if u.Dismissed && waiting(u.Role, u.ScoutIDs) {
			continue
		}
		out.Users = append(out.Users, contract.UserSummary{
			UID: s.Ref.ID, Email: u.Email, DisplayName: u.DisplayName, Role: u.Role,
			CreatedAt: u.CreatedAt.UTC().Format(time.RFC3339),
			ScoutIDs:  append([]string{}, u.ScoutIDs...),
		})
	}
	router.WriteJSON(w, http.StatusOK, out)
}

// waiting is GLOSSARY's Waiting: signed in, role parent, no linked Scouts.
func waiting(role contract.Role, scoutIDs []string) bool {
	return role == contract.RoleParent && len(scoutIDs) == 0
}

var (
	errFixed      = errors.New("access: admin role is fixed")
	errNotWaiting = errors.New("access: only a Waiting request can be dismissed")
)

// SetRole is PUT /api/users/{uid}/role: Parent↔Leader. Never touches an
// Admin's row (so the Admin can't lock themselves out) and never sets admin.
// auth reads the role on every request, so the change applies on the next
// one. Promotion signs the account out first (ADR 0007).
func (h Handlers) SetRole(w http.ResponseWriter, r *http.Request) {
	var body contract.SetRole
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil ||
		(body.Role != contract.RoleParent && body.Role != contract.RoleLeader) {
		router.WriteError(w, http.StatusBadRequest, contract.ErrorCodeBadRequest)
		return
	}
	uid := r.PathValue("uid")
	if uid == auth.UID(router.CallerFrom(r.Context())) {
		router.WriteError(w, http.StatusConflict, contract.ErrorCodeFixedRole)
		return
	}
	ref := h.FS.Collection(auth.Users).Doc(uid)
	// Becoming a Leader gives the account access, like a first link: replace
	// any planted password and sign old sessions out (see SetScouts).
	var validAfter *time.Time
	before, err := readUser(r.Context(), ref)
	if err == nil && before.Role == contract.RoleParent && body.Role == contract.RoleLeader {
		validAfter, err = h.signOut(r.Context(), uid)
	}
	if err == nil {
		err = h.FS.RunTransaction(r.Context(), func(_ context.Context, tx *firestore.Transaction) error {
			snap, err := tx.Get(ref)
			if err != nil {
				return err
			}
			if role, _ := snap.DataAt("role"); role == string(contract.RoleAdmin) {
				return errFixed
			}
			updates := []firestore.Update{
				{Path: "role", Value: body.Role},
				{Path: "dismissed", Value: firestore.Delete},
			}
			if validAfter != nil {
				updates = append(updates, firestore.Update{Path: "tokensValidAfter", Value: *validAfter})
			}
			return tx.Update(ref, updates)
		})
	}
	switch {
	case err == nil:
		w.WriteHeader(http.StatusNoContent)
	case errors.Is(err, errFixed):
		router.WriteError(w, http.StatusConflict, contract.ErrorCodeFixedRole)
	case status.Code(err) == codes.NotFound:
		router.WriteError(w, http.StatusNotFound, contract.ErrorCodeNotFound)
	default:
		router.InternalError(r.Context(), h.Logger, w, "set role failed", err)
	}
}

// Dismiss is POST /api/users/{uid}/dismiss: hide a Waiting request (an
// accidental sign-in, someone who isn't in the troop). Their users doc stays,
// so signing in again doesn't bring the request back. Anyone not Waiting is
// refused: demote a Leader, or remove a Parent's links, instead.
func (h Handlers) Dismiss(w http.ResponseWriter, r *http.Request) {
	ref := h.FS.Collection(auth.Users).Doc(r.PathValue("uid"))
	err := h.FS.RunTransaction(r.Context(), func(_ context.Context, tx *firestore.Transaction) error {
		snap, err := tx.Get(ref)
		if err != nil {
			return err
		}
		var u contract.User
		if err := snap.DataTo(&u); err != nil {
			return err
		}
		if !waiting(u.Role, u.ScoutIDs) {
			return errNotWaiting
		}
		return tx.Update(ref, []firestore.Update{{Path: "dismissed", Value: true}})
	})
	switch {
	case err == nil:
		w.WriteHeader(http.StatusNoContent)
	case errors.Is(err, errNotWaiting):
		router.WriteError(w, http.StatusConflict, contract.ErrorCodeNotWaiting)
	case status.Code(err) == codes.NotFound:
		router.WriteError(w, http.StatusNotFound, contract.ErrorCodeNotFound)
	default:
		router.WriteError(w, http.StatusInternalServerError, contract.ErrorCodeInternal)
	}
}
