// Reads a Scoutbook "Scouts BSA Individual Advancement Record" PDF, one Scout
// per page, from `pdftotext -tsv` output. Each page has a header (name, date
// joined, current Rank, Position) and three columns that run on from one to the
// next: the seven Ranks, each with its dated Requirements; under Star, Life and
// Eagle requirement 3, the merit badges that count toward it; and, last,
// "Additional Earned Merit Badges".
//
// Pure: no file or process access, so tests run on a synthetic page.

export const RANKS = [
  "Scout",
  "Tenderfoot",
  "Second Class",
  "First Class",
  "Star",
  "Life",
  "Eagle",
] as const;

export type Requirement = {
  id: string; // "1a", "10", or "2." for a group heading
  label: string;
  date: string | null; // ISO yyyy-mm-dd
  pending: boolean; // dated but waiting for Leader approval ("*")
  parent: boolean; // a group heading like Scout "6." whose parts are listed under it
};

export type RankRecord = {
  rank: (typeof RANKS)[number];
  earned: string | null;
  reqs: Requirement[];
};

export type Badge = {
  name: string;
  date: string | null;
  pct: number | null; // share of requirements done, for a badge in progress
  pending: boolean;
  eagle: boolean; // Eagle-required ("#" on the report)
};

// One of Eagle requirement 3's choice slots: Emergency Prep. or Lifesaving,
// Environmental Sci. or Sustainability, Swimming or Hiking or Cycling. The
// report prints a blank line for a slot nobody has picked, sometimes with a %.
export type EagleSlot = {
  alts: string[];
  filled: string | null;
  val: string | null;
};

export type ScoutRecord = {
  name: string;
  joined: string | null;
  headerRank: string | null;
  position: string | null;
  ranks: RankRecord[];
  badges: Map<string, Badge>;
  eagleSlots: EagleSlot[];
};

export type Report = {
  date: string | null; // from the "ref: PD-YYYYMMDD…" footer
  scouts: ScoutRecord[];
};

type Word = { x: number; y: number; text: string };

const DATE = /^(\d\d)\/(\d\d)\/(\d{4})(\*?)$/;
const PCT = /^(\d+)%$/;
const BLANK = /^_+$/;
const REQ_ID = /^\d+[a-z]?\.?$/;
const COLUMN_X = [39, 227, 415];
// After the named Eagle badges, a blank slot means the choice slot that follows
// this badge on the report.
const SLOT_AFTER: Record<string, string[]> = {
  "Pers. Fitness": ["Emergency Prep.", "Lifesaving"],
  slot1: ["Environmental Sci.", "Sustainability"],
  "Personal Mgmt.": ["Swimming", "Hiking", "Cycling"],
};

const iso = (m: RegExpMatchArray) => `${m[3]}-${m[1]}-${m[2]}`;

export function parseReport(tsv: string): Report {
  const pages = new Map<number, Word[]>();
  let date: string | null = null;
  const lines = tsv.split("\n");
  const head = (lines[0] ?? "").split("\t");
  const col = (name: string) => head.indexOf(name);
  const [cLevel, cPage, cLeft, cTop, cText] = [
    col("level"),
    col("page_num"),
    col("left"),
    col("top"),
    col("text"),
  ];
  for (const line of lines.slice(1)) {
    const f = line.split("\t");
    if (f[cLevel] !== "5") continue;
    const page = Number(f[cPage]);
    const text = f[cText] ?? "";
    const ref = /^PD-(\d{4})(\d\d)(\d\d)/.exec(text);
    if (ref) date = `${ref[1]}-${ref[2]}-${ref[3]}`;
    const words = pages.get(page) ?? [];
    words.push({ x: Number(f[cLeft]), y: Number(f[cTop]), text });
    pages.set(page, words);
  }
  const scouts = [...pages.keys()]
    .sort((a, b) => a - b)
    .map((p) => parsePage(pages.get(p)!, p));
  return { date, scouts };
}

