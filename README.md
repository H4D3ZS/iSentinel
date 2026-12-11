# iSentinel

**A VS Code-based security analysis extension that detects and explains vulnerabilities in open-source Android and iOS applications: authentication and session, network communication, sensitive data exposure, access control, and WebView security.**

BS Computer Science thesis project, STI College General Santos City.

---

## What it does

iSentinel runs static analysis (SAST) inside VS Code. It never executes the app, never sends code anywhere, and never calls the APIs it finds.

| Input | Status | What is analysed |
|---|---|---|
| iOS `.ipa` | Supported | Info.plist (XML or binary), entitlements from the code signature, bundled resources, and strings in the Mach-O binary |
| Source-code `.zip` | Supported | Swift / Objective-C, Kotlin / Java, Dart, JS/TS, plists, Android XML and config files, with file and line numbers |
| Source folder | Supported | Same as `.zip`. Findings also appear as inline warnings and in the **Problems** panel |
| Android `.apk` | Supported | AndroidManifest.xml and `res/xml` configs (decoded from binary XML), strings from `classes*.dex`, `resources.arsc` and native libraries, and `assets/` files. Pure Node.js, no Java needed |

Compiled packages (IPA, APK) are not decompiled, so checks that look for code patterns (for example `UserDefaults.set(...)`, a trust-all `TrustManager` or WebView settings) only work on source projects; the manifest rules (IS-008, API-014, AC-001, AC-002) also run on APKs, and findings in compiled code point to a file (e.g. `classes.dex (strings)`) rather than a line. Secrets without a recognisable format (a plain-text key or password) are only found in source. App Store IPAs are FairPlay-encrypted; iSentinel detects this and says the results are incomplete. Use apps you build yourselves.

## Detection modules (core scope)

