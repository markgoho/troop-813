// bun scripts/advancement/cli.ts <report.pdf> [--date yyyy-mm-dd] [--refresh-words]
//
// Rebuilds the advancement page from a new report. Everything it reads and
// writes lives in the gitignored .advancement/ folder (see README.md).

import { checkReport, parseReport } from "./report";
import { toPageData, type PageData } from "./page-data";
import { fetchWords, type WordsFile } from "./words";
import { renderPage } from "./page";
import { summarizeChanges } from "./changes";

const DIR = `${import.meta.dir}/../../.advancement`;
const path = (...p: string[]) => [DIR, ...p].join("/");

const args = Bun.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const pdf = args.find(
  (a, i) => !a.startsWith("--") && args[i - 1] !== "--date",
);
if (!pdf) {
  console.error(
    "Usage: bun scripts/advancement/cli.ts <report.pdf> [--date yyyy-mm-dd] [--refresh-words]",
  );
  process.exit(2);
}

const configFile = Bun.file(path("config.json"));
const config: { exclude: string[] } = (await configFile.exists())
  ? await configFile.json()
  : { exclude: [] };

const tsv = await Bun.$`pdftotext -tsv ${pdf} -`.text();
const report = parseReport(tsv);
const problems = checkReport(report);
if (problems.length) {
  console.error("The report doesn't read cleanly, so nothing was rebuilt:");
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
const date = option("date") ?? report.date;
if (!date || !/^\d{4}-\d\d-\d\d$/.test(date)) {
  console.error("No report date found on the PDF. Pass --date yyyy-mm-dd.");
  process.exit(1);
}

const names = new Set(report.scouts.map((s) => s.name));
const data = toPageData(report.scouts, config.exclude);

// Requirement wording: reuse the saved copy unless the catalog has a
// Requirement it doesn't cover.
const wordsFile = Bun.file(path("words.json"));
let words: WordsFile | null = (await wordsFile.exists())
  ? await wordsFile.json()
  : null;
const uncovered = data.cat.some((entries, k) =>
  entries.some(([id, , parent]) => !parent && !words?.words[k]?.[id]),
);
if (!words || uncovered || flag("refresh-words")) {
  const fetched = await fetchWords(data.cat);
  words = {
    fetched: new Date().toLocaleDateString("en-CA"),
    words: fetched.words,
  };
  await Bun.write(wordsFile, JSON.stringify(words));
  if (fetched.missing.length)
    console.log(
      `No scouting.university wording for: ${fetched.missing.join(", ")}`,
    );
}

const previousFile = Bun.file(path("data.json"));
const previous: { date: string; data: PageData } | null =
  (await previousFile.exists()) ? await previousFile.json() : null;

const template = await Bun.file(`${import.meta.dir}/template.html`).text();
const html = renderPage(template, data, words.words, {
  report: date,
  words: words.fetched,
});

const snapshot = JSON.stringify({ date, data });
await Bun.write(path("data.json"), snapshot);
await Bun.write(path("history", `${date}.json`), snapshot);
const saved = path("reports", `${date}.pdf`);
if (!(await Bun.file(saved).exists())) await Bun.write(saved, Bun.file(pdf));
const out = path("build", "trail-to-eagle.html");
await Bun.write(out, html);

console.log(
  `Report of ${date}: ${report.scouts.length} Scouts, ${data.scouts.length} on the page.`,
);
const stale = config.exclude.filter((n) => !names.has(n));
if (stale.length)
  console.log(`Excluded but not on this report: ${stale.join(", ")}`);
if (previous && previous.date !== date) {
  const changes = summarizeChanges(previous.data, data);
  console.log(`\nChanges since ${previous.date}:`);
  console.log(
    changes.length ? changes.map((c) => `  - ${c}`).join("\n") : "  none",
  );
}
console.log(`\nBuilt ${out}`);
