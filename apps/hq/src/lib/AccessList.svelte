<script lang="ts">
  // Access tab (Admin only, spec stories 81–83, ADR 0007): everyone who has
  // signed in, newest first (Go orders it), in three groups. Waiting: signed
  // in, not a Leader, no Scouts; the Admin links Scouts, makes a Leader, or
  // dismisses (after an inline confirm), which hides the request for good.
  // Parents: linked to Scouts; the Admin edits the links (none → Waiting).
  // Leaders: a Leader ✓ toggle demotes. The Admin's own row is fixed; Go
  // refuses it too.
  import { tick } from "svelte";
  import Announcer from "./Announcer.svelte";
  import type { Api } from "./api";
  import type { UserSummary } from "./contract.gen";
  import { docsOf } from "./events";
  import type { Live } from "./live";
  import { byName, fullName } from "./scouts";

  let { api, live, myUid }: { api: Api; live: Live; myUid: string } = $props();

  // svelte-ignore state_referenced_locally
  const scouts = live.scouts();

  let users = $state<UserSummary[] | null>(null);
  let failed = $state(false);
  let busy = $state<string | null>(null);
  let confirmingId = $state<string | null>(null);
  // The row whose Scout picker is open, what's ticked, and a failed save.
  let pickingId = $state<string | null>(null);
  let picked = $state<string[]>([]);
  let pickFailed = $state(false);
  // Spoken, not shown: an action's result.
  let announcement = $state("");

  $effect(() => {
    api.users().then(
      (l) => (users = l.users),
      () => (failed = true),
    );
  });

  const waiting = $derived(
    (users ?? []).filter((u) => u.role === "parent" && !u.scoutIds.length),
  );
  const parents = $derived(
    (users ?? []).filter((u) => u.role === "parent" && u.scoutIds.length),
  );
  const leaders = $derived((users ?? []).filter((u) => u.role !== "parent"));

  const scoutsById = $derived(new Map(docsOf($scouts).map((s) => [s.id, s])));

  /** An email-link sign-in has no name until they add one: show the email. */
  const who = (u: UserSummary) => u.displayName || u.email;

  function scoutLabel(id: string): string | null {
    const s = scoutsById.get(id);
    if (!s) return null;
    return s.active ? fullName(s) : `${fullName(s)} (inactive)`;
  }

  function linkedNames(u: UserSummary): string {
    return [...u.scoutIds]
      .map((id) => scoutsById.get(id))
      .filter((s) => s !== undefined)
      .sort(byName)
      .map((s) => scoutLabel(s.id))
      .join(", ");
  }

  /** Active Scouts, plus any inactive ones this person is already linked to. */
  function options(u: UserSummary) {
    return docsOf($scouts)
      .filter((s) => s.active || u.scoutIds.includes(s.id))
      .sort(byName);
  }

  // Focus follows the inline confirm and the picker: in when they open, back
  // to the row's button when they close.
  const dismissButtons = $state<Record<string, HTMLButtonElement | null>>({});
  const linkButtons = $state<Record<string, HTMLButtonElement | null>>({});
  let confirmKeep: HTMLButtonElement | undefined = $state();
  let picker: HTMLFieldSetElement | undefined = $state();

  async function askDismiss(uid: string) {
    confirmingId = uid;
    await tick();
    confirmKeep?.focus();
  }

  async function keep(uid: string) {
    confirmingId = null;
    await tick();
    dismissButtons[uid]?.focus();
  }

  async function dismiss(u: UserSummary) {
    confirmingId = null;
    busy = u.uid;
    try {
      await api.dismissUser(u.uid);
      users = users?.filter((x) => x.uid !== u.uid) ?? null;
      announcement = `${who(u)}'s request dismissed`;
    } catch {
      failed = true;
    } finally {
      busy = null;
    }
  }

  async function toggle(u: UserSummary) {
    const next = u.role === "leader" ? "parent" : "leader";
    busy = u.uid;
    try {
      await api.setRole(u.uid, next);
      u.role = next;
      announcement =
        next === "leader"
          ? `${who(u)} is now a Leader`
          : `${who(u)} is no longer a Leader`;
    } catch {
      failed = true;
    } finally {
      busy = null;
    }
  }

  async function openPicker(u: UserSummary) {
    confirmingId = null;
    pickingId = u.uid;
    picked = [...u.scoutIds];
    pickFailed = false;
    await tick();
    picker?.querySelector("input")?.focus();
  }

  async function closePicker(uid: string) {
    pickingId = null;
    await tick();
    linkButtons[uid]?.focus();
  }

  async function savePicker(e: SubmitEvent, u: UserSummary) {
    e.preventDefault();
    const ids = [...picked];
    busy = u.uid;
    pickFailed = false;
    try {
      await api.setUserScouts(u.uid, ids);
    } catch {
      pickFailed = true;
      return;
    } finally {
      busy = null;
    }
    u.scoutIds = ids;
    announcement = ids.length
      ? `${who(u)} linked to ${linkedNames(u)}`
      : `${who(u)} is Waiting again`;
    // The row moved groups: its button is new, so focus it after the move.
    await closePicker(u.uid);
  }
</script>

