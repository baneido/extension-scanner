# Analyzing what extensions contain

The scanner sees an extension's permissions and metadata, not its code. An update that only changes code, or one that replaces the search engine, is invisible to it. This part closes that gap outside the browser:

1. **Watch** (`watch-extensions.yml`, daily): downloads the watched extensions from the Chrome Web Store, analyzes them without running them, and opens an issue when an update changed something worth a look.
2. **Review** (a person): decide whether the change is harmful and record it in `analyzer/verdicts.json` through a pull request.
3. **Publish** (`publish-verdicts.yml`, on merge): signs the verdicts and puts them on the `verdict-feed` branch.
4. **Use**: the extension downloads the whole list daily, checks the signature and matches it locally. It never sends which extensions a user has.

There is no server to run. Nothing is accused automatically: honest updates add servers and permissions too.

## Setting up the signing key (once)

Until this is done, nothing is published and the extension does not fetch the feed.

```bash
node scripts/generate-verdict-key.mjs | gh secret set VERDICT_SIGNING_KEY
```

The private key goes straight into the repository's secrets without being displayed. The command prints the public key; put it in `VERDICT_FEED_PUBLIC_KEY` in `src/shared/constants.ts`, merge, and release. If the private key may have leaked, repeat both steps: copies of the extension with the old public key then ignore the new feed until they update.

## Analyzing one extension

```bash
npm run analyze -- <folder | .crx | .zip | store ID>
```

It reports remote code loading, obfuscation, removed security headers, reading every site's cookies, search and homepage overrides, and every server named in the code.

## Watching more extensions

The known extensions in `src/data/known-extensions.ts` are always watched. Add other store IDs to `analyzer/watchlist.json`. The latest reports are on the `extension-reports` branch.

## Recording a verdict

```json
[
  {
    "id": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "versions": ["2.4.1"],
    "level": "malicious",
    "reason": "Version 2.4.1 sends session cookies to an unrelated server"
  }
]
```

- `malicious`: shown as Dangerous (red). Use it only when you have seen the harmful code or a trustworthy report.
- `suspicious`: adds evidence; usually yellow.
- `versions`: list the affected ones after a hijack, so the fixed version is not accused. Leave it out when the extension is harmful as a whole.
- `reason`: shown to users.

## Limits

The analysis is static pattern matching. Code that is split up, encoded or fetched later in an innocent-looking way can pass. It finds things to look at; it does not prove an extension safe.
