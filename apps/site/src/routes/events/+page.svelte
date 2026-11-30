<script lang="ts">
  // The Events & Campouts page. The list itself lives in src/lib/events.ts.
  import { events } from "#lib/events.ts";

  // Soonest first.
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start));

  function day(date: string) {
    // Noon, so the date never slips a day because of time zones.
    return new Date(`${date}T12:00:00`);
  }
  function month(date: string) {
    return day(date).toLocaleDateString("en-US", { month: "short" });
  }
  function days(start: string, end: string) {
    const a = day(start);
    const b = day(end);
    if (start === end) return `${a.getDate()}`;
    if (a.getMonth() !== b.getMonth()) {
      return `${a.getDate()}–${month(end)} ${b.getDate()}`;
    }
    return `${a.getDate()}–${b.getDate()}`;
  }
  function weekdays(start: string, end: string) {
    const fmt = (d: string) =>
      day(d).toLocaleDateString("en-US", { weekday: "long" });
    if (start === end) return fmt(start);
    return `${fmt(start)} to ${fmt(end)}`;
  }
</script>

<svelte:head>
  <title>Events & Campouts · Troop 813</title>
</svelte:head>

<section class="intro">
  <h1>Upcoming Events & Campouts</h1>
  <p>Campouts, service projects, and more. Here's what's coming up.</p>
</section>

<ul class="list">
  {#each sorted as event (event.start + event.name)}
    <li class="card">
      <div class="date">
        <span class="month">{month(event.start)}</span>
        <span class="days">{days(event.start, event.end)}</span>
      </div>
      <div class="info">
        <h2>{event.name}</h2>
        <p class="meta">
          {weekdays(event.start, event.end)} · {event.place ??
            "Location coming soon"}
        </p>
        {#if event.about}
          <p>{event.about}</p>
        {/if}
      </div>
    </li>
  {/each}
</ul>

<style>
  .intro {
    display: grid;
    gap: 0.5rem;
    padding: 2.5rem 0 1.5rem;
  }
  h1 {
    font-size: clamp(2.5rem, 9vw, 3.5rem);
    color: var(--accent);
  }
  .intro p {
    font-size: 1.125rem;
    color: var(--muted);
  }
  .list {
    display: grid;
    gap: 1rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .card {
    display: flex;
    gap: 1.25rem;
    align-items: flex-start;
    padding: 1.25rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 12px;
  }
  .date {
    flex: none;
    display: grid;
    justify-items: center;
    align-content: center;
    width: 5.5rem;
    padding: 0.625rem 0.25rem;
    background: var(--fill);
    color: var(--fill-ink);
    border-radius: 10px;
    font-family: var(--display);
    font-weight: 700;
    line-height: 1;
    text-align: center;
  }
  .month {
    font-size: 1rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .days {
    font-size: 1.75rem;
  }
  .info {
    display: grid;
    gap: 0.25rem;
  }
  h2 {
    font-size: 1.625rem;
  }
  .meta {
    font-size: 0.9375rem;
    font-weight: 700;
    color: var(--muted);
  }
</style>
