#!/usr/bin/env node
// Analyze an extension's contents without running it:
//   npm run analyze -- <folder | .crx | .zip | store ID>
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { analyzePackage } from "../analyzer/analyze.ts";
import { readPackage } from "../analyzer/package-reader.ts";
import { downloadFromStore } from "./store-download.mjs";

function readFolder(folder) {
  return new Map(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((path) => [
        relative(folder, path).split(sep).join("/"),
        readFileSync(path),
      ])
  );
}

async function load(target) {
  if (/^[a-p]{32}$/.test(target)) {
    const pkg = await downloadFromStore(target);
    if (!pkg) throw new Error("The Chrome Web Store does not offer this ID");
    return pkg.files;
  }
  if (statSync(target).isDirectory()) return readFolder(target);
  return (await readPackage(readFileSync(target))).files;
}

const target = process.argv[2];
if (!target) {
  console.error("Usage: npm run analyze -- <folder | .crx | .zip | store ID>");
  process.exit(2);
}
try {
  console.log(JSON.stringify(analyzePackage(await load(target)), null, 2));
} catch (error) {
  console.error(`Could not analyze ${target}: ${error?.message ?? error}`);
  process.exit(1);
}
