import { render, screen } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { createRawSnippet } from "svelte";
import { describe, expect, test, vi } from "vitest";
import RoleGate from "./RoleGate.svelte";
import { ApiError, type Api } from "./api";
import type { Me } from "./contract.gen";
import type { Session, SignedInUser } from "./session";
import { fakeApi as baseFakeApi } from "./testing/fakeApi";
import { fakeSession } from "./testing/fakeSession";

const NOTICE =
  "Troop 813 uses this to record Scout names, Meeting attendance and Event RSVPs. Leaders see everything; Parents see their own Scouts' RSVPs.";

function fakeApi(me: () => Promise<Me>): Api {
  return baseFakeApi({ me });
}

const leaderScreens = createRawSnippet(() => ({
  render: () => "<p>Leader screens</p>",
}));

const parentScreen = createRawSnippet(() => ({
  render: () => "<p>Parent screen</p>",
}));

const signedIn: SignedInUser = { uid: "u-1" };

function renderGate(session: Session, api: Api, onKiosk = vi.fn()) {
  return render(RoleGate, {
    session,
    api,
    onKiosk,
    children: leaderScreens,
    parent: parentScreen,
  });
}

describe("RoleGate", () => {
  test("a Kiosk session is sent to the Kiosk without asking who it is", () => {
    const onKiosk = vi.fn();
    const me = vi.fn(async (): Promise<Me> => {
      throw new Error("not called");
    });
    renderGate(
      fakeSession({
        uid: "kiosk-s1",
        kiosk: { sessionId: "s1", meetingId: "2026-11-09" },
      }),
      fakeApi(me),
      onKiosk,
    );

    expect(onKiosk).toHaveBeenCalledOnce();
    expect(me).not.toHaveBeenCalled();
    expect(screen.queryByText("Leader screens")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign in with Google" }),
    ).not.toBeInTheDocument();
  });

  test("signed out: offers Google sign-in with the data notice", async () => {
    const session = fakeSession(null);
    renderGate(
      session,
      fakeApi(async () => {
        throw new Error("not called");
      }),
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Sign in with Google" }),
    );

    expect(session.signIn).toHaveBeenCalledOnce();
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
    expect(screen.queryByText("Leader screens")).not.toBeInTheDocument();
  });

  test("signed out: emails a sign-in link to the address given", async () => {
    const session = fakeSession(null);
    renderGate(
      session,
      fakeApi(async () => ({ uid: "u-1", role: "parent", scoutIds: [] })),
    );

    await userEvent.type(
      screen.getByLabelText("Email"),
      "jordan.fictional@example.com",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Email me a sign-in link" }),
    );

    expect(session.sendSignInLink).toHaveBeenCalledWith(
      "jordan.fictional@example.com",
    );
    expect(
      await screen.findByText(
        "Check your email. We sent a sign-in link to jordan.fictional@example.com.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
  });

  test("signed out: a link that can't be sent says so and keeps the form", async () => {
    const session = fakeSession(null);
    vi.mocked(session.sendSignInLink).mockRejectedValueOnce(
      new Error("auth/invalid-email"),
    );
    renderGate(
      session,
      fakeApi(async () => ({ uid: "u-1", role: "parent", scoutIds: [] })),
    );

    await userEvent.type(screen.getByLabelText("Email"), "jordan@example");
    await userEvent.click(
      screen.getByRole("button", { name: "Email me a sign-in link" }),
    );

    expect(
      await screen.findByText(
        "Couldn't send the link. Check the address and try again.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("jordan@example");
  });

  test("opened from a sign-in link on the same device: signs in without asking", async () => {
    const session = fakeSession(
      null,
      {},
      {
        signInLink: { email: "jordan.fictional@example.com" },
        linkUser: { uid: "u-jordan" },
      },
    );
    const me = vi.fn(async (): Promise<Me> => ({
      uid: "u-jordan",
      role: "parent",
      scoutIds: [],
    }));
    renderGate(session, fakeApi(me));

    expect(
      await screen.findByText(
        /Ask the Admin to link you to your Scout, or to give you Leader access/,
      ),
    ).toBeInTheDocument();
    expect(session.completeSignInLink).toHaveBeenCalledWith(
      "jordan.fictional@example.com",
    );
    expect(me).toHaveBeenCalled();
  });

  test("opened from a sign-in link on another device: asks for the email first", async () => {
    const session = fakeSession(
      null,
      {},
      {
        signInLink: { email: null },
        linkUser: { uid: "u-jordan" },
      },
    );
    renderGate(
      session,
      fakeApi(async () => ({ uid: "u-jordan", role: "parent", scoutIds: [] })),
    );

    expect(session.completeSignInLink).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Sign in with Google" }),
    ).not.toBeInTheDocument();
    await userEvent.type(
      screen.getByLabelText("Confirm your email"),
      "jordan.fictional@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(session.completeSignInLink).toHaveBeenCalledWith(
      "jordan.fictional@example.com",
    );
    expect(
      await screen.findByText(
        /Ask the Admin to link you to your Scout, or to give you Leader access/,
      ),
    ).toBeInTheDocument();
  });

  test("a sign-in link that no longer works says so and offers sign-in again", async () => {
    const session = fakeSession(
      null,
      {},
      {
        signInLink: { email: "jordan.fictional@example.com" },
        linkError: new Error("auth/invalid-action-code"),
      },
    );
    renderGate(
      session,
      fakeApi(async () => ({ uid: "u-1", role: "parent", scoutIds: [] })),
    );

    expect(
      await screen.findByText(
        "That sign-in link has expired or was already used. Send yourself a new one.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Email me a sign-in link" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign in with Google" }),
    ).toBeInTheDocument();
  });

  test("a Waiting adult lands on the waiting page with the notice and Sign out", async () => {
    const session = fakeSession(signedIn);
    renderGate(
      session,
      fakeApi(async () => ({ uid: "u-1", role: "parent", scoutIds: [] })),
    );

    expect(
      await screen.findByText(
        /Ask the Admin to link you to your Scout, or to give you Leader access/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
    expect(screen.queryByText("Leader screens")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(session.signOut).toHaveBeenCalledOnce();
  });

  for (const role of ["leader", "admin"] as const) {
    test(`a${role === "admin" ? "n" : ""} ${role} gets the Leader screens`, async () => {
      renderGate(
        fakeSession(signedIn),
        fakeApi(async () => ({ uid: "u-1", role, scoutIds: [] })),
      );

      expect(await screen.findByText("Leader screens")).toBeInTheDocument();
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    });
  }

  test("a Parent linked to Scouts gets the Parent screen", async () => {
    renderGate(
      fakeSession(signedIn),
      fakeApi(async () => ({ uid: "u-1", role: "parent", scoutIds: ["s1"] })),
    );

    expect(await screen.findByText("Parent screen")).toBeInTheDocument();
    expect(screen.queryByText(/Ask the Admin/)).not.toBeInTheDocument();
    expect(screen.queryByText("Leader screens")).not.toBeInTheDocument();
  });

  test("a session the API refuses (signed out by the Admin's link) goes back to sign-in", async () => {
    const session = fakeSession(signedIn);
    renderGate(
      session,
      fakeApi(async () => {
        throw new ApiError(401, { code: "unauthenticated" });
      }),
    );

    expect(
      await screen.findByRole("button", { name: "Email me a sign-in link" }),
    ).toBeInTheDocument();
    expect(session.signOut).toHaveBeenCalledOnce();
  });

  test("when the API can't say who you are, says so and offers Sign out", async () => {
    renderGate(
      fakeSession(signedIn),
      fakeApi(async () => {
        throw new ApiError(500, { code: "internal" });
      }),
    );

    expect(
      await screen.findByText(
        "Couldn't reach Troop 813 HQ. Try again in a moment.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign out" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Leader screens")).not.toBeInTheDocument();
  });
});
