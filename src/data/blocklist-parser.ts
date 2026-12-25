// Parsing of the chrome-mal-ids plain-text feed. Shared by the extension, the
// snapshot generator and the CI feed check, so a feed the extension would
// reject can never look healthy in CI. Keep this module free of value imports:
// the Node scripts load it directly through type stripping.

/** One Chrome Web Store ID per line, optionally followed by a "# name" comment. */
const ID_LINE = /^([a-p]{32})(?:\s|$)/;
const GENERATED_HEADER = /^# Generated:\s*(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC\s*$/;
const TOTAL_HEADER = /^# Total:\s*(\d+)\b/;

// Reject obviously-wrong responses before they overwrite a good cache. The feed
// is ~0.7 MB for ~9,600 IDs; CI warns long before growth reaches this limit.
export const MAX_BLOCKLIST_CHARS = 10_000_000;

export interface ParsedBlocklist {
  ids: string[];
  // When the publisher generated the list (epoch ms), or null if not stated.
  generatedAt: number | null;
}

/**
 * Parse `data/current-list.txt`. Throws on anything that does not look like a
 * complete list, so a bad response is treated as a failed fetch (keeping the
 * last good list) instead of silently shrinking coverage.
 *
 * Plain text has no closing bracket to reveal a truncated body, so the count is
 * checked against the "# Total:" header and against `minCount`.
 */
export function parseBlocklistText(
  text: string,
  minCount = 1
): ParsedBlocklist {
  if (text.length > MAX_BLOCKLIST_CHARS) {
    throw new Error(`Blocklist response too large: ${text.length} chars`);
  }

  const ids = new Set<string>();
  let generatedAt: number | null = null;
  let declaredTotal: number | null = null;

  for (const line of text.split(/\r?\n/)) {
    const id = ID_LINE.exec(line)?.[1];
    if (id !== undefined) {
      ids.add(id);
      continue;
    }
    // Headers precede the first ID; ignore look-alikes further down.
    if (ids.size > 0) continue;
    const generated = GENERATED_HEADER.exec(line);
    if (generated) {
      const parsed = Date.parse(`${generated[1]}T${generated[2]}:00Z`);
      generatedAt = Number.isNaN(parsed) ? null : parsed;
      continue;
    }
    const total = TOTAL_HEADER.exec(line);
    if (total) declaredTotal = Number(total[1]);
  }

  if (ids.size === 0) {
    throw new Error("Blocklist response contained no valid extension IDs");
  }
  if (declaredTotal !== null && ids.size < declaredTotal * 0.99) {
    throw new Error(
      `Blocklist response is incomplete: ${ids.size} of ${declaredTotal} IDs`
    );
  }
  if (ids.size < minCount) {
    throw new Error(
      `Blocklist response is implausibly small: ${ids.size} IDs (expected at least ${minCount})`
    );
  }

  return { ids: [...ids], generatedAt };
}
