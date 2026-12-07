import { describe, expect, test } from "bun:test";
import { checkReport, parseReport, RANKS } from "./report";
import { toPageData } from "./page-data";
import { parseRequirementPage, fetchWords } from "./words";
import { renderPage, longDate } from "./page";
import { summarizeChanges } from "./changes";

// A synthetic report page in `pdftotext -tsv` form. Every name is invented:
// real Scout data never goes in this public repo.
type W = [x: number, y: number, text: string];
const line = (x: number, y: number, s: string): W[] => {
  let at = x;
  return s.split(" ").map((t) => {
    const w: W = [at, y, t];
    at += t.length * 4 + 3;
    return w;
  });
};
const valueAt = (col: number) => [167, 355, 543][col]!;
// A column row: optional id, label, and a value (date, %, or blank line).
const row = (
  col: number,
  y: number,
  id: string,
  label: string,
  value?: string,
): W[] => {
  const x = [39, 227, 415][col]!;
  return [
    ...(id ? [[x, y, id] as W] : []),
    ...line(x + 22, y, label),
    [valueAt(col), y, value ?? "__________"],
  ];
};

// A Rank heading sits at the column's left edge, with its earned date.
const heading = (col: number, y: number, rank: string, date?: string): W[] => [
  ...line([39, 227, 415][col]!, y, rank),
  ...(date ? [[valueAt(col), y, date] as W] : []),
];

function page(
  name: string,
  opts: { headerY: number; rank: string; scoutDate?: string },
): W[] {
  const h = opts.headerY;
  const words: W[] = [
    ...line(155, 35, "Scouts BSA Individual Advancement Record"),
    ...line(211, h, `${name} Troop 0999 GIRLS`),
    ...line(
      228,
      h + 28,
      `Date Joined Scouts BSA: 01/02/2025 Rank: ${opts.rank}`,
    ),
    ...line(235, h + 41, "BSA ID: 100000001 Position: Scribe 03/04/2026"),
  ];
  let y = h + 59;
  const next = () => (y += 7.5);
  const col0: W[] = [
    ...heading(0, y, "Scout", opts.scoutDate),
    ...row(0, next(), "1a", "Scout Oath & Law", "01/05/2025"),
    ...row(0, next(), "6.", "Personal protection"),
    ...row(0, next(), "6a", "Protection from Child Abuse", "01/05/2025"),
    ...row(0, next(), "7", "Scoutmaster conference"),
  ];
  y = h + 59;
  const col1: W[] = [
    ...heading(1, y, "Tenderfoot"),
    ...row(1, next(), "1a", "Prepare to camp", "02/01/2025"),
    ...row(1, next(), "1b", "Sleep in tent", "02/02/2025"),
    [valueAt(1) + 40, y, "*"],
    ...heading(1, next(), "Second Class"),
    ...row(1, next(), "1a", "Participation"),
    ...heading(1, next(), "First Class"),
    ...row(1, next(), "1a", "Participate in 10 events"),
    ...heading(1, next(), "Star"),
    ...row(1, next(), "3", "Six Merit Badges"),
    ...row(1, next(), "", "Swimming #", "40%"),
    ...row(1, next(), "8", "Board of review"),
  ];
  y = h + 59;
  const eagle: W[] = [
    ...heading(2, y, "Life"),
    ...row(2, next(), "1", "Active 6 months"),
    ...heading(2, next(), "Eagle"),
    ...row(2, next(), "3", "Earn 21 merit badges"),
  ];
  const badges: [string, string?][] = [
    ["First Aid #", "05/06/2025"],
    ["Pers. Fitness #"],
    ["__________"],
    ["__________"],
    ["Personal Mgmt. #"],
    ["Swimming #", "40%"],
    ["Camping #"],
  ];
  for (const [nm, v] of badges)
    eagle.push(
      ...(nm.startsWith("_")
        ? [[437, next(), nm] as W, [540, y, "__________"] as W]
        : row(2, next(), "", nm, v)),
    );
  eagle.push(...row(2, next(), "", "Additional Earned Merit Badges"));
  eagle.push(...row(2, next(), "", "Chess", "07/08/2025"));
  return [...words, ...col0, ...col1, ...eagle];
}

