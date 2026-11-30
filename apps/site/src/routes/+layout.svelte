<script lang="ts">
  // This wraps every page: the top bar and the footer.
  import type { Snippet } from "svelte";
  import "../app.css";

  let { children }: { children: Snippet } = $props();
</script>

<div class="page">
  <header class="topbar">
    <a class="name" href="/">Troop 813</a>
    <nav>
      <a href="/events">Coming up</a>
      <a href="/visit">Visit</a>
      <a href="/about">About</a>
    </nav>
  </header>

  <main>
    {@render children()}
  </main>

  <footer class="footer">
    <p>Troop 813 · Scouts BSA · Spencerport, NY</p>
  </footer>
</div>

<style>
  /* The footer sits at the bottom of the screen even on short pages. */
  .page {
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
  }
  .topbar {
    display: flex;
    min-height: 4rem;
    align-items: baseline;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.875rem 1.25rem;
    background: var(--fill);
    color: var(--fill-ink);
  }
  .name {
    font-family: var(--display);
    font-size: 1.5rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: inherit;
    text-decoration: none;
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1.25rem;
  }
  nav a {
    font-family: var(--display);
    font-size: 1.125rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    color: inherit;
    text-decoration: none;
  }
  nav a:hover {
    text-decoration: underline;
  }
  main {
    flex: 1 0 auto;
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 52rem;
    margin: 0 auto;
    padding: 0 1.25rem 4rem;
  }
  .footer {
    padding: 2rem 1.25rem;
    border-top: 1px solid var(--line);
    text-align: center;
    color: var(--muted);
    font-size: 0.875rem;
  }
</style>
