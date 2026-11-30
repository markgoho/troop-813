// kiosk-flow (spec #17 Modules): the Meeting Kiosk's decisions as pure
// functions of (Meeting doc, Roster, Events, RSVPs, now). Screens only render
// what these return; Go never recomputes them.
//
// So far: the name list, the RSVP questions
// (pendingEvents, upcomingEvents, isLastChance) and sleep (asleep, meetingOver).
import type { Event, RSVP, Scout } from "./contract.gen";
import { meetingEnds } from "./dates";
import type { WithId } from "./live";

/** One row of the Kiosk name list. */
export interface NameListEntry {
  id: string;
  label: string;
}

const key = (s: string) => s.trim().toLowerCase();

/**
 * The name list: active Scouts by first name, with the last initial added
 * only when two active Scouts share a first name (story 10). Sorted by label.
 */
export function nameList(scouts: WithId<Scout>[]): NameListEntry[] {
  const active = scouts.filter((s) => s.active);
  const count = new Map<string, number>();
  for (const s of active) {
    count.set(key(s.firstName), (count.get(key(s.firstName)) ?? 0) + 1);
  }
  return active
    .map((s) => {
      const first = s.firstName.trim();
      const shared = (count.get(key(s.firstName)) ?? 0) > 1;
      const initial = s.lastName.trim().charAt(0);
      return { id: s.id, label: shared ? `${first} ${initial}.` : first };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Events a Scout is still asked about (stories 24, 32, 33): not cancelled,
 * the Meeting is before the start date, and no saved answer (a cleared RSVP
 * has none). Soonest first.
 */
export function pendingEvents(
  events: WithId<Event>[],
  rsvps: WithId<RSVP>[],
  meetingDate: string,
): WithId<Event>[] {
  const answered = new Set(
    rsvps.filter((r) => r.answer !== null).map((r) => r.eventId),
  );
  return upcomingEvents(events, meetingDate).filter((e) => !answered.has(e.id));
}

/** Events the Kiosk summary lists: not cancelled and not begun, soonest first. */
export function upcomingEvents(
  events: WithId<Event>[],
  meetingDate: string,
): WithId<Event>[] {
  return events
    .filter((e) => !e.cancelled && meetingDate < e.startDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

const DAY_MS = 86_400_000;

/**
 * The last Meeting before an Event (story 28): it starts within 7 days of
 * the Meeting date. Dates are YYYY-MM-DD with no time zone.
 */
export function isLastChance(startDate: string, meetingDate: string): boolean {
  const days =
    (Date.parse(`${startDate}T00:00:00Z`) -
      Date.parse(`${meetingDate}T00:00:00Z`)) /
    DAY_MS;
  return days <= 7;
}

/** How long a Kiosk session stays awake without a Kiosk write or a Wake (ADR 0003; Go's auth.KioskIdle). */
export const KIOSK_IDLE_MS = 30 * 60 * 1000;

/** The slice of kioskSessions/{id} the sleep decision reads. */
export interface SleepState {
  meetingId: string;
  lastActivityAt: Date;
}

/** True from 22:00 New York on the Meeting's date: no Wake can revive the Kiosk. */
export function meetingOver(meetingId: string, now: Date): boolean {
  return now.getTime() >= meetingEnds(meetingId).getTime();
}

/**
 * Whether the Kiosk is asleep (stories 37, 38): 30 minutes since its last
 * write or Wake, or past 22:00 on the Meeting date. The tablet runs this on
 * its own timer; Go enforces the same rule on every call.
 */
export function asleep(session: SleepState, now: Date): boolean {
  return (
    now.getTime() >= session.lastActivityAt.getTime() + KIOSK_IDLE_MS ||
    meetingOver(session.meetingId, now)
  );
}
