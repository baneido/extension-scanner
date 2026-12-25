# Chrome Web Store listing

Text for the Developer Dashboard. The published item is [olhpmkhachpgkbegmbaknmagdmgaibdg](https://chromewebstore.google.com/detail/olhpmkhachpgkbegmbaknmagdmgaibdg); update it, never create a new one. Screenshots are in `store/screenshots/` (1280×800); regenerate them with `npm run build && node scripts/store-screenshots.mjs`.

## Store listing tab

- **Category**: Privacy & Security
- **Language**: the published description is Japanese; the English text is for a translation
- **Store icon**: `public/icons/icon-128.png`
- **Homepage URL**: https://github.com/baneido/extension-scanner
- **Support URL**: https://github.com/baneido/extension-scanner/issues

### Description (English)

Browser extensions can read what you type, see the pages you visit and act in your accounts. Most are honest. Some are malicious from the start, and some turn malicious after an update.

Extension Scanner checks the extensions you already have:

• Known malware: compares them with a public list of thousands of malicious extensions, refreshed daily
• Impostors: spots names that copy well-known extensions, including lookalike letters
• Risky updates: tells you when an update gains access, changes its name or changes where it updates from
• Real reach: shows which extensions can read and change every site, even when they do not say so plainly

It keeps two questions apart: what an extension could do, and whether there is a reason to suspect it. A password manager is powerful, not dangerous, and you will not be warned about it for that.

When it finds known malware, it explains why, lets you disable all of it at once, and walks you through what to do next.

Private by design: scanning happens on your computer. There is no account, no tracking and no server of ours. Open source. Only if an administrator, such as your employer, sets it up does it send the list of extensions and their verdicts to that organization's server.

No tool catches everything. A clean result means no reason for suspicion was found, not that an extension is proven safe.

### 説明 (日本語)

インストール済みの拡張機能を調べて、危険なものがあれば知らせます。

調べる内容
・悪質な拡張機能の公開リストに載っていないか
・有名な拡張機能の名前をまねていないか
・更新で権限が増えたり、名前が変わったりしていないか
・すべてのサイトを読み書きできる状態になっていないか

スキャンは1時間ごとに自動で行います。悪質な拡張機能が見つかったら、その場で無効化できます。パスワードを変えるなど、そのあとにやることも表示します。

権限が強いだけでは警告しません。広告ブロッカーやパスワード管理ツールが毎回警告されることはありません。

無料で、アカウント登録は不要です。スキャンはパソコンの中で行い、開発者にデータは送られません。会社のパソコンなどで管理者が設定している場合は、拡張機能の一覧と判定結果がその組織に送られます。

新しい手口など、見つけられないものもあります。警告が出なくても、安全とは限りません。

ソースコード: https://github.com/baneido/extension-scanner

## Privacy tab

- **Single purpose**: Detect malicious and risky extensions installed in the browser and help the user respond.
- **Privacy policy URL**: https://github.com/baneido/extension-scanner/blob/main/docs/privacy.md
- **Remote code**: No. It downloads lists as data and never runs downloaded code.

| Permission | Justification |
|------------|---------------|
| `management` | Read the installed extensions' metadata to assess them, and disable or remove one when the user asks. |
| `storage` | Keep the scan result, change history, settings and lists on the device; read an administrator's settings. |
| `alarms` | Repeat the scan hourly and refresh the lists daily. |
| `notifications` | Warn the user about dangerous extensions and risky changes. |

**Data usage**: the scanner sends us nothing. Its optional report goes only to a server that the administrator of a managed browser sets up. Check the dashboard's current definitions of "collect" against that feature before certifying.

## Publishing an update

By hand:

1. In the [Developer Dashboard](https://chrome.google.com/webstore/devconsole), open the item and upload the ZIP from the [latest release](https://github.com/baneido/extension-scanner/releases) under **Package**.
2. Compare the listing and privacy tabs with this file. The API cannot change either, so do this whenever they differ, also with the workflow below.
3. Submit for review.

With the workflow: `.github/workflows/publish-store.yml` uploads a released ZIP and submits it for review. It runs only when started by hand. To set it up:

1. In a Google Cloud project, enable the Chrome Web Store API and create a service account without roles.
2. In the Developer Dashboard, add the service account's email in the account section.
3. In the repository settings, create the environment `chrome-web-store` with yourself as a required reviewer. Add the secret `CWS_SERVICE_ACCOUNT_KEY` (the account's JSON key) and the variables `CWS_PUBLISHER_ID` (shown under the publisher's settings) and `CWS_EXTENSION_ID` (`olhpmkhachpgkbegmbaknmagdmgaibdg`).
