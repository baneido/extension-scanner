import { KNOWN_EXTENSIONS } from "../../data/known-extensions";
import type { ScoringRule } from "../types";
import type { RuleResult } from "../../shared/types";

// Words that dress up a borrowed name without changing whose it is.
const FILLER_WORDS = new Set(
  "a the for in on by and with official app addon extension plugin tool chrome google browser edge web new free pro plus premium wallet login password manager version".split(
    " "
  )
);

// Cyrillic and Greek letters that render like Latin ones.
const LOOKALIKES: Record<string, string> = Object.fromEntries(
  [
    ["а", "a"], ["α", "a"], ["в", "b"], ["с", "c"], ["ԁ", "d"], ["е", "e"],
    ["ε", "e"], ["һ", "h"], ["н", "h"], ["і", "i"], ["ι", "i"], ["ј", "j"],
    ["к", "k"], ["κ", "k"], ["ӏ", "l"], ["м", "m"], ["о", "o"], ["ο", "o"],
    ["р", "p"], ["ρ", "p"], ["ѕ", "s"], ["т", "t"], ["τ", "t"], ["у", "y"],
    ["х", "x"], ["χ", "x"],
  ]
);

/** Lowercase Latin words of a title, with lookalike letters unmasked. */
function words(text: string): string[] {
  return [...text.normalize("NFKC").toLowerCase()]
    .map((ch) => LOOKALIKES[ch] ?? ch)
    .join("")
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
}

/** Whether two strings differ by at most one insertion, deletion or swap-in. */
function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const restA = a.slice(i);
  const restB = b.slice(i);
  return (
    restA === restB ||
    restA.slice(1) === restB.slice(1) ||
    restA.slice(1) === restB ||
    restA === restB.slice(1)
  );
}

type Match = "same-name" | "borrows-name" | null;

function matchName(title: string, brand: string, distinctive: boolean): Match {
  const target = words(brand).join("");
  // A title often pairs a name with a tagline: "Dark mode - Dark Reader".
  for (const segment of [title, ...title.split(/\s[-–—|]\s|[:|(),]/)]) {
    const core = words(segment)
      .filter((word) => !FILLER_WORDS.has(word))
      .join("");
    if (core === target) return "same-name";
    // Short names are too close to ordinary words to allow for typos.
    if (target.length >= 8 && withinOneEdit(core, target)) return "same-name";
  }
  if (distinctive && words(title).includes(target)) return "borrows-name";
  return null;
}

export const impersonationRule: ScoringRule = {
  id: "impersonation",
  category: "impersonation",

  evaluate(ext): RuleResult[] {
    // Enterprise builds are often repackaged under their own IDs.
    if (ext.installType === "admin") return [];
    if (KNOWN_EXTENSIONS.some((known) => known.ids.includes(ext.id))) return [];

    for (const known of KNOWN_EXTENSIONS) {
      const match = matchName(ext.name, known.name, known.distinctive ?? false);
      if (match === "same-name") {
        return [
          {
            ruleId: "impersonation-same-name",
            category: "impersonation",
            description: `Named like ${known.name}, but it is not the genuine extension`,
            // Developers do load their own builds of open-source extensions.
            score: ext.installType === "development" ? 10 : 40,
            severity: "critical",
          },
        ];
      }
      if (match === "borrows-name") {
        return [
          {
            ruleId: "impersonation-borrows-name",
            category: "impersonation",
            description: `Uses the name ${known.name}, but is not one of its maker's extensions`,
            score: ext.installType === "development" ? 5 : 20,
            severity: "high",
          },
        ];
      }
    }
    return [];
  },
};
