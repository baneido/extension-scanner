#!/usr/bin/env node
// Upload a package to the Chrome Web Store and submit it for review:
//   node scripts/publish-to-store.mjs <zip>
// Needs CWS_SERVICE_ACCOUNT_KEY, CWS_PUBLISHER_ID and CWS_EXTENSION_ID.
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const API = "https://chromewebstore.googleapis.com";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const POLL_MS = 10_000;
const MAX_POLLS = 30;

const zip = process.argv[2];
const {
  CWS_SERVICE_ACCOUNT_KEY,
  CWS_PUBLISHER_ID: publisher,
  CWS_EXTENSION_ID: extension,
} = process.env;
if (!zip || !CWS_SERVICE_ACCOUNT_KEY || !publisher || !extension) {
  console.error(
    "Needs a ZIP, CWS_SERVICE_ACCOUNT_KEY, CWS_PUBLISHER_ID and CWS_EXTENSION_ID"
  );
  process.exit(2);
}
const item = `publishers/${publisher}/items/${extension}`;

async function request(url, init) {
  const res = await fetch(url, init);
  const text = await res.text();
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status} ${text}`);
  return JSON.parse(text);
}

async function getToken() {
  const account = JSON.parse(CWS_SERVICE_ACCOUNT_KEY);
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/chromewebstore",
    aud: TOKEN_URL,
    iat: now,
    exp: now + 600,
  })}`;
  const signature = createSign("RSA-SHA256")
    .update(unsigned)
    .sign(account.private_key, "base64url");
  const { access_token } = await request(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });
  return access_token;
}

try {
  const headers = { Authorization: `Bearer ${await getToken()}` };
  let { uploadState } = await request(`${API}/upload/v2/${item}:upload`, {
    method: "POST",
    headers,
    body: readFileSync(zip),
  });
  // The API documentation uses both names for a pending upload.
  const pending = ["IN_PROGRESS", "UPLOAD_IN_PROGRESS"];
  for (let i = 0; pending.includes(uploadState) && i < MAX_POLLS; i++) {
    await sleep(POLL_MS);
    const status = await request(`${API}/v2/${item}:fetchStatus`, { headers });
    uploadState = status.lastAsyncUploadState;
  }
  if (uploadState !== "SUCCEEDED") {
    throw new Error(`Upload ended as ${uploadState}`);
  }
  const published = await request(`${API}/v2/${item}:publish`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: "{}",
  });
  for (const warning of published.warningInfo?.warnings ?? []) {
    console.log(`::warning::${warning.reason}: ${warning.description}`);
  }
  console.log(`Submitted: ${published.state}`);
} catch (error) {
  console.error(`Publishing failed: ${error?.message ?? error}`);
  process.exit(1);
}
