import {
  FETCH_TIMEOUT_MS,
  STORAGE_KEYS,
  VERDICT_FEED_INTERVAL_MS,
  VERDICT_FEED_PUBLIC_KEY,
  VERDICT_FEED_URL,
} from "../shared/constants.ts";

/** A person's conclusion after the contents of an extension were analyzed. */
export interface ReviewedVerdict {
  id: string;
  // Affected versions; absent when every version is.
  versions?: string[];
  level: "malicious" | "suspicious";
  reason: string;
}

export interface VerdictFeed {
  generatedAt: number;
  verdicts: ReviewedVerdict[];
}

interface StoredFeed {
  feed: VerdictFeed | null;
  lastAttemptAt: number;
}

/**
 * The reviewed verdicts, refreshed when due. The whole list is downloaded and
 * matched here, so nobody learns which extensions are installed. It is used
 * only if signed with our key: whoever hosts or relays it cannot accuse or
 * clear an extension.
 */
export async function getVerdictFeed(
  publicKey: string = VERDICT_FEED_PUBLIC_KEY
): Promise<VerdictFeed | null> {
  if (!publicKey) return null; // No key published yet: feature is off.

  const data = await chrome.storage.local.get(STORAGE_KEYS.VERDICT_FEED);
  const stored = (data[STORAGE_KEYS.VERDICT_FEED] as StoredFeed | undefined) ?? {
    feed: null,
    lastAttemptAt: 0,
  };
  const now = Date.now();
  const age = now - stored.lastAttemptAt;
  if (age >= 0 && age < VERDICT_FEED_INTERVAL_MS) return stored.feed;

  let feed = stored.feed;
  try {
    const response = await fetch(VERDICT_FEED_URL, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const fetched = await openFeed(await response.text(), publicKey);
    // An old list is still correctly signed; do not let it replace a newer one.
    if (!feed || fetched.generatedAt >= feed.generatedAt) feed = fetched;
  } catch (error) {
    console.warn("[ExtScanner] Could not refresh the verdict feed:", error);
  }
  const next: StoredFeed = { feed, lastAttemptAt: now };
  await chrome.storage.local.set({ [STORAGE_KEYS.VERDICT_FEED]: next });
  return feed;
}

/** Check the signature and return the content; throws if either is wrong. */
export async function openFeed(
  text: string,
  publicKey: string
): Promise<VerdictFeed> {
  const { payload, signature } = JSON.parse(text) as Record<string, unknown>;
  if (typeof payload !== "string" || typeof signature !== "string") {
    throw new Error("Verdict feed is malformed");
  }
  const key = await crypto.subtle.importKey(
    "raw",
    fromBase64(publicKey),
    "Ed25519",
    false,
    ["verify"]
  );
  const valid = await crypto.subtle.verify(
    "Ed25519",
    key,
    fromBase64(signature),
    new TextEncoder().encode(payload)
  );
  if (!valid) throw new Error("Verdict feed signature is invalid");
  return JSON.parse(payload) as VerdictFeed;
}

export function findVerdict(
  feed: VerdictFeed | null,
  id: string,
  version: string
): ReviewedVerdict | undefined {
  return feed?.verdicts.find(
    (verdict) =>
      verdict.id === id &&
      (!verdict.versions || verdict.versions.includes(version))
  );
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0));
}
