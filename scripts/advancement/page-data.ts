// Turns a parsed report into the compact data the page reads: the
// Requirement catalog per Rank, and per Scout their Rank dates, signed-off
// Requirements, Eagle-required badges and other badges.

import { RANKS, type Badge, type ScoutRecord } from "./report";

export type CatalogEntry = [id: string, label: string, parent: 0 | 1];

export type PageRank = {
  l: Record<string, string>; // labels this Scout's record words differently
  e: string | null; // date earned
  q: Record<string, string>; // id -> date, "*" prefix when pending approval
  ids: string[];
};

// [name, date, pct, pending]
export type PageEagleBadge = [string, string | null, number | null, 0 | 1];
// [name, date, pct, pending, eagleRequired]
export type PageBadge = [string, string | null, number | null, 0 | 1, 0 | 1];

export type PageScout = {
  n: string;
  j: string | null;
  pos: string | null;
  r: PageRank[];
  er: (PageEagleBadge | null)[];
  b: PageBadge[];
};

export type PageData = {
  ranks: string[];
  cat: CatalogEntry[][];
  scouts: PageScout[];
};

// The Eagle-required badge columns, in page order; numbers are the choice
// slots (Emergency Prep./Lifesaving, Environmental Sci./Sustainability,
// Swimming/Hiking/Cycling).
const EAGLE_COLUMNS = [
  "First Aid",
  "Cit. in Comm.",
  "Cit. in Nation",
  "Citizenship in Society",
  "Cit. in World",
  "Communication",
  "Cooking",
  "Pers. Fitness",
  0,
  1,
  "Personal Mgmt.",
  2,
  "Camping",
  "Family Life",
] as const;

export function toPageData(
  records: ScoutRecord[],
  exclude: string[] = [],
): PageData {
  const skip = new Set(exclude);
  const scouts = records.filter((s) => !skip.has(s.name));

  // Catalog: ids in report order, taken from the Scouts with the longest
  // lists first; each label is the wording most records use.
  const byLength = (k: number) =>
    [...scouts].sort(
      (a, b) => b.ranks[k]!.reqs.length - a.ranks[k]!.reqs.length,
    );
  const cat = RANKS.map((_, k) => {
    const order: string[] = [];
    const labels = new Map<string, Map<string, number>>();
    const parent = new Map<string, boolean>();
    for (const s of byLength(k)) {
      for (const q of s.ranks[k]!.reqs) {
        if (!order.includes(q.id)) order.push(q.id);
        const counts = labels.get(q.id) ?? new Map<string, number>();
        counts.set(q.label, (counts.get(q.label) ?? 0) + 1);
        labels.set(q.id, counts);
        parent.set(q.id, q.parent);
      }
    }
    return order.map((id): CatalogEntry => {
      let best = "";
      let most = 0;
      for (const [label, n] of labels.get(id)!) {
        if (n > most) [best, most] = [label, n];
      }
      return [id, best, parent.get(id) ? 1 : 0];
    });
  });

  return {
    ranks: [...RANKS],
    cat,
    scouts: scouts.map((s) => {
      const badge = (nm: string): PageEagleBadge | null => {
        const b = s.badges.get(nm);
        return b ? [b.name, b.date, b.pct, b.pending ? 1 : 0] : null;
      };
      const er = EAGLE_COLUMNS.map((col): PageEagleBadge | null => {
        if (typeof col === "string") return badge(col);
        const slot = s.eagleSlots[col];
        if (slot?.filled) return badge(slot.filled);
        const v = slot?.val ?? "";
        if (v.endsWith("%")) return ["", null, Number(v.slice(0, -1)), 0];
        if (v)
          return [
            "",
            `${v.slice(6, 10)}-${v.slice(0, 2)}-${v.slice(3, 5)}`,
            null,
            v.endsWith("*") ? 1 : 0,
          ];
        return ["", null, null, 0];
      });
      return {
        n: s.name,
        j: s.joined,
        pos: s.position,
        r: s.ranks.map((r, k) => {
          const base = new Map(cat[k]!.map((c) => [c[0], c[1]]));
          const l: Record<string, string> = {};
          const q: Record<string, string> = {};
          for (const x of r.reqs) {
            if (x.label !== base.get(x.id)) l[x.id] = x.label;
            if (x.date) q[x.id] = (x.pending ? "*" : "") + x.date;
          }
          return { l, e: r.earned, q, ids: r.reqs.map((x) => x.id) };
        }),
        er,
        b: [...s.badges.values()]
          .filter((b: Badge) => b.date || b.pct) // a 0% badge has not been started
          .map((b): PageBadge => [
            b.name,
            b.date,
            b.pct,
            b.pending ? 1 : 0,
            b.eagle ? 1 : 0,
          ]),
      };
    }),
  };
}
