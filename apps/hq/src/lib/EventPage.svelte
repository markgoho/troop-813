<script lang="ts">
  // Event page (spec stories 70–74): counts, every active Scout with a
  // Going / Not / — switch (— clears, so the Kiosk asks again), who answered
  // last with full history on tap, and Edit, Cancel / Uncancel, Delete.
  // An Event that asks for a Stay swaps Going for Night / Sat (or Day), and
  // counts going Scouts by Stay; going with no Stay checks neither and says so.
  // Status first: counts, then the list, then the actions below it.
  // Reads are live (onSnapshot); every change goes through the API.
  import { tick } from "svelte";
  import Announcer from "./Announcer.svelte";
  import EventForm from "./EventForm.svelte";
  import ScoutLink from "./ScoutLink.svelte";
  import { ApiError, type Api } from "./api";
  import type {
    EventInput,
    RSVPAnswer,
    RSVPEntry,
    RSVPStay,
    Scout,
  } from "./contract.gen";
  import { dateRange, moment } from "./dates";
  import { activeScouts, docsOf, tally } from "./events";
  import { stayDayLabel } from "./kiosk-flow";
  import type { Live, WithId } from "./live";
  import { fullName } from "./scouts";

  let {
    api,
    live,
    eventId,
    onDeleted,
  }: {
    api: Api;
    live: Live;
    eventId: string;
    onDeleted: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  const events = live.events();
  // svelte-ignore state_referenced_locally
  const scouts = live.scouts();
  // svelte-ignore state_referenced_locally
  const rsvps = live.rsvps();

  interface Pick {
    answer: RSVPAnswer | null;
    stay?: RSVPStay;
  }
  // Answers the Leader just picked, shown until the next RSVP snapshot.
  let pending = $state<Record<string, Pick>>({});
  $effect(() => {
    void $rsvps;
    pending = {};
  });

  const event = $derived(docsOf($events).find((e) => e.id === eventId));
  const active = $derived(activeScouts(docsOf($scouts)));
  const mine = $derived(docsOf($rsvps).filter((r) => r.eventId === eventId));
  const byScout = $derived(new Map(mine.map((r) => [r.scoutId, r])));
  const counts = $derived(tally(eventId, active, mine));
  // Any RSVP doc, even a cleared one, holds history Delete would lose (Go refuses too).
  const inUse = $derived(mine.length > 0);

  let error = $state<string | null>(null);
  let editing = $state(false);
  let confirmingDelete = $state(false);
  let busy = $state(false);
  // Spoken, not shown: what a Cancel / Uncancel or an RSVP change did.
  let announcement = $state("");

  const asksStay = $derived(event?.asksStay === true);
  // "Saturday" on a Fri–Sun Event, else "Day".
  const dayWord = $derived(
    event && stayDayLabel(event.startDate, event.endDate) === "Just Saturday"
      ? "Saturday"
      : "Day",
  );

  interface Choice extends Pick {
    text: string;
    label: string;
    cls: string;
  }
  const choices: Choice[] = $derived([
    ...(asksStay
      ? [
          {
            answer: "going",
            stay: "overnight",
            text: "Night",
            label: "Going overnight",
            cls: "c-going",
          } as const,
          {
            answer: "going",
            stay: "day",
            text: dayWord === "Saturday" ? "Sat" : "Day",
            label:
              dayWord === "Saturday"
                ? "Going Saturday only"
                : "Going for the day",
            cls: "c-going",
          } as const,
        ]
      : [
          {
            answer: "going",
            text: "Going",
            label: "Going",
            cls: "c-going",
          } as const,
        ]),
    { answer: "notGoing", text: "Not", label: "Not going", cls: "c-notGoing" },
    { answer: null, text: "—", label: "No answer", cls: "c-clear" },
  ]);

  function pickText(p: Pick): string {
    if (p.answer === null) return "No answer";
    if (p.answer === "notGoing") return "Not going";
    if (asksStay && p.stay === "overnight") return "Going overnight";
    if (asksStay && p.stay === "day")
      return `Going, ${dayWord.toLowerCase()} only`;
    return "Going";
  }

  function shown(scoutId: string): Pick {
    if (scoutId in pending) return pending[scoutId] ?? { answer: null };
    const r = byScout.get(scoutId);
    return { answer: r?.answer ?? null, stay: r?.stay };
  }

  // Off an Event that asks, the Stay doesn't pick the radio.
  const matches = (p: Pick, c: Choice) =>
    p.answer === c.answer && (!asksStay || p.stay === c.stay);

  async function choose(s: WithId<Scout>, c: Choice) {
    error = null;
    const pick: Pick = c.stay
      ? { answer: c.answer, stay: c.stay }
      : { answer: c.answer };
    pending[s.id] = pick;
    try {
      if (pick.stay) await api.setRsvp(eventId, s.id, pick.answer, pick.stay);
      else await api.setRsvp(eventId, s.id, pick.answer);
      announcement = `${fullName(s)}: ${pickText(pick)}`;
    } catch {
      delete pending[s.id];
      error = `Couldn't save ${s.firstName}'s RSVP. Try again.`;
    }
  }

  // Parents by uid, for "Parent · name" (ADR 0007). Loaded once; until then
  // (or if it fails) a Parent's change just says "Parent".
  let parentNames = $state(new Map<string, string>());
  $effect(() => {
    api.parents().then(
      (l) => (parentNames = new Map(l.parents.map((p) => [p.uid, p.name]))),
      () => {},
    );
  });

  function who(e: RSVPEntry): string {
    const at = moment(e.at.toDate());
    if (e.byParent) {
      const name = parentNames.get(e.by);
      return name ? `Parent · ${name} · ${at}` : `Parent · ${at}`;
    }
    return `${e.attendanceId === null ? "Leader" : "Kiosk"} · ${at}`;
  }

  async function act(f: () => Promise<void>, failed: string, done = "") {
    error = null;
    busy = true;
    try {
      await f();
      announcement = done;
    } catch (e) {
      error =
        e instanceof ApiError && e.body?.code === "in_use"
          ? "Scouts have RSVP history for this Event, so it can't be deleted. Cancel it instead."
          : failed;
    } finally {
      busy = false;
    }
  }

  // Focus follows the inline delete confirm: onto its safe button on open,
  // back to Delete Event on Keep it.
  let deleteButton: HTMLButtonElement | undefined = $state();
  let keepButton: HTMLButtonElement | undefined = $state();
  async function askDelete() {
    confirmingDelete = true;
    await tick();
    keepButton?.focus();
  }
  async function keepIt() {
    confirmingDelete = false;
    await tick();
    deleteButton?.focus();
  }

  async function save(input: EventInput) {
    await api.updateEvent(eventId, input);
    editing = false;
  }

  const setCancelled = (cancelled: boolean) =>
    act(
      () => api.setEventCancelled(eventId, cancelled),
      "Couldn't update the Event. Try again.",
      cancelled ? "Event cancelled" : "Event uncancelled",
    );

  const remove = () =>
    act(async () => {
      await api.deleteEvent(eventId);
      onDeleted();
    }, "Couldn't delete the Event. Try again.");
</script>

<svelte:head
  ><title>{event ? event.name : "Events"} · Troop 813 HQ</title></svelte:head
>

<main>
  <Announcer text={announcement} />
  {#if $events.state === "error"}
    <p role="alert">Couldn't load this Event. Reload to try again.</p>
  {:else if $events.state === "loading"}
    <p role="status">Loading…</p>
  {:else if !event}
    <p>This Event doesn't exist (it may have been deleted).</p>
  {:else}
    <h1>
      {#if event.cancelled}
        <s>{event.name}</s> <span class="pill bad">Cancelled</span>
      {:else}
        {event.name}
      {/if}
    </h1>
    <div class="when">
      <p>{dateRange(event.startDate, event.endDate)}</p>
      {#if event.location}<p>{event.location}</p>{/if}
    </div>

    {#if editing}
      <EventForm
        initial={{
          name: event.name,
          startDate: event.startDate,
          endDate: event.endDate,
          location: event.location ?? "",
          asksStay: event.asksStay ?? false,
        }}
        submitLabel="Save"
        onSave={save}
        onCancel={() => (editing = false)}
      />
    {/if}

    {#if error}<p role="alert">{error}</p>{/if}

    <ul aria-label="Counts" class="counts stats" class:stays={asksStay}>
      {#if asksStay}
        <li>Overnight <span class="big">{counts.overnight}</span></li>
        <li>{dayWord} <span class="big">{counts.day}</span></li>
        <li>Stay unknown <span class="big">{counts.stayUnknown}</span></li>
      {:else}
        <li>Going <span class="big">{counts.going}</span></li>
      {/if}
      <li>Not going <span class="big">{counts.notGoing}</span></li>
      <li>No answer <span class="big">{counts.noAnswer}</span></li>
    </ul>

    <ul class="scouts">
      {#each active as s (s.id)}
        {@const doc = byScout.get(s.id)}
        {@const last = doc?.history.at(-1)}
        <li>
          <span class="name"><ScoutLink scout={s} /></span>
          <div role="radiogroup" aria-label={fullName(s)}>
            {#each choices as c (c.label)}
              <label class={c.cls}>
                <input
                  type="radio"
                  name="rsvp-{s.id}"
                  aria-label={c.label}
                  checked={matches(shown(s.id), c)}
                  onchange={() => void choose(s, c)}
                />
                {c.text}
              </label>
            {/each}
          </div>
          {#if asksStay && shown(s.id).answer === "going" && !shown(s.id).stay}
            <span class="unknown">Going, Stay unknown</span>
          {/if}
          {#if doc && last}
            <details>
              <summary>
                {last.answer === null ? `Cleared by ${who(last)}` : who(last)}
              </summary>
              <ol aria-label="History">
                {#each doc.history as e, i (i)}
                  <li>
                    {e.answer === null ? "Cleared" : pickText(e)}, {who(e)}
                  </li>
                {/each}
              </ol>
            </details>
          {/if}
        </li>
      {/each}
    </ul>

    {#if !editing}
      <div class="actions row">
        <button type="button" onclick={() => (editing = true)}>Edit</button>
        <button
          type="button"
          disabled={busy}
          onclick={() => void setCancelled(!event.cancelled)}
        >
          {event.cancelled ? "Uncancel Event" : "Cancel Event"}
        </button>
        <button
          bind:this={deleteButton}
          type="button"
          disabled={inUse || busy}
          aria-describedby={inUse ? "delete-reason" : undefined}
          class="danger"
          onclick={() => void askDelete()}>Delete Event</button
        >
        {#if inUse}
          <p id="delete-reason" class="reason">
            Scouts have RSVP history for this Event, so it can't be deleted.
            Cancel it instead.
          </p>
        {:else if confirmingDelete}
          <span
            class="confirm-group"
            role="group"
            aria-label="Delete {event.name}?"
          >
            <button
              id="delete-yes"
              type="button"
              class="danger solid"
              disabled={busy}
              onclick={() => void remove()}
            >
              Yes, delete {event.name}
            </button>
            <button
              bind:this={keepButton}
              type="button"
              onclick={() => void keepIt()}
            >
              Keep it
            </button>
          </span>
        {/if}
      </div>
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
  .when {
    display: grid;
    gap: 0.25rem;
    color: var(--muted);
  }
  .counts li {
    color: var(--muted);
    font-size: 0.875rem;
    font-weight: 700;
  }
  /* Each answer in its own colour, as on the Kiosk: Going green, Not going
     red, No answer muted. */
  .counts li:nth-child(1) .big {
    color: var(--ok);
  }
  .counts li:nth-child(2) .big {
    color: var(--bad);
  }
  .counts li:nth-child(3) .big {
    color: var(--muted);
  }
  /* With Stays: Overnight, Day, Stay unknown, Not going, No answer. */
  .counts.stays li:nth-child(-n + 2) .big {
    color: var(--ok);
  }
  .counts.stays li:nth-child(3) .big {
    color: var(--warn);
  }
  .counts.stays li:nth-child(4) .big {
    color: var(--bad);
  }
  .counts.stays li:nth-child(5) .big {
    color: var(--muted);
  }
  .unknown {
    color: var(--warn);
    font-size: 0.875rem;
    font-weight: 700;
  }
  [role="radiogroup"] label.c-going:has(input:checked) {
    background: var(--ok);
    color: var(--on-ok);
  }
  /* "Not going" chosen reads red, "—" (cleared) neutral, as in the prototype. */
  [role="radiogroup"] label.c-notGoing:has(input:checked) {
    background: var(--bad);
    color: var(--on-bad);
  }
  [role="radiogroup"] label.c-clear:has(input:checked) {
    background: var(--bg);
    color: var(--ink);
  }
</style>
