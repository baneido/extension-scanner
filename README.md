# Extension Scanner 🛡️

<div align="center">

**Chrome Extension Threat Detector**

A modern Chrome extension that monitors and detects potentially malicious browser extensions using a rule-based scoring system.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Chrome](https://img.shields.io/badge/Chrome-120%2B-green.svg)](https://www.google.com/chrome/)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-orange.svg)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue.svg)](https://www.typescriptlang.org/)

[English](#english) | [日本語](#日本語)

</div>

---

## English

### 📋 Overview

Extension Scanner is a security-focused Chrome extension that helps protect your browser by analyzing installed extensions for potential threats. It uses a sophisticated rule-based scoring system to evaluate extension permissions, metadata, and blocklist status, then tells apart what an extension *could* do from the reasons to *suspect* it.

### ✨ Features

- 🔍 **Automated Scanning**: Periodic scans every hour to detect new threats
- 🎯 **Risk Classification**: Three-tier system (No warnings/Medium/High Risk)
- 📊 **Real-time Dashboard**: Modern cyberpunk-themed UI with detailed threat analysis
- 🚨 **Threat Notifications**: Alerts when high-risk extensions are detected
- 🗂️ **Blocklist Integration**: Syncs with community-maintained malicious extension database
- ⚡ **Lightweight**: Minimal performance impact with efficient background scanning
- 🎨 **Modern UI**: Glassmorphic design with accessibility features (WCAG 2.1 AA)

### 🔐 Security Checks

The extension evaluates multiple risk factors:

1. **Blocklist Matching**: Checks against known malicious extension IDs
2. **Permissions Analysis**: Scores based on dangerous permissions (cookies, webRequest, tabs, etc.)
3. **Host Permissions**: Flags broad host access patterns (`<all_urls>`, `*://*/*`)
4. **Installation Type**: Identifies unpacked/development extensions
5. **Metadata Quality**: Validates presence of descriptions, homepages, and update URLs
6. **Impersonation**: Names that copy a well-known extension, including lookalike letters
7. **Recent Changes**: Access, update source or name changed by an update in the last 30 days

### 🚀 Installation

Install [Extension Scanner from the Chrome Web Store](https://chromewebstore.google.com/detail/olhpmkhachpgkbegmbaknmagdmgaibdg), or build it yourself:

#### From Source

1. Clone this repository:
   ```bash
   git clone https://github.com/baneido/extension-scanner.git
   cd extension-scanner
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Build the extension:
   ```bash
   npm run build
   ```

4. Load in Chrome:
   - Open `chrome://extensions`
   - Enable "Developer mode"
   - Click "Load unpacked"
   - Select the `dist/` folder

### 📖 Usage

#### Quick Scan

1. Click the Extension Scanner icon in your toolbar
2. View the security status summary:
   - 🔴 **High Risk**: known malware, or strong evidence combined with broad access (immediate action recommended)
   - 🟡 **Medium Risk**: some evidence (review recommended)
   - 🟢 **OK**: nothing against it. Extensions with broad access are labeled "Powerful access"
3. Click "Scan Now" to run an immediate scan
4. Click "Full Report" to open the detailed dashboard

#### Dashboard

The full dashboard provides:
- Complete list of all scanned extensions
- A verdict per extension, with the reasons for suspicion and what it can do
- For known malware: why it is listed and what to do now, step by step
- Extension metadata (version, permissions, install type)
- Quick actions to disable, remove, dismiss, or allowlist risky extensions
- One click to disable every known-malware extension at once
- A history of version, permission, name and update-source changes per extension

#### For Organizations

Administrators can enforce settings, block or approve extensions, collect scan results and export a Chrome policy that removes malware everywhere. See [docs/enterprise.md](docs/enterprise.md).

#### Keyboard Shortcuts

- `Cmd/Ctrl + R`: Run scan
- `Cmd/Ctrl + D`: Open dashboard

### ⚙️ How It Works

#### Scoring System

Findings add up to two separate scores. **Access** is the damage an extension could do; many honest extensions, such as password managers, need a lot of it. **Evidence** is any reason to suspect it. Access alone never raises a warning.

| Score | Rule | Examples |
|-------|------|----------|
| Access | Permissions | `cookies` (15), `webRequest` (15) |
| Access | Host permissions | all sites, declared or not (30), sensitive domain (8 each) |
| Evidence | Blocklist | known malicious extension ID |
| Evidence | Impersonation | copies a known name (40), borrows one (20) |
| Evidence | Recent changes | update gained access (20), new update source (20), renamed (5) |
| Evidence | Install type | sideloaded (25), developer mode (15) |
| Evidence | Metadata | non-standard update URL (15), missing description (5) |

| Verdict | Condition | Level |
|---------|-----------|-------|
| Known malware | on the blocklist | Red |
| Dangerous | access ≥30 and evidence ≥40 | Red |
| Caution | access ≥30 and evidence ≥15 | Yellow |
| Review | evidence ≥20 | Yellow |
| Powerful access | access ≥30 | Green |
| No issues | otherwise | Green |

`npm test` also measures these verdicts against real manifests of honest extensions and modeled attack patterns (`test/accuracy/`), including the patterns that metadata alone cannot catch.

#### Blocklist Source

The extension fetches the latest malicious extension IDs from:
- Primary: [chrome-mal-ids](https://github.com/The-Privacy-Commons-Institute/chrome-mal-ids) (The Privacy Commons Institute, updated daily)
- Fallback: Local cache with embedded defaults

### 🛠️ Development

#### Project Structure

```
extension-scanner/
├── src/
│   ├── background/       # Service worker
│   │   └── service-worker.ts
│   ├── popup/            # Extension popup UI
│   │   ├── popup.html
│   │   ├── popup.css
│   │   └── popup.ts
│   ├── dashboard/        # Full-page dashboard
│   │   ├── dashboard.html
│   │   ├── dashboard.css
│   │   └── dashboard.ts
│   ├── scoring/          # Risk scoring engine
│   │   ├── engine.ts
│   │   ├── types.ts
│   │   └── rules/
│   │       ├── blocklist.ts
│   │       ├── permissions.ts
│   │       ├── host-permissions.ts
│   │       ├── install-type.ts
│   │       ├── metadata.ts
│   │       ├── impersonation.ts
│   │       └── recent-changes.ts
│   ├── data/             # Blocklist & pattern data
│   ├── history/          # Changes per extension over time
│   ├── response/         # What to do after an infection
│   ├── storage/          # Chrome storage helpers
│   ├── alerts/           # Notification system
│   └── shared/           # Types & constants
├── public/
│   ├── manifest.json
│   └── icons/
└── dist/                 # Build output
```

#### Commands

```bash
# Development (watch mode)
npm run dev

# Production build
npm run build

# Look into an extension's code without running it (docs/analysis.md)
npm run analyze -- <folder | .crx | .zip | store ID>

# Type check and tests
npm run typecheck
npm test
```

#### Adding New Rules

1. Create a new file in `src/scoring/rules/`
2. Implement the `ScoringRule` interface:
   ```typescript
   export interface ScoringRule {
     id: string;
     category: string;
     evaluate(ext: chrome.management.ExtensionInfo, context?: ScanContext): RuleResult[];
   }
   ```
3. Export your rule from `src/scoring/rules/index.ts`
4. Any category other than `permissions` and `host-permissions` counts as evidence
5. Add a case to `test/accuracy/` and update thresholds in `src/shared/constants.ts` if needed

See [CLAUDE.md](CLAUDE.md) for detailed architecture documentation.

### 🧪 Testing

`npm test` runs the automated suite; CI prints the detection accuracy in the job summary. Before a release, also check in Chrome that the dashboard, popup and notifications work.

### 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request. For major changes, please open an issue first to discuss what you would like to change.

### 🔒 Privacy

Scanning happens on your computer and nothing is sent to us. See the [privacy policy](docs/privacy.md).

### 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

### 🙏 Acknowledgments

- [chrome-mal-ids](https://github.com/The-Privacy-Commons-Institute/chrome-mal-ids) - Community-maintained malicious extension IOC database by The Privacy Commons Institute (CC BY 4.0)
- [Heroicons](https://heroicons.com/) - Beautiful SVG icons
- [Fira Code](https://github.com/tonsky/FiraCode) & [Fira Sans](https://fonts.google.com/specimen/Fira+Sans) - Typography

### ⚠️ Disclaimer

This tool provides risk assessment based on heuristics and known malicious patterns. It is not a substitute for security best practices. Always review extension permissions and sources before installation.

---

## 日本語

### 📋 概要

Extension Scannerは、インストールされているChrome拡張機能を分析し、潜在的な脅威を検出するセキュリティ重視の拡張機能です。高度なルールベースのスコアリングシステムを使用して、拡張機能の権限、メタデータ、ブロックリストのステータスを評価し、「何ができるか」と「疑う理由があるか」を分けて判定します。

### ✨ 機能

- 🔍 **自動スキャン**: 1時間ごとの定期スキャンで新しい脅威を検出
- 🎯 **リスク分類**: 3段階のリスク評価システム（警告なし/中リスク/高リスク）
- 📊 **リアルタイムダッシュボード**: サイバーパンクテーマの現代的なUIで詳細な脅威分析
- 🚨 **脅威通知**: 高リスクの拡張機能が検出されたときにアラート
- 🗂️ **ブロックリスト統合**: コミュニティが管理する悪意のある拡張機能データベースと同期
- ⚡ **軽量**: 効率的なバックグラウンドスキャンでパフォーマンスへの影響を最小限に
- 🎨 **モダンUI**: アクセシビリティ機能を備えたグラスモーフィックデザイン（WCAG 2.1 AA準拠）

### 🔐 セキュリティチェック項目

拡張機能は以下の複数のリスク要因で評価されます：

1. **ブロックリスト照合**: 既知の悪意のある拡張機能IDとの照合
2. **権限分析**: 危険な権限（cookies、webRequest、tabsなど）に基づくスコアリング
3. **ホスト権限**: 広範なホストアクセスパターン（`<all_urls>`、`*://*/*`）のフラグ付け
4. **インストールタイプ**: 未パッケージ/開発版拡張機能の識別
5. **メタデータ品質**: 説明文、ホームページ、更新URLの存在確認
6. **なりすまし**: 有名な拡張に似せた名前（見た目が似た文字を含む）
7. **最近の変化**: 30日以内の更新で増えた権限、変わった更新元や名前

### 🚀 インストール方法

#### ソースからインストール

1. リポジトリをクローン:
   ```bash
   git clone https://github.com/baneido/extension-scanner.git
   cd extension-scanner
   ```

2. 依存関係をインストール:
   ```bash
   npm install
   ```

3. 拡張機能をビルド:
   ```bash
   npm run build
   ```

4. Chromeに読み込む:
   - `chrome://extensions`を開く
   - 「デベロッパーモード」を有効化
   - 「パッケージ化されていない拡張機能を読み込む」をクリック
   - `dist/`フォルダを選択

### 📖 使い方

#### クイックスキャン

1. ツールバーのExtension Scannerアイコンをクリック
2. セキュリティステータスの概要を表示:
   - 🔴 **高リスク**: 既知のマルウェア、または強い疑いと広い権限の組み合わせ（即座の対応を推奨）
   - 🟡 **中リスク**: 疑う理由がある（確認を推奨）
   - 🟢 **OK**: 疑う理由なし。権限が広いものは「Powerful access」と表示
3. 「Scan Now」をクリックして即座にスキャンを実行
4. 「Full Report」をクリックして詳細ダッシュボードを開く

#### ダッシュボード

詳細ダッシュボードでは以下が提供されます：
- スキャンされたすべての拡張機能の完全なリスト
- 拡張ごとの判定、疑う理由、できること
- 既知のマルウェアの場合は、登録理由と今やるべき手順
- 拡張機能のメタデータ（バージョン、権限、インストールタイプ）
- リスクのある拡張機能を無効化・除外・許可リスト登録するクイックアクション

#### 組織での利用

管理者は、設定の固定、拡張の禁止や承認、スキャン結果の収集、マルウェアを全端末から削除するChromeポリシーの書き出しができます。[docs/enterprise.md](docs/enterprise.md)を参照してください。

#### キーボードショートカット

- `Cmd/Ctrl + R`: スキャン実行
- `Cmd/Ctrl + D`: ダッシュボードを開く

### ⚙️ 仕組み

#### スコアリングシステム

検出結果は2つの点数に分けて合計します。**権限の強さ**は、悪用されたときの被害の大きさです。パスワード管理のような正直な拡張でも高くなります。**疑いの強さ**は、その拡張を疑う理由です。権限が強いだけでは警告しません。

| 点数 | ルール | 例 |
|------|--------|----|
| 権限 | 権限 | `cookies` (15), `webRequest` (15) |
| 権限 | ホスト権限 | 全サイトへのアクセス、宣言の有無を問わない (30), 機微なドメイン (各8) |
| 疑い | ブロックリスト | 既知の悪意のある拡張機能ID |
| 疑い | なりすまし | 有名な名前のコピー (40), 名前の借用 (20) |
| 疑い | 最近の変化 | 更新で権限が増えた (20), 更新元が変わった (20), 改名 (5) |
| 疑い | インストールタイプ | サイドロード (25), 開発版 (15) |
| 疑い | メタデータ | 標準外の更新URL (15), 説明文なし (5) |

| 判定 | 条件 | 色 |
|------|------|----|
| Known malware | ブロックリストに登録 | 赤 |
| Dangerous | 権限≥30 かつ 疑い≥40 | 赤 |
| Caution | 権限≥30 かつ 疑い≥15 | 黄 |
| Review | 疑い≥20 | 黄 |
| Powerful access | 権限≥30 | 緑 |
| No issues | それ以外 | 緑 |

`npm test`では、実在する拡張のマニフェストと攻撃パターンを使って判定の精度も測ります（`test/accuracy/`）。

#### ブロックリストのソース

拡張機能は以下から最新の悪意のある拡張機能IDを取得します：
- プライマリ: [chrome-mal-ids](https://github.com/The-Privacy-Commons-Institute/chrome-mal-ids)（The Privacy Commons Institute、毎日更新）
- フォールバック: 埋め込みデフォルトを含むローカルキャッシュ

### 🛠️ 開発

#### プロジェクト構造

```
extension-scanner/
├── src/
│   ├── background/       # サービスワーカー
│   ├── popup/            # 拡張機能ポップアップUI
│   ├── dashboard/        # フルページダッシュボード
│   ├── scoring/          # リスクスコアリングエンジン
│   ├── data/             # ブロックリスト＆パターンデータ
│   ├── storage/          # Chromeストレージヘルパー
│   ├── alerts/           # 通知システム
│   └── shared/           # 型＆定数
├── public/
│   ├── manifest.json
│   └── icons/
└── dist/                 # ビルド出力
```

#### コマンド

```bash
# 開発モード（ウォッチモード）
npm run dev

# プロダクションビルド
npm run build
```

詳細なアーキテクチャドキュメントは[CLAUDE.md](CLAUDE.md)を参照してください。

### 🔒 プライバシー

スキャンはコンピューター内で行い、私たちには何も送りません。[プライバシーポリシー](docs/privacy.md)を参照してください。

### 📄 ライセンス

このプロジェクトはMITライセンスの下でライセンスされています - 詳細は[LICENSE](LICENSE)ファイルを参照してください。

### ⚠️ 免責事項

このツールは、ヒューリスティックと既知の悪意のあるパターンに基づいてリスク評価を提供します。セキュリティのベストプラクティスの代替品ではありません。拡張機能をインストールする前に、常に権限とソースを確認してください。

---

<div align="center">

**Made with ❤️ for browser security**

[Report an Issue](https://github.com/baneido/extension-scanner/issues) · [Request a Feature](https://github.com/baneido/extension-scanner/issues)

</div>
