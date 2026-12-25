import {
  FETCH_TIMEOUT_MS,
  BLOCKLIST_SOURCE_URL,
  STORAGE_KEYS,
  BLOCKLIST_UPDATE_INTERVAL_MINUTES,
  BLOCKLIST_RETRY_BASE_MS,
  BLOCKLIST_RETRY_MAX_MS,
} from "../shared/constants";
import type { BlocklistEntry, BlocklistStatus } from "../shared/types";
import {
  FALLBACK_GENERATED_AT,
  FALLBACK_MALICIOUS_IDS,
} from "./blocklist-fallback";
import { parseBlocklistText } from "./blocklist-parser";

const DEFAULT_STATUS: BlocklistStatus = {
  updatedAt: null,
  generatedAt: null,
  count: 0,
  lastFetchOk: false,
  lastAttemptAt: null,
  consecutiveFailures: 0,
};

/** Read the persisted blocklist freshness status (Debt Map F-4). */
export async function getBlocklistStatus(): Promise<BlocklistStatus> {
  const data = await chrome.storage.local.get(STORAGE_KEYS.BLOCKLIST_STATUS);
  const raw = data[STORAGE_KEYS.BLOCKLIST_STATUS] as
    | Partial<BlocklistStatus>
    | undefined;
  return { ...DEFAULT_STATUS, ...(raw ?? {}) };
}

// Serialize status writes through a single chain so concurrent read-modify-write
// calls (e.g. an overlapping periodic-scan and blocklist-update on the same
// alarm tick) cannot clobber each other's fields.
let statusWriteChain: Promise<void> = Promise.resolve();

function recordStatus(
  patch: (current: BlocklistStatus) => Partial<BlocklistStatus>
): Promise<void> {
  const write = statusWriteChain.then(async () => {
    const current = await getBlocklistStatus();
    await chrome.storage.local.set({
      [STORAGE_KEYS.BLOCKLIST_STATUS]: { ...current, ...patch(current) },
    });
  });
  // A failed write must not poison every later one.
  statusWriteChain = write.catch(() => {});
  return write;
}

/** A usable list and the age of its contents. */
interface DatedBlocklist {
  list: Map<string, BlocklistEntry>;
  generatedAt: number;
}

interface CachedBlocklist extends DatedBlocklist {
  updatedAt: number;
}

const SNAPSHOT: DatedBlocklist = {
  list: FALLBACK_MALICIOUS_IDS,
  generatedAt: FALLBACK_GENERATED_AT,
};

/**
 * Prefer whichever list has newer contents. A cache frozen by a long outage
 * must not outrank the newer snapshot shipped in an extension update.
 */
function newerThanSnapshot(candidate: DatedBlocklist | null): DatedBlocklist {
  return candidate && candidate.generatedAt >= SNAPSHOT.generatedAt
    ? candidate
    : SNAPSHOT;
}

/**
 * The blocklist to scan with. Fetches when the cache has expired, unless a
 * recent failure is still being backed off from.
 */
export async function getBlocklist(): Promise<Map<string, BlocklistEntry>> {
  const cached = await loadCachedBlocklist();
  if (cached && !isCacheExpired(cached.updatedAt)) {
    const serving = newerThanSnapshot(cached);
    // Reflect the served list so the freshness indicator is correct even on a
    // profile that never refetches (Debt Map F-4). A failed forced refresh
    // stays visible: serving a cache is not a successful fetch.
    await recordStatus((status) => ({
      updatedAt: cached.updatedAt,
      generatedAt: serving.generatedAt,
      count: serving.list.size,
      lastFetchOk: status.consecutiveFailures === 0,
    }));
    return serving.list;
  }

  if (isBackingOff(await getBlocklistStatus(), Date.now())) {
    const serving = newerThanSnapshot(cached);
    await recordStatus(() => ({
      generatedAt: serving.generatedAt,
      count: serving.list.size,
    }));
    return serving.list;
  }

  return fetchOrFallBack(cached);
}

/**
 * Force-refresh the blocklist from the remote source.
 */
export async function refreshBlocklist(): Promise<
  Map<string, BlocklistEntry>
> {
  return fetchOrFallBack(await loadCachedBlocklist());
}

