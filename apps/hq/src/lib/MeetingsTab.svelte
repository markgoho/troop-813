<script lang="ts">
  // Meetings tab (spec stories 75, 80): every Meeting that has a doc, newest
  // first, with how many Scouts were present. Tonight's is marked Live and
  // opens Tonight. Holidays have no Meeting, so they simply don't appear.
  // Above the list: present per Meeting over the last few, and the Scouts
  // worth noticing as of the latest Meeting (a run of missed Meetings, back
  // after one, a first Meeting).
  import { resolve } from "$app/paths";
  import CaretRight from "phosphor-svelte/lib/CaretRight";
  import AttendanceChart from "./AttendanceChart.svelte";
  import InsightList from "./InsightList.svelte";
  import { shortDay } from "./dates";
  import type { Live } from "./live";
  import {
    attendanceSeries,
    meetingInsights,
    priorAverage,
  } from "./meeting-insights";

  let { live, today }: { live: Live; today: string } = $props();

  // svelte-ignore state_referenced_locally
  const meetings = live.meetings();
  // svelte-ignore state_referenced_locally
  const scouts = live.scouts();

  const rows = $derived(
    $meetings.state === "ready"
      ? $meetings.docs
          .map((m) => ({ id: m.id, present: Object.keys(m.checkedIn).length }))
          .sort((a, b) => b.id.localeCompare(a.id))
      : [],
  );

  const docs = $derived($meetings.state === "ready" ? $meetings.docs : []);
  const latest = $derived(rows[0]?.id ?? "");
  const series = $derived(attendanceSeries(docs, latest));
  const average = $derived(priorAverage(series));
  const insights = $derived(
    $scouts.state === "ready" && latest
      ? meetingInsights(latest, docs, $scouts.docs, latest === today)
      : [],
  );
</script>

<svelte:head><title>Meetings · Troop 813 HQ</title></svelte:head>

<main>
  <h1>Meetings</h1>
  <p>
    <a class="button" href={resolve("/(leader)/meetings/new")}
      >Add a past Meeting</a
    >
  </p>

  {#if $meetings.state === "error"}
    <p role="alert">Couldn't load the Meetings. Reload to try again.</p>
  {:else if $meetings.state === "loading"}
    <p role="status">Loading…</p>
  {:else if rows.length === 0}
    <p>No Meetings yet.</p>
  {:else}
    {#if series.length > 1}
      <h2>Attendance</h2>
      <AttendanceChart points={series} currentId={latest} {average} {today} />
    {/if}

    {#if insights.length > 0}
      <h2>Worth noticing</h2>
      <p class="note">As of {shortDay(latest)}</p>
      <InsightList {insights} />
    {/if}

    {#if series.length > 1 || insights.length > 0}
      <h2>All Meetings</h2>
    {/if}
    <ul aria-label="Meetings">
      {#each rows as m (m.id)}
        <li class="whole">
          {#if m.id === today}
            <a href={resolve("/(leader)")}
              >{shortDay(m.id)}<CaretRight
                weight="thin"
                aria-hidden="true"
              /></a
            >
            <strong class="live pill">Live</strong>
          {:else}
            <a href={resolve("/(leader)/meetings/[id]", { id: m.id })}
              >{shortDay(m.id)}<CaretRight
                weight="thin"
                aria-hidden="true"
              /></a
            >
          {/if}
          <span class="present">{m.present} present</span>
        </li>
      {/each}
    </ul>
  {/if}
</main>
