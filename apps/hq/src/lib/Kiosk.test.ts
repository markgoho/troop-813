import { render, screen, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { settle } from "./KioskSession.svelte";
import Kiosk, { retry } from "./Kiosk.svelte";
import { ApiError } from "./api";
import type { Me } from "./contract.gen";
import type { SignedInUser } from "./session";
import { fakeApi } from "./testing/fakeApi";
import {
  fakeLive,
  kioskSession,
  meeting,
  ready,
  scout,
} from "./testing/fakeLive";
import { fakeSession } from "./testing/fakeSession";

// Monday 2026-11-09, 19:05 in New York.
const now = () => new Date("2026-11-10T00:05:00Z");
const TODAY = "2026-11-09";

const google: SignedInUser = { uid: "u-admin" };
const kioskUser: SignedInUser = {
  uid: "kiosk-sess-1",
  kiosk: { sessionId: "sess-1", meetingId: TODAY },
};

const roster = [
  scout("s1", "Avery", "Quill"),
  scout("s2", "Avery", "Marsh"),
  scout("s3", "Rowan", "Fenwick"),
  scout("s4", "Ellis", "Thorne", false),
];

function setup(
  user: SignedInUser | null,
  apiOverrides: Parameters<typeof fakeApi>[0] = {},
  clock: () => Date = now,
) {
  const session = fakeSession(user, { "kiosk-token": kioskUser });
  const live = fakeLive();
  live.scoutsStore.set(ready(roster));
  // No Events to RSVP to: a check-in goes straight back to the name list (see KioskRsvp.test.ts).
  live.eventsStore.set(ready([]));
  live.rsvpsStore.set(ready([]));
  const api = fakeApi(apiOverrides);
  render(Kiosk, { session, api, live, now: clock });
  return { session, live, api };
}

const asAdmin = async (): Promise<Me> => ({
  uid: "u-admin",
  role: "admin",
  scoutIds: [],
});

// The tap guard is covered in KioskGuard.test.ts; these tests tap at once.
beforeEach(() => {
  settle.ms = 0;
});

describe("Kiosk unlock", () => {
  test("signed out: offers the Admin's Google sign-in", async () => {
    const { session } = setup(null);

    await userEvent.click(
      screen.getByRole("button", { name: "Sign in with Google" }),
    );

    expect(session.signIn).toHaveBeenCalledOnce();
  });

  test("the Admin starts today's Meeting, Scouts check in from the name list", async () => {
    const startMeeting = vi.fn(async () => ({
      meetingId: TODAY,
      kioskSessionId: "sess-1",
      token: "kiosk-token",
    }));
    const kioskCheckIn = vi.fn(async () => ({ attendanceId: "a1" }));
    const { session, live } = setup(google, {
      me: asAdmin,
      startMeeting,
      kioskCheckIn,
    });

    await userEvent.click(
      await screen.findByRole("button", { name: "Start today's Meeting" }),
    );

    expect(startMeeting).toHaveBeenCalledOnce();
    expect(session.signInWithToken).toHaveBeenCalledWith("kiosk-token");
    // The Admin's Google session is replaced by the Kiosk's.
    expect(session.current()).toEqual(kioskUser);

    live.meetingStore(TODAY).set(meeting(TODAY));
    await tick();
    expect(
      screen.getByRole("heading", { name: "Tap your name to check in" }),
    ).toBeInTheDocument();
    const names = within(screen.getByRole("list", { name: "Scouts" }));
    expect(names.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Avery M.",
      "Avery Q.",
      "Rowan",
    ]);

    await userEvent.click(names.getByRole("button", { name: "Avery Q." }));
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, I'm Avery Q." }),
    );

    expect(kioskCheckIn).toHaveBeenCalledWith({
      scoutId: "s1",
      method: "nameList",
    });
    // Back on the name list; the live Meeting doc greys the Scout out.
    live.meetingStore(TODAY).set(meeting(TODAY, { checkedIn: { s1: "a1" } }));
    await tick();
    const avery = screen.getByRole("button", { name: /Avery Q\./ });
    expect(avery).toHaveTextContent("✓");
    expect(screen.getByRole("button", { name: "Rowan" })).toBeEnabled();
  });

  test("No on the confirm goes back to the name list without checking in", async () => {
    const { live } = setup(kioskUser);
    live.meetingStore(TODAY).set(meeting(TODAY));
    await tick();

    await userEvent.click(screen.getByRole("button", { name: "Rowan" }));
    await userEvent.click(screen.getByRole("button", { name: "No" }));

    expect(screen.getByRole("list", { name: "Scouts" })).toBeInTheDocument();
  });

  test("focus moves to the confirm screen's heading after tapping a name", async () => {
    const { live } = setup(kioskUser);
    live.meetingStore(TODAY).set(meeting(TODAY));
    await tick();

    await userEvent.click(screen.getByRole("button", { name: "Rowan" }));

    await vi.waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveFocus(),
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Are you Rowan?",
    );
  });

  test("a check-in is announced in a polite status region", async () => {
    const { live } = setup(kioskUser, {
      kioskCheckIn: async () => ({ attendanceId: "a1" }),
    });
    live.meetingStore(TODAY).set(meeting(TODAY));
    await tick();

    await userEvent.click(screen.getByRole("button", { name: "Rowan" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, I'm Rowan" }),
    );

    expect(await screen.findByText("Rowan checked in")).toHaveAttribute(
      "role",
      "status",
    );
  });

  for (const role of ["leader", "parent"] as const) {
    test(`a ${role} can't unlock the Kiosk`, async () => {
      const { session } = setup(google, {
        me: async () => ({ uid: "u-1", role, scoutIds: [] }),
      });

      expect(
        await screen.findByText("Only the Admin can unlock the Kiosk."),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Start today's Meeting" }),
      ).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
      expect(session.signOut).toHaveBeenCalledOnce();
    });
  }

  test("Start after 22:00 says it's too late", async () => {
    const { session } = setup(google, {
      me: asAdmin,
      startMeeting: async () => {
        throw new ApiError(409, { code: "too_late" });
      },
    });

    await userEvent.click(
      await screen.findByRole("button", { name: "Start today's Meeting" }),
    );

    expect(
      await screen.findByText(
        "It's past 10 PM, too late to start today's Meeting.",
      ),
    ).toBeInTheDocument();
    expect(session.signInWithToken).not.toHaveBeenCalled();
  });
});