async function fetchOrFallBack(
  cached: CachedBlocklist | null
): Promise<Map<string, BlocklistEntry>> {
  try {
    const { ids, generatedAt } = await fetchRemoteBlocklist();
    const now = Date.now();
    const fresh: CachedBlocklist = {
      list: toEntries(ids),
      // A list that does not state its age is taken to be current.
      generatedAt: generatedAt ?? now,
      updatedAt: now,
    };
    await saveCachedBlocklist(ids, fresh);
    const serving = newerThanSnapshot(fresh);
    await recordStatus(() => ({
      updatedAt: now,
      generatedAt: serving.generatedAt,
      count: serving.list.size,
      lastFetchOk: true,
      lastAttemptAt: now,
      consecutiveFailures: 0,
    }));
    return serving.list;
  } catch (error) {
    // Logged (not swallowed) so a persistently failing source is visible.
    console.warn(
      "[ExtScanner] Blocklist fetch failed; using cache/fallback:",
      error
    );
    const serving = newerThanSnapshot(cached);
    await recordStatus((status) => ({
      generatedAt: serving.generatedAt,
      count: serving.list.size,
      lastFetchOk: false,
      lastAttemptAt: Date.now(),
      consecutiveFailures: status.consecutiveFailures + 1,
    }));
    return serving.list;
  }
}

/**
 * Whether to skip a fetch because recent attempts failed. The wait doubles per
 * failure; without it, every scan would re-download a feed that cannot be used.
 */
export function isBackingOff(status: BlocklistStatus, now: number): boolean {
  if (status.consecutiveFailures === 0 || status.lastAttemptAt === null) {
    return false;
  }
  const elapsed = now - status.lastAttemptAt;
  if (elapsed < 0) return false; // clock moved backwards
  const wait = Math.min(
    BLOCKLIST_RETRY_BASE_MS * 2 ** (status.consecutiveFailures - 1),
    BLOCKLIST_RETRY_MAX_MS
  );
  return elapsed < wait;
}

function toEntries(ids: Iterable<string>): Map<string, BlocklistEntry> {
  const entry: BlocklistEntry = {
    reason: "Listed in the chrome-mal-ids IOC database",
    source: "chrome-mal-ids (TPCI)",
  };
  const list = new Map<string, BlocklistEntry>();
  for (const id of ids) list.set(id, entry);
  return list;
}

async function fetchRemoteBlocklist() {
  const response = await fetch(BLOCKLIST_SOURCE_URL, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Blocklist fetch failed: ${response.status}`);
  }
  // The list only grows in practice, so one less than half the size of the
  // shipped snapshot is a broken response rather than a mass delisting.
  return parseBlocklistText(
    await response.text(),
    Math.floor(FALLBACK_MALICIOUS_IDS.size / 2)
  );
}

/** Stored cache. Versions up to 0.5.0 stored `[id, entry]` tuples instead. */
interface StoredBlocklist {
  ids: string[];
  generatedAt: number;
}

async function loadCachedBlocklist(): Promise<CachedBlocklist | null> {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.BLOCKLIST_CACHE,
    STORAGE_KEYS.BLOCKLIST_UPDATED_AT,
  ]);

  const raw = data[STORAGE_KEYS.BLOCKLIST_CACHE] as
    | Array<[string, BlocklistEntry]>
    | StoredBlocklist
    | undefined;
  const updatedAt = data[STORAGE_KEYS.BLOCKLIST_UPDATED_AT] as
    | number
    | undefined;

  if (!raw || !updatedAt) return null;

  if (Array.isArray(raw)) {
    // The legacy cache did not record the list's age; it cannot be newer than
    // the moment it was fetched.
    return { list: new Map(raw), generatedAt: updatedAt, updatedAt };
  }
  if (!Array.isArray(raw.ids)) return null;
  return {
    list: toEntries(raw.ids),
    generatedAt: raw.generatedAt,
    updatedAt,
  };
}

async function saveCachedBlocklist(
  ids: string[],
  { generatedAt, updatedAt }: CachedBlocklist
): Promise<void> {
  const stored: StoredBlocklist = { ids, generatedAt };
  await chrome.storage.local.set({
    [STORAGE_KEYS.BLOCKLIST_CACHE]: stored,
    [STORAGE_KEYS.BLOCKLIST_UPDATED_AT]: updatedAt,
  });
}

function isCacheExpired(updatedAt: number): boolean {
  const ageMs = Date.now() - updatedAt;
  // A negative age means the clock moved backwards; refetch rather than trust
  // the cache until the clock catches up.
  return ageMs < 0 || ageMs > BLOCKLIST_UPDATE_INTERVAL_MINUTES * 60 * 1000;
}
