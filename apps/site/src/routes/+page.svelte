<script lang="ts">
  // The home page: a photo on the left; the troop name, a short paragraph and
  // three buttons on the right. On phones the photo goes on top.
  // The photo is a placeholder for now. To use a real one, put it in
  // apps/site/static/ (for example hero.jpg) and set `photo` below to
  // "/hero.jpg".
  const photo = "";
</script>

<svelte:head>
  <title>Troop 813 · Spencerport, NY</title>
</svelte:head>

<section class="home">
  <div
    class="photo"
    class:placeholder={!photo}
    style:background-image={photo ? `url(${photo})` : undefined}
  >
    {#if !photo}
      <span class="photo-note">Photo goes here</span>
    {/if}
  </div>

  <div class="words">
    <h1>Troop 813</h1>
    <h2>Scout-led</h2>
    <p>
      We're a Scouts BSA troop for ages 11 to 17, and the Scouts run the show.
      We plan the trips, lead the meetings, and head out on a campout almost
      every month, even in the snow.
    </p>
    <div class="buttons">
      <a class="button primary" href="/events">Coming up</a>
      <a class="button" href="/visit">Come visit</a>
      <a class="button" href="/about">About us</a>
    </div>
  </div>
</section>

<style>
  .home {
    display: grid;
    grid-template-columns: 1.2fr 1fr;
    gap: 3rem;
    align-items: center;
    /* A bit wider than the other pages. */
    width: min(72rem, 100vw - 2.5rem);
    margin-left: 50%;
    transform: translateX(-50%);
    min-height: calc(100dvh - 4rem - 4rem);
    padding: 2.5rem 0 0;
  }
  .photo {
    position: relative;
    align-self: stretch;
    min-height: 28rem;
    border-radius: 16px;
    background-color: oklch(30% 0.05 355);
    background-size: cover;
    background-position: center;
  }
  .placeholder {
    background-image: linear-gradient(
      160deg,
      oklch(42% 0.06 250),
      oklch(30% 0.08 330) 55%,
      oklch(24% 0.09 355)
    );
  }
  .photo-note {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: oklch(100% 0 0 / 0.75);
    font-weight: 700;
  }
  .words {
    display: grid;
    gap: 0.75rem;
  }
  h1 {
    font-size: clamp(3.5rem, 8vw, 5.5rem);
    line-height: 0.95;
    text-transform: uppercase;
    color: var(--accent);
  }
  h2 {
    font-size: 2rem;
  }
  .words p {
    font-size: 1.125rem;
  }
  .buttons {
    display: grid;
    gap: 0.75rem;
    margin-top: 1rem;
  }
  .button {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 3.25rem;
    padding: 0.5rem 1.5rem;
    border: 2px solid var(--fill);
    border-radius: 12px;
    font-family: var(--display);
    font-size: 1.375rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: var(--accent);
    text-decoration: none;
  }
  .button:hover {
    background: var(--accent-soft);
  }
  .button.primary {
    background: var(--fill);
    color: var(--fill-ink);
  }
  .button.primary:hover {
    background: var(--fill-hover);
  }
  /* On phones: photo on top, everything else underneath. */
  @media (max-width: 48rem) {
    .home {
      grid-template-columns: 1fr;
      gap: 1.5rem;
      min-height: 0;
      padding-top: 1.25rem;
    }
    .photo {
      min-height: 16rem;
    }
  }
</style>