<main>
  <h1>Access</h1>
  <Announcer text={announcement} />
  {#if failed}
    <p role="alert">Couldn't update Access. Reload and try again.</p>
  {/if}
  {#if users === null && !failed}
    <p role="status">Loading…</p>
  {:else if users}
    <h2 id="waiting-heading">Waiting</h2>
    {#if waiting.length}
      <ul aria-labelledby="waiting-heading">
        {#each waiting as u (u.uid)}{@render userRow(u)}{/each}
      </ul>
    {:else}
      <p>Nobody is waiting.</p>
    {/if}

    <h2 id="parents-heading">Parents</h2>
    {#if parents.length}
      <ul aria-labelledby="parents-heading">
        {#each parents as u (u.uid)}{@render userRow(u)}{/each}
      </ul>
    {:else}
      <p>No Parents yet.</p>
    {/if}

    <h2 id="leaders-heading">Leaders</h2>
    <ul aria-labelledby="leaders-heading">
      {#each leaders as u (u.uid)}{@render userRow(u)}{/each}
    </ul>
  {/if}
</main>

{#snippet userRow(u: UserSummary)}
  {@const fixed = u.uid === myUid || u.role === "admin"}
  {@const isParent = u.role === "parent"}
  <li>
    <span class="name">{who(u)}</span>
    {#if u.displayName}<span class="email">{u.email}</span>{/if}
    {#if isParent && u.scoutIds.length}
      <span class="scouts">{linkedNames(u)}</span>
    {/if}
    {#if pickingId === u.uid}
      <form class="picker" onsubmit={(e) => void savePicker(e, u)}>
        <fieldset bind:this={picker}>
          <legend>Scouts for {who(u)}</legend>
          {#if $scouts.state === "loading"}
            <p role="status">Loading Scouts…</p>
          {:else if $scouts.state === "error"}
            <p role="alert">Couldn't load the Roster. Reload and try again.</p>
          {:else}
            {#each options(u) as s (s.id)}
              <label>
                <input type="checkbox" value={s.id} bind:group={picked} />
                {scoutLabel(s.id)}
              </label>
            {:else}
              <p>No active Scouts on the Roster.</p>
            {/each}
          {/if}
          {#if pickFailed}
            <p role="alert">Couldn't save {who(u)}'s Scouts. Try again.</p>
          {/if}
          <span class="buttons">
            <button type="submit" disabled={busy === u.uid}>Save</button>
            <button type="button" onclick={() => void closePicker(u.uid)}>
              Cancel
            </button>
          </span>
        </fieldset>
      </form>
    {:else}
      <span class="actions">
        {#if confirmingId === u.uid}
          <span
            class="confirm-group"
            role="group"
            aria-label="Dismiss {who(u)}'s request?"
          >
            <button
              type="button"
              class="danger solid"
              onclick={() => void dismiss(u)}
            >
              Yes, dismiss
            </button>
            <button
              bind:this={confirmKeep}
              type="button"
              onclick={() => void keep(u.uid)}
            >
              Keep
            </button>
          </span>
        {:else}
          {#if isParent}
            <button
              bind:this={linkButtons[u.uid]}
              type="button"
              disabled={busy === u.uid}
              aria-label="{u.scoutIds.length
                ? 'Edit Scouts'
                : 'Link Scouts'}: {who(u)}"
              onclick={() => void openPicker(u)}
            >
              {u.scoutIds.length ? "Edit Scouts" : "Link Scouts"}
            </button>
          {/if}
          {#if isParent && !u.scoutIds.length}
            <button
              bind:this={dismissButtons[u.uid]}
              type="button"
              class="danger"
              disabled={busy === u.uid}
              aria-label="Dismiss request: {who(u)}"
              onclick={() => void askDismiss(u.uid)}
            >
              Dismiss
            </button>
          {/if}
          <button
            type="button"
            disabled={fixed || busy === u.uid}
            aria-label={isParent
              ? `Make Leader: ${who(u)}`
              : `Remove Leader: ${who(u)}`}
            aria-describedby={fixed ? `fixed-${u.uid}` : undefined}
            onclick={() => void toggle(u)}
          >
            {isParent ? "Make Leader" : "Leader ✓"}
          </button>
        {/if}
      </span>
    {/if}
    {#if fixed}
      <span id="fixed-{u.uid}" class="sr-only">
        {u.uid === myUid
          ? "You can't change your own access"
          : "Admins always have access"}
      </span>
    {/if}
  </li>
{/snippet}

<style>
  .actions,
  .confirm-group,
  .buttons {
    /* A real box (not display: contents) so the group role survives. */
    display: inline-flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.5rem;
  }
  .actions {
    margin-left: auto;
  }
  .scouts {
    flex-basis: 100%;
  }
  .picker {
    flex-basis: 100%;
  }
  .picker .buttons {
    padding-top: 0.5rem;
  }
  fieldset {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0.25rem 0.75rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
  }
  legend {
    padding-inline: 0.25rem;
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--muted);
  }
  /* A list of choices, not a form label: Scout names read as body text. */
  fieldset label {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: 2.75rem;
    font-size: 1rem;
    font-weight: 400;
    color: var(--ink);
    cursor: pointer;
  }
</style>
