import { render, screen, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { Timestamp } from "firebase/firestore";
import { describe, expect, test, vi } from "vitest";
import ParentHome from "./ParentHome.svelte";
import { ApiError, type Api } from "./api";
import type { Event, RSVP } from "./contract.gen";
import type { WithId } from "./live";
import { fakeApi } from "./testing/fakeApi";
import { fakeLive, ready, scout } from "./testing/fakeLive";

const TODAY = "2026-11-09";

function event(
  id: string,
  name: string,
  startDate: string,
  endDate: string,
  extra: Partial<Event> = {},
): WithId<Event> {
  return { id, name, startDate, endDate, cancelled: false, ...extra };
}

function rsvp(
  eventId: string,
  scoutId: string,
  answer: RSVP["answer"],
  stay?: RSVP["stay"],
): WithId<RSVP> {
  const at = Timestamp.fromDate(new Date("2026-11-02T23:00:00Z"));
  return {
    id: `${eventId}_${scoutId}`,
    eventId,
    scoutId,
    answer,
    ...(stay ? { stay } : {}),
    history: [{ answer, at, by: "kiosk-1", attendanceId: "a1" }],
  };
}

const events = [
  event("e-camp", "Winter Klondike", "2026-11-13", "2026-11-15", {
    asksStay: true,
  }),
  event("e-hike", "Day Hike", "2026-11-21", "2026-11-21"),
  event("e-gone", "Rained Out", "2026-11-14", "2026-11-14", {
    cancelled: true,
  }),
  event("e-begun", "Service Day", "2026-11-09", "2026-11-09"),
  event("e-past", "Fall Campout", "2026-10-30", "2026-11-01"),
];

function setup({
  scoutIds = ["s-avery", "s-casey"],
  eventDocs = events,
  parentSetRsvp = vi.fn(async () => {}),
}: {
  scoutIds?: string[];
  eventDocs?: WithId<Event>[];
  parentSetRsvp?: Api["parentSetRsvp"];
} = {}) {
  const api = fakeApi({ parentSetRsvp });
  const live = fakeLive();
  live.scoutsStore.set(
    ready([
      scout("s-avery", "Avery", "Quill"),
      scout("s-casey", "Casey", "Quill"),
      scout("s-gale", "Gale", "Quill", false),
    ]),
  );
  live.eventsStore.set(ready(eventDocs));
  live.rsvpsStore.set(
    ready([
      rsvp("e-camp", "s-avery", "going", "overnight"),
      rsvp("e-hike", "s-casey", "notGoing"),
    ]),
  );
  render(ParentHome, { api, live, scoutIds, today: TODAY });
  return { api, parentSetRsvp };
}

function scoutSection(name: string) {
  return screen.getByRole("region", { name });
}

describe("Parent screen", () => {
  test("lists each Scout's open Events, soonest first, with their answers", async () => {
    setup();
    const avery = await screen.findByRole("region", { name: "Avery Quill" });
    const camp = within(avery).getByRole("radiogroup", {
      name: /Winter Klondike/,
    });
    expect(
      within(avery)
        .getAllByRole("radiogroup")
        .map((g) => g.getAttribute("aria-label")),
    ).toEqual([
      "Winter Klondike, Fri 11/13 – Sun 11/15",
      "Day Hike, Sat 11/21",
    ]);
    expect(
      within(camp).getByRole("radio", { name: "Going overnight" }),
    ).toBeChecked();
    // Cancelled, begun and past Events aren't offered.
    expect(
      screen.queryByText(/Rained Out|Service Day|Fall Campout/),
    ).toBeNull();

    const casey = scoutSection("Casey Quill");
    const hike = within(casey).getByRole("radiogroup", { name: /Day Hike/ });
    expect(
      within(hike).getByRole("radio", { name: "Not going" }),
    ).toBeChecked();
    // No clearing: only Going and Not going (Stay choices where asked).
    expect(
      within(hike)
        .getAllByRole("radio")
        .map((r) => r.getAttribute("aria-label")),
    ).toEqual(["Going", "Not going"]);
    expect(
      within(within(casey).getByRole("radiogroup", { name: /Winter Klondike/ }))
        .getAllByRole("radio")
        .map((r) => r.getAttribute("aria-label")),
    ).toEqual(["Going overnight", "Going Saturday only", "Not going"]);
  });

  test("hides a deactivated Scout", async () => {
    setup({ scoutIds: ["s-avery", "s-gale"] });
    await screen.findByRole("region", { name: "Avery Quill" });
    expect(screen.queryByText("Gale Quill")).not.toBeInTheDocument();
  });

  test("with no open Events, says so", async () => {
    setup({ eventDocs: events.slice(2) });
    expect(await screen.findByText("No upcoming Events.")).toBeVisible();
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  });

  test("answering sends the Parent's RSVP", async () => {
    const { parentSetRsvp } = setup();
    const casey = await screen.findByRole("region", { name: "Casey Quill" });
    await userEvent.click(
      within(
        within(casey).getByRole("radiogroup", { name: /Winter Klondike/ }),
      ).getByRole("radio", { name: "Going Saturday only" }),
    );
    expect(parentSetRsvp).toHaveBeenCalledWith({
      eventId: "e-camp",
      scoutId: "s-casey",
      answer: "going",
      stay: "day",
    });
    await userEvent.click(
      within(
        within(casey).getByRole("radiogroup", { name: /Day Hike/ }),
      ).getByRole("radio", { name: "Going" }),
    );
    expect(parentSetRsvp).toHaveBeenLastCalledWith({
      eventId: "e-hike",
      scoutId: "s-casey",
      answer: "going",
    });
    expect(await screen.findByText("Casey Quill: Day Hike, Going")).toHaveClass(
      "sr-only",
    );
  });

  test("a failed answer says so and shows the saved one again", async () => {
    setup({
      parentSetRsvp: vi.fn(async () => {
        throw new ApiError(400, { code: "bad_request" });
      }),
    });
    const casey = await screen.findByRole("region", { name: "Casey Quill" });
    const hike = within(casey).getByRole("radiogroup", { name: /Day Hike/ });
    await userEvent.click(within(hike).getByRole("radio", { name: "Going" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't save Casey's RSVP for Day Hike. Try again.",
    );
    expect(
      within(hike).getByRole("radio", { name: "Not going" }),
    ).toBeChecked();
  });
});
