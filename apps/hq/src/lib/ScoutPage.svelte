<script lang="ts">
  // Scout page (spec stories 59–61): X/Y Meetings present since the start
  // date, each Meeting newest first, and the Scout's RSVPs for upcoming and
  // answered Events. History comes from Go (it owns the start rule); the
  // name and RSVPs are live. Anonymize (README) renames the Scout to Former
  // Scout N, deactivates them and unlinks their Parents, after a confirm.
  import { resolve } from "$app/paths";
  import { tick } from "svelte";
  import CaretRight from "phosphor-svelte/lib/CaretRight";
  import type { Api } from "./api";
  import type { Event, RSVPStay, ScoutHistory } from "./contract.gen";
  import { dateRange, shortDay } from "./dates";
  import { docsOf, splitEvents } from "./events";
  import { stayDayLabel } from "./kiosk-flow";
  import type { Live } from "./live";
  import { fullName } from "./scouts";

  let {
    api,
    live,
    scoutId,
    today,
  }: { api: Api; live: Live; scoutId: string; today: string } = $props();

  // svelte-ignore state_referenced_locally
  const scouts = live.scouts();
  // svelte-ignore state_referenced_locally
  const events = live.events();
  // svelte-ignore state_referenced_locally
  const rsvps = live.rsvps();

  type Loaded =
    | { state: "loading" }
    | { state: "ready"; history: ScoutHistory }
    | { state: "missing" }
    | { state: "error" };

  let loaded = $state<Loaded>({ state: "loading" });

  $effect(() => {
    const id = scoutId;
    loaded = { state: "loading" };
    let current = true;
    api.scoutHistory(id).then(
      (history) => {
        if (current) loaded = { state: "ready", history };
      },
      (err: unknown) => {
        if (!current) return;
        const status = (err as { status?: number }).status;
        loaded = { state: status === 404 ? "missing" : "error" };
      },
    );
    return () => {
      current = false;
    };
  });

  const scout = $derived(docsOf($scouts).find((s) => s.id === scoutId));
  const missing = $derived(
    loaded.state === "missing" || ($scouts.state === "ready" && !scout),
  );

  const mine = $derived(
    new Map(
      docsOf($rsvps)
        .filter((r) => r.scoutId === scoutId)
        .map((r) => [r.eventId, r]),
    ),
  );
  const answers = $derived(new Map([...mine].map(([id, r]) => [id, r.answer])));
  // Upcoming Events always; past Events only when this Scout answered.
  const shown = $derived.by(() => {
    const { upcoming, past } = splitEvents(docsOf($events), today);
    return [...upcoming, ...past.filter((e) => answers.get(e.id) != null)];
  });

  let confirming = $state(false);
  let anonymizeFailed = $state(false);
  let anonymizeButton: HTMLButtonElement | undefined = $state();
  let confirmKeep: HTMLButtonElement | undefined = $state();

  async function askAnonymize() {
    confirming = true;
    anonymizeFailed = false;
    await tick();
    confirmKeep?.focus();
  }

  async function keep() {
    confirming = false;
    await tick();
    anonymizeButton?.focus();
  }

  async function anonymize() {
    confirming = false;
    try {
      await api.anonymizeScout(scoutId);
    } catch {
      anonymizeFailed = true;
    }
    await tick();
    anonymizeButton?.focus();
  }

  const label = { going: "Going", notGoing: "Not going" } as const;
  // " · Overnight" / " · Saturday" (or " · Day") on an Event that asks.
  function stayText(e: Event, stay: RSVPStay | undefined): string {
    if (!e.asksStay || !stay) return "";
    if (stay === "overnight") return " · Overnight";
    return stayDayLabel(e.startDate, e.endDate) === "Just Saturday"
      ? " · Saturday"
      : " · Day";
  }
</script>

<svelte:head>
  <title>{scout ? fullName(scout) : "Roster"} · Troop 813 HQ</title>
</svelte:head>

<main>
  {#if missing}
    <p>This Scout isn't on the Roster.</p>
  {:else}
    {#if scout}
      <h1>{fullName(scout)}</h1>
    {:else if $scouts.state === "error"}
      <p role="alert">Couldn't load this Scout. Reload to try again.</p>
    {:else}
      <h1>Loading…</h1>
    {/if}

    {#if loaded.state === "error"}
      <p role="alert">Couldn't load attendance. Reload to try again.</p>
    {:else if loaded.state === "ready"}
      <p>
        {loaded.history.present}/{loaded.history.total} Meetings present since {shortDay(
          loaded.history.since,
        )}
      </p>
      {#if loaded.history.meetings.length === 0}
        <p>No Meetings yet.</p>
      {:else}
        <ul aria-label="Meetings">
          {#each loaded.history.meetings as m (m.date)}
            <li>
              <span class="name">{shortDay(m.date)}</span>
              <span class="pill" class:ok={m.present}
                >{m.present ? "Present" : "Absent"}</span
              >
            </li>
          {/each}
        </ul>
      {/if}
    {/if}

    <h2>Events</h2>
    {#if shown.length === 0}
      <p>No Events.</p>
    {:else}
      <ul aria-label="Events">
        {#each shown as e (e.id)}
          {@const a = answers.get(e.id)}
          <li class="whole">
            <span class="name"
              ><a href={resolve("/(leader)/events/[id]", { id: e.id })}
                >{e.name}<CaretRight weight="thin" aria-hidden="true" /></a
              ></span
            >
            <span class="meta">{dateRange(e.startDate, e.endDate)}</span>
            <span
              class="pill"
              class:ok={a === "going"}
              class:bad={a === "notGoing"}
              >{a ? label[a] : "No answer"}{a === "going"
                ? stayText(e, mine.get(e.id)?.stay)
                : ""}</span
            >
          </li>
        {/each}
      </ul>
    {/if}

    {#if scout}
      <h2>Anonymize</h2>
      <p>
        For a family's request to remove their Scout: renames them to "Former
        Scout N", deactivates them and unlinks their Parents. Attendance and
        RSVP counts stay.
      </p>
      {#if anonymizeFailed}
        <p role="alert">Couldn't anonymize {fullName(scout)}. Try again.</p>
      {/if}
      {#if confirming}
        <span
          class="confirm-group"
          role="group"
          aria-label="Anonymize {fullName(scout)}?"
        >
          <button
            type="button"
            class="danger solid"
            onclick={() => void anonymize()}
          >
            Yes, anonymize
          </button>
          <button
            bind:this={confirmKeep}
            type="button"
            onclick={() => void keep()}
          >
            Keep
          </button>
        </span>
      {:else}
        <button
          bind:this={anonymizeButton}
          type="button"
          class="danger"
          onclick={() => void askAnonymize()}
        >
          Anonymize {fullName(scout)}
        </button>
      {/if}
    {/if}
  {/if}
</main>

<style>
  .confirm-group {
    /* A real box (not display: contents) so the group role survives. */
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
</style>
