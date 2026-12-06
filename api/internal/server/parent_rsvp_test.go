package server_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/markgoho/troop-813/api/internal/contract"
	"github.com/markgoho/troop-813/api/internal/testenv"
)

// parentRSVP calls PUT /api/parent/rsvps.
func parentRSVP(t *testing.T, env *testenv.Env, token string, req any) (int, contract.ErrorCode) {
	t.Helper()
	return call(t, env, http.MethodPut, "/api/parent/rsvps", token, req, nil)
}

// parentToken is a Parent linked to scoutIDs.
func parentToken(t *testing.T, env *testenv.Env, uid string, scoutIDs ...string) string {
	t.Helper()
	linkParent(t, env, uid, scoutIDs...)
	return env.IDToken(t, uid, nil)
}

func TestAParentAnswersForTheirScout(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	scouts := seedScouts(t, env, true, "Avery")
	leader := env.RoleToken(t, "u-leader", contract.RoleLeader)
	ev := createEvent(t, env, leader, contract.EventInput{Name: "Winter Klondike", StartDate: "2026-11-13", EndDate: "2026-11-15", AsksStay: true})
	parent := parentToken(t, env, "u-pat", scouts[0])

	for _, req := range []contract.ParentSetRSVPRequest{
		{EventID: ev, ScoutID: scouts[0], Answer: contract.RSVPAnswerGoing},
		{EventID: ev, ScoutID: scouts[0], Answer: contract.RSVPAnswerGoing, Stay: stay(contract.RSVPStayDay)},
		{EventID: ev, ScoutID: scouts[0], Answer: contract.RSVPAnswerNotGoing},
	} {
		env.Clock.Advance(time.Minute)
		if s, code := parentRSVP(t, env, parent, req); s != http.StatusNoContent {
			t.Fatalf("%+v = %d %q, want 204", req, s, code)
		}
	}

	r, _, _ := storedRSVP(t, env, ev, scouts[0])
	if str(r.Answer) != "notGoing" || len(r.History) != 3 {
		t.Fatalf("rsvp = %+v, want notGoing after 3 entries", r)
	}
	if s := r.History[1].Stay; s == nil || *s != contract.RSVPStayDay {
		t.Errorf("second entry Stay = %v, want day", s)
	}
	for _, e := range r.History {
		if e.By != "u-pat" || !e.ByParent || e.AttendanceID != nil {
			t.Errorf("entry = %+v, want by u-pat, byParent, no attendanceId", e)
		}
	}
}

func TestParentRSVPRefusals(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	scouts := seedScouts(t, env, true, "Avery", "Rowan")
	inactive := seedScouts(t, env, false, "Gale")
	leader := env.RoleToken(t, "u-leader", contract.RoleLeader)
	open := fallEvent(t, env, leader, "Fall Campout")
	begun := createEvent(t, env, leader, contract.EventInput{Name: "Service Day", StartDate: "2026-11-09", EndDate: "2026-11-09"})
	cancelled := fallEvent(t, env, leader, "Rained Out")
	if s, _ := call(t, env, http.MethodPost, "/api/events/"+cancelled+"/cancel", leader, nil, nil); s != http.StatusNoContent {
		t.Fatalf("cancel = %d", s)
	}
	parent := parentToken(t, env, "u-pat", scouts[0], inactive[0])
	waiting := env.RoleToken(t, "u-wes", contract.RoleParent)
	kiosk, _ := unlockKiosk(t, env)

	for name, c := range map[string]struct {
		token  string
		req    any
		status int
		code   contract.ErrorCode
	}{
		"an unlinked Scout":          {parent, contract.ParentSetRSVPRequest{EventID: open, ScoutID: scouts[1], Answer: contract.RSVPAnswerGoing}, http.StatusForbidden, contract.ErrorCodeForbidden},
		"a Waiting caller":           {waiting, contract.ParentSetRSVPRequest{EventID: open, ScoutID: scouts[0], Answer: contract.RSVPAnswerGoing}, http.StatusForbidden, contract.ErrorCodeForbidden},
		"a deactivated Scout":        {parent, contract.ParentSetRSVPRequest{EventID: open, ScoutID: inactive[0], Answer: contract.RSVPAnswerGoing}, http.StatusForbidden, contract.ErrorCodeForbidden},
		"a Leader":                   {leader, contract.ParentSetRSVPRequest{EventID: open, ScoutID: scouts[0], Answer: contract.RSVPAnswerGoing}, http.StatusForbidden, contract.ErrorCodeForbidden},
		"the Kiosk":                  {kiosk, contract.ParentSetRSVPRequest{EventID: open, ScoutID: scouts[0], Answer: contract.RSVPAnswerGoing}, http.StatusForbidden, contract.ErrorCodeForbidden},
		"a begun Event":              {parent, contract.ParentSetRSVPRequest{EventID: begun, ScoutID: scouts[0], Answer: contract.RSVPAnswerGoing}, http.StatusBadRequest, contract.ErrorCodeBadRequest},
		"a cancelled Event":          {parent, contract.ParentSetRSVPRequest{EventID: cancelled, ScoutID: scouts[0], Answer: contract.RSVPAnswerGoing}, http.StatusBadRequest, contract.ErrorCodeBadRequest},
		"a null answer":              {parent, map[string]any{"eventId": open, "scoutId": scouts[0], "answer": nil}, http.StatusBadRequest, contract.ErrorCodeBadRequest},
		"a Stay the Event won't ask": {parent, contract.ParentSetRSVPRequest{EventID: open, ScoutID: scouts[0], Answer: contract.RSVPAnswerGoing, Stay: stay(contract.RSVPStayDay)}, http.StatusBadRequest, contract.ErrorCodeBadRequest},
		"no such Event":              {parent, contract.ParentSetRSVPRequest{EventID: "nope", ScoutID: scouts[0], Answer: contract.RSVPAnswerGoing}, http.StatusNotFound, contract.ErrorCodeNotFound},
	} {
		if s, code := parentRSVP(t, env, c.token, c.req); s != c.status || code != c.code {
			t.Errorf("%s: %d %q, want %d %q", name, s, code, c.status, c.code)
		}
	}
	if _, _, ok := storedRSVP(t, env, open, scouts[0]); ok {
		t.Error("a refused call wrote an RSVP")
	}
}

