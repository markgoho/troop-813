import { describe, expect, test } from "vitest";
import {
  attendanceSeries,
  insightText,
  meetingInsights,
  priorAverage,
} from "./meeting-insights";
import { meeting, scout } from "./testing/fakeLive";

// Mondays, oldest first. fakeLive's scouts joined the Roster on 2026-11-01.
const DATES = [
  "2026-10-05",
  "2026-10-12",
  "2026-10-19",
  "2026-10-26",
  "2026-11-02",
  "2026-11-09",
  "2026-11-16",
];

/** Meeting docs from date → present Scout IDs. */
function meetings(present: Record<string, string[]>) {
  return Object.entries(present).map(([id, ids]) => {
    const m = meeting(id, {
      checkedIn: Object.fromEntries(ids.map((s) => [s, `a-${s}-${id}`])),
    });
    if (m.state !== "ready" || !m.doc) throw new Error("unreachable");
    return m.doc;
  });
}

const avery = scout("s1", "Avery", "Quill");
const rowan = scout("s2", "Rowan", "Fenwick");
const juniper = scout("s3", "Juniper", "Marsh", false);

describe("attendanceSeries", () => {
  test("is the last Meetings up to this one, oldest first, with present counts", () => {
    const all = meetings({
      [DATES[2]!]: ["s1"],
      [DATES[0]!]: ["s1", "s2"],
      [DATES[1]!]: [],
      [DATES[3]!]: ["s2"],
    });
    expect(attendanceSeries(all, DATES[2]!, 2)).toEqual([
      { id: DATES[1], present: 0 },
      { id: DATES[2], present: 1 },
    ]);
  });

  test("priorAverage leaves this Meeting out", () => {
    expect(
      priorAverage([
        { id: "a", present: 4 },
        { id: "b", present: 6 },
        { id: "c", present: 20 },
      ]),
    ).toBe(5);
    expect(priorAverage([{ id: "a", present: 4 }])).toBeNull();
  });
});

describe("meetingInsights", () => {
  test("calls out a Scout who has missed the past 3 Meetings", () => {
    const all = meetings({
      [DATES[0]!]: ["s1", "s2"],
      [DATES[1]!]: ["s2"],
      [DATES[2]!]: ["s2"],
      [DATES[3]!]: ["s2"],
    });
    const got = meetingInsights(DATES[3]!, all, [avery, rowan]);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ kind: "missed", count: 3 });
    expect(got[0]?.scout.id).toBe("s1");
    expect(insightText(got[0]!)).toBe("has missed the past 3 Meetings");
    expect(got[0]?.recent.map((m) => m.present)).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  test("two misses is not a run", () => {
    const all = meetings({
      [DATES[0]!]: ["s1"],
      [DATES[1]!]: [],
      [DATES[2]!]: [],
    });
    expect(meetingInsights(DATES[2]!, all, [avery])).toEqual([]);
  });

  test("Meetings before a Scout joined don't count as missed", () => {
    // Rowan joined 11/1: 10/5–10/26 were before.
    const all = meetings({
      [DATES[0]!]: [],
      [DATES[1]!]: [],
      [DATES[2]!]: [],
      [DATES[3]!]: [],
      [DATES[4]!]: [],
    });
    const got = meetingInsights(DATES[4]!, all, [rowan]);
    expect(got).toEqual([]);
  });

  test("an earlier Attendance moves the start back, so backfilled Meetings count", () => {
    const all = meetings({
      [DATES[0]!]: ["s2"],
      [DATES[1]!]: [],
      [DATES[2]!]: [],
      [DATES[3]!]: [],
    });
    expect(meetingInsights(DATES[3]!, all, [rowan])[0]).toMatchObject({
      kind: "missed",
      count: 3,
    });
  });

  test("a Scout back after a run, and a first Meeting", () => {
    const all = meetings({
      [DATES[0]!]: ["s1"],
      [DATES[1]!]: [],
      [DATES[2]!]: [],
      [DATES[3]!]: [],
      [DATES[4]!]: [],
      [DATES[5]!]: ["s1", "s2"],
    });
    const got = meetingInsights(DATES[5]!, all, [avery, rowan]);
    expect(got.map((i) => [i.kind, i.scout.id, i.count])).toEqual([
      ["back", "s1", 4],
      ["first", "s2", 0],
    ]);
    expect(got.map(insightText)).toEqual([
      "is back after missing 4 Meetings",
      "came to their first Meeting",
    ]);
  });

  test("inactive Scouts are skipped unless present", () => {
    const all = meetings({
      [DATES[0]!]: [],
      [DATES[1]!]: [],
      [DATES[2]!]: [],
      [DATES[3]!]: ["s3"],
    });
    expect(meetingInsights(DATES[2]!, all, [juniper])).toEqual([]);
    expect(meetingInsights(DATES[3]!, all, [juniper])[0]?.kind).toBe("first");
  });

  test("while live, tonight isn't missed yet", () => {
    const all = meetings({
      [DATES[2]!]: ["s1"],
      [DATES[3]!]: [],
      [DATES[4]!]: [],
      [DATES[5]!]: [],
    });
    expect(meetingInsights(DATES[5]!, all, [avery])[0]?.count).toBe(3);
    expect(meetingInsights(DATES[5]!, all, [avery], true)).toEqual([]);
    const later = meetings({
      [DATES[2]!]: ["s1"],
      [DATES[3]!]: [],
      [DATES[4]!]: [],
      [DATES[5]!]: [],
      [DATES[6]!]: [],
    });
    const live = meetingInsights(DATES[6]!, later, [avery], true);
    expect(live[0]).toMatchObject({ kind: "missed", count: 3 });
    expect(live[0]?.recent.at(-1)?.id).toBe(DATES[5]);
  });

  test("missed runs first, longest first", () => {
    const all = meetings({
      [DATES[0]!]: ["s1"],
      [DATES[1]!]: ["s2"],
      [DATES[2]!]: [],
      [DATES[3]!]: [],
      [DATES[4]!]: [],
    });
    expect(
      meetingInsights(DATES[4]!, all, [rowan, avery]).map((i) => [
        i.scout.id,
        i.count,
      ]),
    ).toEqual([
      ["s1", 4],
      ["s2", 3],
    ]);
  });
});
