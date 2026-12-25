#!/usr/bin/env node
// Analyze every watched extension and note what changed since the last run:
//   node scripts/watch-extensions.mjs <reports folder> <notes file>
// The notes file is written only when a person should look at something.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { analyzePackage, compareReports } from "../analyzer/analyze.ts";
import { KNOWN_EXTENSIONS } from "../src/data/known-extensions.ts";
import { downloadFromStore } from "./store-download.mjs";

const [reportsDir, notesFile] = process.argv.slice(2);
if (!reportsDir || !notesFile) {
  console.error("Usage: watch-extensions.mjs <reports folder> <notes file>");
  process.exit(2);
}
mkdirSync(reportsDir, { recursive: true });

const watchlist = JSON.parse(
  readFileSync(new URL("../analyzer/watchlist.json", import.meta.url), "utf8")
);
const ids = new Set([
  ...KNOWN_EXTENSIONS.flatMap((known) => known.ids),
  ...watchlist.ids,
]);

const sections = [];
let analyzed = 0;
let failed = 0;
for (const id of ids) {
  try {
    const pkg = await downloadFromStore(id);
    if (!pkg) {
      console.log(`${id}: not in the Chrome Web Store`);
      continue;
    }
    const report = analyzePackage(pkg.files);
    const file = join(reportsDir, `${id}.json`);
    const before = existsSync(file)
      ? JSON.parse(readFileSync(file, "utf8"))
      : null;
    analyzed++;
    console.log(`${id}: ${report.name} ${report.version}, score ${report.score}`);

    // The first report is the baseline: there is nothing to compare with yet.
    const notes = before ? compareReports(before, report) : [];
    if (notes.length > 0) {
      sections.push(
        [
          `${id} ${report.name}`,
          `${before.version} -> ${report.version}, score ${before.score} -> ${report.score}`,
          ...notes.map((note) => `- ${note}`),
        ].join("\n")
      );
    }
    writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
  } catch (error) {
    failed++;
    console.log(`::warning::${id}: ${error?.message ?? error}`);
  }
}

if (sections.length > 0) {
  // Names and file names are chosen by the extension's author. Shown as code,
  // they cannot mention people or pose as part of the issue.
  const body = sections.join("\n\n").replaceAll("`", "'");
  writeFileSync(
    notesFile,
    `Updates to watched extensions changed something worth a look. This is not an accusation; see docs/analysis.md for how to review.\n\n\`\`\`\`text\n${body}\n\`\`\`\`\n`
  );
}
console.log(`Analyzed ${analyzed}, failed ${failed}, to review ${sections.length}`);
if (analyzed === 0) process.exit(1);
