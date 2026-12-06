// Package rsvp owns rsvps/{eventId}_{scoutId} (ADR 0004): one doc per
// (Event, Scout) holding the current answer and the history of changes. It is
// the only code that writes those docs, and it keeps answer equal to the last
// history entry's answer.
//
// The interface is two-phase so several RSVP docs can change inside one
// Firestore transaction, which must do every read before any write:
//
//	d, err := rsvp.Get(tx, fs, eventID, scoutID) // reads only
//	d.Record(change)                             // in memory
//	err = d.Save(tx)                             // writes only
//
// SetByLeader wraps that for the Leader's Event page, and SetAtKiosk for the
// Kiosk (its entries carry the check-in's attendanceId). Undo check-in loads
// a Scout's docs with ForScout and drops a check-in's entries with
// RemoveAttendance, inside its own transaction; PreviewRollback shows what
// that would change.
package rsvp

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/markgoho/troop-813/api/internal/clock"
	"github.com/markgoho/troop-813/api/internal/contract"
)

// Collection is the rsvps collection.
const Collection = "rsvps"

var (
	ErrInvalidAnswer = errors.New("rsvp: answer must be going, notGoing or null")
	// ErrInvalidStay means a Stay other than overnight or day, a Stay without
	// going, or a Stay on an Event that doesn't ask for one.
	ErrInvalidStay   = errors.New("rsvp: stay must be overnight or day, with going, on an Event that asks")
	ErrEventNotFound = errors.New("rsvp: no such Event")
	ErrScoutNotFound = errors.New("rsvp: no such Scout")
)

var (
	validAnswers = []contract.RSVPAnswer{contract.RSVPAnswerGoing, contract.RSVPAnswerNotGoing}
	validStays   = []contract.RSVPStay{contract.RSVPStayOvernight, contract.RSVPStayDay}
)

// DocID is the ID of the RSVP doc for an Event and a Scout.
func DocID(eventID, scoutID string) string { return eventID + "_" + scoutID }

// Change is one answer to record. A nil Answer clears the RSVP so the Kiosk
// asks again. Stay goes only with going, on an Event that asks (CheckStay).
// AttendanceID is the Kiosk check-in it was given in; nil for a Leader or a
// Parent. ByParent marks a Parent's change (By is then their uid).
type Change struct {
	Answer       *contract.RSVPAnswer
	Stay         *contract.RSVPStay
	At           time.Time
	By           string // a Leader's or Parent's uid, or a kioskSessionId
	AttendanceID *string
	ByParent     bool
}

// Doc is one RSVP doc loaded in a transaction. A Doc that doesn't exist yet
// is created by Save once something is recorded.
type Doc struct {
	ref   *firestore.DocumentRef
	data  contract.RSVP
	dirty bool
}

// Get reads the RSVP doc for (eventID, scoutID) in tx.
func Get(tx *firestore.Transaction, fs *firestore.Client, eventID, scoutID string) (*Doc, error) {
	ref := fs.Collection(Collection).Doc(DocID(eventID, scoutID))
	d := &Doc{ref: ref, data: contract.RSVP{EventID: eventID, ScoutID: scoutID, History: []contract.RSVPEntry{}}}
	snap, err := tx.Get(ref)
	if status.Code(err) == codes.NotFound {
		return d, nil
	}
	if err != nil {
		return nil, fmt.Errorf("rsvp: read %s: %w", ref.ID, err)
	}
	if err := snap.DataTo(&d.data); err != nil {
		return nil, fmt.Errorf("rsvp: decode %s: %w", ref.ID, err)
	}
	return d, nil
}

func docsOf(snaps []*firestore.DocumentSnapshot) ([]*Doc, error) {
	out := make([]*Doc, 0, len(snaps))
	for _, s := range snaps {
		d := &Doc{ref: s.Ref}
		if err := s.DataTo(&d.data); err != nil {
			return nil, fmt.Errorf("rsvp: decode %s: %w", s.Ref.ID, err)
		}
		out = append(out, d)
	}
	return out, nil
}

