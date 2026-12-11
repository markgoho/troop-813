// What the Meeting page derives from every Meeting doc: present counts over
// time, and the Scouts worth a Leader's notice at one Meeting (a run of
// missed Meetings, back after one, a first Meeting). Each Scout's Meetings
// start where Go's history starts them (roster.buildHistory): the earlier of
// the day they joined the Roster and their first Attendance.
import type { Meeting, Scout } from "./contract.gen";
import { localDate } from "./dates";
import type { WithId } from "./live";
import { byName } from "./scouts";

/** How many Meetings in a row make a run worth calling out. */
export const STREAK = 3;
/** How many Meetings the chart and each Scout's dots look back over. */
export const WINDOW = 12;
export const RECENT = 8;

export interface AttendancePoint {
  /** The Meeting ID, YYYY-MM-DD. */
  id: string;
  present: number;
}

/**
 * Present counts of the last `limit` Meetings up to and including `upTo`,
 * oldest first.
 */
export function attendanceSeries(
  meetings: WithId<Meeting>[],
  upTo: string,
  limit = WINDOW,
): AttendancePoint[] {
  return meetings
    .filter((m) => m.id <= upTo)
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(-limit)
    .map((m) => ({ id: m.id, present: Object.keys(m.checkedIn).length }));
}

/** The mean of the points before the last (this Meeting), or null with none. */
export function priorAverage(points: AttendancePoint[]): number | null {
  const prior = points.slice(0, -1);
  if (prior.length === 0) return null;
  return prior.reduce((n, p) => n + p.present, 0) / prior.length;
}

export type InsightKind = "missed" | "back" | "first";

export interface Insight {
  kind: InsightKind;
  scout: WithId<Scout>;
  /** missed: Meetings missed in a row; back: missed just before this one. */
  count: number;
  /** The Scout's last few counted Meetings, oldest first. */
  recent: { id: string; present: boolean }[];
}

/**
 * The Scouts worth noticing at Meeting `meetingId`. While it is `live`
 * (tonight's), a Scout not here yet hasn't missed it: their run counts the
 * Meetings before it.
 */
export function meetingInsights(
  meetingId: string,
  meetings: WithId<Meeting>[],
  scouts: WithId<Scout>[],
  live = false,
): Insight[] {
  const sorted = meetings
    .filter((m) => m.id <= meetingId)
    .sort((a, b) => a.id.localeCompare(b.id));
  const current = sorted.at(-1);
  if (!current || current.id !== meetingId) return [];
  const here = current.checkedIn;

  const out: Insight[] = [];
  for (const s of scouts) {
    const isHere = s.id in here;
    if (!s.active && !isHere) continue;
    const firstPresent = sorted.find((m) => s.id in m.checkedIn)?.id;
    const created = localDate(s.createdAt.toDate());
    const since =
      firstPresent && firstPresent < created ? firstPresent : created;
    let mine = sorted
      .filter((m) => m.id >= since)
      .map((m) => ({ id: m.id, present: s.id in m.checkedIn }));
    // Tonight isn't missed until it's over.
    if (live && !isHere) mine = mine.slice(0, -1);
    const recent = mine.slice(-RECENT);
    const before = isHere ? mine.slice(0, -1) : mine;
    let run = 0;
    for (let i = before.length - 1; i >= 0 && !before[i]?.present; i--) run++;

    if (isHere && firstPresent === meetingId)
      out.push({ kind: "first", scout: s, count: 0, recent });
    else if (isHere && run >= STREAK)
      out.push({ kind: "back", scout: s, count: run, recent });
    else if (!isHere && run >= STREAK)
      out.push({ kind: "missed", scout: s, count: run, recent });
  }
  const order: Record<InsightKind, number> = { missed: 0, back: 1, first: 2 };
  return out.sort(
    (a, b) =>
      order[a.kind] - order[b.kind] ||
      b.count - a.count ||
      byName(a.scout, b.scout),
  );
}

/** The sentence after a Scout's name. */
export function insightText(i: Insight): string {
  switch (i.kind) {
    case "missed":
      return `has missed the past ${i.count} Meetings`;
    case "back":
      return `is back after missing ${i.count} Meetings`;
    case "first":
      return "came to their first Meeting";
  }
}
