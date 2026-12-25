import { appendFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import benign from "./benign.json";
import { MALICIOUS_CASES } from "./malicious";
import { makeExt } from "../fixtures";
import { scoreExtension } from "../../src/scoring/engine";
import { setBlocklistData } from "../../src/scoring/rules/blocklist";
import type { ScoredExtension } from "../../src/shared/types";

// Measures the verdicts rather than the points: which honest extensions would
// be accused, and which attack patterns would go unnoticed. The honest ones are
// real manifests (see each entry's source).

const warned = (ext: ScoredExtension) => ext.riskLevel !== "green";

const benignResults = () =>
  benign.map(({ source: _source, allSitesAccess, ...info }) =>
    scoreExtension(makeExt(info), { allSitesAccess })
  );
const maliciousResults = () =>
  MALICIOUS_CASES.map((c) => ({
    ...c,
    scored: scoreExtension(makeExt(c.ext), c.context),
  }));

describe("detection accuracy", () => {
  beforeAll(() => setBlocklistData(new Map()));

  it.each(benign)("does not accuse $name", ({ name }) => {
    const scored = benignResults().find((ext) => ext.name === name)!;
    expect(scored.verdict).toMatch(/^(ok|powerful)$/);
  });

  it.each(MALICIOUS_CASES)("$name", ({ name, knownMiss }) => {
    const { scored } = maliciousResults().find((c) => c.name === name)!;
    // A known miss that starts being caught should lose its marker.
    expect(warned(scored)).toBe(knownMiss === undefined);
  });

  afterAll(() => {
    const accused = benignResults().filter(warned).length;
    const cases = maliciousResults();
    const missed = cases.filter((c) => !warned(c.scored));
    const report = [
      "## Detection accuracy",
      "",
      `- Honest extensions accused: ${accused} of ${benign.length}`,
      `- Attack patterns missed: ${missed.length} of ${cases.length}`,
      ...missed.map((c) => `  - ${c.name} (${c.knownMiss ?? "regression"})`),
      "",
    ].join("\n");
    console.log(report);
    const summaryFile = process.env["GITHUB_STEP_SUMMARY"];
    if (summaryFile) appendFileSync(summaryFile, report);
  });
});
