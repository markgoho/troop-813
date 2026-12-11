<script lang="ts">
  // Present per Meeting over the last few Meetings, as columns, this Meeting
  // in the troop colour and labelled on its cap. A dashed line marks the
  // average of the Meetings before it. Each column is its Meeting's link
  // (tonight's opens Tonight) and shows its count on hover or focus; the
  // table under it holds every value.
  import { resolve } from "$app/paths";
  import { shortDay } from "./dates";
  import type { AttendancePoint } from "./meeting-insights";

  let {
    points,
    currentId,
    average,
    today,
  }: {
    points: AttendancePoint[];
    currentId: string;
    average: number | null;
    today: string;
  } = $props();

  // Clean ticks: the smallest step that reaches the top in at most 4.
  const scale = $derived.by(() => {
    const max = Math.max(1, average ?? 0, ...points.map((p) => p.present));
    const step =
      [1, 2, 5, 10, 20, 50, 100].find((s) => Math.ceil(max / s) <= 4) ?? 100;
    const top = Math.ceil(max / step) * step;
    const ticks: number[] = [];
    for (let t = 0; t <= top; t += step) ticks.push(t);
    return { top, ticks };
  });
  const pct = (n: number) => `${(n / scale.top) * 100}%`;
  const avgText = $derived(
    average === null ? "" : `Avg ${Math.round(average * 10) / 10}`,
  );
  const mmdd = (id: string) => shortDay(id).split(" ")[1] ?? id;
  // Dates only under the first, this and the last column; the rest are in
  // each column's tip and in the table.
  const labelled = $derived(
    new Set([points[0]?.id, currentId, points.at(-1)?.id]),
  );
  const href = (id: string) =>
    id === today
      ? resolve("/(leader)")
      : resolve("/(leader)/meetings/[id]", { id });
</script>

<figure>
  <div class="frame">
    <div class="axis" aria-hidden="true">
      {#each scale.ticks as t (t)}
        <span style:bottom={pct(t)}>{t}</span>
      {/each}
    </div>
    <div class="plot">
      {#each scale.ticks as t (t)}
        <span class="grid" style:bottom={pct(t)} aria-hidden="true"></span>
      {/each}
      {#if average !== null}
        <span class="avg" style:bottom={pct(average)} aria-hidden="true"
          ><span>{avgText}</span></span
        >
      {/if}
      <div
        class="cols"
        role="group"
        aria-label="Present at the last {points.length} Meetings"
        style:grid-template-columns="repeat({points.length}, minmax(0, 1fr))"
      >
        {#each points as p, i (p.id)}
          {@const third = (i + 0.5) / points.length}
          <a
            class="col"
            class:current={p.id === currentId}
            class:start={third < 1 / 3}
            class:end={third > 2 / 3}
            href={href(p.id)}
            aria-current={p.id === currentId ? "page" : undefined}
            aria-label="{shortDay(p.id)}: {p.present} present"
          >
            <span class="bar" style:height={pct(p.present)}>
              {#if p.id === currentId}<span class="cap">{p.present}</span>{/if}
            </span>
            <span class="tip" aria-hidden="true"
              >{shortDay(p.id)} · <strong>{p.present}</strong> present</span
            >
            <span class="x" aria-hidden="true"
              >{labelled.has(p.id) ? mmdd(p.id) : ""}</span
            >
          </a>
        {/each}
      </div>
    </div>
  </div>
  <details>
    <summary>Show as a table</summary>
    <table>
      <thead
        ><tr><th scope="col">Meeting</th><th scope="col">Present</th></tr
        ></thead
      >
      <tbody>
        {#each points as p (p.id)}
          <tr>
            <th scope="row">{shortDay(p.id)}</th>
            <td>{p.present}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if average !== null}
      <p>
        Average of the Meetings before this one: {Math.round(average * 10) / 10}
      </p>
    {/if}
  </details>
</figure>

<style>
  figure {
    margin: 0;
    padding: 1rem 0.875rem 0.5rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  .frame {
    display: grid;
    grid-template-columns: auto 1fr 2.75rem;
    gap: 0.5rem;
    /* Room above the plot for the cap label and the tips. */
    padding-top: 1.25rem;
  }
  .axis,
  .plot {
    position: relative;
    height: 8rem;
  }
  .plot {
    /* The x labels sit below the plot, inside each column. */
    margin-bottom: 1.5rem;
  }
  .axis {
    min-width: 1.25rem;
  }
  .axis span {
    position: absolute;
    right: 0;
    transform: translateY(50%);
    color: var(--muted);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }
  .grid {
    position: absolute;
    inset-inline: 0;
    border-top: 1px solid var(--line);
  }
  .avg {
    position: absolute;
    inset-inline: 0;
    z-index: 1;
    border-top: 1.5px dashed var(--muted);
    pointer-events: none;
  }
  /* The average's name and number, in the gutter past the plot's end. */
  .avg span {
    position: absolute;
    left: calc(100% + 0.25rem);
    transform: translateY(-50%);
    white-space: nowrap;
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 700;
    line-height: 1.2;
  }
  .cols {
    position: absolute;
    inset: 0;
    display: grid;
    /* The 2px surface gap between neighbours, at least. */
    column-gap: 2px;
  }
  .col {
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    height: 100%;
    text-decoration: none;
    color: var(--muted);
  }
  .bar {
    position: relative;
    width: min(70%, 24px);
    min-height: 2px;
    border-radius: 4px 4px 0 0;
    background: color-mix(in oklch, var(--fill) 40%, var(--surface));
  }
  @media (prefers-color-scheme: dark) {
    .bar {
      background: color-mix(in oklch, var(--fill) 60%, var(--surface));
    }
  }
  .current .bar {
    background: var(--fill);
  }
  .cap {
    position: absolute;
    bottom: 100%;
    left: 50%;
    transform: translateX(-50%);
    padding-bottom: 0.125rem;
    color: var(--ink);
    font-size: 0.875rem;
    font-weight: 700;
    line-height: 1;
  }
  .x {
    position: absolute;
    top: calc(100% + 0.375rem);
    left: 50%;
    transform: translateX(-50%);
    font-size: 0.75rem;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .current .x {
    color: var(--ink);
    font-weight: 700;
  }
  .tip {
    position: absolute;
    bottom: calc(100% + 0.25rem);
    left: 50%;
    transform: translateX(-50%);
    z-index: 2;
    display: none;
    padding: 0.25rem 0.5rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--muted);
    font-size: 0.8125rem;
    white-space: nowrap;
    box-shadow: 0 2px 8px oklch(0% 0 0 / 0.12);
  }
  .tip strong {
    color: var(--ink);
  }
  .start .tip {
    left: 0;
    transform: none;
  }
  .end .tip {
    left: auto;
    right: 0;
    transform: none;
  }
  .col:hover .tip,
  .col:focus-visible .tip {
    display: block;
  }
  .col:hover .bar,
  .col:focus-visible .bar {
    background: var(--accent-hover);
  }
  details {
    margin-top: 0.25rem;
  }
  table {
    margin-top: 0.5rem;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 0.25rem 1rem 0.25rem 0;
    text-align: left;
    font-weight: 400;
  }
  thead th {
    font-weight: 700;
  }
</style>
