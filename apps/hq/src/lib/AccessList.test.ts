import { render, screen, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import AccessList from "./AccessList.svelte";
import type { Api } from "./api";
import type { UserSummary } from "./contract.gen";
import { fakeApi as baseFakeApi } from "./testing/fakeApi";
import { fakeLive, ready, scout } from "./testing/fakeLive";

const users: UserSummary[] = [
  {
    uid: "u-blake",
    email: "blake.fictional@example.com",
    displayName: "Blake Fictional",
    role: "parent",
    createdAt: "2026-11-10T02:00:00Z",
    scoutIds: [],
  },
  {
    uid: "u-pat",
    email: "pat.fictional@example.com",
    displayName: "",
    role: "parent",
    createdAt: "2026-11-10T01:30:00Z",
    scoutIds: ["s-avery", "s-gone"],
  },
  {
    uid: "u-avery",
    email: "avery.fictional@example.com",
    displayName: "Avery Fictional",
    role: "leader",
    createdAt: "2026-11-10T01:00:00Z",
    scoutIds: [],
  },
  {
    uid: "u-admin",
    email: "admin.fictional@example.com",
    displayName: "Dana Fictional",
    role: "admin",
    createdAt: "2026-11-01T00:00:00Z",
    scoutIds: [],
  },
];

function fakeApi(): Api {
  return baseFakeApi({
    users: async () => ({ users: structuredClone(users) }),
    setRole: vi.fn(async () => {}),
    dismissUser: vi.fn(async () => {}),
    setUserScouts: vi.fn(async () => {}),
  });
}

function setup(api = fakeApi()) {
  const live = fakeLive();
  live.scoutsStore.set(
    ready([
      scout("s-avery", "Avery", "Quill"),
      scout("s-casey", "Casey", "Quill"),
      scout("s-gone", "Gale", "Quill", false),
      scout("s-old", "Olive", "Quill", false),
    ]),
  );
  render(AccessList, { api, live, myUid: "u-admin" });
  return api;
}

function group(name: string) {
  return screen.getByRole("list", { name });
}

function row(name: string) {
  return screen.getByText(name).closest("li") as HTMLElement;
}

describe("AccessList", () => {
  test("groups Waiting, Parents and Leaders, newest sign-in first in each", async () => {
    setup();
    await screen.findByText("Blake Fictional");
    const names = (list: string) =>
      within(group(list))
        .getAllByRole("listitem")
        .map((li) => li.querySelector(".name")?.textContent);
    expect(names("Waiting")).toEqual(["Blake Fictional"]);
    // No name (an email-link sign-in): the email stands in.
    expect(names("Parents")).toEqual(["pat.fictional@example.com"]);
    expect(names("Leaders")).toEqual(["Avery Fictional", "Dana Fictional"]);
  });

  test("a Parent row names their Scouts, inactive ones too", async () => {
    setup();
    await screen.findByText("Blake Fictional");
    expect(
      within(row("pat.fictional@example.com")).getByText(
        "Avery Quill, Gale Quill (inactive)",
      ),
    ).toBeVisible();
  });

  test("linking a Waiting adult to Scouts makes them a Parent", async () => {
    const api = setup();
    await screen.findByText("Blake Fictional");
    await userEvent.click(
      within(row("Blake Fictional")).getByRole("button", {
        name: "Link Scouts: Blake Fictional",
      }),
    );
    const picker = screen.getByRole("group", {
      name: "Scouts for Blake Fictional",
    });
    // Active Scouts only; an inactive one is offered only once linked.
    expect(
      within(picker)
        .getAllByRole("checkbox")
        .map((c) => (c as HTMLInputElement).labels?.[0]?.textContent?.trim()),
    ).toEqual(["Avery Quill", "Casey Quill"]);
    expect(
      within(picker).getByRole("checkbox", { name: "Avery Quill" }),
    ).toHaveFocus();
    await userEvent.click(
      within(picker).getByRole("checkbox", { name: "Casey Quill" }),
    );
    await userEvent.click(within(picker).getByRole("button", { name: "Save" }));

    expect(api.setUserScouts).toHaveBeenCalledWith("u-blake", ["s-casey"]);
    expect(
      await screen.findByText("Blake Fictional linked to Casey Quill"),
    ).toHaveClass("sr-only");
    expect(within(group("Parents")).getByText("Blake Fictional")).toBeVisible();
    expect(within(group("Parents")).getByText("Casey Quill")).toBeVisible();
    expect(screen.getByText("Nobody is waiting.")).toBeVisible();
  });

  test("unlinking a Parent's last Scout puts them back in Waiting", async () => {
    const api = setup();
    await screen.findByText("Blake Fictional");
    await userEvent.click(
      within(row("pat.fictional@example.com")).getByRole("button", {
        name: "Edit Scouts: pat.fictional@example.com",
      }),
    );
    const picker = screen.getByRole("group", {
      name: "Scouts for pat.fictional@example.com",
    });
    const boxes = within(picker).getAllByRole("checkbox");
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([
      true,
      false,
      true,
    ]);
    await userEvent.click(
      within(picker).getByRole("checkbox", { name: "Avery Quill" }),
    );
    await userEvent.click(
      within(picker).getByRole("checkbox", { name: "Gale Quill (inactive)" }),
    );
    await userEvent.click(within(picker).getByRole("button", { name: "Save" }));

    expect(api.setUserScouts).toHaveBeenCalledWith("u-pat", []);
    expect(
      await screen.findByText("pat.fictional@example.com is Waiting again"),
    ).toHaveClass("sr-only");
    expect(
      within(group("Waiting")).getByText("pat.fictional@example.com"),
    ).toBeVisible();
    expect(screen.getByText("No Parents yet.")).toBeVisible();
  });

  test("the picker waits for the Roster instead of saying it's empty", async () => {
    const live = fakeLive();
    render(AccessList, { api: fakeApi(), live, myUid: "u-admin" });
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Link Scouts: Blake Fictional",
      }),
    );
    expect(screen.getByText("Loading Scouts…")).toBeVisible();
    expect(screen.queryByText(/No active Scouts/)).not.toBeInTheDocument();
    live.scoutsStore.set(ready([scout("s-avery", "Avery", "Quill")]));
    expect(
      await screen.findByRole("checkbox", { name: "Avery Quill" }),
    ).toBeInTheDocument();
  });

  test("Cancel closes the picker without saving", async () => {
    const api = setup();
    await screen.findByText("Blake Fictional");
    const link = within(row("Blake Fictional")).getByRole("button", {
      name: "Link Scouts: Blake Fictional",
    });
    await userEvent.click(link);
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Avery Quill" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.setUserScouts).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("group", { name: /Scouts for/ }),
    ).not.toBeInTheDocument();
    expect(
      within(row("Blake Fictional")).getByRole("button", {
        name: "Link Scouts: Blake Fictional",
      }),
    ).toHaveFocus();
  });

  test("a failed save keeps the picker and says so", async () => {
    const api = fakeApi();
    api.setUserScouts = vi.fn(async () => {
      throw new Error("offline");
    });
    setup(api);
    await screen.findByText("Blake Fictional");
    await userEvent.click(
      within(row("Blake Fictional")).getByRole("button", {
        name: "Link Scouts: Blake Fictional",
      }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Avery Quill" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't save Blake Fictional's Scouts. Try again.",
    );
    expect(screen.getByRole("checkbox", { name: "Avery Quill" })).toBeChecked();
    expect(within(group("Waiting")).getByText("Blake Fictional")).toBeVisible();
  });

  test("only Waiting rows offer Dismiss; Leaders get no Scouts", async () => {
    setup();
    await screen.findByText("Blake Fictional");
    expect(
      within(row("pat.fictional@example.com")).queryByRole("button", {
        name: /Dismiss/,
      }),
    ).not.toBeInTheDocument();
    expect(
      within(group("Leaders")).queryByRole("button", { name: /Scouts/ }),
    ).not.toBeInTheDocument();
  });

  test("Make Leader promotes, Leader ✓ demotes", async () => {
    const api = setup();
    await screen.findByText("Blake Fictional");

    await userEvent.click(
      within(row("Blake Fictional")).getByRole("button", {
        name: "Make Leader: Blake Fictional",
      }),
    );
    expect(api.setRole).toHaveBeenCalledWith("u-blake", "leader");
    expect(
      await within(row("Blake Fictional")).findByRole("button", {
        name: "Remove Leader: Blake Fictional",
      }),
    ).toBeInTheDocument();
    expect(within(group("Leaders")).getByText("Blake Fictional")).toBeVisible();

    await userEvent.click(
      within(row("Avery Fictional")).getByRole("button", {
        name: "Remove Leader: Avery Fictional",
      }),
    );
    expect(
      await screen.findByText("Avery Fictional is no longer a Leader"),
    ).toHaveClass("sr-only");
    expect(api.setRole).toHaveBeenCalledWith("u-avery", "parent");
    expect(
      await within(row("Avery Fictional")).findByRole("button", {
        name: "Make Leader: Avery Fictional",
      }),
    ).toBeInTheDocument();
  });

  test("the Admin's own row is fixed", async () => {
    const api = setup();
    await screen.findByText("Dana Fictional");
    const own = within(row("Dana Fictional")).getByRole("button");
    expect(own).toBeDisabled();
    expect(own).toHaveAccessibleDescription("You can't change your own access");
    await userEvent.click(own);
    expect(api.setRole).not.toHaveBeenCalled();
  });

  test("Dismiss asks first, then hides a Waiting request", async () => {
    const api = setup();
    await screen.findByText("Blake Fictional");
    expect(
      within(row("Avery Fictional")).queryByRole("button", {
        name: /Dismiss/,
      }),
    ).not.toBeInTheDocument();

    const dismiss = within(row("Blake Fictional")).getByRole("button", {
      name: "Dismiss request: Blake Fictional",
    });
    await userEvent.click(dismiss);
    const keep = within(row("Blake Fictional")).getByRole("button", {
      name: "Keep",
    });
    expect(keep).toHaveFocus();
    await userEvent.click(keep);
    expect(api.dismissUser).not.toHaveBeenCalled();
    expect(
      within(row("Blake Fictional")).getByRole("button", {
        name: "Dismiss request: Blake Fictional",
      }),
    ).toHaveFocus();

    await userEvent.click(
      within(row("Blake Fictional")).getByRole("button", {
        name: "Dismiss request: Blake Fictional",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Yes, dismiss" }));
    expect(api.dismissUser).toHaveBeenCalledWith("u-blake");
    expect(
      await screen.findByText("Blake Fictional's request dismissed"),
    ).toHaveClass("sr-only");
    expect(screen.queryByText("Blake Fictional")).not.toBeInTheDocument();
  });
});
