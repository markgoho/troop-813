# Advancement page

Rebuilds the troop's advancement page (every Scout's progress through the seven Ranks, Requirement by Requirement, plus Eagle-required merit badges) from Scoutbook's "Scouts BSA Individual Advancement Record" PDF.

## Scout data stays out of git

This repo is public. Reports, parsed data and the built page hold Scouts' names and records, so they all live in the gitignored `.advancement/` folder at the repo root:

| Path                        | What it is                                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `config.json`               | `exclude`: names of Scouts to leave off the page. `artifact`: the page's link.                              |
| `reports/<date>.pdf`        | Each report, filed by the date on its footer.                                                               |
| `data.json`                 | The page data from the latest run, compared against on the next run.                                        |
| `history/<date>.json`       | The page data from each report.                                                                             |
| `words.json`                | Requirement wording copied from scouting.university, refetched when a Requirement is missing or on request. |
| `build/trail-to-eagle.html` | The built page.                                                                                             |

Never commit any of it, and keep real names out of tests and fixtures. The tests use invented Scouts.

## Running it

Needs `pdftotext` (Poppler: `brew install poppler`).

```sh
bun scripts/advancement/cli.ts ~/Downloads/<report>.pdf
```

It reads the report, stops with a list of problems if any page doesn't read cleanly, then prints what changed since the last report and writes the built page. Options:

- `--date yyyy-mm-dd`: the report's date, when the PDF has no `ref: PD-…` footer.
- `--refresh-words`: fetch the Requirement wording again.

Publishing is a separate step: ask Claude to publish `.advancement/build/trail-to-eagle.html` to the artifact in `config.json`.

## How the report is read

`report.ts` works on `pdftotext -tsv` output: words with their positions. Each page is one Scout. The header ends with the `Position:` line. Below it, three columns run on from one to the next, and a word's column comes from its x position. A Rank heading sits at the column's left edge, a Requirement starts with its id there, and merit badges are indented under Star, Life and Eagle requirement 3. A `*` after a date means it waits for Leader approval, and `#` marks an Eagle-required badge.

`checkReport` stops a run when a Scout lacks one of the seven Rank sections, when the header's Rank disagrees with the Rank dates, or when the three Eagle choice slots aren't found. If Scoutbook changes the layout, that's where it shows up first.
