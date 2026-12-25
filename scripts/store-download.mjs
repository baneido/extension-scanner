// Downloads an extension's package from the Chrome Web Store.
import { readPackage } from "../analyzer/package-reader.ts";

/** The package, or null when the store does not offer this ID. */
export async function downloadFromStore(id) {
  if (!/^[a-p]{32}$/.test(id)) throw new Error(`Not an extension ID: ${id}`);
  const url = new URL("https://clients2.google.com/service/update2/crx");
  url.search = new URLSearchParams({
    response: "redirect",
    prodversion: "150.0.0.0",
    acceptformat: "crx2,crx3",
    x: `id=${id}&uc`,
  }).toString();
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (res.status === 204 || res.status === 404) return null;
  if (!res.ok) throw new Error(`Download of ${id} failed: HTTP ${res.status}`);
  const pkg = await readPackage(new Uint8Array(await res.arrayBuffer()));
  if (pkg.id !== id) throw new Error(`Got a package for ${pkg.id}, not ${id}`);
  return pkg;
}
