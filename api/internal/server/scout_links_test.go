package server_test

import (
	"context"
	"net/http"
	"slices"
	"testing"

	"cloud.google.com/go/firestore"

	"github.com/markgoho/troop-813/api/internal/contract"
	"github.com/markgoho/troop-813/api/internal/testenv"
)

// linkParent writes users/{uid} as a Parent linked to scoutIDs.
func linkParent(t *testing.T, env *testenv.Env, uid string, scoutIDs ...string) {
	t.Helper()
	env.SetRole(t, uid, contract.RoleParent)
	if _, err := env.Firestore.Collection("users").Doc(uid).Update(context.Background(), []firestore.Update{{Path: "scoutIds", Value: scoutIDs}}); err != nil {
		t.Fatal(err)
	}
}

func linksOf(t *testing.T, env *testenv.Env, uid string) []string {
	t.Helper()
	u, _ := env.User(t, uid)
	return u.ScoutIDs
}

// Deleting or anonymizing a Scout takes it off every Parent in the same
// write (ADR 0007); a sibling's link stays. Deactivating keeps links.
func TestRemovingAScoutUnlinksItsParents(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	leader := env.RoleToken(t, "u-leader", contract.RoleLeader)
	gone := newScout(t, env, "Avery", "Quill", true)
	anon := newScout(t, env, "Blake", "Quill", true)
	sibling := newScout(t, env, "Casey", "Quill", true)
	linkParent(t, env, "u-pat", gone, anon, sibling)
	linkParent(t, env, "u-sam", gone, anon)

	if s, _ := scoutCall(t, env, http.MethodPost, "/api/scouts/"+anon+"/deactivate", leader, nil); s != http.StatusNoContent {
		t.Fatalf("deactivate = %d", s)
	}
	if got := linksOf(t, env, "u-sam"); !slices.Equal(got, []string{gone, anon}) {
		t.Fatalf("after deactivate u-sam links = %v, want unchanged", got)
	}

	if s, _ := scoutCall(t, env, http.MethodDelete, "/api/scouts/"+gone, leader, nil); s != http.StatusNoContent {
		t.Fatalf("delete = %d", s)
	}
	if s, _ := scoutCall(t, env, http.MethodPost, "/api/scouts/"+anon+"/anonymize", leader, nil); s != http.StatusNoContent {
		t.Fatalf("anonymize = %d", s)
	}

	if got := linksOf(t, env, "u-pat"); !slices.Equal(got, []string{sibling}) {
		t.Errorf("u-pat links = %v, want [%s]", got, sibling)
	}
	if got := linksOf(t, env, "u-sam"); len(got) != 0 {
		t.Errorf("u-sam links = %v, want none (Waiting again)", got)
	}
}

// Anonymize is the README's "Former Scout N" procedure in one step: the next
// free N, inactive, unlinked. Anonymizing again keeps the name.
func TestAnonymizeRenamesToTheNextFormerScout(t *testing.T) {
	t.Parallel()
	env := testenv.Setup(t)
	leader := env.RoleToken(t, "u-leader", contract.RoleLeader)
	newScout(t, env, "Former", "Scout 2", false)
	id := newScout(t, env, "Avery", "Quill", true)

	for range 2 {
		if s, _ := scoutCall(t, env, http.MethodPost, "/api/scouts/"+id+"/anonymize", leader, nil); s != http.StatusNoContent {
			t.Fatalf("anonymize = %d", s)
		}
		if got := scoutDoc(t, env, id); got.FirstName != "Former" || got.LastName != "Scout 3" || got.Active {
			t.Fatalf("scout = %+v, want inactive Former Scout 3", got)
		}
	}
	parent := env.RoleToken(t, "u-pat", contract.RoleParent)
	for name, c := range map[string]struct {
		token, id string
		want      int
	}{
		"a Parent":      {parent, id, http.StatusForbidden},
		"no such Scout": {leader, "nope", http.StatusNotFound},
		"a nested path": {leader, "a%2Fb", http.StatusNotFound},
	} {
		if s, _ := scoutCall(t, env, http.MethodPost, "/api/scouts/"+c.id+"/anonymize", c.token, nil); s != c.want {
			t.Errorf("%s: anonymize = %d, want %d", name, s, c.want)
		}
	}
}