| Rule | Module | Check | Platform | Default severity |
|---|---|---|---|---|
| HS-001 | Hardcoded Secrets | AWS access key ID (`AKIA…`, `ASIA…`) | Both | Critical |
| HS-002 | Hardcoded Secrets | PEM private key with a key body | Both | Critical |
| HS-003 | Hardcoded Secrets | Google API key (`AIza…`). Low in `GoogleService-Info.plist` / `google-services.json` | Both | Medium |
| HS-004 | Hardcoded Secrets | Stripe secret / restricted key (test keys: Medium) | Both | Critical |
| HS-005 | Hardcoded Secrets | Password assigned a literal (entropy ≥ 2.5 + placeholder filter) | Both | High |
| HS-006 | Hardcoded Secrets | API key, client secret or encryption key assigned a literal (entropy ≥ 3.0) | Both | High |
| HS-007 | Hardcoded Secrets | JWT or access token assigned a literal | Both | High |
| HS-008 | Hardcoded Secrets | GitHub token | Both | Critical |
| HS-009 | Hardcoded Secrets | Slack token | Both | High |
| IS-001 | Insecure Data Storage | Sensitive key written to UserDefaults / `@AppStorage` | iOS (source) | High |
| IS-002 | Insecure Data Storage | `kSecAttrAccessibleAlways[ThisDeviceOnly]` | iOS | Medium |
| IS-003 | Insecure Data Storage | Plaintext SQLite / Realm file in the package | Both | Medium |
| IS-004 | Insecure Data Storage | Sensitive keys with values in a bundled plist | iOS | High |
| IS-005 | Insecure Data Storage | Entitlements do not raise the default data-protection class | iOS | Info |
| IS-006 | Insecure Data Storage | `UIFileSharingEnabled = true` | iOS | Low |
| IS-007 | Insecure Data Storage | Sensitive key written to SharedPreferences | Android (source) | High |
| IS-008 | Insecure Data Storage | `android:allowBackup="true"` | Android | Low |
| IS-009 | Insecure Data Storage | File written with no Data Protection (`.noFileProtection`, `NSFileProtectionNone`) | iOS (source) | Medium |
| API-001 | API & Network | Cleartext `http://` endpoint | Both | Medium |
| API-002 | API & Network | Credential in a URL query string | Both | High |
| API-003 | API & Network | No certificate-pinning indicator found | Both | Info |
| API-004 | API & Network | ATS minimum TLS lowered to 1.0 / 1.1 | iOS | Medium |
| API-005 | API & Network | ATS forward secrecy disabled | iOS | Low |
| API-006 | API & Network | Development / staging / local endpoint (Release: Medium, Debug: Info) | Both | Medium / Info |
| API-007 | API & Network | `NSAllowsArbitraryLoads = true` | iOS | High |
| API-008 | API & Network | `NSAllowsArbitraryLoadsForMedia = true` | iOS | Low |
| API-009 | API & Network | `NSAllowsArbitraryLoadsInWebContent = true` | iOS | Medium |
| API-010 | API & Network | Per-domain `NSExceptionAllowsInsecureHTTPLoads` | iOS | Medium |
| API-013 | API & Network | Token-like key written to UserDefaults / SharedPreferences | Both (source) | High |
| API-014 | API & Network | `usesCleartextTraffic` / `cleartextTrafficPermitted="true"` | Android (source) | Medium |
| API-015 | API & Network | Certificate validation disabled (trust-all TrustManager, allow-all HostnameVerifier, `proceed()` on SSL error, AFNetworking / Alamofire bypasses) | Both (source) | High |
| API-016 | API & Network | Network security config trusts user-installed CAs outside `<debug-overrides>` | Android | Medium |
| IS-010 | Insecure Data Storage | Token, password, session, OTP, PIN or card value passed to a log call (`Log.d`, `println`, `print`, `NSLog`, `console.log`, `Timber`) | Both (source) | Medium |
| AUTH-001 | Authentication & Session | Credential compared with a hardcoded literal (`password == "admin123"`, `pin.equals("1234")`); the literal is redacted | Both (source) | High |
| AUTH-002 | Authentication & Session | Biometrics not bound to crypto: `BiometricPrompt.authenticate(promptInfo)` without a `CryptoObject`; `evaluatePolicy` in a file with no `SecAccessControl` | Both (source) | Medium |
| AUTH-003 | Authentication & Session | Login / role flag kept on the device (`putBoolean("isLoggedIn", true)`, `setBool`, `UserDefaults`, `@AppStorage`) | Both (source) | Medium |
| AC-001 | Access Control | Exported activity / service / receiver with no `android:permission` (the launcher activity is skipped) | Android | Medium |
| AC-002 | Access Control | Exported content provider with no `permission` / `readPermission` / `writePermission` | Android | High |
| AC-003 | Access Control | `MODE_WORLD_READABLE` / `MODE_WORLD_WRITEABLE` | Android (source) | High |
| AC-004 | Access Control | IDOR indicator: API path built from an object ID (`@GET("users/{id}")`, `"/orders/" + orderId`). Indicator only; must be confirmed by authorized backend testing with test accounts | Both (source) | Info |
| WV-001 | WebView | `addJavascriptInterface` (High if the file also loads an `http://` page) | Android (source) | Medium |
| WV-002 | WebView | `allowUniversalAccessFromFileURLs` / `allowFileAccessFromFileURLs` set to true | Android (source) | High |
| WV-003 | WebView | `allowFileAccess` / `allowContentAccess` set to true | Android (source) | Medium |
| WV-004 | WebView | `setWebContentsDebuggingEnabled(true)` without a `BuildConfig.DEBUG` guard (Release: Medium, Debug: Info) | Android (source) | Medium / Info |
| WV-005 | WebView | `MIXED_CONTENT_ALWAYS_ALLOW` | Android (source) | Medium |
| WV-006 | WebView | JavaScript-enabled WebView loads a URL taken from an Intent or deep link | Android (source) | High |
| WV-007 | WebView | Deprecated `UIWebView` | iOS (source) | Medium |

### Paper topics

Every core finding maps to one of the five topics of the paper (`topicOf()` in `src/analyzer/models.ts`):

| Topic | Rules |
|---|---|
| Authentication & Session Security | AUTH-*, API-002 (credential in URL), API-013 (token in plaintext storage) |
| Network Communication Security | API-* (except API-002, API-009, API-013) |
| Sensitive Data Exposure | HS-*, IS-* |
| Access Control | AC-* |
| WebView Security | WV-*, API-009 (ATS off for web content) |

Each value is reported by one rule only. Provider rules run before the generic ones, and the scanner drops a value that another module already reported. Secret values are redacted (`AKIA************P6W1`) in the dashboard and in every export.

**Supplementary checks** (binary protections, insecure C APIs, weak crypto, privacy permissions, code analysis) are outside the thesis scope. They are labelled "supplementary", excluded from the evaluation, and can be turned off with `isentinel.includeSupplementaryChecks`.

## Analysis modes

- **Release Mode**: for builds you intend to ship. Development endpoints are Medium, and a debuggable build (`get-task-allow` on iOS, `android:debuggable` on Android) is reported.
- **Debug Mode**: for builds in development. Development endpoints are reported as Info.

## Using it

- Status bar **iSentinel**, the editor-title shield, or `iSentinel: Open Security Dashboard`
- Right-click an `.apk` / `.ipa` / `.zip` → **Analyze .apk, .ipa or Source .zip**
- Right-click a folder → **Analyze Source Folder** (results also go to the Problems panel)
- `iSentinel: Scan Sample Vulnerable IPA` / `Scan Sample Vulnerable APK` scan the built-in controlled test cases

