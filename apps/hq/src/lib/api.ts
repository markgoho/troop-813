// Typed client for the Go API. Components take an Api so tests can pass a fake.
// Body types come from contract.gen.ts (generated from Go, ADR 0002): never hand-write them.
import type {
  AddScoutRequest,
  AddScoutResponse,
  CheckInResponse,
  EditScoutRequest,
  ErrorBody,
  EventCreated,
  EventInput,
  Health,
  KioskCheckInRequest,
  LeaderCheckInRequest,
  LeaderList,
  KioskNotFoundRequest,
  KioskSetRSVPRequest,
  Me,
  ParentList,
  ParentSetRSVPRequest,
  PastMeetingCreated,
  PastMeetingRequest,
  RSVPAnswer,
  RSVPStay,
  RSVPRollbackPreview,
  ScoutAttendance,
  ScoutHistory,
  SetRole,
  SetRSVP,
  SetUserScouts,
  StartMeetingResponse,
  UserList,
} from "./contract.gen";

export interface Api {
  health(): Promise<Health>;
  /** Who the caller is. The first call after a first sign-in creates their users doc. */
  me(): Promise<Me>;
  /** Admin only: everyone who has signed in, newest first. */
  users(): Promise<UserList>;
  /** Admin only: Parent↔Leader. Applies on that person's next request. */
  setRole(uid: string, role: "parent" | "leader"): Promise<void>;
  /** Admin only: hide a Waiting request. 409 not_waiting for anyone not Waiting. */
  dismissUser(uid: string): Promise<void>;
  /**
   * Admin only: replace the Scouts a role parent user is linked to; [] makes
   * them Waiting again. ApiError 409 not_parent for a Leader or Admin.
   */
  setUserScouts(uid: string, scoutIds: string[]): Promise<void>;
  /** Adds an Event (not cancelled); resolves to its id. */
  createEvent(input: EventInput): Promise<EventCreated>;
  /** Replaces an Event's name, dates and location; keeps cancelled. */
  updateEvent(id: string, input: EventInput): Promise<void>;
  setEventCancelled(id: string, cancelled: boolean): Promise<void>;
  /** Refused with 409 in_use while the Event has any RSVP doc. */
  deleteEvent(id: string): Promise<void>;
  /** A Leader sets, changes or (null) clears a Scout's RSVP; stay only with going, on an Event that asks. */
  setRsvp(
    eventId: string,
    scoutId: string,
    answer: RSVPAnswer | null,
    stay?: RSVPStay,
  ): Promise<void>;
  /** Leader only: adds an active Scout. ApiError 409 duplicate_scout for an active exact match. */
  addScout(scout: AddScoutRequest): Promise<AddScoutResponse>;
  /** Leader only: the Scout's present/absent Meetings since their start, newest first. ApiError 404 not_found. */
  scoutHistory(id: string): Promise<ScoutHistory>;
  /** Leader only: every Scout's X of Y Meetings present, by Scout id. */
  scoutAttendance(): Promise<ScoutAttendance>;
  /** Leader only: renames a Scout. ApiError 409 duplicate_scout when another Scout has the name. */
  editScout(id: string, name: EditScoutRequest): Promise<void>;
  /** Leader only: drops a Scout off the Kiosk, keeping their history. */
  deactivateScout(id: string): Promise<void>;
  /** Leader only: ApiError 409 duplicate_scout while an active Scout has the same name. */
  reactivateScout(id: string): Promise<void>;
  /** Leader only: ApiError 409 in_use while the Scout has Attendance or RSVPs. */
  deleteScout(id: string): Promise<void>;
  /** Leader only: renames to "Former Scout N", deactivates, and unlinks every Parent. */
  anonymizeScout(id: string): Promise<void>;
  /**
   * Admin only: starts (or re-opens) today's Meeting and issues a new Kiosk
   * session. ApiError 409 too_late from 22:00 New York time.
   */
  startMeeting(): Promise<StartMeetingResponse>;
  /**
   * Kiosk only: checks a Scout in to the session's Meeting. Repeat check-ins
   * return the existing attendanceId. ApiError 401 session_asleep / session_expired.
   */
  kioskCheckIn(req: KioskCheckInRequest): Promise<CheckInResponse>;
  /** Leader only: checks a Scout in to a Meeting (method leader). A repeat returns the existing id. */
  leaderCheckIn(meetingId: string, scoutId: string): Promise<CheckInResponse>;
  /** Leader only: soft-deletes a check-in; the Scout can check in again. Idempotent. */
  undoCheckIn(meetingId: string, attendanceId: string): Promise<void>;
  /**
   * Leader only: backfills a Meeting for a past date (YYYY-MM-DD). ApiError
   * 400 bad_request (not a past day), 409 meeting_exists.
   */
  createPastMeeting(date: string): Promise<PastMeetingCreated>;
  /** Leader only: deletes a Meeting nobody is present at. ApiError 409 in_use while a Scout is present, 404 not_found. */
  deleteMeeting(meetingId: string): Promise<void>;
  /** Leader only: every Leader and the Admin by uid and name (no emails). */
  leaders(): Promise<LeaderList>;
  /** Leader only: every role parent user by uid and name (email when nameless), for RSVP History. */
  parents(): Promise<ParentList>;
  /**
   * Parent only: Going / Not going (and Stay) for one of their linked Scouts.
   * ApiError 403 forbidden (not their Scout), 400 bad_request (Event closed).
   */
  parentSetRsvp(req: ParentSetRSVPRequest): Promise<void>;
  /**
   * Kiosk only: the Kiosk couldn't find this Scout. Never named again this
   * Meeting, still able to check in. ApiError 401 session_asleep / session_expired.
   */
  kioskNotFound(req: KioskNotFoundRequest): Promise<void>;
  /**
   * Kiosk only: the Scout's Going / Not going for an Event, right after they
   * checked in on this Kiosk. ApiError 403 forbidden (not checked in here),
   * 400 bad_request (Event cancelled or begun), 401 session_asleep / session_expired.
   */
  kioskSetRsvp(req: KioskSetRSVPRequest): Promise<void>;
  /** Leader only: the RSVP answers Undo of this check-in would roll back (for the confirm). */
  rsvpRollbackPreview(
    meetingId: string,
    attendanceId: string,
  ): Promise<RSVPRollbackPreview>;
  /**
   * Leader only: restarts the live Kiosk's 30 idle minutes, so an asleep tablet
   * resumes by itself. ApiError 404 with no live session, 409 session_expired
   * from 22:00.
   */
  wakeKiosk(): Promise<void>;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ErrorBody | null,
  ) {
    super(`API ${status}${body ? `: ${body.code}` : ""}`);
  }
}