// ForScout reads every RSVP doc of scoutID in tx (reads only).
func ForScout(tx *firestore.Transaction, fs *firestore.Client, scoutID string) ([]*Doc, error) {
	snaps, err := tx.Documents(fs.Collection(Collection).Where("scoutId", "==", scoutID)).GetAll()
	if err != nil {
		return nil, fmt.Errorf("rsvp: read rsvps of scout: %w", err)
	}
	return docsOf(snaps)
}

// withoutAttendance is the history minus the entries given in attendanceID.
func (d *Doc) withoutAttendance(attendanceID string) []contract.RSVPEntry {
	return slices.DeleteFunc(slices.Clone(d.data.History), func(e contract.RSVPEntry) bool {
		return e.AttendanceID != nil && *e.AttendanceID == attendanceID
	})
}

// RemoveAttendance drops the entries given in check-in attendanceID, so
// answer reverts to the latest remaining entry (null when none is left).
// Leader entries and other check-ins' entries stay. It reports whether
// anything was dropped.
func (d *Doc) RemoveAttendance(attendanceID string) bool {
	h := d.withoutAttendance(attendanceID)
	if len(h) == len(d.data.History) {
		return false
	}
	d.setHistory(h)
	return true
}

// Rollback is one answer (with its Stay) that removing a check-in's entries would change.
type Rollback struct {
	EventID          string
	From, To         *contract.RSVPAnswer
	FromStay, ToStay *contract.RSVPStay
}

// PreviewRollback lists the answers of scoutID that undoing check-in
// attendanceID would change. Read-only. A doc whose answer stays the same
// (a Leader edited it after) is left out.
func PreviewRollback(ctx context.Context, fs *firestore.Client, scoutID, attendanceID string) ([]Rollback, error) {
	snaps, err := fs.Collection(Collection).Where("scoutId", "==", scoutID).Documents(ctx).GetAll()
	if err != nil {
		return nil, fmt.Errorf("rsvp: read rsvps of scout: %w", err)
	}
	docs, err := docsOf(snaps)
	if err != nil {
		return nil, err
	}
	out := []Rollback{}
	for _, d := range docs {
		h := d.withoutAttendance(attendanceID)
		var to *contract.RSVPAnswer
		var toStay *contract.RSVPStay
		if len(h) > 0 {
			to, toStay = h[len(h)-1].Answer, h[len(h)-1].Stay
		}
		if !same(d.data.Answer, to) || !same(d.data.Stay, toStay) {
			out = append(out, Rollback{EventID: d.data.EventID, From: d.data.Answer, To: to, FromStay: d.data.Stay, ToStay: toStay})
		}
	}
	return out, nil
}

// Kiosk names the Kiosk session an RSVP is given in.
type Kiosk struct{ SessionID, MeetingID string }

var (
	// ErrNotCheckedIn means the Scout wasn't checked in by this Kiosk session.
	ErrNotCheckedIn = errors.New("rsvp: Scout not checked in at this Kiosk")
	// ErrEventClosed means the Event is cancelled or begins on or before the Meeting date.
	ErrEventClosed = errors.New("rsvp: Event is cancelled or already begun")
	// ErrNoMeeting means the Kiosk's Meeting doc is missing.
	ErrNoMeeting = errors.New("rsvp: no such Meeting")
)

const (
	meetings   = "meetings"
	attendance = "attendance"
	events     = "events"
	sessions   = "kioskSessions"
)

