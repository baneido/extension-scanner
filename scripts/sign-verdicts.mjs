#!/usr/bin/env node
// Sign analyzer/verdicts.json for publication, with VERDICT_SIGNING_KEY:
//   node scripts/sign-verdicts.mjs <output file>
import { readFileSync, writeFileSync } from "node:fs";
import { openFeed } from "../src/data/verdict-feed.ts";
import { VERDICT_FEED_PUBLIC_KEY } from "../src/shared/constants.ts";
import { checkVerdicts } from "../analyzer/verdicts.ts";

const output = process.argv[2];
const secret = process.env.VERDICT_SIGNING_KEY;
if (!output || !secret) {
  console.error("Needs an output file and VERDICT_SIGNING_KEY");
  process.exit(2);
}
const verdicts = checkVerdicts(
  JSON.parse(
    readFileSync(new URL("../analyzer/verdicts.json", import.meta.url), "utf8")
  )
);
const key = await crypto.subtle.importKey(
  "pkcs8",
  Buffer.from(secret.trim(), "base64"),
  "Ed25519",
  false,
  ["sign"]
);
const payload = JSON.stringify({ generatedAt: Date.now(), verdicts });
const signature = Buffer.from(
  await crypto.subtle.sign("Ed25519", key, new TextEncoder().encode(payload))
).toString("base64");
const feed = JSON.stringify({ payload, signature });
// Never publish what the shipped extension would reject.
await openFeed(feed, VERDICT_FEED_PUBLIC_KEY);
writeFileSync(output, feed);
console.log(`Signed ${verdicts.length} verdicts`);
