# The Meeting Kiosk stays on a stand; no Handoff

Status: accepted (2026-11-30). Requested by the Scouts. Supersedes the Handoff in [#4](https://github.com/markgoho/troop-813/issues/4) and spec [#17](https://github.com/markgoho/troop-813/issues/17) stories 13–21 and 31, and the resume in story 22. Amends [ADR 0003](0003-roles-and-kiosk-session.md), whose context says Scouts pass the tablet around.

## Context

Scouts asked to check in as they come into the lodge, at a tablet on a podium, instead of passing it around. With nobody handing the tablet over, a Scout can walk off mid-screen and the next one walks up to their cards.

## Decision

- **The name list is the resting screen**: "Tap your name to check in". Every Kiosk check-in is `nameList`. After the RSVP summary, Done returns to the list, which briefly says "<Scout>, you're checked in".
- **Walk-away reset.** A Scout's screen untouched for 20 s asks "<Scout>, are you still there?" (Yes, keep going / No, I'm someone else). After 20 s more it returns to the list. It saves nothing, so walking away still never counts as an answer, and a recorded check-in stays. The prompt is also what WCAG 2.2.1 asks of a timeout.
- **"I'm not <Scout>"** on every RSVP screen returns to the list at once.
- **A checked-in Scout can tap their name again** to answer or change RSVPs, with no second check-in (amends story 11; decided with the user). The server still accepts RSVPs only for Scouts this Kiosk session checked in, so one a Leader checked in, or from before a re-unlock, is told "Ask a Leader to set your answer."
- **A reload shows the name list**, never the last Scout's cards.
- **The API and Meeting doc are unchanged.** `handoffOrder`, `notFound`, `lastCheckIn` and the not-found endpoint are still there but the Kiosk no longer uses them. Old Attendance keeps `method: handoff`.

## Consequences

- Nothing reaches Scouts who walk past the stand. Tonight's Not checked in list, with Leader check-in, is the only catch. No Scout gets labelled not found.
- Anyone can open anyone's RSVPs from the list all night, not just at check-in. Accepted: the confirm asks who they are, the history keeps every answer, and a Leader's Undo takes back that check-in's answers.
- RSVP cards are answered at the door, so a rush makes a queue.
- The 30-minute sleep (ADR 0003) still applies: a Scout arriving after a quiet half hour needs a Leader to wake the Kiosk.
