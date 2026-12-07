// Fills the page template with the report's data and the requirement wording.

import type { PageData } from "./page-data";
import type { Words } from "./words";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export const longDate = (iso: string) =>
  `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`;

// JSON that is safe inside an inline <script>.
const inline = (v: unknown) =>
  JSON.stringify(v)
    .replaceAll("<", "\\u003c")
    .replaceAll(" ", "\\u2028")
    .replaceAll(" ", "\\u2029");

export function renderPage(
  template: string,
  data: PageData,
  words: Words,
  dates: { report: string; words: string },
): string {
  const fill: [string, string][] = [
    ["/*DATA*/null", inline(data)],
    ["/*WORDS*/null", inline(words)],
    ["{{REPORT_DATE}}", longDate(dates.report)],
    ["{{WORDS_DATE}}", longDate(dates.words)],
  ];
  let html = template.replace(/^<!--[^]*?-->\n/, "");
  for (const [mark, value] of fill) {
    if (!html.includes(mark)) throw new Error(`template has no ${mark}`);
    html = html.replaceAll(mark, () => value);
  }
  return `<!DOCTYPE html>\n${html}`;
}
