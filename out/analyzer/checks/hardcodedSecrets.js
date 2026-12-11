"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkHardcodedSecrets = checkHardcodedSecrets;
const path = __importStar(require("path"));
const models_1 = require("../models");
const textScan_1 = require("../textScan");
const ipaExtractor_1 = require("../ipaExtractor");
const KEYWORD_ASSIGN = (keywords) => new RegExp(`["']?(?:[A-Za-z0-9_]*[_\\-.]?)?(?:${keywords})["']?\\s*(?:[:=]|=>|:=|forKey:)\\s*@?["']([^"'\\s]{8,})["']`, 'gi');
const SECRET_PATTERNS = [
    {
        id: 'HS-001',
        label: 'AWS Access Key ID',
        pattern: /\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/g,
        valueGroup: 1,
        severity: 'CRITICAL',
        generic: false,
        description: 'An AWS access key ID was found hardcoded in the application. Together with its secret key it grants access to AWS services.',
        recommendation: 'Remove the key and rotate it in AWS IAM. Mobile apps should obtain short-lived credentials (e.g. Amazon Cognito) or call AWS through a backend.',
        cwe: 'CWE-798: Use of Hard-coded Credentials'
    },
    {
        id: 'HS-002',
        label: 'Private Key',
        pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/g,
        valueGroup: 0,
        severity: 'CRITICAL',
        generic: false,
        description: 'A private key was found embedded in the application. Anyone who extracts the app can use it to impersonate the owner or decrypt protected data.',
        recommendation: 'Remove the key from the app and revoke it. Generate keys on the device (Secure Enclave / Android Keystore) or keep them on a server.',
        cwe: 'CWE-321: Use of Hard-coded Cryptographic Key'
    },
    {
        id: 'HS-003',
        label: 'Google API Key',
        pattern: /\b(AIza[0-9A-Za-z\-_]{35})(?![0-9A-Za-z\-_])/g,
        valueGroup: 1,
        severity: 'MEDIUM',
        generic: false,
        description: 'A Google/Firebase API key was found. Google client keys are designed to ship in apps, but an unrestricted key can be abused for quota theft or to call paid APIs.',
        recommendation: 'In Google Cloud Console, restrict the key to your app (iOS bundle ID / Android package and signing certificate) and to the APIs it needs. Enable Firebase App Check.',
        cwe: 'CWE-798: Use of Hard-coded Credentials'
    },
    {
        id: 'HS-004',
        label: 'Stripe Secret Key',
        pattern: /\b((?:sk|rk)_(?:live|test)_[0-9a-zA-Z]{24,})\b/g,
        valueGroup: 1,
        severity: 'CRITICAL',
        generic: false,
        description: 'A Stripe secret or restricted key was found. Secret keys allow creating charges and refunds on the account.',
        recommendation: 'Roll the key in the Stripe dashboard. Only publishable keys (pk_...) belong in a mobile app; secret-key calls must go through your backend.',
        cwe: 'CWE-798: Use of Hard-coded Credentials'
    },
    {
        id: 'HS-008',
        label: 'GitHub Token',
        pattern: /\b((?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,})\b/g,
        valueGroup: 1,
        severity: 'CRITICAL',
        generic: false,
        description: 'A GitHub access token was found. It grants access to repositories and account settings of its owner.',
        recommendation: 'Revoke the token on GitHub immediately. Never embed GitHub tokens in mobile applications.',
        cwe: 'CWE-798: Use of Hard-coded Credentials'
    },
    {
        id: 'HS-009',
        label: 'Slack Token',
        pattern: /\b(xox[baprs]-[A-Za-z0-9\-]{10,})\b/g,
        valueGroup: 1,
        severity: 'HIGH',
        generic: false,
        description: 'A Slack API token was found. It can be used to read or post messages in the Slack workspace.',
        recommendation: 'Revoke the token in Slack and route Slack integrations through a backend.',
        cwe: 'CWE-798: Use of Hard-coded Credentials'
    },
    {
        id: 'HS-007',
        label: 'JSON Web Token',
        pattern: /\b(eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
        valueGroup: 1,
        severity: 'HIGH',
        generic: false,
        description: 'A JSON Web Token (JWT) was found hardcoded. A valid token lets anyone call the API as the user or service it was issued to.',
        recommendation: 'Do not ship tokens in the app. Obtain tokens at runtime through an authentication flow and store them in the Keychain / Android Keystore-backed storage.',
        cwe: 'CWE-798: Use of Hard-coded Credentials'
    },
    {
        id: 'HS-005',
        label: 'Hardcoded Password',
        pattern: KEYWORD_ASSIGN('password|passwd|pwd|passphrase'),
        valueGroup: 1,
        severity: 'HIGH',
        generic: true,
        minEntropy: 2.5,
        description: 'A password appears to be assigned a hardcoded string value.',
        recommendation: 'Remove hardcoded passwords. Credentials must come from the user or from a backend at runtime and be stored in the Keychain / Android Keystore.',
        cwe: 'CWE-259: Use of Hard-coded Password'
    },
    {
        id: 'HS-006',
        label: 'Hardcoded API Key, Client Secret or Encryption Key',
        pattern: KEYWORD_ASSIGN('api[_-]?key|apikey|client[_-]?secret|secret[_-]?key|app[_-]?secret|secret|encryption[_-]?key|aes[_-]?key|crypto[_-]?key|signing[_-]?key|private[_-]?key'),
        valueGroup: 1,
        severity: 'HIGH',
        generic: true,
        description: 'An API key, client secret or encryption key appears to be assigned a hardcoded string value. Anyone who extracts the app can read it.',
        recommendation: 'Move secrets to a backend. If a key must ship in the app, restrict it on the provider side and treat it as public.',
        cwe: 'CWE-798: Use of Hard-coded Credentials'
    },
    {
        id: 'HS-007',
        label: 'Hardcoded Access Token',
        pattern: KEYWORD_ASSIGN('access[_-]?token|auth[_-]?token|bearer|refresh[_-]?token|token|credential'),
        valueGroup: 1,
        severity: 'HIGH',
        generic: true,
        description: 'An access or authentication token appears to be assigned a hardcoded string value.',
        recommendation: 'Do not hardcode tokens. Obtain them at runtime and store them in the Keychain / Android Keystore-backed storage.',
        cwe: 'CWE-798: Use of Hard-coded Credentials'
    }
];
/** Google client keys that are meant to be public (Firebase config files, GoogleDataTransport SDK). */
function classifyGoogleKey(value, relPath) {
    const base = path.basename(relPath);
    // The google-services Gradle plugin copies google-services.json into string resources (resources.arsc).
    if (base === 'GoogleService-Info.plist' || base === 'google-services.json' || relPath.startsWith('resources.arsc')) {
        return {
            severity: 'LOW',
            title: 'Firebase Client API Key in Configuration File',
            note: 'This is the standard Firebase client configuration file, which is expected to ship with the app. It is reported as Low so you can confirm the key is restricted.'
        };
    }
    if (value.startsWith('AIzaSyB4G40IhwotnuD26vAV')) {
        return {
            severity: 'INFO',
            title: 'GoogleDataTransport Public SDK Key',
            note: 'This key is compiled into Google\'s open-source GoogleDataTransport SDK for log delivery and is public by design.'
        };
    }
    return { severity: 'MEDIUM' };
}
function checkHardcodedSecrets(allFilePaths, binarySources, rootDir) {
    const findings = [];
    const seenValues = new Set();
    function scanText(text, relPath, isBinary) {
        const inTestPath = (0, textScan_1.isTestOrDocPath)(relPath);
        for (const rule of SECRET_PATTERNS) {
            rule.pattern.lastIndex = 0;
            for (const match of text.matchAll(rule.pattern)) {
                const value = match[rule.valueGroup] || match[0];
                const index = match.index || 0;
                if (rule.id === 'HS-002') {
                    // An isolated PEM header (e.g. a format string inside OpenSSL/BoringSSL) is not a leaked key.
                    const tail = text.slice(index, index + 2000);
                    if (!tail.includes('-----END') || !/[A-Za-z0-9+/=]{40,}/.test(tail)) {
                        continue;
                    }
                }
                if (rule.generic) {
                    if ((0, textScan_1.isPlaceholder)(value)) {
                        continue;
                    }
                    // Identifiers, URLs and words are not secrets; random-looking values are.
                    if (/^https?:|^[a-z]+(\.[a-z]+)+$|\s|^[a-z]+\/[a-z.+-]+$|%[@dsf]|\\\(/.test(value)) {
                        continue;
                    }
                    if ((0, textScan_1.shannonEntropy)(value) < (rule.minEntropy ?? 3.0)) {
                        continue;
                    }
                    // Key-name constants such as  static let YapPassword = "YapPassword"  are identifiers, not secrets.
                    // Only camelCase / snake_case identifiers are treated as names; "coredatapassword" stays a secret.
                    if (/^[A-Za-z_]+$/.test(value) && /[a-z][A-Z]|_/.test(value) && /(pass|pwd|token|secret|key|credential)/i.test(value)) {
                        continue;
                    }
                }
                else if ((0, textScan_1.isPlaceholder)(value)) {
                    continue;
                }
                const dedupeKey = `${relPath}:${value}`;
                if (seenValues.has(dedupeKey)) {
                    continue;
                }
                seenValues.add(dedupeKey);
                let severity = rule.severity;
                let confidence = rule.generic ? 'MEDIUM' : 'HIGH';
                let title = `${rule.label} Detected`;
                let description = rule.description;
                if (rule.id === 'HS-003') {
                    const g = classifyGoogleKey(value, relPath);
                    severity = g.severity;
                    if (g.title) {
                        title = g.title;
                    }
                    if (g.note) {
                        description = `${description} ${g.note}`;
                    }
                }
                if (rule.id === 'HS-004' && value.includes('_test_')) {
                    severity = 'MEDIUM';
                    title = 'Stripe Test-Mode Secret Key Detected';
                }
                if (inTestPath && severity !== 'INFO') {
                    confidence = 'LOW';
                    description = `${description} The file is in a test, sample or documentation path, so it may be an intentional example.`;
                }
                const redacted = rule.id === 'HS-002' ? `${value} [key body redacted]` : (0, models_1.redactSecret)(value);
                const line = isBinary ? undefined : (0, textScan_1.lineAt)(text, index);
                const evidence = line !== undefined
                    ? (0, textScan_1.lineText)(text, line).split(value).join(redacted).slice(0, 200)
                    : redacted;
                findings.push({
                    id: rule.id,
                    ruleId: rule.id,
                    category: 'HARDCODED_SECRET',
                    title,
                    severity,
                    confidence,
                    description,
                    evidence,
                    location: line !== undefined ? `${relPath}:${line}` : relPath,
                    file: relPath,
                    line,
                    recommendation: rule.recommendation,
                    cwe: rule.cwe,
                    owasp: 'M1: Improper Credential Usage',
                    masvs: 'MASVS-STORAGE-1, MASVS-CRYPTO-2',
                    fingerprint: (0, textScan_1.fingerprint)(value)
                });
            }
        }
    }
    for (const filePath of allFilePaths) {
        if (!(0, textScan_1.isTextFile)(filePath)) {
            continue;
        }
        const content = (0, textScan_1.readTextFile)(filePath);
        if (content !== null) {
            scanText(content, (0, ipaExtractor_1.relativeTo)(rootDir, filePath), false);
        }
        else if (filePath.endsWith('.plist')) {
            // Binary plist: scan the decoded XML without line numbers.
            scanText((0, ipaExtractor_1.readPlistAsText)(filePath), (0, ipaExtractor_1.relativeTo)(rootDir, filePath), true);
        }
    }
    for (const bin of binarySources) {
        if (bin.strings.length > 0) {
            scanText(bin.strings.join('\n'), bin.rel, true);
        }
    }
    return findings;
}
//# sourceMappingURL=hardcodedSecrets.js.map