/** Returns the current ID token, or null when signed out (then requests go without one). */
export type TokenSource = () => Promise<string | null>;

async function send(
  fetchFn: typeof fetch,
  token: TokenSource,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const t = await token();
  if (t) headers.Authorization = `Bearer ${t}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetchFn(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as ErrorBody | null;
    throw new ApiError(res.status, err);
  }
  return res;
}

async function getJSON<T>(
  fetchFn: typeof fetch,
  token: TokenSource,
  path: string,
): Promise<T> {
  const res = await send(fetchFn, token, "GET", path);
  return (await res.json()) as T;
}

/** The real client: same-origin `/api` (Vite proxies it in dev, Hosting rewrites it in prod). */
export function httpApi(
  fetchFn: typeof fetch = fetch,
  token: TokenSource = async () => null,
): Api {
  return {
    health: () => getJSON<Health>(fetchFn, token, "/api/health"),
    me: () => getJSON<Me>(fetchFn, token, "/api/me"),
    users: () => getJSON<UserList>(fetchFn, token, "/api/users"),
    setRole: async (uid, role) => {
      const body: SetRole = { role };
      await send(
        fetchFn,
        token,
        "PUT",
        `/api/users/${encodeURIComponent(uid)}/role`,
        body,
      );
    },
    dismissUser: async (uid) => {
      await send(
        fetchFn,
        token,
        "POST",
        `/api/users/${encodeURIComponent(uid)}/dismiss`,
      );
    },
    setUserScouts: async (uid, scoutIds) => {
      const body: SetUserScouts = { scoutIds };
      await send(
        fetchFn,
        token,
        "PUT",
        `/api/users/${encodeURIComponent(uid)}/scouts`,
        body,
      );
    },
    parents: () => getJSON<ParentList>(fetchFn, token, "/api/parents"),
    parentSetRsvp: async (req) => {
      await send(fetchFn, token, "PUT", "/api/parent/rsvps", req);
    },
    createEvent: async (input) => {
      const res = await send(fetchFn, token, "POST", "/api/events", input);
      return (await res.json()) as EventCreated;
    },
    updateEvent: async (id, input) => {
      await send(fetchFn, token, "PUT", eventPath(id), input);
    },
    setEventCancelled: async (id, cancelled) => {
      const action = cancelled ? "cancel" : "uncancel";
      await send(fetchFn, token, "POST", `${eventPath(id)}/${action}`);
    },
    deleteEvent: async (id) => {
      await send(fetchFn, token, "DELETE", eventPath(id));
    },
    setRsvp: async (eventId, scoutId, answer, stay) => {
      const body: SetRSVP = stay ? { answer, stay } : { answer };
      const path = `${eventPath(eventId)}/rsvps/${encodeURIComponent(scoutId)}`;
      await send(fetchFn, token, "PUT", path, body);
    },
    addScout: async (scout) => {
      const res = await send(fetchFn, token, "POST", "/api/scouts", scout);
      return (await res.json()) as AddScoutResponse;
    },
    scoutHistory: (id) =>
      getJSON<ScoutHistory>(
        fetchFn,
        token,
        `/api/scouts/${encodeURIComponent(id)}/history`,
      ),
    scoutAttendance: () =>
      getJSON<ScoutAttendance>(fetchFn, token, "/api/scouts/attendance"),
    editScout: async (id, name) => {
      await send(fetchFn, token, "PUT", scoutPath(id), name);
    },
    deactivateScout: async (id) => {
      await send(fetchFn, token, "POST", `${scoutPath(id)}/deactivate`);
    },
    reactivateScout: async (id) => {
      await send(fetchFn, token, "POST", `${scoutPath(id)}/reactivate`);
    },
    deleteScout: async (id) => {
      await send(fetchFn, token, "DELETE", scoutPath(id));
    },
    anonymizeScout: async (id) => {
      await send(fetchFn, token, "POST", `${scoutPath(id)}/anonymize`);
    },
    startMeeting: async () => {
      const res = await send(fetchFn, token, "POST", "/api/kiosk/start");
      return (await res.json()) as StartMeetingResponse;
    },
    kioskCheckIn: async (req) => {
      const res = await send(
        fetchFn,
        token,
        "POST",
        "/api/kiosk/check-in",
        req,
      );
      return (await res.json()) as CheckInResponse;
    },
    leaderCheckIn: async (meetingId, scoutId) => {
      const body: LeaderCheckInRequest = { scoutId };
      const res = await send(
        fetchFn,
        token,
        "POST",
        `${meetingPath(meetingId)}/check-ins`,
        body,
      );
      return (await res.json()) as CheckInResponse;
    },
    createPastMeeting: async (date) => {
      const body: PastMeetingRequest = { date };
      const res = await send(fetchFn, token, "POST", "/api/meetings", body);
      return (await res.json()) as PastMeetingCreated;
    },
    deleteMeeting: async (meetingId) => {
      await send(fetchFn, token, "DELETE", meetingPath(meetingId));
    },
    undoCheckIn: async (meetingId, attendanceId) => {
      await send(
        fetchFn,
        token,
        "POST",
        `${meetingPath(meetingId)}/attendance/${encodeURIComponent(attendanceId)}/undo`,
      );
    },
    leaders: () => getJSON<LeaderList>(fetchFn, token, "/api/leaders"),
    kioskNotFound: async (req) => {
      await send(fetchFn, token, "POST", "/api/kiosk/not-found", req);
    },
    kioskSetRsvp: async (req) => {
      await send(fetchFn, token, "PUT", "/api/kiosk/rsvps", req);
    },
    rsvpRollbackPreview: (meetingId, attendanceId) =>
      getJSON<RSVPRollbackPreview>(
        fetchFn,
        token,
        `${meetingPath(meetingId)}/attendance/${encodeURIComponent(attendanceId)}/rsvp-rollback`,
      ),
    wakeKiosk: async () => {
      await send(fetchFn, token, "POST", "/api/kiosk/wake");
    },
  };
}

function meetingPath(id: string): string {
  return `/api/meetings/${encodeURIComponent(id)}`;
}

function scoutPath(id: string): string {
  return `/api/scouts/${encodeURIComponent(id)}`;
}

function eventPath(id: string): string {
  return `/api/events/${encodeURIComponent(id)}`;
}