Reports can be exported as HTML (open it in a browser and print to PDF), JSON and CSV. The dashboard and reports load nothing from the internet.

### Settings

| Setting | Default | Meaning |
|---|---|---|
| `isentinel.defaultMode` | `Release` | Mode for scans started from commands |
| `isentinel.includeSupplementaryChecks` | `true` | Run the five supplementary categories |
| `isentinel.excludedFolders` | `[]` | Extra folder names to skip (dependency and build folders are always skipped) |
| `isentinel.scanOnSave` | `false` | Re-scan the last scanned folder on save |
| `isentinel.ai.provider` | `none` | AI remediation proposals: `none`, `anthropic` or `openai-compatible` |
| `isentinel.ai.endpoint` | `''` | Provider URL; empty uses the provider default |
| `isentinel.ai.model` | `''` | Model name; empty uses the provider default |

Shortcut to open the dashboard: `Ctrl+Alt+Shift+S` (Windows/Linux), `Cmd+Ctrl+Shift+S` (macOS).

## Learning platform

- **Log in.** Open the hub with `iSentinel: Open Learning Hub (3D)` or the **Academy** status bar item. Create a local account with a participant code as the username (no real names). Accounts stay on this machine; passwords are stored as scrypt hashes. `iSentinel: Log Out of Learning Hub` ends the session.
- **3D hub.** Each security topic is a sector and each challenge a node. Move with `W A S D` or the arrow keys, `Space` to jump, `Shift` to sprint, drag to turn the camera, `E` or a click on a node to open it.
- **Challenges.** Five topics, three difficulty levels. Fix challenges open starter files in the editor; submitting saves them and re-scans them with the real scanner. Quizzes are scored in the extension, never in the webview. Harder challenges unlock after an introductory challenge of the same topic is passed. Solutions appear only after a pass.
- **Points, levels, achievements.** Points come from passed challenges (bonus on the first try), project scans (once per app per day), explaining a finding, resolving a finding confirmed by a rescan, reviewing an AI proposal, and completing the evaluation instruments. Five levels from Recruit to Sentinel.
- **Security dashboard.** Each finding shows its topic, an **Explain** panel and, for source folder scans, **Propose AI fix**. After a rescan the dashboard shows how many findings were resolved, are still present or are new. When you are logged in, HTML and JSON exports include your Learning Performance Summary.
- **Evaluation instruments.** A knowledge test taken once as pre-test and once as post-test, and a 5-point questionnaire. Each is recorded once and cannot be retaken. `iSentinel: Export Learning Report` saves the summary as HTML, JSON or CSV.
- **AI remediation (off by default).** Set `isentinel.ai.provider`, then run `iSentinel: Set AI API Key` if the provider needs one (stored in the VS Code secret store). With a hosted provider, about 25 lines around the finding are sent to it; detected secrets are replaced with placeholders first. You review every change as a diff and approve it before anything is written; applied changes are backed up and can be undone.
- **Data storage.** Everything is kept in the extension's global storage folder (for example `%APPDATA%\Code\User\globalStorage\isentinel-research.isentinel` on Windows): `accounts.json`, `learners/<username>.json` and the challenge files under `challenges/`. A damaged file is kept as `.corrupt-<time>` and a fresh one is started.
- **Limitation.** Points, levels and completed challenges describe practice in iSentinel. They do not certify that any application is secure.

## Development

```bash
npm install
npm run compile
npm test                  # builds fixtures, then runs the unit tests (node:test)
npm run test:integration  # runs the extension inside a real VS Code (downloads VS Code once)
npm run evaluate          # controlled evaluation against fixtures/ground_truth.json
npm run package           # builds the .vsix
```

Requires Node.js 18 or newer. Press F5 in VS Code to run the extension in a development window.

## Evaluation

- **Controlled test cases**: `fixtures/VulnSource/` (source project) plus generated `VulnApp.ipa`, `SafeApp.ipa`, `VulnApp.apk` and `SafeApp.apk`. The Safe apps contain traps (placeholders, pins, debug-only settings) and must produce no findings. Expected findings are written by hand in `fixtures/ground_truth.json`. `npm run evaluate` reports TP / FP / FN, precision, recall and F1 per fixture and per rule.
- **Real open-source apps**: `node scripts/run_thesis_evaluation.js --label-sheet <dir>` produces a CSV for two researchers to label independently; `--score-labels <csv>` reports precision per category and Cohen's kappa. Recall is not computed for real apps because their full set of issues is unknown.

The scripts in `scripts/*.py` pull apps from a test iPhone. Use them only for apps you built yourselves. They read the SSH password from `ISENTINEL_SSH_PASSWORD` or prompt for it.
