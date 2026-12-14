import { render, screen, within } from "@testing-library/svelte";
import { describe, expect, test } from "vitest";
import MeetingsTab from "./MeetingsTab.svelte";
import { fakeLive, meeting, ready, scout } from "./testing/fakeLive";
import type { Meeting } from "./contract.gen";
import type { WithId } from "./live";

const TODAY = "2026-11-09";

function doc(id: string, scoutIds: string[]): WithId<Meeting> {
  const m = meeting(id, {
    checkedIn: Object.fromEntries(scoutIds.map((s, i) => [s, `a${i}`])),
  });
  if (m.state !== "ready" || !m.doc) throw new Error("unreachable");
  return m.doc;
}

function setup(docs: WithId<Meeting>[]) {
  const live = fakeLive();
  live.meetingsStore.set(ready(docs));
  render(MeetingsTab, { live, today: TODAY });
  return live;
}

const rows = () =>
  within(screen.getByRole("list", { name: "Meetings" }))
    .queryAllByRole("listitem")
    .map((li) => li.textContent?.replace(/\s+/g, " ").trim());

describe("MeetingsTab", () => {
  test("lists Meetings newest first with a present count, tonight's marked Live", async () => {
    setup([
      doc("2026-11-02", ["s1", "s2", "s3"]),
      doc("2026-11-09", ["s1"]),
      doc("2026-10-26", []),
    ]);

    expect(await screen.findByRole("list", { name: "Meetings" })).toBeVisible();
    expect(rows()).toEqual([
      "Mon 11/9 Live 1 present",
      "Mon 11/2 3 present",
      "Mon 10/26 0 present",
    ]);
  });

  test("tonight opens Tonight, a past Meeting opens its page", async () => {
    setup([doc("2026-11-02", []), doc("2026-11-09", [])]);

    const list = await screen.findByRole("list", { name: "Meetings" });
    expect(within(list).getByRole("link", { name: /11\/9/ })).toHaveAttribute(
      "href",
      "/",
    );
    expect(within(list).getByRole("link", { name: /11\/2/ })).toHaveAttribute(
      "href",
      "/meetings/2026-11-02",
    );
  });

  test("offers Add a past Meeting", async () => {
    setup([]);

    expect(
      await screen.findByRole("link", { name: "Add a past Meeting" }),
    ).toHaveAttribute("href", "/meetings/new");
    expect(screen.getByText("No Meetings yet.")).toBeInTheDocument();
  });

  test("charts present per Meeting, the latest last, each column opening its Meeting", async () => {
    setup([
      doc("2026-10-26", ["s1", "s2"]),
      doc("2026-11-02", ["s1"]),
      doc("2026-11-09", []),
    ]);

    const chart = await screen.findByRole("group", {
      name: "Present at the last 3 Meetings",
    });
    const cols = within(chart).getAllByRole("link");
    expect(cols.map((c) => c.getAttribute("aria-label"))).toEqual([
      "Mon 10/26: 2 present",
      "Mon 11/2: 1 present",
      "Mon 11/9: 0 present",
    ]);
    expect(cols[0]).toHaveAttribute("href", "/meetings/2026-10-26");
    // Tonight's opens Tonight.
    expect(cols[2]).toHaveAttribute("href", "/");
    expect(screen.getByRole("row", { name: "Mon 11/2 1" })).toBeInTheDocument();
  });

  test("one Meeting: no chart", async () => {
    setup([doc("2026-11-02", ["s1"])]);
    expect(await screen.findByRole("list", { name: "Meetings" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Attendance" })).toBeNull();
  });

  test("calls out Scouts worth noticing as of the latest Meeting", async () => {
    // Avery came 10/5 and has missed every past Meeting since; Rowan is back
    // tonight after 4 missed. Tonight (11/9) isn't missed by Avery yet.
    const live = fakeLive();
    live.scoutsStore.set(
      ready([scout("s1", "Avery", "Quill"), scout("s2", "Rowan", "Fenwick")]),
    );
    live.meetingsStore.set(
      ready([
        doc("2026-10-05", ["s1", "s2"]),
        doc("2026-10-12", []),
        doc("2026-10-19", []),
        doc("2026-10-26", []),
        doc("2026-11-02", []),
        doc("2026-11-09", ["s2"]),
      ]),
    );
    render(MeetingsTab, { live, today: TODAY });

    const list = await screen.findByRole("list", { name: "Worth noticing" });
    const items = within(list).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Avery Quill");
    expect(items[0]).toHaveTextContent("has missed the past 4 Meetings");
    expect(
      within(items[0]!).getByRole("img", {
        name: "Present at 1 of the last 5 Meetings",
      }),
    ).toBeInTheDocument();
    expect(items[1]).toHaveTextContent(
      "Rowan Fenwick is back after missing 4 Meetings",
    );
    expect(screen.getByText("As of Mon 11/9")).toBeInTheDocument();
  });
});