// A Parent's answer is last-write-wins with the Kiosk, and Undo check-in
// only takes back the check-in's own entries.
func TestUndoCheckInLeavesAParentsAnswer(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	scouts := seedScouts(t, env, true, "Avery")
	kiosk, started := unlockKiosk(t, env)
	leader := env.RoleToken(t, "u-leader", contract.RoleLeader)
	ev := fallEvent(t, env, leader, "Fall Campout")
	parent := parentToken(t, env, "u-pat", scouts[0])
	_, att, _ := checkIn(t, env, kiosk, scouts[0], contract.AttendanceMethodNameList)
	mustRSVP(t, env, kiosk, ev, scouts[0], contract.RSVPAnswerGoing)
	env.Clock.Advance(time.Minute)
	if s, code := parentRSVP(t, env, parent, contract.ParentSetRSVPRequest{EventID: ev, ScoutID: scouts[0], Answer: contract.RSVPAnswerNotGoing}); s != http.StatusNoContent {
		t.Fatalf("parent RSVP = %d %q", s, code)
	}

	if s, code := undoCheckIn(t, env, leader, started.MeetingID, att); s != http.StatusNoContent {
		t.Fatalf("undo = %d %q", s, code)
	}

	r, _, _ := storedRSVP(t, env, ev, scouts[0])
	if str(r.Answer) != "notGoing" || len(r.History) != 1 || r.History[0].By != "u-pat" {
		t.Fatalf("rsvp after undo = %+v, want only the Parent's notGoing", r)
	}
}

func TestMeTellsAParentFromAWaitingAdult(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	scouts := seedScouts(t, env, true, "Avery")
	for name, c := range map[string]struct {
		token string
		want  []string
	}{
		"Parent":  {parentToken(t, env, "u-pat", scouts[0]), []string{scouts[0]}},
		"Waiting": {env.RoleToken(t, "u-wes", contract.RoleParent), []string{}},
		"Leader":  {env.RoleToken(t, "u-lee", contract.RoleLeader), []string{}},
	} {
		resp := env.Request(t, http.MethodGet, "/api/me", c.token, nil)
		var me contract.Me
		_ = json.NewDecoder(resp.Body).Decode(&me)
		_ = resp.Body.Close()
		if me.ScoutIDs == nil || !slices.Equal(me.ScoutIDs, c.want) {
			t.Errorf("%s: scoutIds = %#v, want %v", name, me.ScoutIDs, c.want)
		}
	}
}

func TestLeadersLookUpParentNames(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	leader := env.RoleToken(t, "u-leader", contract.RoleLeader)
	env.SetRole(t, "u-pat", contract.RoleParent)
	sam, samToken := env.EmailLinkToken(t, "sam.fictional@example.com")
	resp := env.Request(t, http.MethodGet, "/api/me", samToken, nil)
	_ = resp.Body.Close()

	var out contract.ParentList
	if s, code := call(t, env, http.MethodGet, "/api/parents", leader, nil, &out); s != http.StatusOK {
		t.Fatalf("GET /api/parents = %d %q", s, code)
	}
	got := map[string]string{}
	for _, p := range out.Parents {
		got[p.UID] = p.Name
	}
	want := map[string]string{"u-pat": "u-pat", sam: "sam.fictional@example.com"}
	if len(got) != 2 || got["u-pat"] != want["u-pat"] || got[sam] != want[sam] {
		t.Fatalf("parents = %v, want %v (name, else email; no Leaders)", got, want)
	}
}
