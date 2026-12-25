# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a Chrome Manifest V3 extension that detects potentially malicious browser extensions by analyzing permissions, metadata, and blocklists. The extension monitors installed extensions and assigns risk scores based on configurable rules.

## Build & Development Commands

### Building
```bash
npm run build        # Production build to dist/
npm run dev          # Development build with file watching
```

### Loading Extension
After building, load the unpacked extension from the `dist/` directory in Chrome via `chrome://extensions` (enable Developer Mode).

## Architecture

### Core Components

**Background Service Worker** (`src/background/service-worker.ts`)
- Entry point for all extension lifecycle events
- Registers all event listeners synchronously at module scope (Manifest V3 requirement)
- Manages periodic scans via `chrome.alarms` API
- Coordinates blocklist updates and threat detection
- Handles messages from popup/dashboard UI

**Scoring Engine** (`src/scoring/engine.ts`)
- `scoreExtension()`: Evaluates a single extension against all rules
- `findAllSitesAccess()` (`site-access.ts`): asks Chrome which extensions can reach every site; `hostPermissions` alone misses content scripts and `proxy`. Passed to rules as `ScanContext`
- `inspectInstalled()` / `scoreAll()`: read the installed extensions, then score them all with their history
- `classification.ts` decides the `Verdict` from two sums: **access** (categories `permissions`, `host-permissions`) and **evidence** (every other category). Access alone never warns; it lowers the evidence needed

**Change History** (`src/history/history.ts`)
- `updateHistory()`: pure function folding each scan into per-extension history and returning the changes to notify about (access gained by an update, rename, new update source)

**Threat Details** (`src/data/threat-details.ts`, `src/response/guidance.ts`)
- What the feed says about an installed blocklisted extension, and the steps to take. The multi-megabyte JSON is fetched only when a listed extension is installed

**Managed Settings** (`src/policy/`, `docs/enterprise.md`)
- Administrator settings from `chrome.storage.managed` (schema: `public/managed-schema.json`). Act on `loadEffectivePreferences()`; `loadPreferences()` is only for editing the user's own values
- `report.ts` sends scan results only to a `reportUrl` set by policy

**Store Publishing** (`store/listing.md`, `docs/privacy.md`)
- Listing text, permission justifications and publishing setup. Keep both files true when permissions, downloads or reports change

**Content Analysis** (`analyzer/`, `docs/analysis.md`)
- Node-side static analysis of extension packages. A person reviews the results into `analyzer/verdicts.json`; a workflow signs and publishes them; `src/data/verdict-feed.ts` verifies the Ed25519 signature. Off while `VERDICT_FEED_PUBLIC_KEY` is empty
- Runtime imports in files that Node scripts load need the `.ts` extension

**Accuracy** (`test/accuracy/`)
- Verdicts for real manifests of honest extensions and modeled attacks. A pattern metadata cannot catch carries `knownMiss`; CI prints the rates