function tsv(pages: W[][], ref = "PD-20261206191953-1-2"): string {
  const head =
    "level\tpage_num\tpar_num\tblock_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext";
  const rows = pages.flatMap((ws, i) =>
    ws.map(
      ([x, y, t]) => `5\t${i + 1}\t0\t0\t0\t0\t${x}\t${y}\t10\t7\t100\t${t}`,
    ),
  );
  rows.push(`5\t${pages.length}\t0\t0\t0\t0\t64\t647\t150\t10\t100\t${ref}`);
  return [head, ...rows].join("\n");
}

describe("parseReport", () => {
  const report = parseReport(
    tsv([
      page("Avery Example", {
        headerY: 55,
        rank: "Scout (01/09/2025)",
        scoutDate: "01/09/2025",
      }),
    ]),
  );
  const s = report.scouts[0]!;

  test("reads the report date from the footer reference", () => {
    expect(report.date).toBe("2026-12-06");
  });

  test("reads the header", () => {
    expect(s).toMatchObject({
      name: "Avery Example",
      joined: "2025-01-02",
      headerRank: "Scout",
      position: "Scribe",
    });
  });

  test("reads Ranks and Requirements across columns", () => {
    expect(s.ranks.map((r) => r.rank)).toEqual([...RANKS]);
    expect(s.ranks[0]!.earned).toBe("2025-01-09");
    expect(s.ranks[0]!.reqs.map((q) => [q.id, q.date, q.parent])).toEqual([
      ["1a", "2025-01-05", false],
      ["6.", null, true],
      ["6a", "2025-01-05", false],
      ["7", null, false],
    ]);
  });

  test("a trailing * marks a date waiting for Leader approval", () => {
    expect(s.ranks[1]!.reqs[1]).toMatchObject({
      id: "1b",
      date: "2025-02-02",
      pending: true,
    });
  });

  test("reads Eagle-required badges, choice slots and other badges", () => {
    expect(s.badges.get("First Aid")).toMatchObject({
      date: "2025-05-06",
      eagle: true,
    });
    expect(s.badges.get("Swimming")).toMatchObject({ pct: 40, eagle: true });
    expect(s.badges.get("Chess")).toMatchObject({
      date: "2025-07-08",
      eagle: false,
    });
    expect(s.eagleSlots.map((x) => x.filled)).toEqual([null, null, "Swimming"]);
    expect(checkReport(report)).toEqual([]);
  });

  test("finds the columns when the layout shifts down the page", () => {
    const shifted = parseReport(
      tsv([
        page("Avery Example", {
          headerY: 65,
          rank: "Scout (01/09/2025)",
          scoutDate: "01/09/2025",
        }),
      ]),
    );
    expect(shifted.scouts[0]!.ranks).toEqual(s.ranks);
  });

  test("checkReport flags a header Rank the dates don't support", () => {
    const wrong = parseReport(
      tsv([
        page("Avery Example", { headerY: 55, rank: "Tenderfoot (01/09/2025)" }),
      ]),
    );
    expect(checkReport(wrong)).toEqual([
      "Avery Example: header says Tenderfoot, dates say no Rank",
    ]);
  });
});

describe("toPageData", () => {
  const report = parseReport(
    tsv([
      page("Avery Example", {
        headerY: 55,
        rank: "Scout (01/09/2025)",
        scoutDate: "01/09/2025",
      }),
      page("Blake Sample", { headerY: 55, rank: "()" }),
    ]),
  );

  test("leaves out excluded Scouts", () => {
    expect(
      toPageData(report.scouts, ["Blake Sample"]).scouts.map((s) => s.n),
    ).toEqual(["Avery Example"]);
  });

  test("marks pending dates and builds the Requirement catalog", () => {
    const data = toPageData(report.scouts);
    expect(data.cat[0]).toContainEqual(["6.", "Personal protection", 1]);
    expect(data.scouts[0]!.r[1]!.q).toEqual({
      "1a": "2025-02-01",
      "1b": "*2025-02-02",
    });
    expect(data.scouts[0]!.er[0]).toEqual(["First Aid", "2025-05-06", null, 0]);
  });
});

