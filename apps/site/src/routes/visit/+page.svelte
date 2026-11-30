<script lang="ts">
  // The Come visit page.
</script>

<svelte:head>
  <title>Come visit · Troop 813</title>
</svelte:head>

<section class="intro">
  <h1>Come check us out!</h1>
  <p>
    Ready for adventure? Come to any Monday meeting, meet the troop, and see
    what we're all about. Cub Scouts are welcome to visit too. We'd love to have
    you!
  </p>
</section>

<section class="card when">
  <h2>Every Monday night</h2>
  <p class="big">7:00 – 8:30 pm</p>
  <p>At the Troop 92 lodge in Spencerport.</p>
  <p>No need to sign up first. Just walk in and say hi!</p>
</section>

<div class="grid">
  <section class="card">
    <h2>What happens at a meeting</h2>
    <p>
      Our meetings are run by the Scouts. We plan our next campouts, practice
      skills like first aid, knots and cooking, work on rank requirements, and
      usually finish with a game.
    </p>
  </section>

  <section class="card">
    <h2>What to bring</h2>
    <p>
      Just yourself! Wear comfortable clothes you can move around in. A parent
      or guardian is welcome to come along and ask questions.
    </p>
  </section>

  <section class="card">
    <h2>Who can join</h2>
    <p>
      Troop 813 is for youth ages 11 to 17. You don't need any camping
      experience. We'll teach you everything you need to know.
    </p>
  </section>

  <section class="card">
    <h2>Cub Scouts</h2>
    <p>
      Getting ready to cross over? Come see what a Scout-led troop is like.
      Visiting before you join is a great way to find the troop that fits you.
    </p>
  </section>
</div>

<section class="card questions">
  <h2>Have questions?</h2>
  <p>
    Ask any Scout or leader at a meeting. We're happy to tell you about our
    campouts, what we do, and how to join.
  </p>
</section>

<style>
  .when {
    border-left: 6px solid var(--fill);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
    gap: 1rem;
    margin-bottom: 1rem;
  }
  .grid .card {
    margin-bottom: 0;
    align-content: start;
  }
  .questions {
    background: var(--accent-soft);
    border-color: transparent;
  }
</style>
