// Firestore security rules against the emulator. Run via `bun run test` from the
// repo root, which boots the emulators and exports FIRESTORE_EMULATOR_HOST.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  Timestamp,
  where,
} from "firebase/firestore";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const rules = readFileSync(
  new URL("../../../firestore.rules", import.meta.url),
  "utf8",
);

let env: RulesTestEnvironment;

/** Asserts the rules reject op with permission-denied. */
async function expectDenied(op: Promise<unknown>) {
  await expect(assertFails(op)).resolves.toMatchObject({
    code: "permission-denied",
  });
}

/** Asserts the rules allow op. */
async function expectAllowed(op: Promise<unknown>) {
  await expect(assertSucceeds(op)).resolves.toBeDefined();
}

beforeAll(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) {
    throw new Error(
      "FIRESTORE_EMULATOR_HOST is unset: run rules tests with `bun run test` from the repo root",
    );
  }
  const base = process.env.GCLOUD_PROJECT ?? "demo-troop-813";
  env = await initializeTestEnvironment({
    // A project per test file keeps rules and docs isolated from other suites.
    projectId: `${base}-rules-${randomUUID().slice(0, 8)}`,
    firestore: { rules },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, role] of [
      ["u-parent", "parent"],
      ["u-leader", "leader"],
      ["u-admin", "admin"],
    ]) {
      await setDoc(doc(db, `users/${uid}`), {
        email: `${uid}@example.com`,
        displayName: uid,
        role,
      });
    }
    await setDoc(doc(db, "scouts/s1"), { firstName: "Avery", lastName: "Q" });
    await setDoc(doc(db, "scouts/s2"), { firstName: "Rowan", lastName: "Q" });
    // u-pat is a Parent of s1 (ADR 0007); u-parent above is Waiting.
    await setDoc(doc(db, "users/u-pat"), {
      email: "pat@example.com",
      displayName: "",
      role: "parent",
      scoutIds: ["s1"],
    });
    // s1 is checked in tonight; s2 is not.
    await setDoc(doc(db, "meetings/2026-11-09"), {
      startedBy: "u-admin",
      checkedIn: { s1: "a1" },
    });
    await setDoc(doc(db, "events/e1"), { name: "Fall Campout" });
    await setDoc(doc(db, "rsvps/e1_s1"), { eventId: "e1", scoutId: "s1" });
    await setDoc(doc(db, "rsvps/e1_s2"), { eventId: "e1", scoutId: "s2" });
    await setDoc(doc(db, "meetings/2026-11-02"), { startedBy: "u-admin" });
    await setDoc(doc(db, "meetings/2026-11-09/attendance/a1"), {
      scoutId: "s1",
    });
    await setDoc(doc(db, "kioskSessions/session-1"), {
      meetingId: "2026-11-09",
      replaced: false,
    });
    await setDoc(doc(db, "kioskSessions/session-old"), {
      meetingId: "2026-11-09",
      replaced: true,
    });
  });
});

/** A Kiosk identity: the claims Go puts in the custom token at Start. */
function kiosk(sessionId = "session-1", meetingId = "2026-11-09") {
  return env
    .authenticatedContext(`kiosk-${sessionId}`, {
      role: "kiosk",
      kioskSessionId: sessionId,
      meetingId,
    })
    .firestore();
}

