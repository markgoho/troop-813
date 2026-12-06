// Test helper: an Api whose every method fails loudly unless the test overrides it.
// Add each new Api method here once, instead of in every test's fake.
import type { Api } from "../api";

function unexpected(name: string) {
  return () => Promise.reject(new Error(`fakeApi: unexpected call to ${name}`));
}

export function fakeApi(overrides: Partial<Api> = {}): Api {
  return {
    health: unexpected("health"),
    me: unexpected("me"),
    users: unexpected("users"),
    setRole: unexpected("setRole"),
    dismissUser: unexpected("dismissUser"),
    setUserScouts: unexpected("setUserScouts"),
    createEvent: unexpected("createEvent"),
    updateEvent: unexpected("updateEvent"),
    setEventCancelled: unexpected("setEventCancelled"),
    deleteEvent: unexpected("deleteEvent"),
    setRsvp: unexpected("setRsvp"),
    addScout: unexpected("addScout"),
    scoutHistory: unexpected("scoutHistory"),
    scoutAttendance: unexpected("scoutAttendance"),
    editScout: unexpected("editScout"),
    deactivateScout: unexpected("deactivateScout"),
    reactivateScout: unexpected("reactivateScout"),
    deleteScout: unexpected("deleteScout"),
    anonymizeScout: unexpected("anonymizeScout"),
    startMeeting: unexpected("startMeeting"),
    kioskCheckIn: unexpected("kioskCheckIn"),
    leaderCheckIn: unexpected("leaderCheckIn"),
    undoCheckIn: unexpected("undoCheckIn"),
    createPastMeeting: unexpected("createPastMeeting"),
    deleteMeeting: unexpected("deleteMeeting"),
    leaders: unexpected("leaders"),
    parents: unexpected("parents"),
    parentSetRsvp: unexpected("parentSetRsvp"),
    kioskNotFound: unexpected("kioskNotFound"),
    kioskSetRsvp: unexpected("kioskSetRsvp"),
    rsvpRollbackPreview: unexpected("rsvpRollbackPreview"),
    wakeKiosk: unexpected("wakeKiosk"),
    ...overrides,
  };
}
