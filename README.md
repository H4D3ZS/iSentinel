# iSentinel

**A VS Code / Antigravity IDE Security Analysis Extension for Detecting and Reporting Selected Vulnerabilities in iOS Applications**

---

## Overview

iSentinel is a static application security testing (SAST) extension designed for iOS `.ipa` files. Inspired by tools like MobSF, it provides developers and security researchers with an integrated vulnerability scanner directly inside the IDE.

Without requiring a macOS build environment or device jailbreak, iSentinel unpacks iOS archive bundles (`.ipa`), parses App manifests, examines application configuration properties, inspects local resource files, and scans compiled binary strings to identify critical security flaws.

---

## Key Features

- **Automated IPA Extraction**: Seamlessly extracts `.ipa` archives into safe isolated temporary sandboxes and retrieves app metadata (Bundle ID, Version, Min OS, Archs, etc.).
- **3-Pillar Security Inspection Engine**:
  1. **Hardcoded Secrets Detection**: High-entropy patterns and regex signatures for AWS keys, private keys, Firebase/Google API keys, Stripe tokens, GitHub PATs, Slack credentials, and generic credentials.
  2. **Insecure Data Storage**: Checks for App Transport Security (ATS) misconfigurations (`NSAllowsArbitraryLoads`), sensitive values stored in `NSUserDefaults` or plaintext `.plist` files, weak Keychain accessibility attributes (`kSecAttrAccessibleAlways`), unencrypted databases (`.sqlite`, `.realm`), and missing iOS Data Protection entitlements.
  3. **API & Network Security**: Detects cleartext HTTP endpoints, exposed API tokens in URL query strings, weak TLS version allowances, disabled Perfect Forward Secrecy (PFS), missing SSL certificate pinning indicators, and exposed debug/staging environments.
- **MobSF-Inspired Interactive Dashboard**:
  - Visual Risk Score meter (0–100 scale) with severity indicators (CRITICAL, HIGH, MEDIUM, LOW, INFO).
  - Categorized finding tabs with interactive search and filtering.
  - Contextual remediation recommendations and CWE / OWASP Mobile Top 10 mappings for each finding.
  - One-click HTML and JSON report export.

---

## Getting Started

### Launching iSentinel (No F5 / Debugger Needed!)

iSentinel is installed directly in your IDE. You can open the **Security Dashboard** at any time using:

1. **Keyboard Shortcuts** (custom, dedicated keys that don't conflict with IDE debugging):
   - **`Alt + S`** (or **`Ctrl + Alt + S`**) — *S for Security / Sentinel*
   - **`Alt + I`** — *I for iSentinel / iOS*
2. **Editor Toolbar Button**:
   - Click the **`$(shield)`** icon in the top-right editor tab toolbar.
3. **Status Bar Button**:
   - Click **`$(shield) iSentinel: Scan IPA`** at the bottom-left of the window.
4. **Command Palette**:
   - Press `Ctrl + Shift + P` → type **`iSentinel: Open Security Dashboard`**.
5. **Explorer Context Menu**:
   - Right-click any `.ipa` file in the Explorer → **`Analyze iOS IPA File`**.

### Interactive Dashboard & Upload Screen

When launched, iSentinel presents a MobSF-style dashboard:
1. **Choose Evaluation Mode**:
   - **Release Mode**: Strict production check (flags `get-task-allow`, ATS bypasses, unstripped symbols).
   - **Debug Mode**: Development audit (checks for plaintext storage, exposed API keys, and insecure endpoints).
2. **Upload / Select IPA**:
   - Drag & drop your `.ipa` file onto the upload zone.
   - Or click **Browse Local .ipa File**.
   - Or click **Scan Sample Fixture (VulnApp.ipa)** to test instantly.
3. **Live Scan Progress**:
   - Real-time radar animation and streaming cyber terminal logs as extraction, secrets scanning, storage checks, and API checks run.
4. **Report & Remediation**:
   - Dynamic CVSS risk meter (0-100), severity summary, category filters, and finding cards with code evidence and OWASP Mobile Top 10 mappings.
   - Click **← Upload Another IPA** to return to the upload screen anytime.
   - Export report to offline HTML or JSON.

---

## Vulnerability Detection Matrix

| Category | Finding ID | Description | Default Severity |
|---|---|---|---|
| **Hardcoded Secrets** | `HS-001` | AWS Access Key ID (`AKIA...`) | CRITICAL |
| | `HS-002` | Private RSA/EC/OpenSSH Key Header | CRITICAL |
| | `HS-003` | Google / Firebase API Key | HIGH |
| | `HS-004` | Stripe Live Secret Key (`sk_live_...`) | CRITICAL |
| | `HS-005` | Generic Hardcoded Password / Secret | HIGH |
| | `HS-006` | Generic Auth Token / Bearer Token | HIGH |
| | `HS-007` | GitHub Personal Access Token (`ghp_...`) | CRITICAL |
| | `HS-008` | Slack Bot / User Token (`xox...`) | HIGH |
| **Insecure Storage** | `IS-001` | ATS Disabled (`NSAllowsArbitraryLoads`) | CRITICAL |
| | `IS-002` | ATS Insecure Loads in WebContent | HIGH |
| | `IS-003` | Insecure HTTP allowed for specific domains | HIGH |
| | `IS-004` | Sensitive data stored in `NSUserDefaults` | HIGH |
| | `IS-005` | Insecure Keychain accessibility attribute | HIGH |
| | `IS-006` | Unencrypted database file found in bundle | MEDIUM |
| | `IS-007` | Plaintext credentials stored in `.plist` | HIGH |
| | `IS-008` | Missing complete Data Protection entitlement | LOW |
| | `IS-009` | iTunes File Sharing enabled (`UIFileSharingEnabled`) | MEDIUM |
| **API Security** | `API-001` | Insecure Cleartext HTTP endpoint | HIGH |
| | `API-002` | API keys or tokens passed in URL query | HIGH |
| | `API-003` | Missing SSL/TLS Certificate Pinning indicators | LOW |
| | `API-004` | Weak TLS protocol version allowed (< TLS 1.2) | HIGH |
| | `API-005` | Forward Secrecy disabled (`NSExceptionRequiresForwardSecrecy: false`) | MEDIUM |
| | `API-006` | Development / Staging / Localhost endpoint exposed | MEDIUM |
| | `API-007` | Custom URL Schemes registered (Hijacking vector) | INFO |

---

## Synthetic Test Fixture

A pre-compiled synthetic vulnerable IPA is provided at `out/test-fixtures/VulnApp.ipa` for quick verification:

```bash
# Run standalone verification test
node verify.js
```

---

## License

This project is licensed under the MIT License - see the LICENSE file for details.