describe("the Kiosk reads its Meeting and the Roster", () => {
  test("it can get its own Meeting doc and list scouts (onSnapshot)", async () => {
    const db = kiosk();
    await expectAllowed(getDoc(doc(db, "meetings/2026-11-09")));
    await expectAllowed(getDoc(doc(db, "scouts/s1")));
    await expectAllowed(getDocs(collection(db, "scouts")));
  });

  test("it can't read another Meeting, or list Meetings", async () => {
    const db = kiosk();
    await expectDenied(getDoc(doc(db, "meetings/2026-11-02")));
    await expectDenied(getDocs(collection(db, "meetings")));
  });

  test("it reads nothing else", async () => {
    const db = kiosk();
    await expectDenied(getDoc(doc(db, "meetings/2026-11-09/attendance/a1")));
    await expectDenied(
      getDocs(collection(db, "meetings/2026-11-09/attendance")),
    );
    await expectDenied(getDoc(doc(db, "users/u-admin")));
  });

  test("it can get its own session (to sleep and wake), no other, no list", async () => {
    const db = kiosk();
    await expectAllowed(getDoc(doc(db, "kioskSessions/session-1")));
    await expectDenied(getDoc(doc(db, "kioskSessions/session-old")));
    await expectDenied(getDocs(collection(db, "kioskSessions")));
  });

  test("a replaced or unknown session reads nothing", async () => {
    for (const db of [kiosk("session-old"), kiosk("no-such-session")]) {
      await expectDenied(getDoc(doc(db, "meetings/2026-11-09")));
      await expectDenied(getDocs(collection(db, "scouts")));
    }
  });

  test("claims for another Meeting than the session's read nothing", async () => {
    const db = kiosk("session-1", "2026-11-02");
    await expectDenied(getDoc(doc(db, "meetings/2026-11-02")));
    await expectDenied(getDoc(doc(db, "meetings/2026-11-09")));
  });

  test("a Google user with a kiosk-looking uid but no claims reads nothing", async () => {
    const db = env.authenticatedContext("kiosk-session-1").firestore();
    await expectDenied(getDoc(doc(db, "meetings/2026-11-09")));
    await expectDenied(getDocs(collection(db, "scouts")));
  });
});

afterAll(async () => {
  await env?.cleanup();
});

describe("users docs", () => {
  test("a user can read their own users doc", async () => {
    const db = env.authenticatedContext("u-parent").firestore();
    await expectAllowed(getDoc(doc(db, "users/u-parent")));
  });

  test("a user can't read another user's doc", async () => {
    const db = env.authenticatedContext("u-leader").firestore();
    await expectDenied(getDoc(doc(db, "users/u-parent")));
  });

  test("anonymous users can't read users docs", async () => {
    const db = env.unauthenticatedContext().firestore();
    await expectDenied(getDoc(doc(db, "users/u-parent")));
  });
});

describe("the Kiosk reads Events and its checked-in Scouts' RSVPs", () => {
  test("it can get and list Events", async () => {
    const db = kiosk();
    await expectAllowed(getDoc(doc(db, "events/e1")));
    await expectAllowed(getDocs(collection(db, "events")));
  });

  test("it can read a checked-in Scout's RSVPs, by query or get", async () => {
    const db = kiosk();
    await expectAllowed(
      getDocs(query(collection(db, "rsvps"), where("scoutId", "==", "s1"))),
    );
    await expectAllowed(getDoc(doc(db, "rsvps/e1_s1")));
  });

  test("it can't read a Scout who isn't checked in, or list every RSVP", async () => {
    const db = kiosk();
    await expectDenied(getDoc(doc(db, "rsvps/e1_s2")));
    await expectDenied(
      getDocs(query(collection(db, "rsvps"), where("scoutId", "==", "s2"))),
    );
    await expectDenied(getDocs(collection(db, "rsvps")));
  });

  test("a replaced session reads no Events or RSVPs", async () => {
    const db = kiosk("session-old");
    await expectDenied(getDoc(doc(db, "events/e1")));
    await expectDenied(getDoc(doc(db, "rsvps/e1_s1")));
  });
});

describe("Leaders read the Roster", () => {
  for (const uid of ["u-leader", "u-admin"]) {
    test(`${uid} can get a Scout and list scouts (onSnapshot)`, async () => {
      const db = env.authenticatedContext(uid).firestore();
      await expectAllowed(getDoc(doc(db, "scouts/s1")));
      await expectAllowed(getDocs(collection(db, "scouts")));
    });
  }
});

describe("Leaders read Events and RSVPs", () => {
  for (const uid of ["u-leader", "u-admin"]) {
    test(`${uid} can get and list events and rsvps`, async () => {
      const db = env.authenticatedContext(uid).firestore();
      await expectAllowed(getDoc(doc(db, "events/e1")));
      await expectAllowed(getDocs(collection(db, "events")));
      await expectAllowed(getDoc(doc(db, "rsvps/e1_s1")));
      await expectAllowed(getDocs(collection(db, "rsvps")));
      await expectAllowed(
        getDocs(query(collection(db, "rsvps"), where("eventId", "==", "e1"))),
      );
    });
  }
});

