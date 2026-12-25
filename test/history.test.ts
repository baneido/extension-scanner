import { describe, it, expect } from "vitest";
import { makeExt } from "./fixtures";
import { scoreAll } from "../src/scoring/engine";
import { updateHistory } from "../src/history/history";
import type { InspectedExtension } from "../src/scoring/types";
import type { ExtensionHistoryMap } from "../src/shared/types";
import {
  MAX_CHANGES_PER_EXTENSION,
  UNINSTALLED_HISTORY_TTL_MS,
} from "../src/shared/constants";

type Ext = Partial<chrome.management.ExtensionInfo>;

interface Scan {
  at: number;
  installed: InspectedExtension[];
}

function scan(at: number, exts: Ext[], allSitesAccess?: boolean): Scan {
  return {
    at,
    installed: exts.map((e) => ({ info: makeExt(e), allSitesAccess })),
  };
}

const ID = makeExt().id;

/** Run scans in sequence; returns the final history and the last alerts. */
function run(scans: Scan[], languages: string[] = []) {
  let history: ExtensionHistoryMap = {};
  let alerts: ReturnType<typeof updateHistory>["alerts"] = [];
  scans.forEach((s, i) => {
    ({ history, alerts } = updateHistory(
      history,
      null,
      s.installed,
      s.at,
      languages[i] ?? "en"
    ));
  });
  return { record: history[ID], reasons: alerts.flatMap((a) => a.reasons) };
}

describe("updateHistory", () => {
  it("records first sight without a change or an alert", () => {
    const { record, reasons } = run([scan(1, [{}])]);
    expect(record).toMatchObject({ firstSeenAt: 1, lastSeenAt: 1, changes: [] });
    expect(reasons).toEqual([]);
  });

  it("records a plain version bump silently", () => {
    const { record, reasons } = run([scan(1, [{}]), scan(2, [{ version: "2" }])]);
    expect(record?.changes).toHaveLength(1);
    expect(record?.firstSeenAt).toBe(1);
    expect(reasons).toEqual([]);
  });

  it("alerts when an update adds permissions and sites", () => {
    const { reasons } = run([
      scan(1, [{}]),
      scan(2, [
        { version: "2", permissions: ["cookies"], hostPermissions: ["https://a.com/*"] },
      ]),
    ]);
    expect(reasons).toEqual([
      "can now access https://a.com/*",
      "gained permissions: cookies",
    ]);
  });

  it("alerts when an update gains all-sites access invisibly", () => {
    const { reasons } = run([
      scan(1, [{}], false),
      scan(2, [{ version: "2" }], true),
    ]);
    expect(reasons).toEqual(["can now read and change data on all websites"]);
  });

  it("does not treat undetermined access as a change, and remembers across it", () => {
    const { reasons } = run([
      scan(1, [{}], false),
      scan(2, [{ version: "2" }], undefined),
      scan(3, [{ version: "3" }], true),
    ]);
    expect(reasons).toHaveLength(1);
    expect(run([scan(1, [{}]), scan(2, [{ version: "2" }], true)]).reasons).toEqual([]);
  });

  it("records but does not alert on an optional permission granted by the user", () => {
    const { record, reasons } = run([
      scan(1, [{}]),
      scan(2, [{ permissions: ["tabs"] }]),
    ]);
    expect(record?.changes[0]?.addedPermissions).toEqual(["tabs"]);
    expect(reasons).toEqual([]);
  });

  it("alerts on a rename and a new update source even without a version change", () => {
    const { reasons } = run([
      scan(1, [{ name: "Old", updateUrl: "https://a" }]),
      scan(2, [{ name: "New", updateUrl: "https://b" }]),
    ]);
    expect(reasons).toHaveLength(2);
  });

  it("ignores a name that only changed with the browser language", () => {
    const { record } = run(
      [scan(1, [{ name: "Hello" }]), scan(2, [{ name: "こんにちは" }])],
      ["en", "ja"]
    );
    expect(record?.changes).toEqual([]);
  });

  it("seeds from the previous scan when there is no history yet", () => {
    const { history } = updateHistory(
      {},
      scoreAll(scan(1, [{}]).installed, {}, 1),
      scan(2, [{ version: "2" }]).installed,
      2,
      "en"
    );
    expect(history[ID]).toMatchObject({ firstSeenAt: 1 });
    expect(history[ID]?.changes).toHaveLength(1);
  });

  it("compares a reinstall with the earlier install, but forgets eventually", () => {
    const soon = run([scan(1, [{}]), scan(2, []), scan(3, [{ version: "2" }])]);
    expect(soon.record?.changes).toHaveLength(1);
    const late = run([
      scan(1, [{}]),
      scan(UNINSTALLED_HISTORY_TTL_MS + 2, []),
      scan(UNINSTALLED_HISTORY_TTL_MS + 3, [{ version: "2" }]),
    ]);
    expect(late.record?.changes).toEqual([]);
  });

  it("caps the number of stored changes, dropping the oldest", () => {
    const { record } = run(
      Array.from({ length: MAX_CHANGES_PER_EXTENSION + 5 }, (_, i) =>
        scan(i + 1, [{ version: String(i) }])
      )
    );
    expect(record?.changes).toHaveLength(MAX_CHANGES_PER_EXTENSION);
    expect(record?.changes[0]?.fromVersion).toBe("4");
  });
});
