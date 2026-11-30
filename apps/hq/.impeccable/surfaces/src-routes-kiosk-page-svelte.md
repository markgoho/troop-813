---
version: 1
slug: "src-routes-kiosk-page-svelte"
primary_target: "src/routes/kiosk/+page.svelte"
related_targets:
  [
    "src/lib/Kiosk.svelte",
    "src/lib/KioskNameList.svelte",
    "src/lib/KioskRsvp.svelte",
    "src/lib/KioskSession.svelte",
  ]
---

# Meeting Kiosk (/kiosk)

Mode: Operate. Shared troop Pixel Tablet on a stand, fullscreen PWA, landscape or portrait. One Scout at a time, aged 11–17, often first-time users.

Job: confirm who you are (records Attendance), answer pending RSVPs, walk away. Copy and behaviour are fixed by spec #17 as amended by ADR 0006; this pass is visual only.

Most-seen screen: the name list ("Tap your name to check in"), the resting screen; all ~30 names fit without scrolling. An abandoned screen asks "still there?" and goes back to it.

## Direction contract

THESIS: The prototype the user liked (branch `prototype/kiosk-flow`), pinned: one clear question per screen, the person's name as the hero.

OWN-WORLD: Prototype grammar kept: Barlow Condensed display over Atkinson Hyperlegible body, light neutral ground with white surfaces, 2px-outlined rounded buttons, filled primary, soft-tinted state pills, light and dark themes. Green accent replaced by troop burgundy; green survives only as success / Going. Troop logo (line art) in the shell.

STORY: A Scout walks in, taps their name, sees it huge, taps Yes, answers each Event with one big tap, sees their answers, taps "Done" and leaves the name list ready for the next Scout.

FIRST VIEWPORT: the name list filling the screen under "Tap your name to check in"; then the confirm: the Scout's name in burgundy condensed display at monumental size, Yes filled burgundy, No outlined. Thin shell: "Troop 813 · Meeting" quiet at the top.

FORM: Pinned by the user (prototype look), overriding the roll; rolled seed:d358cb75416a31bc. Signature interaction: the big name, which the name list's tap and the confirm share.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- Exact burgundy shade: flyer `#7a004b`, troop's is "a bit darker"; building with a darker value, user to confirm.
- Leader screens inherit this world in a later pass.