**Rule System** (`src/scoring/rules/`)
- Modular rule evaluation architecture
- Each rule implements `ScoringRule` interface with `evaluate()` method
- Rules return `RuleResult[]` with score, severity, and description
- Active rules:
  - `blocklist`: Matches against known malicious extension IDs (100 points)
  - `permissions`: Scores based on dangerous permissions (configurable weights)
  - `host-permissions`: Evaluates broad host access patterns
  - `install-type`: Flags unpacked/development extensions
  - `metadata`: Checks for missing descriptions, homepages, etc.
  - `impersonation`: Names copying an entry of `src/data/known-extensions.ts` (IDs only from the maker's own repository)
  - `recent-changes`: Access, update source or name changed by an update in the last 30 days

### Data Flow

1. Service worker initializes blocklist from remote source or cache
2. Triggers scan on install, startup, alarms, or extension changes
3. Engine evaluates each extension through all rules
4. Results stored in `chrome.storage.local` and displayed in popup/dashboard
5. Badge updated with threat count; notifications sent for new threats

### Key Data Types

**ScoredExtension** (`src/shared/types.ts`)
- Extension metadata + `accessScore`, `evidenceScore`, `verdict`, `riskLevel` (derived from the verdict), `ruleResults[]`

**ScanResult**
- Array of `ScoredExtension` plus summary counts (total/red/yellow/green)

**BlocklistEntry** (`src/data/blocklist-fetcher.ts`)
- Maps extension IDs to blocklist reason and source

### Blocklist Management

- Primary source: GitHub repo `The-Privacy-Commons-Institute/chrome-mal-ids` (`data/current-list.txt`, one ID per line, daily updates). `parseBlocklistText()` (`src/data/blocklist-parser.ts`) is shared by the extension and the Node scripts, and rejects truncated or oversized responses. CC BY 4.0.
- Fallback: `blocklist-fallback.ts` loads a committed point-in-time snapshot (`blocklist-snapshot.generated.ts`). Whichever of cache and snapshot has the newer publication date is used. Regenerate with `npm run update-blocklist`; a weekly workflow opens a refresh PR. The build is hermetic (never fetches).
- Cache: Stored in `chrome.storage.local` with 24-hour TTL; failed fetches back off from 30 minutes up to 24 hours
- Monitoring: `npm run check-blocklist` (daily workflow) runs the shipped parser against the live feed
- Status: Fetch outcome/age/count persisted and exposed via the `GET_BLOCKLIST_STATUS` message; the UI shows freshness and warns when the last fetch failed, was >7d ago, or the publisher has not released for >14d (`getBlocklistStatus` / `blocklistProblem`)
- Updates: Automatic via alarm or manual via popup "Scan Now"

## Important Constraints

### Manifest V3 Requirements
- All event listeners **must** be registered synchronously at module top-level
- No dynamic listener registration in async callbacks
- Service worker may terminate; use `chrome.storage` for persistence

### Vite Build Configuration
- Custom plugin (`flattenHtmlPlugin`) moves HTML from nested `src/` dirs to `dist/` root
- Fixes relative asset paths after flattening
- Output structure: `dist/service-worker.js`, `dist/popup.html`, `dist/dashboard.html`
- Assets go to `dist/assets/`, chunks to `dist/chunks/`

## TypeScript Configuration

- Target: ES2022 with strict mode
- Module resolution: bundler (Vite-compatible)
- Chrome types via `chrome-types` package
- `noUncheckedIndexedAccess: true` for array safety

## Adding New Rules

1. Create new file in `src/scoring/rules/` implementing `ScoringRule` interface
2. Export rule instance from `src/scoring/rules/index.ts` in `allRules` array
3. Define scoring logic in `evaluate()` method returning `RuleResult[]`
4. Pick the `category`: `permissions` / `host-permissions` count as access, anything else as evidence
5. Set `severity` as a display-only label, assigned independently of `score`. It drives the badge color in the dashboard finding list (`dashboard.ts` + `dashboard.css`) and is **not** used in score aggregation. Existing rules assign it by their own judgment (e.g. `<all_urls>` is `score: 30` / `severity: "critical"`), so pick the level that best communicates the finding rather than deriving it from the score.

## Common Patterns

### Storage Access
Use helper functions in `src/storage/store.ts`:
- `saveScanResult()` / `loadScanResult()`
- Consistent key naming via `STORAGE_KEYS` constants

### Thresholds & Constants
All magic numbers defined in `src/shared/constants.ts`:
- `BROAD_ACCESS_SCORE` / `EVIDENCE_THRESHOLDS`
- `SCAN_INTERVAL_MINUTES`
- `BLOCKLIST_UPDATE_INTERVAL_MINUTES`

### Message Passing
Service worker handles:
- `GET_SCAN_RESULT`: Returns latest scan
- `RUN_SCAN`: Triggers immediate scan
- `OPEN_DASHBOARD`: Opens full-page dashboard
