<script lang="ts">
  // Wraps the Parent screen: the bar with Sign out, and the Leader screens'
  // list styles (the #34 design pass restyles both).
  import type { Snippet } from "svelte";
  import type { Session } from "./session";
  import "./leader.css";

  let { session, children }: { session: Session; children: Snippet } = $props();
</script>

<div class="leader">
  <header class="bar">
    <span>Troop 813 HQ</span>
    <button type="button" class="quiet" onclick={() => void session.signOut()}>
      Sign out
    </button>
  </header>
  {@render children()}
</div>
