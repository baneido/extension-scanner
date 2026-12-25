# Managing Extension Scanner in an organization

Administrators can preconfigure the scanner through Chrome policy, block or approve extensions, and collect scan results. Everything here is optional; an unmanaged browser sends nothing.

## Settings

The scanner reads these from [managed storage](https://developer.chrome.com/docs/extensions/reference/manifest/storage). `public/managed-schema.json` is the full definition.

| Setting | Effect |
|---------|--------|
| `blockedExtensionIds` | Reported as "Blocked by organization" (high risk). Users cannot dismiss it. |
| `approvedExtensionIds` | Not reported for its name, metadata or install type. Still reported when it is on the malware blocklist or an update changes its access, name or update source. |
| `allowUserSuppression` | `false` ignores users' dismissals and allowlists and hides the buttons. |
| `notifyOnNewRedExtension`, `notifyOnNewYellowExtension`, `notifyOnExtensionChange` | Fix the notification setting. |
| `reportUrl`, `reportToken`, `reportLabel` | Send scan results to your server (below). |

The scanner reports; it does not disable anything by itself. To enforce, use Chrome's own policy (below).

### Where to put them

Replace `<id>` with the scanner's ID: `olhpmkhachpgkbegmbaknmagdmgaibdg` for the Web Store version. An unpacked copy has another one, shown in `chrome://extensions`.

- **Google Admin console**: Apps & extensions → the scanner → Policy for extensions. Enter each setting as `{"blockedExtensionIds": {"Value": ["..."]}}`.
- **Windows registry**: `HKLM\Software\Policies\Google\Chrome\3rdparty\extensions\<id>\policy`.
- **Linux**: a file such as `/etc/opt/chrome/policies/managed/extension-scanner.json`:

```json
{
  "3rdparty": {
    "extensions": {
      "<id>": {
        "blockedExtensionIds": ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"],
        "allowUserSuppression": false,
        "reportUrl": "https://security.example.com/extension-scans",
        "reportLabel": "sales"
      }
    }
  }
}
```

Check the result at `chrome://policy`. The dashboard shows a notice when any setting is managed.

## Removing malware from every browser

In the dashboard, **Export Chrome policy** downloads an [`ExtensionSettings`](https://chromeenterprise.google/policies/#ExtensionSettings) policy for the known-malware and blocked extensions found in that browser. With `installation_mode: "removed"`, Chrome uninstalls them and prevents reinstalling. Merge it into your existing `ExtensionSettings`; replacing it would drop your other rules.

## Scan reports

With `reportUrl` set, the scanner sends a `POST` after a scan whose results changed, and at least once a day. A failed report is retried on the next hourly scan.

```json
{
  "schemaVersion": 1,
  "clientId": "random UUID, stable per browser profile",
  "label": "sales",
  "scannerVersion": "0.6.0",
  "scannedAt": "2026-12-25T00:00:00.000Z",
  "extensions": [
    {
      "id": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "name": "Example",
      "version": "1.2.3",
      "enabled": true,
      "installType": "normal",
      "verdict": "malware",
      "riskLevel": "red",
      "findings": ["blocklist-match"]
    }
  ]
}
```

The server must use HTTPS and answer the CORS preflight, because the scanner has no access to any site:

```
Access-Control-Allow-Origin: chrome-extension://<id>
Access-Control-Allow-Methods: POST
Access-Control-Allow-Headers: content-type, authorization
```

`reportToken` is sent as `Authorization: Bearer <token>`. Users of the computer can read it, so give it no right other than submitting reports, and treat reports as unverified.
