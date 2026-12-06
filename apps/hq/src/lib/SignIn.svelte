<script lang="ts">
  // The signed-out page (ADR 0007): Google, or an emailed sign-in link for
  // Parents without a Google account. Opened from a link, it finishes the
  // sign-in; on success the Session reports the user and RoleGate moves on.
  import { onMount } from "svelte";
  import type { Session } from "./session";

  let { session }: { session: Session } = $props();

  // Read once: the real Session takes the link out of the URL as it completes.
  // svelte-ignore state_referenced_locally
  const link = session.signInLink();

  let email = $state("");
  let sentTo = $state<string | null>(null);
  let sendFailed = $state(false);
  let completing = $state(link?.email != null);
  // A link opened on another device: the address was never remembered here.
  let confirmEmail = $state(link !== null && link.email === null);
  let linkFailed = $state(false);

  onMount(() => {
    if (link?.email) void complete(link.email);
  });

  async function complete(address: string) {
    completing = true;
    confirmEmail = false;
    try {
      await session.completeSignInLink(address);
    } catch {
      completing = false;
      linkFailed = true;
    }
  }

  function confirm(e: SubmitEvent) {
    e.preventDefault();
    void complete(email.trim());
  }

  async function sendLink(e: SubmitEvent) {
    e.preventDefault();
    const to = email.trim();
    sendFailed = false;
    try {
      await session.sendSignInLink(to);
      sentTo = to;
    } catch {
      sendFailed = true;
    }
  }
</script>

{#if completing}
  <p role="status">Signing you in…</p>
{:else if confirmEmail}
  <form onsubmit={confirm}>
    <label for="confirm-email">Confirm your email</label>
    <input
      id="confirm-email"
      type="email"
      autocomplete="email"
      required
      bind:value={email}
    />
    <button type="submit" class="primary">Sign in</button>
  </form>
{:else}
  {#if linkFailed}
    <p role="alert">
      That sign-in link has expired or was already used. Send yourself a new
      one.
    </p>
  {/if}
  <button type="button" class="primary" onclick={() => void session.signIn()}>
    Sign in with Google
  </button>
  {#if sentTo !== null}
    <p role="status">Check your email. We sent a sign-in link to {sentTo}.</p>
  {:else}
    <form onsubmit={sendLink}>
      <label for="sign-in-email">Email</label>
      <input
        id="sign-in-email"
        type="email"
        autocomplete="email"
        required
        bind:value={email}
      />
      <button type="submit">Email me a sign-in link</button>
    </form>
    {#if sendFailed}
      <p role="alert">
        Couldn't send the link. Check the address and try again.
      </p>
    {/if}
  {/if}
{/if}

<style>
  form {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    text-align: left;
  }
  label {
    font-weight: 700;
  }
  input {
    min-height: 3rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface);
    font: inherit;
  }
  button {
    min-height: 3rem;
    padding: 0.625rem 1.5rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface);
    font-weight: 700;
  }
  .primary {
    background: var(--fill);
    border-color: var(--fill);
    color: var(--fill-ink);
  }
</style>
