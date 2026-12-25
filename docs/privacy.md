# Privacy policy

*Extension Scanner, last updated December 25, 2026*

Extension Scanner checks the browser extensions you have installed for signs of danger. It does this on your computer. We operate no server, use no analytics or advertising, and receive no data about you.

## What it reads

The name, ID, version, permissions, install source and similar metadata of your installed extensions, through Chrome's extension management interface. It does not read your browsing history, the pages you visit, passwords or cookies.

## What it stores

The latest scan result, a history of changes to your extensions, your settings and copies of the lists below. All of it stays in Chrome's local storage on your computer and is deleted when you remove Extension Scanner.

## What it downloads

It downloads these files from GitHub (raw.githubusercontent.com):

- the public list of malicious extension IDs, about once a day
- our signed list of reviewed extensions, about once a day, once we publish one
- details about known malware, only if one of your extensions is on the malicious list

The lists are downloaded whole and compared on your computer, so the requests do not say which extensions you have. As with any download, GitHub sees your IP address. The third request can suggest that a malicious extension was found, but not which one. GitHub's [privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) applies.

## If your browser is managed by an organization

An administrator can configure Extension Scanner to send the list of installed extensions, their verdicts, a random identifier and a label to a server of that organization. This is off unless an administrator sets it up through Chrome policy. When it is on, the dashboard says so and shows the address. We do not receive this data.

## Sharing

We do not sell or share data, because we do not receive any. Our use of information received from Google APIs adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements.

## Questions

Open an issue at <https://github.com/baneido/extension-scanner/issues>. Changes to this policy appear in this file, with its history.

---

# プライバシーポリシー

*Extension Scanner、最終更新日 2026年12月25日*

Extension Scannerは、インストール済みのブラウザ拡張に危険の兆候がないかを、お使いのコンピューター上で調べます。私たちはサーバーを運用せず、アクセス解析や広告も使わず、利用者のデータを受け取りません。

- **読み取るもの**: 拡張の名前、ID、バージョン、権限、インストール元などの情報。閲覧履歴、見ているページ、パスワード、Cookieは読みません。
- **保存するもの**: 最新のスキャン結果、拡張の変化の記録、設定、下記のリストのコピー。すべてコンピューター内のChromeのストレージに置かれ、Extension Scannerを削除すると消えます。
- **ダウンロードするもの**: GitHubから、悪質な拡張IDの公開リストと、公開後は私たちの署名つきリストを、それぞれ約1日1回取得します。悪質リストに載った拡張が見つかったときだけ、その詳細データも取得します。リストは丸ごと取得して手元で照合するので、どの拡張を入れているかは伝わりません。GitHubにはIPアドレスが伝わります。詳細データの取得からは、悪質な拡張が見つかったことが推測される可能性がありますが、どれかは分かりません。
- **組織が管理するブラウザ**: 管理者がChromeポリシーで設定した場合だけ、拡張の一覧と判定、ランダムな識別子、ラベルを、その組織のサーバーに送ります。送信中はダッシュボードに送信先を表示します。私たちには届きません。
- **共有**: 私たちはデータを受け取らないため、販売も共有もしません。
- **問い合わせ**: <https://github.com/baneido/extension-scanner/issues>
