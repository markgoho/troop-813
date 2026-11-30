<script lang="ts">
  // The home page. Change the words below and save — the page updates.
  import Logo from "#lib/Logo.svelte";
</script>

<svelte:head>
  <title>Troop 813 · Spencerport, NY</title>
</svelte:head>

<section class="hero">
  <Logo size="min(16rem, 60vw)" class="logo" />
  <h1>Troop 813</h1>
  <p class="tagline">Camping, hiking and adventure in Spencerport, NY.</p>
</section>

<section class="card">
  <h2>Who we are</h2>
  <p>
    We're a Scouts BSA troop for youth ages 11 to 17. We go on a campout almost
    every month, and the Scouts plan and lead most of what we do.
  </p>
</section>

<section class="card">
  <h2>When we meet</h2>
  <p class="big">Mondays, 7:00 – 8:30 pm</p>
  <p>At the Troop 92 lodge in Spencerport.</p>
</section>

<section class="card">
  <h2>Come visit</h2>
  <p>
    Thinking about joining? Come to any Monday meeting and see what we're about.
  </p>
</section>

<style>
  .hero {
    display: grid;
    justify-items: center;
    gap: 0.75rem;
    padding: 3rem 0 2.5rem;
    text-align: center;
  }
  .hero :global(.logo) {
    color: var(--accent);
  }
  h1 {
    font-size: clamp(3rem, 12vw, 5rem);
    text-transform: uppercase;
    color: var(--accent);
  }
  .tagline {
    font-size: 1.25rem;
    color: var(--muted);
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
