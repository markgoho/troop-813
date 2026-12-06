package rsvp

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"

	"cloud.google.com/go/firestore"

	"github.com/markgoho/troop-813/api/internal/auth"
	"github.com/markgoho/troop-813/api/internal/contract"
	"github.com/markgoho/troop-813/api/internal/router"
)

// Handlers serves the Kiosk's and Parents' RSVP routes.
type Handlers struct {
	FS     *firestore.Client
	Logger *slog.Logger // nil discards; log IDs, never names
}

func validID(id string) bool { return id != "" && !strings.Contains(id, "/") }

// KioskSet is PUT /api/kiosk/rsvps (Kiosk only): 204; 400 bad_request for a
// bad body, an answer other than going/notGoing, a Stay not allowed
// (rsvp.CheckStay), or an Event that is
// cancelled or has begun; 403 forbidden for a Scout this session didn't
// check in; 404 not_found for an unknown Event or Meeting.
func (h Handlers) KioskSet(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	k, ok := router.CallerFrom(ctx).(auth.Kiosk)
	if !ok {
		router.WriteError(w, http.StatusForbidden, contract.ErrorCodeForbidden)
		return
	}
	var req contract.KioskSetRSVPRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || !validID(req.EventID) || !validID(req.ScoutID) {
		router.WriteError(w, http.StatusBadRequest, contract.ErrorCodeBadRequest)
		return
	}
	err := SetAtKiosk(ctx, h.FS, Kiosk{SessionID: k.SessionID, MeetingID: k.MeetingID}, req.EventID, req.ScoutID, req.Answer, req.Stay)
	switch {
	case errors.Is(err, ErrInvalidAnswer), errors.Is(err, ErrInvalidStay), errors.Is(err, ErrEventClosed):
		router.WriteError(w, http.StatusBadRequest, contract.ErrorCodeBadRequest)
	case errors.Is(err, ErrNotCheckedIn):
		router.WriteError(w, http.StatusForbidden, contract.ErrorCodeForbidden)
	case errors.Is(err, ErrEventNotFound), errors.Is(err, ErrNoMeeting):
		router.WriteError(w, http.StatusNotFound, contract.ErrorCodeNotFound)
	case err != nil:
		router.InternalError(ctx, h.Logger, w, "kiosk rsvp failed", err, "meetingId", k.MeetingID, "kioskSessionId", k.SessionID)
	default:
		router.Logger(h.Logger).InfoContext(ctx, "rsvp recorded",
			"meetingId", k.MeetingID, "eventId", req.EventID, "scoutId", req.ScoutID,
			"answer", req.Answer, "stay", stayLog(req.Stay), "kioskSessionId", k.SessionID)
		w.WriteHeader(http.StatusNoContent)
	}
}

// ParentSet is PUT /api/parent/rsvps (Parent only, ADR 0007): 204; 403
// forbidden unless the Scout is one of the caller's linked, active Scouts;
// 400 bad_request for a bad body, an answer other than going/notGoing (a
// Parent can't clear), a Stay not allowed, or an Event that is cancelled or
// has begun (the Kiosk's rule, against today); 404 not_found for an unknown
// Event.
func (h Handlers) ParentSet(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	p, ok := router.CallerFrom(ctx).(auth.Parent)
	if !ok {
		router.WriteError(w, http.StatusForbidden, contract.ErrorCodeForbidden)
		return
	}
	var req contract.ParentSetRSVPRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&req); err != nil || !validID(req.EventID) || !validID(req.ScoutID) {
		router.WriteError(w, http.StatusBadRequest, contract.ErrorCodeBadRequest)
		return
	}
	if !slices.Contains(p.ScoutIDs, req.ScoutID) {
		router.WriteError(w, http.StatusForbidden, contract.ErrorCodeForbidden)
		return
	}
	err := SetByParent(ctx, h.FS, p.UID, req.EventID, req.ScoutID, req.Answer, req.Stay)
	switch {
	case errors.Is(err, ErrInvalidAnswer), errors.Is(err, ErrInvalidStay), errors.Is(err, ErrEventClosed):
		router.WriteError(w, http.StatusBadRequest, contract.ErrorCodeBadRequest)
	case errors.Is(err, ErrScoutInactive):
		router.WriteError(w, http.StatusForbidden, contract.ErrorCodeForbidden)
	case errors.Is(err, ErrEventNotFound):
		router.WriteError(w, http.StatusNotFound, contract.ErrorCodeNotFound)
	case err != nil:
		router.InternalError(ctx, h.Logger, w, "parent rsvp failed", err, "uid", p.UID)
	default:
		router.Logger(h.Logger).InfoContext(ctx, "rsvp recorded",
			"eventId", req.EventID, "scoutId", req.ScoutID,
			"answer", req.Answer, "stay", stayLog(req.Stay), "parentUid", p.UID)
		w.WriteHeader(http.StatusNoContent)
	}
}

// stayLog is the Stay for a log line: its value, or "" when none.
func stayLog(s *contract.RSVPStay) string {
	if s == nil {
		return ""
	}
	return string(*s)
}
