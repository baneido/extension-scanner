#!/usr/bin/env node
// Create the key pair for the verdict feed. The private key goes to standard
// output so it can be piped into the secret store without being displayed:
//   node scripts/generate-verdict-key.mjs | gh secret set VERDICT_SIGNING_KEY
if (process.stdout.isTTY) {
  console.error(
    "Pipe this into the secret store so the private key is not displayed:\n  node scripts/generate-verdict-key.mjs | gh secret set VERDICT_SIGNING_KEY"
  );
  process.exit(2);
}
const { publicKey, privateKey } = await crypto.subtle.generateKey(
  "Ed25519",
  true,
  ["sign", "verify"]
);
const base64 = async (format, key) =>
  Buffer.from(await crypto.subtle.exportKey(format, key)).toString("base64");
process.stdout.write(await base64("pkcs8", privateKey));
console.error(
  `Set VERDICT_FEED_PUBLIC_KEY in src/shared/constants.ts to:\n${await base64("raw", publicKey)}`
);
