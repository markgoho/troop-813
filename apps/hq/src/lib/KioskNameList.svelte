<script lang="ts" module>
  /**
   * The walk-away timers. A Scout's screen with no tap for askMs asks "are you
   * still there?"; leaveMs more with no answer goes back to the name list.
   * confirmedMs is how long the list shows "<Scout>, you're checked in".
   */
  export const idle = { askMs: 20_000, leaveMs: 20_000, confirmedMs: 6_000 };
</script>

<script lang="ts">
  // The Kiosk name list (spec stories 9–12, as amended by ADR 0006): the
  // resting screen of a tablet on a stand by the lodge door. Every active
  // Scout by name-list label, checked-in Scouts greyed with a check mark.
  // Tap a name → "Are you <Scout>?" → Yes records Attendance (method nameList)
  // at once → their pending RSVPs (KioskRsvp; no upcoming Events → skipped)
  // → back to the list. Tapping a checked-in name reopens its RSVPs with no
  // second check-in. Greyed comes from the live Meeting doc's checkedIn,
  // never from the API response, so an undo on a Leader's phone or a reload
  // shows up here by itself.
  //
  // Nobody hands the tablet over, so a Scout can leave at any point and the
  // next one must not land on (and answer) their cards: an untouched screen
  // asks whether the Scout is still there, then goes back to the list, saving
  // nothing. A reload also shows the list, never the last Scout's cards.
  import Check from "phosphor-svelte/lib/Check";
  import { ApiError, type Api } from "./api";
  import KioskRsvp from "./KioskRsvp.svelte";
  import { type NameListEntry, nameList } from "./kiosk-flow";
  import type { Live } from "./live";
  import type { KioskClaims } from "./session";

  let {
    api,
    live,
    kiosk,
    onExpired,
    onAsleep,
    onScreen,
    onCheckedIn,
    onLoadFailed,
  }: {
    api: Api;
    live: Live;
    kiosk: KioskClaims;
    /** The server says the session is over (22:00 or replaced). */
    onExpired: () => void;
    /** The server says the session is asleep: the parent shows the asleep screen. */
    onAsleep: () => void;
    /** Which screen is showing; changes when the Scout sees a new one. */
    onScreen?: (screen: string) => void;
    /** A Scout was just checked in from this screen (for a status announcement). */
    onCheckedIn?: (label: string) => void;
    /** A live read failed: the parent re-creates this component to retry. */
    onLoadFailed?: (error: Error) => void;
  } = $props();

  // The parent re-creates this component for a new session.
  // svelte-ignore state_referenced_locally
  const meeting = live.meeting(kiosk.meetingId);
  // svelte-ignore state_referenced_locally
  const scouts = live.scouts();

  $effect(() => {
    if ($meeting.state === "error") onLoadFailed?.($meeting.error);
    else if ($scouts.state === "error") onLoadFailed?.($scouts.error);
  });

  const names = $derived(
    $scouts.state === "ready" ? nameList($scouts.docs) : [],
  );
  const checkedIn = $derived(
    $meeting.state === "ready" && $meeting.doc ? $meeting.doc.checkedIn : {},
  );

  let confirming = $state<NameListEntry | null>(null);
  // The Scout who just checked in and is answering RSVPs.
  let rsvping = $state<NameListEntry | null>(null);
  let saving = $state(false);
  let message = $state<string | null>(null);

  // The Scout who just finished, for the list's brief "you're checked in".
  let finished = $state<NameListEntry | null>(null);
  $effect(() => {
    if (!finished) return;
    const timer = setTimeout(() => (finished = null), idle.confirmedMs);
    return () => clearTimeout(timer);
  });

  // The Scout whose screen is on show, if any.
  const current = $derived(rsvping ?? confirming);

  // Walk-away: each tap or key restarts the wait. Not while a check-in is
  // saving, so its result can't land after the list is back.
  let stillThere = $state(false);
  let touches = $state(0);
  $effect(() => {
    void touches;
    if (!current || saving) return;
    const timer = stillThere
      ? setTimeout(leave, idle.leaveMs)
      : setTimeout(() => (stillThere = true), idle.askMs);
    return () => clearTimeout(timer);
  });

  /** Back to the name list, dropping whatever was on screen. */
  function leave() {
    confirming = null;
    rsvping = null;
    stillThere = false;
    message = null;
  }

  function done() {
    finished = rsvping;
    leave();
  }

  const loading = $derived(
    $meeting.state !== "ready" || !$meeting.doc || $scouts.state !== "ready",
  );

  // Identifies the screen on show (not its answers), so the session can
  // swallow a laggy second tap that would land on the next screen.
  const screen = $derived(
    loading
      ? "status"
      : current && stillThere
        ? `still:${current.id}`
        : rsvping
          ? `rsvp:${rsvping.id}`
          : confirming
            ? `confirm:${confirming.id}`
            : "list",
  );
  $effect(() => onScreen?.(screen));

  function pick(entry: NameListEntry) {
    message = null;
    finished = null;
    confirming = entry;
  }

  /** Runs one Kiosk call; maps a failure to the screen's message. */
  async function run(fail: string, call: () => Promise<unknown>) {
    saving = true;
    message = null;
    try {
      await call();
      return true;
    } catch (err) {
      const code = err instanceof ApiError ? err.body?.code : undefined;
      if (code === "session_expired") {
        onExpired();
      } else if (code === "session_asleep") {
        // The asleep screen covers this one; whatever the Scout was doing
        // is still here when a Leader wakes the Kiosk.
        onAsleep();
      } else {
        message = fail;
      }
      return false;
    } finally {
      saving = false;
    }
  }

  async function confirm(entry: NameListEntry) {
    // Already in: they came back for their RSVPs.
    if (!(entry.id in checkedIn) && !(await checkIn(entry))) return;
    confirming = null;
    rsvping = entry;
  }

  async function checkIn(entry: NameListEntry) {
    const ok = await run("Couldn't check you in. Try again.", () =>
      api.kioskCheckIn({ scoutId: entry.id, method: "nameList" }),
    );
    if (ok) onCheckedIn?.(entry.label);
    return ok;
  }
