// What changed between two reports, for a quick read before publishing.

import type { PageData, PageScout } from "./page-data";

const RANK_INDEX = (s: PageScout) => {
  let top = -1;
  s.r.forEach((r, k) => {
    if (r.e) top = k;
  });
  return top;
};

const signed = (s: PageScout) =>
  new Map(
    s.r.flatMap((r, k) =>
      Object.entries(r.q).map(([id, v]) => [`${k}:${id}`, v] as const),
    ),
  );

export function summarizeChanges(before: PageData, after: PageData): string[] {
  const lines: string[] = [];
  const old = new Map(before.scouts.map((s) => [s.n, s]));
  const now = new Set(after.scouts.map((s) => s.n));
  for (const s of after.scouts) {
    const p = old.get(s.n);
    if (!p) {
      lines.push(`${s.n}: new on the report`);
      continue;
    }
    const parts: string[] = [];
    const [was, is] = [RANK_INDEX(p), RANK_INDEX(s)];
    if (is > was)
      parts.push(`earned ${after.ranks.slice(was + 1, is + 1).join(", ")}`);
    if (is < was)
      parts.push(
        `Rank went from ${after.ranks[was]} to ${after.ranks[is] ?? "none"}`,
      );
    const [a, b] = [signed(p), signed(s)];
    let added = 0;
    let approved = 0;
    for (const [key, v] of b) {
      const prev = a.get(key);
      if (!prev) added++;
      else if (prev.startsWith("*") && !v.startsWith("*")) approved++;
    }
    if (added)
      parts.push(`${added} Requirement${added > 1 ? "s" : ""} signed off`);
    if (approved) parts.push(`${approved} approved`);
    const hadBadge = new Set(p.b.filter((x) => x[1] && !x[3]).map((x) => x[0]));
    const newBadges = s.b.filter((x) => x[1] && !x[3] && !hadBadge.has(x[0]));
    if (newBadges.length)
      parts.push(`merit badges: ${newBadges.map((x) => x[0]).join(", ")}`);
    if (parts.length) lines.push(`${s.n}: ${parts.join("; ")}`);
  }
  for (const s of before.scouts)
    if (!now.has(s.n)) lines.push(`${s.n}: no longer on the report`);
  return lines;
}
