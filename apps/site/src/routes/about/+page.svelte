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

<section class="card">
  <h2>Scout-led, all year round</h2>
  <p>
    We're a Scouts BSA troop for ages 11 to 17, and the Scouts run the show. We
    plan the trips, lead the meetings, and head out on a campout almost every
    month, even in the snow.
  </p>
</section>

<section class="card adults">
  <div class="count">
    <span class="number">10</span>
    <span class="label">active adults</span>
  </div>
  <div class="info">
    <h2>Our adult leaders</h2>
    <p>
      The Scouts lead, and our adults have their backs. We have ten active adult
      volunteers, from committee members to assistant Scoutmasters to our
      Scoutmaster, Laura Shrtzaws.
    </p>
  </div>
</section>

<style>
  .adults {
    display: flex;
    gap: 1.5rem;
    align-items: center;
  }
  .count {
    flex: none;
    display: grid;
    justify-items: center;
    width: 7rem;
    padding: 0.75rem 0.5rem;
    background: var(--fill);
    color: var(--fill-ink);
    border-radius: 10px;
    font-family: var(--display);
    font-weight: 700;
    line-height: 1;
    text-align: center;
  }
  .number {
    font-size: 3.5rem;
  }
  .label {
    font-size: 1rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .info {
    display: grid;
    gap: 0.5rem;
  }
  /* On phones, put the number on top. */
  @media (max-width: 34rem) {
    .adults {
      flex-direction: column;
      align-items: flex-start;
      gap: 1rem;
    }
  }
</style>
