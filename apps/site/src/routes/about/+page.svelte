<script lang="ts">
  // The About us page.
</script>

<svelte:head>
  <title>About us · Troop 813</title>
</svelte:head>

<section class="intro">
  <h1>About us</h1>
  <p>Scouts BSA in Spencerport, NY</p>
</section>

<div class="stats">
  <div class="stat">
    <span class="number">20</span>
    <span class="label">active Scouts</span>
  </div>
  <div class="stat">
    <span class="number">15</span>
    <span class="label">active adults</span>
  </div>
</div>

<section class="card">
  <h2>Scout-led, all year round</h2>
  <p>
    We're a Scouts BSA troop of 20 active Scouts, ages 11 to 17, and the Scouts
    run the show. We plan the trips, lead the meetings, and head out on a
    campout almost every month, even in the snow.
  </p>
</section>

<section class="card">
  <h2>Our adult leaders</h2>
  <p>
    The Scouts lead, and our adults have their backs. We have 15 active adult
    volunteers, from committee members to assistant Scoutmasters to our
    Scoutmaster, Laura Shrtzaws.
  </p>
</section>

<style>
  .stats {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
    margin-bottom: 1rem;
  }
  .stat {
    display: grid;
    justify-items: center;
    padding: 1.25rem 0.5rem;
    background: var(--fill);
    color: var(--fill-ink);
    border-radius: 12px;
    font-family: var(--display);
    font-weight: 700;
    line-height: 1;
    text-align: center;
  }
  .number {
    font-size: clamp(3.5rem, 12vw, 5rem);
  }
  .label {
    font-size: 1.125rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
</style>
