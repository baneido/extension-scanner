import {
  FETCH_TIMEOUT_MS,
  STORAGE_KEYS,
  THREAT_DETAILS_RETRY_MS,
  THREAT_DETAILS_SOURCE_URL,
} from "../shared/constants";
import type { ThreatDetails } from "../shared/types";

interface StoredDetails {
  // null marks an extension the source had nothing on.
  byId: Record<string, ThreatDetails | null>;
  lastAttemptAt: number;
  // IDs wanted at the last attempt, so a new hit does not wait for the retry.
  requestedIds: string[];
}

const MAX_NOTES_CHARS = 600;

/**
 * Make sure we know what the threat feed says about these blocklisted
 * extensions. Best effort: the details only explain a finding, so a failure is
 * logged and retried a day later.
 */
export async function updateThreatDetails(ids: string[]): Promise<void> {
  const stored = await load();
  const missing = ids.filter((id) => !(id in stored.byId));
  if (missing.length === 0) return;

  const now = Date.now();
  const alreadyTried = missing.every((id) => stored.requestedIds.includes(id));
  const sinceAttempt = now - stored.lastAttemptAt;
  if (
    alreadyTried &&
    sinceAttempt >= 0 &&
    sinceAttempt < THREAT_DETAILS_RETRY_MS
  ) {
    return;
  }

  const byId = { ...stored.byId };
  try {
    const response = await fetch(THREAT_DETAILS_SOURCE_URL, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const found = extractDetails(await response.json(), missing);
    for (const id of missing) byId[id] = found.get(id) ?? null;
  } catch (error) {
    console.warn("[ExtScanner] Could not fetch threat details:", error);
  }
  const next: StoredDetails = {
    byId,
    lastAttemptAt: now,
    requestedIds: missing,
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.THREAT_DETAILS]: next });
}

export async function loadThreatDetails(): Promise<
  Record<string, ThreatDetails | null>
> {
  return (await load()).byId;
}

async function load(): Promise<StoredDetails> {
  const data = await chrome.storage.local.get(STORAGE_KEYS.THREAT_DETAILS);
  return (
    (data[STORAGE_KEYS.THREAT_DETAILS] as StoredDetails | undefined) ?? {
      byId: {},
      lastAttemptAt: 0,
      requestedIds: [],
    }
  );
}

/** Pick the wanted entries out of the feed's JSON, keeping only valid fields. */
export function extractDetails(
  payload: unknown,
  ids: string[]
): Map<string, ThreatDetails> {
  const entries = (payload as { extensions?: unknown } | null)?.extensions;
  if (!Array.isArray(entries)) {
    throw new Error("Threat details had no extensions array");
  }
  const wanted = new Set(ids);
  const found = new Map<string, ThreatDetails>();
  for (const entry of entries as Array<Record<string, unknown> | null>) {
    const id = entry?.["ext_id"];
    if (!entry || typeof id !== "string" || !wanted.has(id)) continue;
    const types = entry["threat_types"];
    const notes = usefulNotes(entry["notes"]);
    found.set(id, {
      threatTypes: Array.isArray(types)
        ? types.filter((t): t is string => typeof t === "string")
        : [],
      confidence:
        entry["classification_divergent"] === true
          ? "disputed"
          : entry["behavioral"] === "malicious"
            ? "confirmed"
            : "reported",
      notes:
        notes && notes.length > MAX_NOTES_CHARS
          ? `${notes.slice(0, MAX_NOTES_CHARS)}…`
          : notes,
      articleUrl: httpsUrl(entry["article"]) ?? httpsUrl(entry["source"]),
      discoveredOn: text(entry["date_discovered"]),
    });
  }
  return found;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** The feed's notes, unless they only say that nobody wrote any yet. */
function usefulNotes(value: unknown): string | undefined {
  const notes = text(value);
  return notes?.startsWith("Stub entry") ? undefined : notes;
}

function httpsUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  return url.protocol === "https:" ? url.href : undefined;
}
