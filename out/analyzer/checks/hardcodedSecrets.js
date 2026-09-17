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
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
let findingCounter = 0;
function nextId(prefix) {
    return `${prefix}-${String(++findingCounter).padStart(3, '0')}`;
}
const SECRET_PATTERNS = [
    {
        id: 'HS-001',
        label: 'AWS Access Key',
        pattern: /AKIA[0-9A-Z]{16}/g,
        severity: 'CRITICAL',
        description: 'An AWS Access Key ID was found hardcoded in the application. This allows unauthorized access to AWS services.',
        recommendation: 'Remove hardcoded AWS credentials. Use IAM roles, environment-based injection, or a secrets manager. Never embed cloud credentials in application binaries.',
        cwe: 'CWE-798',
        owasp: 'M9: Insecure Data Storage'
    },
    {
        id: 'HS-002',
        label: 'Private Key Header',
        pattern: /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g,
        severity: 'CRITICAL',
        description: 'A private key was found embedded in the application bundle. Exposure of private keys can lead to complete compromise of cryptographic protections.',
        recommendation: 'Never embed private keys in application binaries or resources. Store keys in the iOS Keychain or use certificate pinning mechanisms that do not expose the raw private key.',
        cwe: 'CWE-321',
        owasp: 'M5: Insufficient Cryptography'
    },
    {
        id: 'HS-003',
        label: 'Firebase API Key',
        pattern: /AIza[0-9A-Za-z\-_]{35}/g,
        severity: 'HIGH',
        description: 'A Google/Firebase API key was found in the application. Although Firebase keys are not secret by design, unrestricted keys can be abused for quota theft or unauthorized service access.',
        recommendation: 'Restrict Firebase API key usage in the Google Cloud Console by HTTP referrers and API restrictions. Implement Firebase Security Rules to protect data.',
        cwe: 'CWE-312',
        owasp: 'M9: Insecure Data Storage'
    },
    {
        id: 'HS-004',
        label: 'Stripe Secret Key',
        pattern: /sk_(live|test)_[0-9a-zA-Z]{24,}/g,
        severity: 'CRITICAL',
        description: 'A Stripe secret key was found in the application. This allows full access to the Stripe account including charge creation and refunds.',
        recommendation: 'Stripe secret keys must never be embedded in mobile applications. Use a backend server for all Stripe API calls and only use publishable keys on the client side.',
        cwe: 'CWE-798',
        owasp: 'M9: Insecure Data Storage'
    },
    {
        id: 'HS-005',
        label: 'Generic Password / Secret in String',
        pattern: /(?:password|passwd|pwd|secret|api[_-]?key|apikey|auth[_-]?token|access[_-]?token|bearer)\s*[=:]\s*["']([^"']{6,})["']/gi,
        severity: 'HIGH',
        description: 'A variable or key assignment containing a password, secret, or API key was found with a hardcoded string value.',
        recommendation: 'Do not hardcode credentials or secrets. Use the iOS Keychain to store sensitive values and retrieve them at runtime from a secure backend.',
        cwe: 'CWE-259',
        owasp: 'M9: Insecure Data Storage'
    },
    {
        id: 'HS-006',
        label: 'Generic Token Assignment',
        pattern: /(?:token|secret|credential)\s*=\s*@?"[A-Za-z0-9+/=]{16,}"/g,
        severity: 'HIGH',
        description: 'A token or credential assignment was found with what appears to be a base64-encoded or raw credential string.',
        recommendation: 'Remove hardcoded tokens. Use secure token storage in the Keychain and fetch tokens from a secure backend using proper authentication flows.',
        cwe: 'CWE-312',
        owasp: 'M9: Insecure Data Storage'
    },
    {
        id: 'HS-007',
        label: 'GitHub Personal Access Token',
        pattern: /ghp_[A-Za-z0-9]{36}/g,
        severity: 'CRITICAL',
        description: 'A GitHub Personal Access Token was found in the application bundle. This grants access to GitHub repositories and account settings.',
        recommendation: 'Revoke the exposed token immediately. Never embed GitHub tokens in mobile applications.',
        cwe: 'CWE-798',
        owasp: 'M9: Insecure Data Storage'
    },
    {
        id: 'HS-008',
        label: 'Slack Bot/App Token',
        pattern: /xox[baprs]-[A-Za-z0-9\-]{10,}/g,
        severity: 'HIGH',
        description: 'A Slack API token was found in the application. This can allow reading or posting to Slack workspaces.',
        recommendation: 'Remove the Slack token from the application. Use a backend proxy to manage Slack integrations.',
        cwe: 'CWE-798',
        owasp: 'M9: Insecure Data Storage'
    }
];
function checkHardcodedSecrets(allFilePaths, binaryStrings) {
    const findings = [];
    const seen = new Set();
    function scanText(text, location) {
        for (const pattern of SECRET_PATTERNS) {
            const matches = [...text.matchAll(pattern.pattern)];
            for (const match of matches) {
                let evidence = match[0].length > 120 ? match[0].slice(0, 120) + '...' : match[0];
                let severity = pattern.severity;
                let confidence = 'HIGH';
                let title = `${pattern.label} Detected`;
                let description = pattern.description;
                // Smart Heuristic 1: Private Key Verification
                if (pattern.id === 'HS-002') {
                    const matchIdx = match.index || 0;
                    const surrounding = text.slice(matchIdx, matchIdx + 400);
                    const hasBase64Payload = /[A-Za-z0-9+/=]{40,}/.test(surrounding);
                    const hasEndTag = surrounding.includes('-----END');
                    if (hasBase64Payload || hasEndTag) {
                        confidence = 'CONFIRMED';
                        evidence = surrounding.slice(0, 140) + '...';
                    }
                    else if (location.includes('Binary')) {
                        // Isolated PEM header string in compiled binary without key body (OpenSSL/BoringSSL format string)
                        confidence = 'LOW';
                        severity = 'INFO';
                        title = 'Cryptographic PEM Header Specifier in Binary';
                        description = 'An isolated PEM header string was detected in compiled binary strings without an accompanying private key payload. This is typically a format specifier string inside embedded TLS/crypto libraries (e.g. BoringSSL, OpenSSL) rather than a leaked private key.';
                    }
                }
                // Smart Heuristic 2: Firebase API Key & GoogleDataTransport SDK Key
                if (pattern.id === 'HS-003') {
                    if (evidence.startsWith('AIzaSyB4G40IhwotnuD26vAV')) {
                        // GoogleDataTransport / Firebase Firelog open-source SDK telemetry key
                        confidence = 'CONFIRMED';
                        severity = 'INFO';
                        title = 'GoogleDataTransport Public SDK Telemetry Key';
                        description = 'The detected API key (AIzaSyB4G40IhwotnuD26vAV...) is the public client telemetry identifier compiled into Google\'s open-source GoogleDataTransport / Firebase Firelog SDK for crash and log delivery (firebaselogging.googleapis.com). It is not an administrative secret and is intended to be client-facing.';
                    }
                    else if (location.endsWith('GoogleService-Info.plist')) {
                        confidence = 'CONFIRMED';
                        severity = 'INFO';
                        title = 'Firebase Client Identifier (GoogleService-Info.plist)';
                        description = 'A Firebase API key was identified in GoogleService-Info.plist. This is standard client configuration for mobile Firebase apps; ensure in Google Cloud Console that this key has iOS Bundle ID restrictions and that Firebase App Check is enabled.';
                    }
                    else {
                        confidence = 'HIGH';
                    }
                }
                // Smart Heuristic 3: High-entropy confirmed keys
                if (pattern.id === 'HS-001' || pattern.id === 'HS-004' || pattern.id === 'HS-007') {
                    confidence = 'CONFIRMED';
                }
                const dedupeKey = `${pattern.id}:${evidence}:${location}:${title}`;
                if (seen.has(dedupeKey)) {
                    continue;
                }
                seen.add(dedupeKey);
                findings.push({
                    id: nextId('HS'),
                    category: 'HARDCODED_SECRET',
                    title,
                    severity,
                    confidence,
                    description,
                    evidence,
                    location,
                    recommendation: pattern.recommendation,
                    cwe: pattern.cwe,
                    owasp: pattern.owasp
                });
            }
        }
    }
    const textExtensions = new Set(['.plist', '.strings', '.json', '.js', '.swift', '.m', '.h', '.txt', '.xml', '.entitlements', '.xcconfig', '.env']);
    for (const filePath of allFilePaths) {
        const ext = path.extname(filePath).toLowerCase();
        if (textExtensions.has(ext)) {
            try {
                const content = fs.readFileSync(filePath, 'utf-8');
                const relPath = filePath.split(/[/\\]Payload[/\\]/)[1] || path.basename(filePath);
                scanText(content, relPath);
            }
            catch { }
        }
    }
    const binaryText = binaryStrings.join('\n');
    scanText(binaryText, 'Binary (Mach-O strings)');
    return findings;
}
//# sourceMappingURL=hardcodedSecrets.js.map