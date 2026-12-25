import {
  BLOCKLIST_SNAPSHOT_IDS,
  BLOCKLIST_SNAPSHOT_GENERATED,
} from "./blocklist-snapshot.generated";
import type { BlocklistEntry } from "../shared/types";

// Committed, validated point-in-time snapshot of chrome-mal-ids, so the
// extension always ships baseline coverage instead of failing open (Debt Map
// F-4). It is used whenever it is newer than the fetched list: on a fresh
// install with the source down, and after an update whose snapshot is newer
// than an old cache. Regenerate with `npm run update-blocklist`.
export const FALLBACK_MALICIOUS_IDS = new Map<string, BlocklistEntry>(
  BLOCKLIST_SNAPSHOT_IDS.map((id) => [
    id,
    {
      reason: `Known malicious extension (chrome-mal-ids snapshot ${BLOCKLIST_SNAPSHOT_GENERATED})`,
      source: "chrome-mal-ids snapshot",
    },
  ])
);

export const FALLBACK_GENERATED_AT = Date.parse(BLOCKLIST_SNAPSHOT_GENERATED);