describe("parseRequirementPage", () => {
  test("keeps the quoted requirement and the list it introduces", () => {
    const md = [
      "# Show basic first aid",
      "",
      "*4. First Aid and Nature*",
      "",
      "> **4a.** Show first aid for the following:",
      "",
      "- Simple cuts and scrapes",
      "- Nosebleed",
      "",
      "Most outdoor injuries aren't dramatic.",
    ].join("\n");
    expect(parseRequirementPage(md)).toEqual([
      "Show basic first aid",
      [
        "Show first aid for the following:",
        "• Simple cuts and scrapes",
        "• Nosebleed",
      ],
    ]);
  });

  test("drops footnotes, links and fill-in blanks", () => {
    const md =
      "# Swim\n\n> **6a.** Pass the [BSA swimmer test](https://x.test).[^4]\n>\n> - Push-ups ________ (Record the number)\n";
    expect(parseRequirementPage(md)![1]).toEqual([
      "Pass the BSA swimmer test.",
      "• Push-ups (Record the number)",
    ]);
  });

  test("fetchWords skips group headings and reports pages it can't read", async () => {
    const seen: string[] = [];
    const { words, missing } = await fetchWords(
      [
        [
          ["1a", "Oath", 0],
          ["2.", "Group", 1],
          ["2a", "Gone", 0],
        ],
      ],
      async (url) => {
        seen.push(url);
        return url.includes("req1a")
          ? "# Repeat\n\n> **1a.** Repeat it.\n"
          : null;
      },
    );
    expect(seen).toHaveLength(2);
    expect(words[0]).toEqual({ "1a": ["Repeat", ["Repeat it."]] });
    expect(missing).toEqual(["scout 2a"]);
  });
});

describe("renderPage", () => {
  test("fills every placeholder and keeps data from closing the script", () => {
    const html = renderPage(
      "<!-- note -->\n<title>T</title><p>{{REPORT_DATE}} {{WORDS_DATE}}</p><script>const D = /*DATA*/null; const W = /*WORDS*/null;</script>",
      {
        ranks: [],
        cat: [],
        scouts: [
          { n: "</script><b>", j: null, pos: null, r: [], er: [], b: [] },
        ],
      },
      [],
      { report: "2026-12-06", words: "2026-11-30" },
    );
    expect(html).toStartWith("<!DOCTYPE html>\n<title>");
    expect(html).toContain("<p>Dec 6, 2026 Nov 30, 2026</p>");
    expect(html).not.toContain("</script><b>");
  });

  test("longDate", () => {
    expect(longDate("2026-01-09")).toBe("Jan 9, 2026");
  });
});

describe("summarizeChanges", () => {
  // Requirements q are on the first Rank only.
  const scout = (
    q: Record<string, string>,
    e: (string | null)[],
    b: [string, string | null, null, 0 | 1, 0 | 1][] = [],
  ) => ({
    n: "Avery Example",
    j: null,
    pos: null,
    r: e.map((date, k) => ({ l: {}, e: date, q: k ? {} : q, ids: [] })),
    er: [],
    b,
  });
  const ranks = ["Scout", "Tenderfoot"];

  test("lists new Ranks, sign-offs, approvals and badges", () => {
    const before = {
      ranks,
      cat: [],
      scouts: [scout({ "1a": "*2025-01-01" }, ["2025-01-01", null])],
    };
    const after = {
      ranks,
      cat: [],
      scouts: [
        scout(
          { "1a": "2025-01-01", "1b": "2025-02-01" },
          ["2025-01-01", "2025-03-01"],
          [["Chess", "2025-03-01", null, 0, 0]],
        ),
      ],
    };
    expect(summarizeChanges(before, after)).toEqual([
      "Avery Example: earned Tenderfoot; 1 Requirement signed off; 1 approved; merit badges: Chess",
    ]);
  });

  test("notes Scouts who joined or left the report", () => {
    const a = { ranks, cat: [], scouts: [scout({}, [null, null])] };
    const b = {
      ranks,
      cat: [],
      scouts: [{ ...scout({}, [null, null]), n: "Blake Sample" }],
    };
    expect(summarizeChanges(a, b)).toEqual([
      "Blake Sample: new on the report",
      "Avery Example: no longer on the report",
    ]);
  });
});
