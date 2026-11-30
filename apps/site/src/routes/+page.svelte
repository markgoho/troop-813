<script lang="ts">
  // The home page: a photo on the left; the troop name, a short paragraph and
  // three buttons on the right. On phones the photo goes on top.
  // The photo is src/lib/hero.webp (git-ignored: it shows Scouts' faces).
  // To swap it, replace that file. Without it, the troop logo shows instead.
  import Logo from "#lib/Logo.svelte";

  const found = import.meta.glob<string>("../lib/hero.webp", {
    eager: true,
    query: "?url",
    import: "default",
  });
  const photo = Object.values(found)[0];
</script>

<svelte:head>
  <title>Troop 813 · Spencerport, NY</title>
</svelte:head>

<section class="home">
  <div class="photo" class:no-photo={!photo}>
    {#if photo}
      <!-- A blurred copy fills any space around the photo. -->
      <img class="backdrop" src={photo} alt="" aria-hidden="true" />
      <img
        class="main"
        src={photo}
        alt="Troop 813 Scouts in uniform, together on a stage"
      />
    {:else}
      <Logo size="min(22rem, 70%)" />
    {/if}
  </div>

  <div class="words">
    <h1>Troop 813</h1>
    <h2>Scout-led</h2>
    <p>
      We're a Scouts BSA troop, and the Scouts run the show. We plan the trips,
      lead the meetings, and head out on a campout almost every month, even in
      the snow.
    </p>
    <div class="buttons">
      <a class="button" href="/events">Coming up</a>
      <a class="button" href="/visit">Come visit</a>
      <a class="button" href="/about">About us</a>
    </div>
  </div>
</section>

<style>
  .home {
    display: grid;
    grid-template-columns: 3fr 2fr;
    align-items: center;
    /* Full width: the photo touches the edges of the screen. */
    width: 100vw;
    margin-left: calc(50% - 50vw);
    margin-bottom: -4rem;
    /* Fill the screen below the top bar (4rem tall). */
    min-height: calc(100dvh - 4rem);
  }
  .photo {
    position: relative;
    align-self: stretch;
    overflow: hidden;
    background: oklch(16% 0.005 300);
  }
  .no-photo {
    display: grid;
    place-items: center;
    padding: 2.5rem 1rem;
    background: var(--fill);
    color: var(--fill-ink);
  }
  .photo img {
    display: block;
    width: 100%;
    height: 100%;
  }
  .photo .backdrop {
    position: absolute;
    inset: 0;
    object-fit: cover;
    filter: blur(28px) brightness(0.55);
    transform: scale(1.15);
  }
  .photo .main {
    position: relative;
    /* Always show the whole photo, so nobody gets cut off. */
    object-fit: contain;
  }
  .words {
    display: grid;
    gap: 0.75rem;
    max-width: 32rem;
    padding: 2.5rem 3rem;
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
  /* On phones: photo on top, everything else underneath. */
  @media (max-width: 48rem) {
    .home {
      grid-template-columns: 1fr;
      min-height: 0;
    }
    .words {
      padding: 1.5rem 1.25rem 2.5rem;
    }
  }
</style>
