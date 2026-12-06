package server_test

import (
	"net/http"
	"testing"

	"github.com/markgoho/troop-813/api/internal/contract"
	"github.com/markgoho/troop-813/api/internal/testenv"
)

// Stay: on an Event that asks for it, a going Scout also says overnight or
// just the day. It rides on the RSVP's history like the answer (ADR 0004).

func stay(s contract.RSVPStay) *contract.RSVPStay { return &s }

func stayStr(p *contract.RSVPStay) string {
	if p == nil {
		return "none"
	}
	return string(*p)
}

func klondike(t *testing.T, env *testenv.Env, leader string) string {
	t.Helper()
	return createEvent(t, env, leader, contract.EventInput{Name: "Winter Klondike", StartDate: "2026-11-13", EndDate: "2026-11-15", AsksStay: true})
}

func kioskStay(t *testing.T, env *testenv.Env, token, ev, scout string, a contract.RSVPAnswer, s *contract.RSVPStay) (int, contract.ErrorCode) {
	t.Helper()
	return call(t, env, http.MethodPut, "/api/kiosk/rsvps", token,
		contract.KioskSetRSVPRequest{EventID: ev, ScoutID: scout, Answer: a, Stay: s}, nil)
}

func leaderStay(t *testing.T, env *testenv.Env, token, ev, scout string, a *contract.RSVPAnswer, s *contract.RSVPStay) (int, contract.ErrorCode) {
	t.Helper()
	return call(t, env, http.MethodPut, "/api/events/"+ev+"/rsvps/"+scout, token, contract.SetRSVP{Answer: a, Stay: s}, nil)
}

func TestAnEventCanAskForAStay(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	leader := env.RoleToken(t, "u-leader", contract.RoleLeader)
	id := klondike(t, env, leader)
	if e, _ := storedEvent(t, env, id); !e.AsksStay {
		t.Fatalf("asksStay = false after create, want true")
	}
	in := contract.EventInput{Name: "Winter Klondike", StartDate: "2026-11-13", EndDate: "2026-11-15"}
	if status, code := call(t, env, http.MethodPut, "/api/events/"+id, leader, in, nil); status != http.StatusNoContent {
		t.Fatalf("edit = %d %q", status, code)
	}
	if e, _ := storedEvent(t, env, id); e.AsksStay {
		t.Errorf("asksStay = true after an edit turned it off")
	}
}

func TestAKioskAnswerCarriesTheStay(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	scouts := seedScouts(t, env, true, "Avery")
	kiosk, _ := unlockKiosk(t, env)
	leader := env.RoleToken(t, "u-leader", contract.RoleLeader)
	ev := klondike(t, env, leader)
	_, _, _ = checkIn(t, env, kiosk, scouts[0], contract.AttendanceMethodNameList)

	if status, code := kioskStay(t, env, kiosk, ev, scouts[0], contract.RSVPAnswerGoing, stay(contract.RSVPStayDay)); status != http.StatusNoContent {
		t.Fatalf("kiosk = %d %q", status, code)
	}
	r, _, _ := storedRSVP(t, env, ev, scouts[0])
	if str(r.Answer) != "going" || stayStr(r.Stay) != "day" || len(r.History) != 1 || stayStr(r.History[0].Stay) != "day" {
		t.Fatalf("rsvp = %+v, want going/day with one entry", r)
	}
	// The same answer and Stay again records nothing.
	_, _ = kioskStay(t, env, kiosk, ev, scouts[0], contract.RSVPAnswerGoing, stay(contract.RSVPStayDay))
	if r, _, _ := storedRSVP(t, env, ev, scouts[0]); len(r.History) != 1 {
		t.Errorf("history = %d entries after a repeat, want 1", len(r.History))
	}
}