describe("Leaders read Meetings and their attendance", () => {
  for (const uid of ["u-leader", "u-admin"]) {
    test(`${uid} can get any Meeting and list its attendance`, async () => {
      const db = env.authenticatedContext(uid).firestore();
      await expectAllowed(getDoc(doc(db, "meetings/2026-11-09")));
      await expectAllowed(getDoc(doc(db, "meetings/2026-11-02")));
      await expectAllowed(getDoc(doc(db, "meetings/2026-11-09/attendance/a1")));
      await expectAllowed(
        getDocs(collection(db, "meetings/2026-11-09/attendance")),
      );
    });
    test(`${uid} can list all Meetings (the Meetings tab)`, async () => {
      const db = env.authenticatedContext(uid).firestore();
      await expectAllowed(getDocs(collection(db, "meetings")));
    });
  }
});

describe("Leaders read Kiosk sessions", () => {
  for (const uid of ["u-leader", "u-admin"]) {
    test(`${uid} can get and list kioskSessions`, async () => {
      const db = env.authenticatedContext(uid).firestore();
      await expectAllowed(getDoc(doc(db, "kioskSessions/session-1")));
      await expectAllowed(getDocs(collection(db, "kioskSessions")));
    });
  }
});

describe("Waiting and anonymous users read nothing else", () => {
  const identities = {
    anonymous: () => env.unauthenticatedContext(),
    waiting: () => env.authenticatedContext("u-parent"),
    // Signed in, but no users doc yet (Go creates it on the first API call).
    "first sign-in": () => env.authenticatedContext("u-new"),
  };
  for (const [name, context] of Object.entries(identities)) {
    test(`${name} can't read scouts, meetings, events or rsvps`, async () => {
      const db = context().firestore();
      await expectDenied(getDoc(doc(db, "scouts/s1")));
      await expectDenied(getDocs(collection(db, "scouts")));
      await expectDenied(getDoc(doc(db, "meetings/2026-11-09")));
      await expectDenied(getDoc(doc(db, "meetings/2026-11-09/attendance/a1")));
      await expectDenied(
        getDocs(collection(db, "meetings/2026-11-09/attendance")),
      );
      await expectDenied(getDoc(doc(db, "events/e1")));
      await expectDenied(getDocs(collection(db, "events")));
      await expectDenied(getDoc(doc(db, "rsvps/e1_s1")));
      await expectDenied(getDocs(collection(db, "rsvps")));
      await expectDenied(getDoc(doc(db, "kioskSessions/session-1")));
      await expectDenied(getDocs(collection(db, "kioskSessions")));
    });
  }
});

describe("writes are denied for every identity", () => {
  const identities = {
    anonymous: () => env.unauthenticatedContext(),
    parent: () => env.authenticatedContext("u-parent"),
    leader: () => env.authenticatedContext("u-leader"),
    kiosk: () =>
      env.authenticatedContext("kiosk-test", {
        role: "kiosk",
        kioskSessionId: "session-1",
        meetingId: "2026-11-09",
      }),
  };

  for (const [name, context] of Object.entries(identities)) {
    test(`${name} cannot write`, async () => {
      const db = context().firestore();
      await expectDenied(
        setDoc(doc(db, "meetings/2026-11-09"), { startedBy: "x" }),
      );
      await expectDenied(setDoc(doc(db, "scouts/s1"), { firstName: "Avery" }));
      await expectDenied(setDoc(doc(db, "events/e1"), { cancelled: true }));
      await expectDenied(setDoc(doc(db, "rsvps/e1_s1"), { answer: "going" }));
      await expectDenied(
        setDoc(doc(db, "kioskSessions/session-1"), { lastActivityAt: 1 }),
      );
      // Not even their own users doc: only Go sets roles.
      await expectDenied(
        setDoc(doc(db, "users/u-parent"), { role: "admin" }, { merge: true }),
      );
      await expectDenied(
        setDoc(doc(db, "users/u-leader"), { role: "admin" }, { merge: true }),
      );
    });
  }
});

