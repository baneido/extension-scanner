#!/usr/bin/env node
// Daily health check of the live blocklist feed. Fails when the shipped
// extension could not use it, and warns on conditions that lead there.
import { MAX_BLOCKLIST_CHARS } from "../src/data/blocklist-parser.ts";
import { BLOCKLIST_SOURCE_STALE_AFTER_MS } from "../src/shared/constants.ts";
import { BLOCKLIST_SNAPSHOT_IDS } from "../src/data/blocklist-snapshot.generated.ts";
import { fetchFeed } from "./blocklist-feed.mjs";

try {
  const { ids, generatedAt, chars } = await fetchFeed(
    Math.floor(BLOCKLIST_SNAPSHOT_IDS.length / 2)
  );
  const published =
    generatedAt === null ? "unknown" : new Date(generatedAt).toISOString();
  process.stdout.write(
    `OK: ${ids.length} IDs, ${chars} chars (limit ${MAX_BLOCKLIST_CHARS}), published ${published}\n`
  );
  if (chars > MAX_BLOCKLIST_CHARS / 2) {
    process.stdout.write(
      "::warning::Blocklist feed is past half of MAX_BLOCKLIST_CHARS; raise the limit in a release before it is reached.\n"
    );
  }
  if (generatedAt === null) {
    process.stdout.write(
      "::warning::Blocklist feed no longer states its generation date; the format may have changed.\n"
    );
  } else if (Date.now() - generatedAt > BLOCKLIST_SOURCE_STALE_AFTER_MS) {
    process.stdout.write(
      `::warning::Blocklist publisher has not released since ${published}.\n`
    );
  }
} catch (err) {
  process.stdout.write(
    `::error::Shipped extension cannot use the live blocklist feed: ${err?.message ?? err}\n`
  );
  process.exit(1);
}