// SetAtKiosk records answer (going or notGoing) for scoutID on eventID, given
// at Kiosk k right after the Scout checked in: the entry carries that
// check-in's attendanceId, so Undo can take it back. The Scout must be
// checked in, not undone, by this very session, and the Event must exist,
// not be cancelled, and start after the Meeting date. Bumps the session's
// lastActivityAt in the same transaction. Like every caller, an answer (and
// Stay) equal to the current one appends nothing.
func SetAtKiosk(ctx context.Context, fs *firestore.Client, k Kiosk, eventID, scoutID string, answer contract.RSVPAnswer, stay *contract.RSVPStay) error {
	now := clock.Now(ctx)
	meetingRef := fs.Collection(meetings).Doc(k.MeetingID)
	eventRef := fs.Collection(events).Doc(eventID)
	return fs.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		msnap, err := tx.Get(meetingRef)
		if status.Code(err) == codes.NotFound {
			return ErrNoMeeting
		} else if err != nil {
			return fmt.Errorf("rsvp: read meetings/%s: %w", k.MeetingID, err)
		}
		var m contract.Meeting
		if err := msnap.DataTo(&m); err != nil {
			return fmt.Errorf("rsvp: decode meetings/%s: %w", k.MeetingID, err)
		}
		attID, in := m.CheckedIn[scoutID]
		if !in {
			return ErrNotCheckedIn
		}
		asnap, err := tx.Get(meetingRef.Collection(attendance).Doc(attID))
		if err != nil {
			return fmt.Errorf("rsvp: read attendance/%s: %w", attID, err)
		}
		var a contract.Attendance
		if err := asnap.DataTo(&a); err != nil {
			return fmt.Errorf("rsvp: decode attendance/%s: %w", attID, err)
		}
		if a.By != k.SessionID || a.Method == contract.AttendanceMethodLeader || a.UndoneAt != nil {
			return ErrNotCheckedIn
		}
		esnap, err := tx.Get(eventRef)
		if status.Code(err) == codes.NotFound {
			return ErrEventNotFound
		} else if err != nil {
			return fmt.Errorf("rsvp: read events/%s: %w", eventID, err)
		}
		var e contract.Event
		if err := esnap.DataTo(&e); err != nil {
			return fmt.Errorf("rsvp: decode events/%s: %w", eventID, err)
		}
		if e.Cancelled || e.StartDate <= k.MeetingID {
			return ErrEventClosed
		}
		c := Change{Answer: &answer, Stay: stay, At: now, By: k.SessionID, AttendanceID: &attID}
		if err := CheckStay(e, c); err != nil {
			return err
		}
		d, err := Get(tx, fs, eventID, scoutID)
		if err != nil {
			return err
		}
		if _, err := d.Record(c); err != nil {
			return err
		}
		if err := d.Save(tx); err != nil {
			return err
		}
		return tx.Update(fs.Collection(sessions).Doc(k.SessionID), []firestore.Update{{Path: "lastActivityAt", Value: now}})
	})
}

// ErrScoutInactive means a Parent answered for a deactivated (or deleted) Scout.
var ErrScoutInactive = errors.New("rsvp: Scout is not on the active Roster")

// SetByParent records a Parent's answer (going or notGoing; never a clear)
// and Stay for scoutID on eventID (ADR 0007). The caller has checked the
// link. The Scout must be active, and the Event must exist, not be
// cancelled, and start after today in America/New_York: the Kiosk's rule.
// The entry is by uid with byParent and no attendanceId, so Undo check-in
// never touches it.
func SetByParent(ctx context.Context, fs *firestore.Client, uid, eventID, scoutID string, answer contract.RSVPAnswer, stay *contract.RSVPStay) error {
	now := clock.Now(ctx)
	today := clock.LocalDate(now)
	return fs.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		ssnap, err := tx.Get(fs.Collection("scouts").Doc(scoutID))
		if status.Code(err) == codes.NotFound {
			return ErrScoutInactive
		} else if err != nil {
			return fmt.Errorf("rsvp: read scouts/%s: %w", scoutID, err)
		}
		if active, _ := ssnap.DataAt("active"); active != true {
			return ErrScoutInactive
		}
		esnap, err := tx.Get(fs.Collection(events).Doc(eventID))
		if status.Code(err) == codes.NotFound {
			return ErrEventNotFound
		} else if err != nil {
			return fmt.Errorf("rsvp: read events/%s: %w", eventID, err)
		}
		var e contract.Event
		if err := esnap.DataTo(&e); err != nil {
			return fmt.Errorf("rsvp: decode events/%s: %w", eventID, err)
		}
		if e.Cancelled || e.StartDate <= today {
			return ErrEventClosed
		}
		c := Change{Answer: &answer, Stay: stay, At: now, By: uid, ByParent: true}
		if err := CheckStay(e, c); err != nil {
			return err
		}
		d, err := Get(tx, fs, eventID, scoutID)
		if err != nil {
			return err
		}
		if _, err := d.Record(c); err != nil {
			return err
		}
		return d.Save(tx)
	})
}

