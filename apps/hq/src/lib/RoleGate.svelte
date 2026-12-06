<script lang="ts">
  // Sends each person where they belong (spec story 86, ADR 0007): signed
  // out → sign-in, Kiosk token → onKiosk (/kiosk), Leader or Admin → the
  // Leader screens (children), a Parent (linked to Scouts) → the Parent
  // screen (parent), anyone else → the Waiting page. Role and links come from
  // Go (GET /api/me) on every load, never from the client.
  import type { Snippet } from "svelte";
  import { ApiError, type Api } from "./api";
  import Logo from "./Logo.svelte";
  import SignIn from "./SignIn.svelte";
  import type { Me } from "./contract.gen";
  import type { Session, SignedInUser } from "./session";

  // children gets the caller (uid, role) so Leader screens can tell the Admin apart.
  let {
    session,
    api,
    onKiosk,
    children,
    parent,
  }: {
    session: Session;
    api: Api;
    /** Called when the tablet's Kiosk session lands here; the layout navigates to /kiosk. */
    onKiosk: () => void;
    children: Snippet<[Me]>;
    parent: Snippet<[Me]>;
  } = $props();

  // undefined until the session reports in (Firebase restores it asynchronously).
  let user = $state<SignedInUser | null | undefined>(undefined);
  $effect(() =>
    session.onChange((u) => {
      user = u;
    }),
  );

  const kiosk = $derived(user?.kiosk !== undefined);
  $effect(() => {
    if (kiosk) onKiosk();
  });

  // A Kiosk token never asks /api/me (it would be refused: Kiosk isn't a Leader).
  const me = $derived(user && !user.kiosk ? api.me() : null);
  // Go refuses the session (the Admin's first link or promotion signed it
  // out, ADR 0007): sign out here too, so the sign-in page shows.
  $effect(() => {
    me?.catch((err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        void session.signOut();
      }
    });
  });
</script>

{#snippet notice()}
  <p class="notice">
    Troop 813 uses this to record Scout names, Meeting attendance and Event
    RSVPs. Leaders see everything; Parents see their own Scouts' RSVPs.
  </p>
{/snippet}

{#snippet signOut()}
  <button type="button" class="quiet" onclick={() => void session.signOut()}>
    Sign out
  </button>
{/snippet}

{#if user === undefined || kiosk}
  <p class="status" role="status">Loading…</p>
{:else if me === null}
  <main class="gate">
    <Logo size="10rem" />
    <h1>Troop 813 HQ</h1>
    <SignIn {session} />
    {@render notice()}
  </main>
{:else}
  {#await me}
    <p class="status" role="status">Loading…</p>
  {:then caller}
    {#if caller.role === "leader" || caller.role === "admin"}
      {@render children(caller)}
    {:else if caller.scoutIds.length > 0}
      {@render parent(caller)}
    {:else}
      <main class="gate">
        <Logo size="10rem" />
        <h1>Troop 813 HQ</h1>
        <p>
          You're signed in. Ask the Admin to link you to your Scout, or to give
          you Leader access.
        </p>
        {@render signOut()}
        {@render notice()}
      </main>
    {/if}
  {:catch}
    <main class="gate">
      <p>Couldn't reach Troop 813 HQ. Try again in a moment.</p>
      {@render signOut()}
    </main>
  {/await}
{/if}

<style>
  /* Sign-in, waiting and error pages: centred, logo first. */
  .gate {
    min-height: 100dvh;
    max-width: 26rem;
    margin: 0 auto;
    padding: 2rem 1.25rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    text-align: center;
  }
  h1 {
    font-size: 2.25rem;
  }
  .status {
    padding: 2rem;
    text-align: center;
    color: var(--muted);
  }
  .notice {
    color: var(--muted);
    font-size: 0.875rem;
  }
  button {
    min-height: 3rem;
    padding: 0.625rem 1.5rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface);
    font-weight: 700;
  }
  .quiet {
    border-color: transparent;
    background: transparent;
    color: var(--muted);
    font-weight: 400;
  }
</style>
