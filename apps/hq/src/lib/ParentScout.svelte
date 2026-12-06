<script lang="ts">
  // One Scout on the Parent screen: their open Events, each a radio group of
  // Going (or Going overnight / Going for the day, on an Event that asks for
  // the Stay) and Not going. Hidden while the Scout is deactivated or gone.
  import type { Api } from "./api";
  import type { Event, RSVPAnswer, RSVPStay } from "./contract.gen";
  import { dateRange } from "./dates";
  import { docsOf } from "./events";
  import { stayDayLabel } from "./kiosk-flow";
  import type { Live, WithId } from "./live";
  import { fullName } from "./scouts";

  let {
    api,
    live,
    scoutId,
    events,
    onSaved,
  }: {
    api: Api;
    live: Live;
    scoutId: string;
    events: WithId<Event>[];
    onSaved: (announcement: string) => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  const scout = live.scout(scoutId);
  // svelte-ignore state_referenced_locally
  const rsvps = live.scoutRsvps(scoutId);

  const shown = $derived(
    $scout.state === "ready" && $scout.doc?.active ? $scout.doc : null,
  );
  const byEvent = $derived(new Map(docsOf($rsvps).map((r) => [r.eventId, r])));

  interface Choice {
    answer: RSVPAnswer;
    stay?: RSVPStay;
    label: string;
  }

  function choices(e: Event): Choice[] {
    if (!e.asksStay) {
      return [
        { answer: "going", label: "Going" },
        { answer: "notGoing", label: "Not going" },
      ];
    }
    const saturday = stayDayLabel(e.startDate, e.endDate) === "Just Saturday";
    return [
      { answer: "going", stay: "overnight", label: "Going overnight" },
      {
        answer: "going",
        stay: "day",
        label: saturday ? "Going Saturday only" : "Going for the day",
      },
      { answer: "notGoing", label: "Not going" },
    ];
  }

  // Answers just picked, shown until the next RSVP snapshot (as on the
  // Event page).
  let pending = $state<Record<string, Choice>>({});
  $effect(() => {
    void $rsvps;
    pending = {};
  });
  let error = $state<string | null>(null);

  function current(e: Event & { id: string }) {
    const p = pending[e.id];
    if (p) return { answer: p.answer, stay: p.stay };
    const r = byEvent.get(e.id);
    return { answer: r?.answer ?? null, stay: r?.stay };
  }

  // Off an Event that asks, the Stay doesn't pick the radio.
  function checked(e: WithId<Event>, c: Choice): boolean {
    const now = current(e);
    return now.answer === c.answer && (!e.asksStay || now.stay === c.stay);
  }

  async function choose(e: WithId<Event>, c: Choice) {
    if (!shown) return;
    error = null;
    pending[e.id] = c;
    try {
      await api.parentSetRsvp({
        eventId: e.id,
        scoutId,
        answer: c.answer,
        ...(c.stay ? { stay: c.stay } : {}),
      });
      onSaved(`${fullName(shown)}: ${e.name}, ${c.label}`);
    } catch {
      delete pending[e.id];
      error = `Couldn't save ${shown.firstName}'s RSVP for ${e.name}. Try again.`;
    }
  }
</script>

{#if shown}
  <section aria-labelledby="scout-{scoutId}">
    <h2 id="scout-{scoutId}">{fullName(shown)}</h2>
    {#if error}<p role="alert">{error}</p>{/if}
    <ul>
      {#each events as e (e.id)}
        {@const now = current(e)}
        <li>
          <span class="name">{e.name}</span>
          <span class="meta">{dateRange(e.startDate, e.endDate)}</span>
          <div
            role="radiogroup"
            aria-label="{e.name}, {dateRange(e.startDate, e.endDate)}"
          >
            {#each choices(e) as c (c.label)}
              <label>
                <input
                  type="radio"
                  name="rsvp-{scoutId}-{e.id}"
                  aria-label={c.label}
                  checked={checked(e, c)}
                  onchange={() => void choose(e, c)}
                />
                {c.label}
              </label>
            {/each}
          </div>
          {#if e.asksStay && now.answer === "going" && !now.stay}
            <span class="unknown">Going: pick overnight or the day</span>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  [role="radiogroup"] {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    flex-basis: 100%;
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 2.75rem;
    padding: 0 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
  }
  label:has(input:checked) {
    background: var(--fill);
    border-color: var(--fill);
    color: var(--fill-ink);
  }
</style>
