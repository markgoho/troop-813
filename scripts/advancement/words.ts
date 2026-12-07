// Requirement wording from scouting.university, shown in the page's side
// panel. Only the requirement text itself is kept, never the site's guide
// articles, which are its own work.

import type { CatalogEntry } from "./page-data";

export const RANK_SLUGS = [
  "scout",
  "tenderfoot",
  "second-class",
  "first-class",
  "star",
  "life",
  "eagle",
];

// Per Rank: id -> [page title, paragraphs]
export type Words = Record<string, [string, string[]]>[];

export type WordsFile = { fetched: string; words: Words };

const BULLET = "• ";

function clean(s: string): string {
  return s
    .replace(/\[\^\d+\]/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replaceAll("**", "")
    .replaceAll("*", "")
    .replaceAll("\\", "")
    .replace(/\s+([.,;])/g, "$1")
    .replace(/\s*_{3,}/g, "")
    .trim();
}

// Reads one requirement page's markdown (…/guide/req4d/index.md): the title,
// then the quoted requirement, plus the bulleted list that follows when the
// quote ends with a colon.
export function parseRequirementPage(md: string): [string, string[]] | null {
  const title = (md.split("\n")[0] ?? "").replace(/^#\s*/, "").trim();
  const quote = /^> \*\*[\da-z.]+\*\* ?(.*(?:\n>.*)*)/m.exec(md);
  if (!quote) return null;
  const body = quote[1]!
    .replace(/^> ?/gm, "")
    .replace(/^\s*[-*] /gm, `\n\n${BULLET}`);
  const paras = body
    .split("\n\n")
    .map((p) => clean(p.replaceAll("\n", " ")))
    .filter(Boolean);
  if (paras.at(-1)?.endsWith(":")) {
    const rest = md.slice(quote.index + quote[0].length);
    const list = /^\s*((?:[-*] .*\n?)+)/.exec(rest);
    if (list)
      paras.push(
        ...list[1]!
          .trim()
          .split("\n")
          .map((l) => BULLET + clean(l.slice(2))),
      );
  }
  return [title, paras];
}

export async function fetchWords(
  cat: CatalogEntry[][],
  get: (url: string) => Promise<string | null> = async (url) => {
    const res = await fetch(url);
    return res.ok ? res.text() : null;
  },
): Promise<{ words: Words; missing: string[] }> {
  const missing: string[] = [];
  const words: Words = [];
  for (const [k, entries] of cat.entries()) {
    const slug = RANK_SLUGS[k]!;
    const byId: Words[number] = {};
    for (const [id, , parent] of entries) {
      if (parent) continue; // group headings have no page of their own
      const md = await get(
        `https://scouting.university/scouts-bsa/ranks/${slug}/guide/req${id}/index.md`,
      );
      const parsed = md ? parseRequirementPage(md) : null;
      if (parsed) byId[id] = parsed;
      else missing.push(`${slug} ${id}`);
    }
    words.push(byId);
  }
  return { words, missing };
}
