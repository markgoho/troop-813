<script lang="ts">
  // The Scouts worth noticing (meeting-insights.ts), each with dots for their
  // last few Meetings, oldest first: filled present, hollow missed. On the
  // Meeting page and the Meetings tab.
  import { shortDay } from "./dates";
  import { type Insight, insightText } from "./meeting-insights";
  import ScoutLink from "./ScoutLink.svelte";

  let { insights }: { insights: Insight[] } = $props();
</script>

<ul aria-label="Worth noticing">
  {#each insights as i (i.scout.id)}
    {@const here = i.recent.filter((m) => m.present).length}
    <li>
      <span class="name"><ScoutLink scout={i.scout} /></span>
      <span
        class="dots"
        role="img"
        aria-label="Present at {here} of the last {i.recent.length} Meetings"
      >
        {#each i.recent as m (m.id)}
          <span
            class:on={m.present}
            title="{shortDay(m.id)}: {m.present ? 'present' : 'missed'}"
          ></span>
        {/each}
      </span>
      <span class="said">{insightText(i)}</span>
    </li>
  {/each}
</ul>

<style>
  .said {
    flex-basis: 100%;
    color: var(--muted);
    font-size: 0.9375rem;
  }
  .dots {
    display: inline-flex;
    gap: 4px;
  }
  .dots span {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 1.5px solid var(--muted);
  }
  .dots span.on {
    background: var(--fill);
    border-color: var(--fill);
  }
</style>
