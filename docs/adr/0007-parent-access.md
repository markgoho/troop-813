# Parent access: Admin-linked Scouts, email-link sign-in, RSVP writes only through Go

Status: accepted (2026-12-06). Decided in [Parent features](https://github.com/markgoho/troop-813/issues/11). Amends [ADR 0003](0003-roles-and-kiosk-session.md), where a Parent was only a waiting state, and the visibility rule of [Youth data handling](https://github.com/markgoho/troop-813/issues/15), where Parents saw nothing.

## Context

Parents want to RSVP for their Scouts from home, and many have no Google account. Anyone can sign in, so who a Parent may act for has to come from someone the troop trusts.

## Decision

- **Sign-in:** Parents sign in with an email link (Identity Platform) or with Google. Identity Platform keeps one account per email, so either method gives the same uid. Leaders keep Google.
- **Passwords:** Identity Platform has no links-only switch. The email provider also allows password sign-up through the public API, and its tokens look the same as an email link's (`sign_in_provider: "password"`). Go refuses a password token with an unverified email. A password set in someone's name before their first link sign-in can survive it (it does in the Auth emulator), so the Admin's first link to a Scout, and making someone a Leader, replace the account's password with a random one and revoke its sessions. Revoking stops refresh tokens but not ID tokens already issued, so it also sets `tokensValidAfter` on `users/{uid}`, and Go and the rules (for Leaders and Parents) refuse tokens whose `auth_time` is earlier. Later link edits don't sign the Parent out again; HQ sends a refused session back to sign-in.
- **Only the Admin links.** `scoutIds: string[]` on `users/{uid}`, written only by Go, from a Waiting or Parent row on the Access tab. Links are many-to-many (siblings, two Parents per Scout). Parents never link themselves. Leaders get no links; a Leader demoted to Parent keeps any links they had.
- **Waiting** is a signed-in `role: parent` user with no links. That row is the Admin's one queue: link Scouts, make them a Leader, or Dismiss. Dismiss applies only to Waiting rows; linking clears it. Removing a Parent's last link returns them to Waiting. That is the only way to cut off a Parent.
- **Scout lifecycle:** a deactivated Scout keeps its links but leaves the Parent screen. Anonymizing (one action on the Scout page: rename to "Former Scout N", deactivate, unlink) or deleting a Scout removes it from every `scoutIds` in the same write.
- **Writes go through Go:** `PUT /api/parent/rsvps` `{eventId, scoutId, answer, stay?}`. Go checks that `scoutId` is in the caller's `scoutIds`, then reuses `rsvp.Record` / `rsvp.CheckStay` and the Kiosk's closing rule (cancelled, or `startDate` on or before today in America/New_York). A Parent answers Going or Not going (plus Stay) but can't clear an answer. History `by` is the Parent's uid and `attendanceId` is null, so Undo check-in never touches it. Last write wins against the Kiosk and Leaders.
- **Reads:** a Parent reads `events`, their own Scouts' docs, and `rsvps` whose `scoutId` is in their `scoutIds`. They don't read Attendance or other users.
- **Labels:** the Event page shows a Parent's change as "Parent · <displayName or email>". The History entry carries `byParent` and the uid only; Leaders look names up through `GET /api/parents`, since the Kiosk and a Scout's other Parents can read the RSVP doc.
- **Notice:** "Troop 813 uses this to record Scout names, Meeting attendance and Event RSVPs. Leaders see everything; Parents see their own Scouts' RSVPs."

## Considered and rejected

- **Parents link themselves** (with a code or by picking a name): anyone signed in could claim any Scout. The Admin knows the families.
- **Sign-in asks "Parent or Leader?"**: a self-declared claim the Admin still has to check, plus a second queue.
- **`parentUids` on the Scout doc, or a links collection**: the Admin's task is "this Parent → which Scouts", and rules already `get()` the caller's user doc.
- **Parents see Attendance in v1**: a second read path with its own rules and screen. Remote RSVP is what parents need first.
- **Email reminders**: they need an email provider, opt-outs and a scheduler. Separate issue if wanted.
