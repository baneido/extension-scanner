// Fetches and parses the live feed with the extension's own URL and parser, so
// the scripts cannot succeed on a feed the shipped extension would reject.
import { BLOCKLIST_SOURCE_URL } from "../src/shared/constants.ts";
import { parseBlocklistText } from "../src/data/blocklist-parser.ts";

export async function fetchFeed(minCount) {
  process.stdout.write(`Fetching ${BLOCKLIST_SOURCE_URL}\n`);
  const res = await fetch(BLOCKLIST_SOURCE_URL);
  if (!res.ok) throw new Error(`Fetch failed: HTTP ${res.status}`);
  const text = await res.text();
  return { ...parseBlocklistText(text, minCount), chars: text.length };
}
