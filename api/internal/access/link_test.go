package access_test

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/markgoho/troop-813/api/internal/contract"
	"github.com/markgoho/troop-813/api/internal/roster"
	"github.com/markgoho/troop-813/api/internal/testenv"
)

func setScouts(t *testing.T, env *testenv.Env, token, uid string, ids []string) (int, contract.ErrorCode) {
	t.Helper()
	resp := env.Request(t, http.MethodPut, "/api/users/"+uid+"/scouts", token, contract.SetUserScouts{ScoutIDs: ids})
	defer func() { _ = resp.Body.Close() }()
	var e contract.ErrorBody
	if resp.StatusCode != http.StatusNoContent {
		_ = json.NewDecoder(resp.Body).Decode(&e)
	}
	return resp.StatusCode, e.Code
}

func scout(t *testing.T, env *testenv.Env, first, last string) string {
	t.Helper()
	id, err := roster.Add(context.Background(), env.Firestore, first, last)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func row(t *testing.T, env *testenv.Env, admin, uid string) (contract.UserSummary, bool) {
	t.Helper()
	_, l := listUsers(t, env, admin)
	for _, u := range l.Users {
		if u.UID == uid {
			return u, true
		}
	}
	return contract.UserSummary{}, false
}

func TestAdminSetsAndClearsAUsersScouts(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	admin := env.RoleToken(t, "u-admin", contract.RoleAdmin)
	env.RoleToken(t, "u-pat", contract.RoleParent)
	avery, blake := scout(t, env, "Avery", "Fictional"), scout(t, env, "Blake", "Fictional")

	if s, code := setScouts(t, env, admin, "u-pat", []string{avery, blake, avery}); s != http.StatusNoContent {
		t.Fatalf("link = %d %q, want 204", s, code)
	}
	u, _ := row(t, env, admin, "u-pat")
	got := slices.Clone(u.ScoutIDs)
	slices.Sort(got)
	want := []string{avery, blake}
	slices.Sort(want)
	if !slices.Equal(got, want) {
		t.Fatalf("scoutIds = %v, want %v (deduped)", u.ScoutIDs, want)
	}

	if s, code := setScouts(t, env, admin, "u-pat", []string{}); s != http.StatusNoContent {
		t.Fatalf("clear = %d %q, want 204", s, code)
	}
	if doc, _ := env.User(t, "u-pat"); doc.ScoutIDs != nil {
		t.Fatalf("scoutIds after clear = %v, want absent", doc.ScoutIDs)
	}
	if u, _ := row(t, env, admin, "u-pat"); u.ScoutIDs == nil || len(u.ScoutIDs) != 0 {
		t.Fatalf("row scoutIds = %#v, want []", u.ScoutIDs)
	}
}

func TestSetScoutsRefusals(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	admin := env.RoleToken(t, "u-admin", contract.RoleAdmin)
	leader := env.RoleToken(t, "u-lee", contract.RoleLeader)
	parent := env.RoleToken(t, "u-pat", contract.RoleParent)
	avery := scout(t, env, "Avery", "Fictional")

	for name, c := range map[string]struct {
		token, uid string
		ids        []string
		status     int
		code       contract.ErrorCode
	}{
		"a Leader caller":  {leader, "u-pat", []string{avery}, http.StatusForbidden, contract.ErrorCodeForbidden},
		"a Parent caller":  {parent, "u-pat", []string{avery}, http.StatusForbidden, contract.ErrorCodeForbidden},
		"an unknown Scout": {admin, "u-pat", []string{avery, "nope"}, http.StatusBadRequest, contract.ErrorCodeBadRequest},
		"a bad Scout id":   {admin, "u-pat", []string{"a/b"}, http.StatusBadRequest, contract.ErrorCodeBadRequest},
		"a Leader target":  {admin, "u-lee", []string{avery}, http.StatusConflict, contract.ErrorCodeNotParent},
		"the Admin target": {admin, "u-admin", []string{avery}, http.StatusConflict, contract.ErrorCodeNotParent},
		"no such user":     {admin, "u-ghost", []string{avery}, http.StatusNotFound, contract.ErrorCodeNotFound},
	} {
		if s, code := setScouts(t, env, c.token, c.uid, c.ids); s != c.status || code != c.code {
			t.Errorf("%s: %d %q, want %d %q", name, s, code, c.status, c.code)
		}
	}
	if doc, _ := env.User(t, "u-pat"); doc.ScoutIDs != nil {
		t.Fatalf("a refused call linked: %v", doc.ScoutIDs)
	}
}

func TestLinkingMovesAWaitingRequestToParents(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	admin := env.RoleToken(t, "u-admin", contract.RoleAdmin)
	env.RoleToken(t, "u-pat", contract.RoleParent)
	avery := scout(t, env, "Avery", "Fictional")
	if s, _ := dismiss(t, env, admin, "u-pat"); s != http.StatusNoContent {
		t.Fatalf("dismiss = %d", s)
	}

	if s, code := setScouts(t, env, admin, "u-pat", []string{avery}); s != http.StatusNoContent {
		t.Fatalf("link = %d %q", s, code)
	}

	if doc, _ := env.User(t, "u-pat"); doc.Dismissed {
		t.Fatal("linking kept dismissed")
	}
	// A Parent can't be dismissed: remove their links instead.
	if s, code := dismiss(t, env, admin, "u-pat"); s != http.StatusConflict || code != contract.ErrorCodeNotWaiting {
		t.Fatalf("dismiss a Parent = %d %q, want 409 not_waiting", s, code)
	}
	// Removing the last link makes them Waiting again: listed, dismissable.
	if s, _ := setScouts(t, env, admin, "u-pat", nil); s != http.StatusNoContent {
		t.Fatalf("unlink = %d", s)
	}
	if _, ok := row(t, env, admin, "u-pat"); !ok {
		t.Fatal("unlinked user not listed")
	}
	if s, _ := dismiss(t, env, admin, "u-pat"); s != http.StatusNoContent {
		t.Fatalf("dismiss after unlink = %d, want 204", s)
	}
}

func TestPromotionAndDemotionKeepLinks(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	admin := env.RoleToken(t, "u-admin", contract.RoleAdmin)
	env.RoleToken(t, "u-pat", contract.RoleParent)
	avery := scout(t, env, "Avery", "Fictional")
	if s, _ := setScouts(t, env, admin, "u-pat", []string{avery}); s != http.StatusNoContent {
		t.Fatalf("link = %d", s)
	}

	for _, role := range []contract.Role{contract.RoleLeader, contract.RoleParent} {
		if s, _ := setRole(t, env, admin, "u-pat", role); s != http.StatusNoContent {
			t.Fatalf("set %s = %d", role, s)
		}
		if doc, _ := env.User(t, "u-pat"); !slices.Equal(doc.ScoutIDs, []string{avery}) {
			t.Fatalf("as %s scoutIds = %v, want [%s]", role, doc.ScoutIDs, avery)
		}
	}
}

// A password someone signed up in a Parent's name, before the Parent's first
// email-link sign-in, survives that sign-in (same uid, now verified). The
// Admin's first link replaces it and signs every session out (ADR 0007).
func TestFirstLinkReplacesAPasswordAndSignsSessionsOut(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	admin := env.RoleToken(t, "u-admin", contract.RoleAdmin)
	const email = "pat.fictional@example.com"
	uid, _ := env.PasswordToken(t, email)
	_, linkToken := env.EmailLinkToken(t, email)
	hijacked := env.PasswordSignIn(t, email, testenv.SignUpPassword)
	if hijacked.Status != http.StatusOK {
		t.Fatalf("setup: the planted password should work before linking, got %d", hijacked.Status)
	}
	if s := me(t, env, hijacked.IDToken); s != http.StatusOK {
		t.Fatalf("setup: planted session /api/me = %d, want 200", s)
	}
	if s, _ := env.Refresh(t, hijacked.RefreshToken); s != http.StatusOK {
		t.Fatalf("setup: refresh before linking = %d, want 200", s)
	}
	avery := scout(t, env, "Avery", "Fictional")
	// Revocation has one-second resolution (auth_time is in seconds).
	time.Sleep(1100 * time.Millisecond)
	linkedAt := time.Now()

	if s, code := setScouts(t, env, admin, uid, []string{avery}); s != http.StatusNoContent {
		t.Fatalf("link = %d %q", s, code)
	}

	if r := env.PasswordSignIn(t, email, testenv.SignUpPassword); r.Status == http.StatusOK {
		t.Fatal("the planted password still signs in after linking")
	}
	rec, err := env.Auth.GetUser(context.Background(), uid)
	if err != nil {
		t.Fatal(err)
	}
	if valid := time.UnixMilli(rec.TokensValidAfterMillis); valid.Before(linkedAt.Truncate(time.Second)) {
		t.Fatalf("refresh tokens valid after %v, want revoked at linking (%v)", valid, linkedAt)
	}
	// Production refuses the old refresh token outright; the emulator still
	// refreshes it, and Go refuses what it yields.
	if s, refreshed := env.Refresh(t, hijacked.RefreshToken); s == http.StatusOK && me(t, env, refreshed) != http.StatusUnauthorized {
		t.Error("an ID token refreshed from before linking still reaches the API")
	}
	for name, tok := range map[string]string{"planted": hijacked.IDToken, "link": linkToken} {
		if s := me(t, env, tok); s != http.StatusUnauthorized {
			t.Errorf("%s ID token from before linking: /api/me = %d, want 401", name, s)
		}
	}
	// The Parent signs in again by email link and gets in. (A second later:
	// in emulator mode the SDK also checks iat against the emulator's
	// millisecond revocation time.)
	time.Sleep(time.Second)
	_, fresh := env.EmailLinkToken(t, email)
	if s := me(t, env, fresh); s != http.StatusOK {
		t.Fatalf("new sign-in after linking: /api/me = %d, want 200", s)
	}
	// Editing links later doesn't sign the Parent out again.
	blake := scout(t, env, "Blake", "Fictional")
	if s, _ := setScouts(t, env, admin, uid, []string{avery, blake}); s != http.StatusNoContent {
		t.Fatalf("relink = %d", s)
	}
	if s := me(t, env, fresh); s != http.StatusOK {
		t.Fatalf("after adding a Scout: /api/me = %d, want 200", s)
	}
}

// Making a Waiting adult a Leader gives the account access too, so it also
// replaces a planted password and signs old sessions out.
func TestPromotionReplacesAPasswordAndSignsSessionsOut(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	admin := env.RoleToken(t, "u-admin", contract.RoleAdmin)
	const email = "lee.fictional@example.com"
	uid, _ := env.PasswordToken(t, email)
	env.EmailLinkToken(t, email)
	hijacked := env.PasswordSignIn(t, email, testenv.SignUpPassword)
	if s := me(t, env, hijacked.IDToken); s != http.StatusOK {
		t.Fatalf("setup: planted session /api/me = %d, want 200", s)
	}
	time.Sleep(1100 * time.Millisecond)

	if s, code := setRole(t, env, admin, uid, contract.RoleLeader); s != http.StatusNoContent {
		t.Fatalf("make Leader = %d %q", s, code)
	}

	if r := env.PasswordSignIn(t, email, testenv.SignUpPassword); r.Status == http.StatusOK {
		t.Fatal("the planted password still signs in after promotion")
	}
	if s, refreshed := env.Refresh(t, hijacked.RefreshToken); s == http.StatusOK && me(t, env, refreshed) != http.StatusUnauthorized {
		t.Error("an ID token refreshed from before promotion still reaches the API")
	}
}

func me(t *testing.T, env *testenv.Env, token string) int {
	t.Helper()
	resp := env.Request(t, http.MethodGet, "/api/me", token, nil)
	_ = resp.Body.Close()
	return resp.StatusCode
}
