<script lang="ts">
  // The home page: one big photo with the troop name and three buttons.
  // The photo is a placeholder for now. To use a real one, put it in
  // apps/site/static/ (for example hero.jpg) and set `photo` below to
  // "/hero.jpg".
  const photo = "";
</script>

<svelte:head>
  <title>Troop 813 · Spencerport, NY</title>
</svelte:head>

<section
  class="hero"
  class:placeholder={!photo}
  style:background-image={photo ? `url(${photo})` : undefined}
>
  {#if !photo}
    <span class="photo-note">Photo goes here</span>
  {/if}
  <div class="words">
    <h1>Troop 813</h1>
    <p class="tagline">Scout-led</p>
    <div class="buttons">
      <a class="button primary" href="/events">Coming up</a>
      <a class="button" href="/visit">Come visit</a>
      <a class="button" href="/about">About us</a>
    </div>
  </div>
</section>

<style>
  .hero {
    position: relative;
    display: grid;
    place-items: center;
    /* Full width, even though the rest of the site is in a narrower column. */
    width: 100vw;
    margin-left: calc(50% - 50vw);
    margin-bottom: -4rem;
    min-height: calc(100dvh - 4rem);
    padding: 3rem 1.25rem;
    background-color: oklch(22% 0.03 355);
    background-size: cover;
    background-position: center;
    color: white;
    text-align: center;
  }
  /* Darken the photo a little so the white words are easy to read. */
  .hero::before {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(oklch(0% 0 0 / 0.25), oklch(0% 0 0 / 0.55));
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
    top: 1rem;
    right: 1rem;
    z-index: 1;
    padding: 0.25rem 0.75rem;
    border: 2px dashed oklch(100% 0 0 / 0.6);
    border-radius: 999px;
    font-size: 0.875rem;
    font-weight: 700;
    opacity: 0.85;
  }
  .words {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 0.25rem;
  }
  h1 {
    font-size: clamp(4rem, 17vw, 9rem);
    line-height: 0.95;
    text-transform: uppercase;
    text-shadow: 0 2px 16px oklch(0% 0 0 / 0.35);
  }
  .tagline {
    font-family: var(--display);
    font-size: clamp(1.75rem, 6vw, 2.75rem);
    font-weight: 700;
    letter-spacing: 0.04em;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.75rem;
    margin-top: 2rem;
  }
  .button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 10rem;
    min-height: 3.25rem;
    padding: 0.5rem 1.5rem;
    border: 2px solid white;
    border-radius: 12px;
    font-family: var(--display);
    font-size: 1.375rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: white;
    text-decoration: none;
    background: oklch(0% 0 0 / 0.2);
  }
  .button:hover {
    background: oklch(100% 0 0 / 0.15);
  }
  .button.primary {
    background: white;
    color: oklch(32.2% 0.121 355.3);
  }
  .button.primary:hover {
    background: oklch(93.2% 0.018 351.2);
  }
  /* On phones, stack the buttons. */
  @media (max-width: 34rem) {
    .buttons {
      flex-direction: column;
      width: min(100%, 16rem);
    }
  }
</style>