// Answer is the current answer, nil when there is none.
func (d *Doc) Answer() *contract.RSVPAnswer { return d.data.Answer }

// CheckStay reports ErrInvalidStay unless c's Stay, if any, is overnight or
// day, goes with going, and e asks for one. Going without a Stay is fine:
// the Kiosk asks for it at the next check-in.
func CheckStay(e contract.Event, c Change) error {
	if c.Stay == nil {
		return nil
	}
	if !slices.Contains(validStays, *c.Stay) || c.Answer == nil || *c.Answer != contract.RSVPAnswerGoing || !e.AsksStay {
		return ErrInvalidStay
	}
	return nil
}

// Record appends c to the history, unless it would leave the answer and Stay
// unchanged (a repeat answer, or clearing an RSVP that has no answer), and
// reports whether it did. It fails on an answer other than going or notGoing,
// or a Stay without going; callers check the Event with CheckStay.
func (d *Doc) Record(c Change) (bool, error) {
	if c.Answer != nil && !slices.Contains(validAnswers, *c.Answer) {
		return false, ErrInvalidAnswer
	}
	if c.Stay != nil && (c.Answer == nil || *c.Answer != contract.RSVPAnswerGoing) {
		return false, ErrInvalidStay
	}
	if same(d.data.Answer, c.Answer) && same(d.data.Stay, c.Stay) {
		return false, nil
	}
	d.setHistory(append(slices.Clone(d.data.History), contract.RSVPEntry{
		Answer:       c.Answer,
		Stay:         c.Stay,
		At:           c.At,
		By:           c.By,
		AttendanceID: c.AttendanceID,
		ByParent:     c.ByParent,
	}))
	return true, nil
}

// setHistory replaces the history and derives answer and Stay from it: the
// last entry's, or none when no entry is left. Every change goes through here.
func (d *Doc) setHistory(h []contract.RSVPEntry) {
	d.data.History = h
	d.data.Answer, d.data.Stay = nil, nil
	if len(h) > 0 {
		d.data.Answer, d.data.Stay = h[len(h)-1].Answer, h[len(h)-1].Stay
	}
	d.dirty = true
}

// Save writes the doc in tx if anything was recorded.
func (d *Doc) Save(tx *firestore.Transaction) error {
	if !d.dirty {
		return nil
	}
	if err := tx.Set(d.ref, d.data); err != nil {
		return fmt.Errorf("rsvp: write %s: %w", d.ref.ID, err)
	}
	return nil
}

// SetByLeader records a Leader's answer (nil clears it) and Stay for the
// Scout at scout on the Event at event, both of which must exist. It runs its
// own transaction, so it serializes with deleting the Event.
func SetByLeader(ctx context.Context, fs *firestore.Client, event, scout *firestore.DocumentRef, answer *contract.RSVPAnswer, stay *contract.RSVPStay, uid string) error {
	now := clock.Now(ctx)
	return fs.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		esnap, err := tx.Get(event)
		if status.Code(err) == codes.NotFound {
			return ErrEventNotFound
		} else if err != nil {
			return fmt.Errorf("rsvp: read %s: %w", event.Path, err)
		}
		var e contract.Event
		if err := esnap.DataTo(&e); err != nil {
			return fmt.Errorf("rsvp: decode %s: %w", event.Path, err)
		}
		if err := mustExist(tx, scout, ErrScoutNotFound); err != nil {
			return err
		}
		c := Change{Answer: answer, Stay: stay, At: now, By: uid}
		if err := CheckStay(e, c); err != nil {
			return err
		}
		d, err := Get(tx, fs, event.ID, scout.ID)
		if err != nil {
			return err
		}
		if _, err := d.Record(c); err != nil {
			return err
		}
		return d.Save(tx)
	})
}

func mustExist(tx *firestore.Transaction, ref *firestore.DocumentRef, notFound error) error {
	_, err := tx.Get(ref)
	if status.Code(err) == codes.NotFound {
		return notFound
	}
	if err != nil {
		return fmt.Errorf("rsvp: read %s: %w", ref.Path, err)
	}
	return nil
}

func same[T comparable](a, b *T) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}
