import type { ReviewedVerdict } from "../src/data/verdict-feed.ts";

/** Validate the reviewed verdicts before they are signed. */
export function checkVerdicts(input: unknown): ReviewedVerdict[] {
  if (!Array.isArray(input)) throw new Error("Verdicts must be a list");
  const seen = new Set<string>();
  for (const verdict of input as Array<Partial<ReviewedVerdict>>) {
    const { id = "", versions, level, reason } = verdict;
    const fail = (problem: string) => {
      throw new Error(`Verdict for "${id}": ${problem}`);
    };
    if (!/^[a-p]{32}$/.test(id)) fail("not an extension ID");
    if (seen.has(id)) fail("listed twice");
    seen.add(id);
    if (level !== "malicious" && level !== "suspicious") fail("unknown level");
    if (typeof reason !== "string" || reason.length < 10) fail("needs a reason");
    if (
      versions !== undefined &&
      !(
        Array.isArray(versions) &&
        versions.length > 0 &&
        versions.every((v) => /^\d+(\.\d+){0,3}$/.test(v))
      )
    ) {
      fail("versions must be a non-empty list, or left out for all");
    }
  }
  return input as ReviewedVerdict[];
}
