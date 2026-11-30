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
    We're a Scouts BSA troop of 20 active Scouts, and the Scouts run the show.
    We plan the trips, lead the meetings, and head out on a campout almost every
    month, even in the snow.
  </p>
</section>

<section class="card">
  <h2>Our adult leaders</h2>
  <p>
    The Scouts lead, and our adults have their backs. We have 15 active adult
    volunteers, from committee members to assistant Scoutmasters to our
    Scoutmaster, Laura S.
  </p>
</section>

<div class="highlights">
  <section class="card">
    <span class="kicker">Our biggest campout</span>
    <h2>Camp Massawepie</h2>
    <p>
      Every summer at the end of July, we head to the Adirondacks for a full
      week at Massawepie Scout Camp. It's the highlight of our year: a whole
      week of camping, earning merit badges, and adventure with friends.
    </p>
  </section>

  <section class="card">
    <span class="kicker">Our biggest fundraiser</span>
    <h2>Hilton Apple Fest</h2>
    <p>
      Every year our Scouts and families volunteer at the Hilton Apple Fest. The
      money we raise helps keep our Scouts going to camp and keeps our programs
      great.
    </p>
  </section>
</div>

<style>
  .kicker {
    font-size: 0.8125rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--accent);
  }
  .highlights {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
    gap: 1rem;
  }
  .highlights .card {
    margin-bottom: 0;
    align-content: start;
  }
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