func TestAStayNeedsGoingOnAnEventThatAsks(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	scouts := seedScouts(t, env, true, "Avery")
	kiosk, _ := unlockKiosk(t, env)
	leader := env.RoleToken(t, "u-leader", contract.RoleLeader)
	ev := klondike(t, env, leader)
	plain := fallEvent(t, env, leader, "Fall Campout")
	_, _, _ = checkIn(t, env, kiosk, scouts[0], contract.AttendanceMethodNameList)

	for name, tc := range map[string]struct {
		event  string
		answer contract.RSVPAnswer
		stay   *contract.RSVPStay
	}{
		"Event doesn't ask": {plain, contract.RSVPAnswerGoing, stay(contract.RSVPStayDay)},
		"not going":         {ev, contract.RSVPAnswerNotGoing, stay(contract.RSVPStayDay)},
		"unknown Stay":      {ev, contract.RSVPAnswerGoing, stay("weekday")},
	} {
		if status, _ := kioskStay(t, env, kiosk, tc.event, scouts[0], tc.answer, tc.stay); status != http.StatusBadRequest {
			t.Errorf("kiosk, %s = %d, want 400", name, status)
		}
		var a *contract.RSVPAnswer
		if tc.answer != "" {
			a = answer(tc.answer)
		}
		if status, _ := leaderStay(t, env, leader, tc.event, scouts[0], a, tc.stay); status != http.StatusBadRequest {
			t.Errorf("leader, %s = %d, want 400", name, status)
		}
	}
	if status, _ := leaderStay(t, env, leader, ev, scouts[0], nil, stay(contract.RSVPStayDay)); status != http.StatusBadRequest {
		t.Errorf("leader, Stay with a clear = %d, want 400", status)
	}
	// Going with no Stay is allowed: the Kiosk asks for it next time.
	if status, code := kioskStay(t, env, kiosk, ev, scouts[0], contract.RSVPAnswerGoing, nil); status != http.StatusNoContent {
		t.Errorf("going without a Stay = %d %q, want 204", status, code)
	}
}

// A Scout who said going before the Event asked gets only the Stay follow-up;
// Undo of that check-in takes the Stay back, leaving going.
func TestTheStayFollowUpIsUndoneWithItsCheckIn(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	scouts := seedScouts(t, env, true, "Avery")
	kiosk, _ := unlockKiosk(t, env)
	leader := env.RoleToken(t, "u-leader", contract.RoleLeader)
	ev := klondike(t, env, leader)
	setRSVP(t, env, leader, ev, scouts[0], answer(contract.RSVPAnswerGoing))
	_, att, _ := checkIn(t, env, kiosk, scouts[0], contract.AttendanceMethodNameList)

	if status, code := kioskStay(t, env, kiosk, ev, scouts[0], contract.RSVPAnswerGoing, stay(contract.RSVPStayOvernight)); status != http.StatusNoContent {
		t.Fatalf("follow-up = %d %q", status, code)
	}
	if r, _, _ := storedRSVP(t, env, ev, scouts[0]); stayStr(r.Stay) != "overnight" || len(r.History) != 2 {
		t.Fatalf("rsvp = %+v, want going/overnight with 2 entries", r)
	}

	_, preview := rollbackPreview(t, env, leader, "2026-11-09", att)
	if len(preview.Items) != 1 {
		t.Fatalf("preview = %+v, want the Stay change", preview)
	}
	it := preview.Items[0]
	if str(it.From) != "going" || stayStr(it.FromStay) != "overnight" || str(it.To) != "going" || stayStr(it.ToStay) != "none" {
		t.Errorf("preview item = %+v, want going/overnight → going/none", it)
	}

	if status, _ := undoCheckIn(t, env, leader, "2026-11-09", att); status != http.StatusNoContent {
		t.Fatalf("undo = %d", status)
	}
	r, raw, _ := storedRSVP(t, env, ev, scouts[0])
	if str(r.Answer) != "going" || r.Stay != nil || len(r.History) != 1 {
		t.Errorf("after undo = %+v, want going, no Stay, 1 entry", r)
	}
	if _, has := raw["stay"]; has {
		t.Errorf("stored stay = %v after undo, want absent", raw["stay"])
	}
}

func TestALeaderSetsAndClearsAStay(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	scouts := seedScouts(t, env, true, "Avery")
	leader := env.RoleToken(t, "u-leader", contract.RoleLeader)
	ev := klondike(t, env, leader)

	if status, code := leaderStay(t, env, leader, ev, scouts[0], answer(contract.RSVPAnswerGoing), stay(contract.RSVPStayDay)); status != http.StatusNoContent {
		t.Fatalf("set = %d %q", status, code)
	}
	if status, _ := leaderStay(t, env, leader, ev, scouts[0], answer(contract.RSVPAnswerNotGoing), nil); status != http.StatusNoContent {
		t.Fatalf("not going = %d", status)
	}
	r, _, _ := storedRSVP(t, env, ev, scouts[0])
	if str(r.Answer) != "notGoing" || r.Stay != nil || len(r.History) != 2 || stayStr(r.History[0].Stay) != "day" {
		t.Errorf("rsvp = %+v, want notGoing with no Stay, the day kept in history", r)
	}
}
