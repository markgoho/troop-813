<script lang="ts">
  // The Parent screen (ADR 0007): for each of the Parent's linked, active
  // Scouts, the Events still open for RSVP (not cancelled, starting after
  // today: the Kiosk's rule, which Go enforces) with Going / Not going, plus
  // the Stay where the Event asks. No clearing. Everything is live.
  import Announcer from "./Announcer.svelte";
  import type { Api } from "./api";
  import { docsOf } from "./events";
  import type { Live } from "./live";
  import ParentScout from "./ParentScout.svelte";

  let {
    api,
    live,
    scoutIds,
    today,
  }: { api: Api; live: Live; scoutIds: string[]; today: string } = $props();

  // svelte-ignore state_referenced_locally
  const events = live.events();

  const open = $derived(
    docsOf($events)
      .filter((e) => !e.cancelled && e.startDate > today)
      .sort(
        (a, b) =>
          a.startDate.localeCompare(b.startDate) ||
          a.name.localeCompare(b.name),
      ),
  );

  // Spoken, not shown: the answer just saved.
  let announcement = $state("");
</script>

<main>
  <h1>RSVPs</h1>
  <Announcer text={announcement} />
  {#if $events.state === "loading"}
    <p role="status">Loading…</p>
  {:else if $events.state === "error"}
    <p role="alert">Couldn't load Events. Reload to try again.</p>
  {:else if open.length === 0}
    <p>No upcoming Events.</p>
  {:else}
    {#each scoutIds as id (id)}
      <ParentScout
        {api}
        {live}
        scoutId={id}
        events={open}
        onSaved={(text) => (announcement = text)}
      />
    {/each}
  {/if}
</main>