function parsePage(words: Word[], page: number): ScoutRecord {
  // The header ends with the "Position:" line; the columns start below it.
  // Anchored on that word, not fixed heights, since report layouts shift.
  const positionY = words.find((w) => w.text === "Position:")?.y;
  if (positionY === undefined)
    throw new Error(`page ${page}: no "Position:" in the header`);
  const headerText = words
    .filter((w) => w.y > 50 && w.y < positionY + 3)
    .sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x)
    .map((w) => w.text)
    .join(" ");
  const m =
    /^(.+?) Troop (\S+) (\S+) Date Joined Scouts BSA:\s*(\S*)\s*Rank:\s*(.*?)\s*\((.*?)\) BSA ID: \d+ Position:\s*(.*)$/.exec(
      headerText,
    );
  if (!m) throw new Error(`page ${page}: header not recognized`);
  const [, name, , , joined, rank, , pos] = m as unknown as string[];
  const joinedDate = DATE.exec(joined!);
  const scout: ScoutRecord = {
    name: name!,
    joined: joinedDate ? iso(joinedDate) : null,
    headerRank: rank!.trim() || null,
    // "Scribe 01/30/2023 Instructor 05/01/2026": each position ends with its start date.
    position:
      pos!
        .split(/\s*\d\d\/\d\d\/\d{4}\s*/)
        .filter(Boolean)
        .join(", ") || null,
    ranks: [],
    badges: new Map(),
    eagleSlots: [],
  };

  // Lines, column by column: the columns run on from one to the next.
  const columns: Word[][] = [[], [], []];
  for (const w of words) {
    if (w.y < positionY + 8) continue;
    columns[w.x < 215 ? 0 : w.x < 403 ? 1 : 2]!.push(w);
  }
  const rows: { col: number; words: Word[] }[] = [];
  columns.forEach((c, ci) => {
    c.sort((a, b) => a.y - b.y || a.x - b.x);
    let cur: Word[] = [];
    for (const w of c) {
      if (cur.length && w.y - cur[0]!.y > 2.5) {
        rows.push({ col: ci, words: cur });
        cur = [];
      }
      cur.push(w);
    }
    if (cur.length) rows.push({ col: ci, words: cur });
  });

  let cur: RankRecord | null = null;
  let mode: "req" | "mb" | "extra" = "req";
  let after: string | null = null;
  const badge = (nm: string, val: string | null, req: boolean) => {
    let b = scout.badges.get(nm);
    if (!b) {
      b = { name: nm, date: null, pct: null, pending: false, eagle: false };
      scout.badges.set(nm, b);
    }
    if (req) b.eagle = true;
    const d = val ? DATE.exec(val) : null;
    const p = val ? PCT.exec(val) : null;
    if (d) {
      b.date = iso(d);
      b.pending = Boolean(d[4]);
    } else if (p) b.pct = Number(p[1]);
  };

  for (const row of rows) {
    let ws = [...row.words].sort((a, b) => a.x - b.x);
    let toks = ws.map((w) => w.text);
    const txt = toks.join(" ");
    if (txt.startsWith("* Items") || /SCAN|ADVANCEMENT|ref:|PD-/.test(txt))
      continue;
    const x0First = ws[0]!.x - COLUMN_X[row.col]!;
    const blankSlot =
      cur?.rank === "Eagle" && mode === "mb" && x0First > 15 && x0First < 30;
    if (toks.every((t) => BLANK.test(t)) && !blankSlot) continue;

    let val: string | null = null;
    if (toks.length > 1 && toks.at(-1) === "*" && DATE.test(toks.at(-2)!)) {
      ws = ws.slice(0, -1);
      toks = toks.slice(0, -1);
      toks[toks.length - 1] += "*";
    }
    const last = toks.at(-1)!;
    if (DATE.test(last) || PCT.test(last) || BLANK.test(last)) {
      val = BLANK.test(last) ? null : last;
      ws = ws.slice(0, -1);
      toks = toks.slice(0, -1);
    }
    if (!toks.length) {
      toks = ["_"];
      ws = [{ x: COLUMN_X[row.col]! + 22, y: 0, text: "_" }];
    }
    const x0 = ws[0]!.x - COLUMN_X[row.col]!;
    const body = toks.join(" ");
    const dated = val ? DATE.exec(val) : null;

    if (x0 < 5 && (RANKS as readonly string[]).includes(body)) {
      cur = {
        rank: body as RankRecord["rank"],
        earned: dated ? iso(dated) : null,
        reqs: [],
      };
      scout.ranks.push(cur);
      mode = "req";
      continue;
    }
    if (body === "Additional Earned Merit Badges") {
      mode = "extra";
      continue;
    }
    if (!cur) throw new Error(`${scout.name}: "${txt}" before any Rank`);
    if (x0 < 5 && REQ_ID.test(toks[0]!) && toks.length > 1) {
      const label = toks.slice(1).join(" ");
      cur.reqs.push({
        id: toks[0]!,
        label,
        date: dated ? iso(dated) : null,
        pending: Boolean(dated?.[4]),
        parent: toks[0]!.endsWith("."),
      });
      mode = "req";
      after = null;
      if (/erit/.test(label) && ["Star", "Life", "Eagle"].includes(cur.rank))
        mode = "mb";
      continue;
    }

    // A merit badge line.
    if (mode === "req" || x0 <= 15)
      throw new Error(`${scout.name}: unexpected line "${txt}" in ${cur.rank}`);
    if (toks.at(-1)!.endsWith("*"))
      toks[toks.length - 1] = toks.at(-1)!.slice(0, -1);
    const req = toks.at(-1) === "#";
    const nm = (req ? toks.slice(0, -1) : toks).join(" ");
    if (cur.rank === "Eagle" && mode === "mb") {
      if (BLANK.test(nm)) {
        const alts = after ? SLOT_AFTER[after] : undefined;
        if (!alts)
          throw new Error(
            `${scout.name}: blank Eagle badge slot after ${after}`,
          );
        scout.eagleSlots.push({ alts, filled: null, val });
        after = after === "Pers. Fitness" ? "slot1" : null;
        continue;
      }
      if (
        after &&
        ["Pers. Fitness", "slot1", "Personal Mgmt."].includes(after) &&
        req &&
        !["Personal Mgmt.", "Camping"].includes(nm)
      ) {
        scout.eagleSlots.push({ alts: [nm], filled: nm, val });
        after = after === "Pers. Fitness" ? "slot1" : null;
        badge(nm, val, true);
        continue;
      }
      after = nm;
    }
    if (BLANK.test(nm))
      throw new Error(`${scout.name}: blank badge in ${cur.rank}`);
    badge(nm, val, req);
  }

  // A blank slot with a date or % belongs to the Eagle badge listed elsewhere
  // whose value matches.
  for (const slot of scout.eagleSlots) {
    if (slot.filled) continue;
    const d = slot.val ? DATE.exec(slot.val) : null;
    const p = slot.val ? PCT.exec(slot.val) : null;
    const cands = [...scout.badges.values()].filter(
      (b) =>
        b.eagle && slot.alts.some((a) => b.name.slice(0, 5) === a.slice(0, 5)),
    );
    const exact = cands.filter(
      (b) => (d && b.date === iso(d)) || (p && b.pct === Number(p[1])),
    );
    const pick = exact.length ? exact : slot.val ? [] : cands;
    if (pick[0]) slot.filled = pick[0].name;
  }
  return scout;
}

// Problems worth stopping for before the page is rebuilt.
export function checkReport(report: Report): string[] {
  const problems: string[] = [];
  if (!report.scouts.length) problems.push("no Scouts found");
  for (const s of report.scouts) {
    const ranks = s.ranks.map((r) => r.rank).join(",");
    if (ranks !== RANKS.join(","))
      problems.push(`${s.name}: Rank sections are ${ranks}`);
    let top: string | null = null;
    for (const r of s.ranks) if (r.earned) top = r.rank;
    if (top !== s.headerRank)
      problems.push(
        `${s.name}: header says ${s.headerRank ?? "no Rank"}, dates say ${top ?? "no Rank"}`,
      );
    if (s.eagleSlots.length !== 3)
      problems.push(
        `${s.name}: ${s.eagleSlots.length} Eagle choice slots, expected 3`,
      );
  }
  return problems;
}