</script>

<svelte:window
  onpointerdown={() => (touches += 1)}
  onkeydown={() => (touches += 1)}
/>

{#if $meeting.state === "loading" || $scouts.state === "loading"}
  <p class="status" role="status">Loading…</p>
{:else if $meeting.state === "error" || $scouts.state === "error"}
  <p class="status">Couldn't load the Meeting. Reload to try again.</p>
{:else if !$meeting.doc}
  <p class="status">Today's Meeting hasn't started. Ask the Admin.</p>
{:else if current}
  {#if stillThere}
    <h1 class="still" tabindex="-1">{current.label}, are you still there?</h1>
    <div class="choices confirm">
      <button type="button" class="yes" onclick={() => (stillThere = false)}>
        Yes, keep going
      </button>
      <button type="button" onclick={leave}>No, I'm someone else</button>
    </div>
  {/if}
  <!-- Kept mounted (only hidden) so "keep going" is the same card. -->
  <div class="screen" hidden={stillThere}>
    {#if rsvping}
      {#key rsvping.id}
        <KioskRsvp
          {api}
          {live}
          meetingId={kiosk.meetingId}
          scout={rsvping}
          onDone={done}
          onNotMe={leave}
          {onScreen}
          {onExpired}
          {onAsleep}
        />
      {/key}
    {:else if confirming}
      {@const entry = confirming}
      {#key entry.id}
        <h1 class="hero" tabindex="-1">
          <span class="lead">Are you</span>
          <span class="bigname" style:--len={entry.label.length + 1}
            >{entry.label}?</span
          >
        </h1>
      {/key}
      <div class="choices confirm" aria-busy={saving}>
        <button
          type="button"
          class="yes"
          disabled={saving}
          onclick={() => void confirm(entry)}
        >
          Yes, I'm {entry.label}
        </button>
        <button
          type="button"
          disabled={saving}
          onclick={() => (confirming = null)}
        >
          No
        </button>
      </div>
      {#if message}<p role="alert" class="alert">{message}</p>{/if}
    {/if}
  </div>
{:else}
  <div class="listhead">
    <h1 tabindex="-1">Tap your name to check in</h1>
    <!-- Always takes its line, so the tiles don't move when it clears. -->
    <p class="finished">
      {#if finished}
        <Check size="1.75rem" weight="thin" aria-hidden="true" />
        <span>{finished.label}, you're checked in</span>
      {:else if Object.keys(checkedIn).length > 0}
        <span class="hint"
          >Already checked in? Tap your name to change your RSVPs.</span
        >
      {/if}
    </p>
  </div>
  {#if message}<p role="alert" class="alert">{message}</p>{/if}
  <ul aria-label="Scouts" class="names">
    {#each names as entry (entry.id)}
      {@const done = entry.id in checkedIn}
      <li>
        <button type="button" class:done onclick={() => pick(entry)}>
          {#if done}<span class="sr-only">✓</span>{/if}{entry.label}
        </button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .hero {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .lead {
    font-family: var(--body);
    font-weight: 400;
    font-size: 1.375rem;
    letter-spacing: 0;
    color: var(--ink);
  }
  /* The confirm's hero: as big as the stage allows, and shrunk to fit so a
     long name (--len characters) stays on one line instead of breaking. */
  .bigname {
    font-size: clamp(
      3rem,
      min(24cqi, 28vh, 14rem, calc(190cqi / var(--len, 8))),
      14rem
    );
    line-height: 0.95;
    color: var(--accent);
    white-space: nowrap;
  }
  @media (prefers-reduced-motion: no-preference) {
    .bigname {
      animation: arrive 420ms var(--ease) both;
    }
  }
  /* Starts visible: a short rise into place, never a fade from nothing. */
  @keyframes arrive {
    from {
      transform: translateY(0.12em);
      opacity: 0.6;
    }
  }
  /* The one-question screens (confirm, still there) grow their buttons with the
     viewport height, capped so the hero, prompt and buttons still fit. Yes
     stays the dominant one. */
  .confirm button {
    min-height: clamp(4.5rem, 10vh, 6rem);
    font-size: clamp(1.375rem, 3vh, 1.75rem);
  }
  .confirm .yes {
    flex-grow: 2;
    min-height: clamp(5rem, 13vh, 7.5rem);
    font-size: clamp(1.5rem, 4vh, 2.25rem);
  }
  @media (orientation: portrait) {
    .confirm button {
      flex-basis: auto;
    }
  }
  /* The name list may use more of a landscape tablet than the one-question
     screens. The grid fills what is left of the stage: with few Scouts the
     tiles grow (up to 8rem tall), with many they hold at 4rem and the page
     scrolls only if they truly don't fit. */
  .listhead,
  .names {
    align-self: center;
    width: min(76rem, 100vw - 3rem);
  }
  .listhead {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .finished {
    min-height: 2rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--ok);
    font-size: 1.375rem;
    font-weight: 700;
  }
  .hint {
    color: var(--muted);
    font-size: 1.25rem;
    font-weight: 400;
  }
  .screen {
    display: contents;
  }
  .screen[hidden] {
    display: none;
  }
  /* flex-basis 0 and min-height 0: the grid takes what is left of the stage
     (an auto basis would size every row to its 8rem cap). Rows below 4rem
     overflow the stage instead, so the page scrolls. */
  .names {
    flex: 1 1 0;
    min-height: 0;
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
    grid-auto-rows: minmax(4rem, 8rem);
    align-content: start;
    gap: 0.75rem;
  }
  /* Each tile is a size container, so the name's type grows with the tile
     (never below 1.375rem, never above 2rem) and long names wrap. */
  .names li {
    container-type: size;
    min-height: 4rem;
  }
  .names button {
    width: 100%;
    height: 100%;
    min-height: 4rem;
    padding-inline: 1rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    text-align: left;
    font-size: clamp(1.375rem, min(24cqh, 12cqw), 2rem);
    line-height: 1.15;
    overflow-wrap: break-word;
    text-wrap: balance;
  }
  .names .done {
    background: var(--bg);
    border-color: var(--line);
    color: var(--muted);
    font-weight: 400;
    opacity: 1;
  }
  /* The check mark (spec story 11), drawn; the button text carries a hidden
     "✓" for screen readers. */
  .names .done::before {
    content: "";
    flex: none;
    width: 1.5rem;
    height: 1.5rem;
    background: var(--ok);
    mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7.5'/%3E%3C/svg%3E")
      center / contain no-repeat;
  }
</style>
