<script lang="ts">
  // The home page. Change the words below and save — the page updates.
  import Logo from "#lib/Logo.svelte";
  import { events } from "#lib/events.ts";

  // "Next up" shows the soonest event that hasn't ended yet.
  const today = new Date().toISOString().slice(0, 10);
  const next = [...events]
    .filter((e) => e.end >= today)
    .sort((a, b) => a.start.localeCompare(b.start))[0];

  function nice(date: string) {
    return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
    });
  }
</script>

<svelte:head>
  <title>Troop 813 · Spencerport, NY</title>
</svelte:head>

<section class="hero">
  <Logo size="min(16rem, 60vw)" class="logo" />
  <h1>Troop 813</h1>
  <p class="tagline">Camping. Adventure. Leadership.</p>
  <p class="sub">Scouts BSA in Spencerport, NY</p>
  <div class="buttons">
    <a class="button primary" href="/events">See what's coming up</a>
    <a class="button" href="#visit">Come visit</a>
  </div>
</section>

{#if next}
  <a class="next" href="/events">
    <span class="label">Next up</span>
    <span class="next-name">{next.name}</span>
    <span class="next-date">
      {nice(next.start)}{next.end !== next.start ? ` – ${nice(next.end)}` : ""}
    </span>
  </a>
{/if}

<section class="card">
  <h2>Scout-led, all year round</h2>
  <p>
    We're a Scouts BSA troop for ages 11 to 17, and the Scouts run the show. We
    plan the trips, lead the meetings, and head out on a campout almost every
    month, even in the snow.
  </p>
</section>

<section class="card">
  <h2>Every Monday night</h2>
  <p class="big">7:00 – 8:30 pm</p>
  <p>At the Troop 92 lodge in Spencerport.</p>
</section>

<section class="card" id="visit">
  <h2>Come check us out!</h2>
  <p>
    Ages 11 to 17 and ready for adventure? Come to any Monday meeting, meet the
    troop, and see what we're all about. We'd love to have you.
  </p>
</section>

<style>
  .hero {
    display: grid;
    justify-items: center;
    gap: 0.5rem;
    padding: 3rem 0 2rem;
    text-align: center;
  }
  .hero :global(.logo) {
    color: var(--accent);
    margin-bottom: 0.5rem;
  }
  h1 {
    font-size: clamp(3rem, 12vw, 5rem);
    text-transform: uppercase;
    color: var(--accent);
  }
  .tagline {
    font-family: var(--display);
    font-size: clamp(1.5rem, 5vw, 2rem);
    font-weight: 700;
    letter-spacing: 0.02em;
  }
  .sub {
    color: var(--muted);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.75rem;
    margin-top: 1rem;
  }
  .button {
    display: inline-flex;
    align-items: center;
    min-height: 3rem;
    padding: 0.5rem 1.25rem;
    border: 2px solid var(--fill);
    border-radius: 12px;
    font-family: var(--display);
    font-size: 1.25rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: var(--accent);
    text-decoration: none;
  }
  .button.primary {
    background: var(--fill);
    color: var(--fill-ink);
  }
  .button:hover {
    background: var(--accent-soft);
  }
  .button.primary:hover {
    background: var(--fill-hover);
  }
  .next {
    display: grid;
    gap: 0.125rem;
    margin-bottom: 1rem;
    padding: 1.25rem 1.5rem;
    background: var(--fill);
    color: var(--fill-ink);
    border-radius: 12px;
    text-decoration: none;
  }
  .next:hover {
    background: var(--fill-hover);
  }
  .label {
    font-size: 0.8125rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    opacity: 0.85;
  }
  .next-name {
    font-family: var(--display);
    font-size: 2rem;
    font-weight: 700;
    line-height: 1.1;
  }
  .next-date {
    font-weight: 700;
  }
  .card {
    display: grid;
    gap: 0.5rem;
    margin-bottom: 1rem;
    padding: 1.25rem 1.5rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 12px;
  }
  h2 {
    font-size: 1.75rem;
  }
  .big {
    font-family: var(--display);
    font-size: 1.5rem;
    font-weight: 700;
  }
</style>