describe("Kiosk session", () => {
  test("a reload with a live Kiosk session resumes the name list from the Meeting doc", async () => {
    const { live } = setup(kioskUser);
    live.meetingStore(TODAY).set(meeting(TODAY, { checkedIn: { s3: "a9" } }));
    await tick();

    expect(screen.getByRole("button", { name: /Rowan/ })).toHaveTextContent(
      "✓",
    );
    expect(
      screen.queryByRole("button", { name: "Sign in with Google" }),
    ).toBeNull();
  });

  test("a Leader's undo shows live: the Scout is unchecked again", async () => {
    const { live } = setup(kioskUser);
    live.meetingStore(TODAY).set(meeting(TODAY, { checkedIn: { s3: "a9" } }));
    await tick();
    expect(screen.getByRole("button", { name: /Rowan/ })).toHaveTextContent(
      "✓",
    );

    // Go's undo removes the Scout from checkedIn.
    live.meetingStore(TODAY).set(meeting(TODAY, { checkedIn: {} }));
    await tick();

    expect(screen.getByRole("button", { name: "Rowan" })).toBeEnabled();
  });

  test("a Kiosk session from an earlier date is dropped, so the Admin can unlock again", async () => {
    const { session } = setup({
      uid: "kiosk-old",
      kiosk: { sessionId: "old", meetingId: "2026-11-02" },
    });
    await tick();

    expect(session.signOut).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("button", { name: "Sign in with Google" }),
    ).toBeInTheDocument();
  });

  test("a check-in on an expired session drops it, back to the unlock screen", async () => {
    const { session, live } = setup(kioskUser, {
      kioskCheckIn: async () => {
        throw new ApiError(401, { code: "session_expired" });
      },
    });
    live.meetingStore(TODAY).set(meeting(TODAY));
    await tick();

    await userEvent.click(screen.getByRole("button", { name: "Rowan" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, I'm Rowan" }),
    );

    expect(session.signOut).toHaveBeenCalledOnce();
    expect(
      await screen.findByRole("button", { name: "Sign in with Google" }),
    ).toBeInTheDocument();
  });

  test("a check-in on an asleep session shows the asleep screen", async () => {
    const { session, live } = setup(kioskUser, {
      kioskCheckIn: async () => {
        throw new ApiError(401, { code: "session_asleep" });
      },
    });
    live.meetingStore(TODAY).set(meeting(TODAY));
    await tick();

    await userEvent.click(screen.getByRole("button", { name: "Rowan" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, I'm Rowan" }),
    );

    expect(
      await screen.findByText("Kiosk asleep, ask a Leader"),
    ).toBeInTheDocument();
    expect(session.signOut).not.toHaveBeenCalled();
  });

  test("a failed check-in stays on the confirm and says so", async () => {
    const { live } = setup(kioskUser, {
      kioskCheckIn: async () => {
        throw new ApiError(500, { code: "internal" });
      },
    });
    live.meetingStore(TODAY).set(meeting(TODAY));
    await tick();

    await userEvent.click(screen.getByRole("button", { name: "Rowan" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, I'm Rowan" }),
    );

    expect(
      await screen.findByText("Couldn't check you in. Try again."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Yes, I'm Rowan" }),
    ).toBeEnabled();
  });
});

describe("Kiosk sleep", () => {
  const MIN = 60_000;
  const ASLEEP = "Kiosk asleep, ask a Leader";
  // The session's last activity: 19:05 EST on TODAY (the `now` above).
  const LAST = "2026-11-10T00:05:00Z";

  afterEach(() => {
    vi.useRealTimers();
  });

  /** A Kiosk on a clock the test moves; the timer ticks in fake time. */
  function sleepSetup(lastActivityAt = LAST) {
    vi.useFakeTimers();
    let at = now();
    const ctx = setup(kioskUser, {}, () => at);
    ctx.live.meetingStore(TODAY).set(meeting(TODAY));
    ctx.live
      .kioskSessionStore("sess-1")
      .set(kioskSession("sess-1", TODAY, lastActivityAt));
    return {
      ...ctx,
      /** Moves the clock forward and lets the Kiosk's timer notice. */
      async advance(ms: number) {
        at = new Date(at.getTime() + ms);
        await vi.advanceTimersByTimeAsync(ms);
      },
    };
  }

  test("awake at 29 minutes idle, asleep at 30, with no tap", async () => {
    const { advance } = sleepSetup();
    await tick();

    await advance(29 * MIN);
    expect(screen.queryByText(ASLEEP)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rowan" })).toBeInTheDocument();

    await advance(MIN);
    expect(screen.getByText(ASLEEP)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Rowan" }),
    ).not.toBeInTheDocument();
  });

  test("a Wake (the session's lastActivityAt moves) brings the name list back by itself", async () => {
    const { advance, live } = sleepSetup();
    await tick();
    await advance(31 * MIN);
    expect(screen.getByText(ASLEEP)).toBeInTheDocument();

    live
      .kioskSessionStore("sess-1")
      .set(kioskSession("sess-1", TODAY, "2026-11-10T00:36:00Z"));
    await tick();

    expect(screen.queryByText(ASLEEP)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rowan" })).toBeInTheDocument();
  });

  test("a Kiosk that slept through an abandoned confirm wakes on the name list", async () => {
    const { advance, live } = sleepSetup();
    await tick();
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole("button", { name: "Rowan" }));
    await advance(31 * MIN);
    expect(screen.getByText(ASLEEP)).toBeInTheDocument();

    live
      .kioskSessionStore("sess-1")
      .set(kioskSession("sess-1", TODAY, "2026-11-10T00:36:00Z"));
    await tick();

    expect(
      screen.getByRole("heading", { name: "Tap your name to check in" }),
    ).toBeInTheDocument();
  });

  test("past 22:00 the Kiosk is asleep however fresh its last write", async () => {
    // Active at 21:55 EST; 22:00 is five minutes later.
    const { advance } = sleepSetup("2026-11-10T02:55:00Z");
    await tick();
    // Move the clock from 19:05 to 21:59.
    await advance(174 * MIN);
    expect(screen.queryByText(ASLEEP)).not.toBeInTheDocument();

    await advance(MIN);
    expect(screen.getByText(ASLEEP)).toBeInTheDocument();
  });

  test("the server saying asleep shows the screen, until a Wake changes lastActivityAt", async () => {
    vi.useFakeTimers();
    const kioskCheckIn = vi.fn(async () => {
      throw new ApiError(401, { code: "session_asleep" });
    });
    const { live, session } = setup(kioskUser, { kioskCheckIn });
    live.meetingStore(TODAY).set(meeting(TODAY));
    // The tablet's clock thinks it is awake (skew), the server does not.
    live.kioskSessionStore("sess-1").set(kioskSession("sess-1", TODAY, LAST));
    await tick();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    await user.click(screen.getByRole("button", { name: "Rowan" }));
    await user.click(screen.getByRole("button", { name: "Yes, I'm Rowan" }));
    expect(screen.getByText(ASLEEP)).toBeInTheDocument();
    expect(session.signOut).not.toHaveBeenCalled();

    live
      .kioskSessionStore("sess-1")
      .set(kioskSession("sess-1", TODAY, "2026-11-10T00:10:00Z"));
    await tick();
    expect(screen.queryByText(ASLEEP)).not.toBeInTheDocument();
  });

  test("a tablet left open past midnight drops back to the unlock screen on its own", async () => {
    const { advance, session } = sleepSetup();
    await tick();

    await advance(5 * 60 * MIN); // 00:05 the next day

    expect(session.signOut).toHaveBeenCalled();
  });
});

describe("a live read refused right after Start", () => {
  test("is retried with fresh listeners, then the names show", async () => {
    retry.ms = 0;
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { live } = setup(kioskUser);
    const opened = vi.spyOn(live, "meeting");
    const store = live.meetingStore(TODAY);
    store.set({ state: "error", error: new Error("permission-denied") });
    await vi.waitFor(() => expect(opened).toHaveBeenCalled());

    store.set(meeting(TODAY));
    expect(
      await screen.findByRole("button", { name: "Rowan" }),
    ).toBeInTheDocument();
    retry.ms = 2000;
  });

  test("stops after a few tries and says so", async () => {
    retry.ms = 0;
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { live } = setup(kioskUser);
    const opened = vi.spyOn(live, "meeting");
    live
      .meetingStore(TODAY)
      .set({ state: "error", error: new Error("permission-denied") });

    expect(
      await screen.findByText(
        "Couldn't load the Meeting. Reload to try again.",
      ),
    ).toBeInTheDocument();
    await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(retry.max));
    await new Promise((r) => setTimeout(r, 20));
    expect(opened).toHaveBeenCalledTimes(retry.max);
    retry.ms = 2000;
  });
});

test("signed in with Google, a Leader gets a link back to HQ", async () => {
  setup(google, { me: asAdmin });

  expect(
    await screen.findByRole("link", { name: "Go to Troop 813 HQ" }),
  ).toHaveAttribute("href", "/");
});