/** An email-link sign-in's token (a verified password-provider token), signed in at authTime. */
function emailLink(uid: string, authTime = Math.floor(Date.now() / 1000)) {
  return env.authenticatedContext(uid, {
    email_verified: true,
    auth_time: authTime,
    firebase: { sign_in_provider: "password", identities: {} },
  });
}

describe("a Parent reads their own Scouts' RSVPs and every Event", () => {
  test("their Scout's doc and RSVPs, and Events", async () => {
    const db = emailLink("u-pat").firestore();
    await expectAllowed(getDoc(doc(db, "scouts/s1")));
    await expectAllowed(getDoc(doc(db, "rsvps/e1_s1")));
    await expectAllowed(
      getDocs(query(collection(db, "rsvps"), where("scoutId", "==", "s1"))),
    );
    await expectAllowed(getDoc(doc(db, "events/e1")));
    await expectAllowed(getDocs(collection(db, "events")));
  });

  test("not other Scouts, Meetings, Attendance or other users", async () => {
    const db = emailLink("u-pat").firestore();
    await expectDenied(getDoc(doc(db, "scouts/s2")));
    await expectDenied(getDocs(collection(db, "scouts")));
    await expectDenied(getDoc(doc(db, "rsvps/e1_s2")));
    await expectDenied(
      getDocs(query(collection(db, "rsvps"), where("scoutId", "==", "s2"))),
    );
    await expectDenied(getDocs(collection(db, "rsvps")));
    await expectDenied(getDoc(doc(db, "meetings/2026-11-09")));
    await expectDenied(getDoc(doc(db, "meetings/2026-11-09/attendance/a1")));
    await expectDenied(getDoc(doc(db, "kioskSessions/session-1")));
    await expectDenied(getDoc(doc(db, "users/u-leader")));
  });

  test("an unverified password sign-in reads nothing", async () => {
    const db = env
      .authenticatedContext("u-pat", {
        email_verified: false,
        auth_time: Math.floor(Date.now() / 1000),
        firebase: { sign_in_provider: "password", identities: {} },
      })
      .firestore();
    await expectDenied(getDoc(doc(db, "scouts/s1")));
    await expectDenied(getDocs(collection(db, "events")));
  });

  test("a Google sign-in (no email_verified claim needed) works too", async () => {
    const db = env
      .authenticatedContext("u-pat", {
        firebase: { sign_in_provider: "google.com", identities: {} },
      })
      .firestore();
    await expectAllowed(getDoc(doc(db, "scouts/s1")));
  });
});

describe("sign-outs and unlinking apply to the next read", () => {
  test("a token from before tokensValidAfter is refused; a newer one isn't", async () => {
    const validAfter = 1_800_000_000;
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "users/u-fresh"), {
        role: "parent",
        scoutIds: ["s1"],
        tokensValidAfter: Timestamp.fromMillis(validAfter * 1000),
      });
      await setDoc(doc(db, "users/u-promoted"), {
        role: "leader",
        tokensValidAfter: Timestamp.fromMillis(validAfter * 1000),
      });
    });
    for (const uid of ["u-fresh", "u-promoted"]) {
      await expectDenied(
        getDoc(doc(emailLink(uid, validAfter - 1).firestore(), "scouts/s1")),
      );
      await expectAllowed(
        getDoc(doc(emailLink(uid, validAfter).firestore(), "scouts/s1")),
      );
    }
  });

  test("unlinking a Parent's last Scout takes their reads away", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "users/u-gone"), {
        role: "parent",
        scoutIds: ["s1"],
      });
    });
    const db = emailLink("u-gone").firestore();
    await expectAllowed(getDoc(doc(db, "scouts/s1")));

    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "users/u-gone"), {
        role: "parent",
        scoutIds: [],
      });
    });
    await expectDenied(getDoc(doc(db, "scouts/s1")));
    await expectDenied(getDoc(doc(db, "rsvps/e1_s1")));
    await expectDenied(getDocs(collection(db, "events")));
  });
});

describe("a Leader is held to the same sign-in checks", () => {
  test("an unverified password sign-in reads nothing", async () => {
    const db = env
      .authenticatedContext("u-leader", {
        email_verified: false,
        firebase: { sign_in_provider: "password", identities: {} },
      })
      .firestore();
    await expectDenied(getDocs(collection(db, "scouts")));
  });
});
