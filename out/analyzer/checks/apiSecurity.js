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
exports.checkApiSecurity = checkApiSecurity;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const ipaExtractor_1 = require("../ipaExtractor");
let counter = 0;
function nextId() {
    return `API-${String(++counter).padStart(3, '0')}`;
}
function checkApiSecurity(infoPlistPath, allFilePaths, binaryStrings) {
    const findings = [];
    checkHardcodedHttpEndpoints(allFilePaths, binaryStrings, findings);
    checkApiKeysInUrls(allFilePaths, binaryStrings, findings);
    checkCertificatePinning(binaryStrings, findings);
    checkWeakTlsConfig(infoPlistPath, findings);
    checkDebugEndpoints(allFilePaths, binaryStrings, findings);
    checkOpenRedirects(allFilePaths, binaryStrings, findings);
    checkFirebaseDatabaseAndStorage(allFilePaths, binaryStrings, findings);
    return findings;
}
function checkHardcodedHttpEndpoints(allFilePaths, binaryStrings, findings) {
    const httpPattern = /http:\/\/(?!localhost|127\.0\.0\.1|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)([a-zA-Z0-9\-\.]+\.[a-zA-Z]{2,})(:[0-9]+)?(\/[^\s"'<>]*)?/g;
    const boilerplateUrls = [
        'http://www.apple.com',
        'http://apple.com',
        'http://certs.apple.com',
        'http://crl.apple.com',
        'http://ocsp.apple.com',
        'http://ocsp2.apple.com',
        'http://www.w3.org',
        'http://ns.adobe.com',
        'http://purl.org',
        'http://schemas.xmlsoap.org',
        'http://xml.org',
        'http://www.apache.org',
        'http://apache.org',
        'http://opensource.org',
        'http://krzyzanowskim.com',
        'http://developers.facebook.com/policy',
        'http://auth0.com',
        'http://github.com',
        'http://realm.io',
        'http://sqlite.org',
        'http://mit-license.org',
        'http://gnu.org'
    ];
    const endpoints = new Set();
    const textExtensions = ['.plist', '.swift', '.m', '.h', '.js', '.json', '.strings', '.xml', '.xcconfig'];
    for (const filePath of allFilePaths) {
        const ext = path.extname(filePath).toLowerCase();
        if (textExtensions.includes(ext)) {
            try {
                const content = fs.readFileSync(filePath, 'utf-8');
                for (const match of content.matchAll(httpPattern)) {
                    const url = match[0].slice(0, 100);
                    if (!boilerplateUrls.some(bp => url.startsWith(bp))) {
                        endpoints.add(url);
                    }
                }
            }
            catch { }
        }
    }
    const binaryText = binaryStrings.join('\n');
    for (const match of binaryText.matchAll(httpPattern)) {
        const url = match[0].slice(0, 100);
        if (!boilerplateUrls.some(bp => url.startsWith(bp))) {
            endpoints.add(url);
        }
    }
    if (endpoints.size > 0) {
        const endpointList = [...endpoints].slice(0, 5);
        findings.push({
            id: nextId(),
            category: 'API_SECURITY',
            title: 'Hardcoded HTTP (Non-HTTPS) Endpoint Detected',
            severity: 'HIGH',
            description: 'One or more unencrypted HTTP endpoints are hardcoded in the application. Data transmitted to these endpoints is not protected in transit and may be intercepted.',
            evidence: endpointList.join('\n') + (endpoints.size > 5 ? `\n(+${endpoints.size - 5} more endpoints)` : ''),
            location: 'Application files / Binary',
            recommendation: 'Replace all HTTP endpoints with HTTPS equivalents. Configure App Transport Security to enforce HTTPS. Do not transmit sensitive data over unencrypted channels.',
            cwe: 'CWE-319',
            owasp: 'M3: Insecure Communication'
        });
    }
}
function checkApiKeysInUrls(allFilePaths, binaryStrings, findings) {
    const apiKeyInUrlPattern = /https?:\/\/[^\s"'<>]*[?&](api[_-]?key|apikey|key|token|access_token|auth|secret)=([A-Za-z0-9\-_\.]{8,})/gi;
    const matches = new Set();
    for (const filePath of allFilePaths) {
        const ext = path.extname(filePath).toLowerCase();
        if (['.swift', '.m', '.h', '.js', '.json', '.plist', '.strings'].includes(ext)) {
            try {
                const content = fs.readFileSync(filePath, 'utf-8');
                for (const match of content.matchAll(apiKeyInUrlPattern)) {
                    matches.add(match[0].slice(0, 120));
                }
            }
            catch { }
        }
    }
    const binaryText = binaryStrings.join('\n');
    for (const match of binaryText.matchAll(apiKeyInUrlPattern)) {
        matches.add(match[0].slice(0, 120));
    }
    if (matches.size > 0) {
        findings.push({
            id: nextId(),
            category: 'API_SECURITY',
            title: 'API Key Exposed in URL Query Parameter',
            severity: 'HIGH',
            description: 'API credentials are embedded directly in URL query parameters. These credentials can be logged by servers, proxies, and browser history, and may be exposed in error messages and analytics.',
            evidence: [...matches].slice(0, 3).join('\n'),
            location: 'Application files / Binary',
            recommendation: 'Move API keys from URL query parameters to HTTP Authorization headers or request body (for POST requests). Never log URLs containing credentials.',
            cwe: 'CWE-598',
            owasp: 'M3: Insecure Communication'
        });
    }
}
function checkCertificatePinning(binaryStrings, findings) {
    const pinningIndicators = [
        'SecTrustEvaluate',
        'SecCertificateCopyData',
        'TrustKit',
        'pinnedCertificates',
        'certificatePin',
        'SSLPinningMode',
        'AFSSLPinningMode',
        'pinnedPublicKeys'
    ];
    const binaryText = binaryStrings.join(' ');
    const found = pinningIndicators.filter(indicator => binaryText.includes(indicator));
    if (found.length === 0) {
        findings.push({
            id: nextId(),
            category: 'API_SECURITY',
            title: 'No Certificate Pinning Indicators Found',
            severity: 'LOW',
            description: 'The application does not appear to implement certificate pinning. Without pinning, the app may be vulnerable to man-in-the-middle attacks using a trusted but attacker-controlled certificate.',
            evidence: 'None of the following pinning indicators were detected: ' + pinningIndicators.join(', '),
            location: 'Binary (Mach-O strings)',
            recommendation: 'Implement certificate pinning using TrustKit, URLSession with custom URLSessionDelegate, or Network.framework. Pin to the server\'s public key or leaf certificate for the best balance of security and flexibility.',
            cwe: 'CWE-295',
            owasp: 'M3: Insecure Communication'
        });
    }
}
function checkWeakTlsConfig(infoPlistPath, findings) {
    if (!infoPlistPath) {
        return;
    }
    const content = (0, ipaExtractor_1.readPlistAsText)(infoPlistPath);
    const plist = (0, ipaExtractor_1.parseSimplePlist)(content);
    if (/NSExceptionMinimumTLSVersion\s*<\/key>\s*<string>TLSv1\.0<\/string>/.test(content) ||
        /NSExceptionMinimumTLSVersion\s*<\/key>\s*<string>TLSv1\.1<\/string>/.test(content)) {
        findings.push({
            id: nextId(),
            category: 'API_SECURITY',
            title: 'Weak TLS Version Allowed (TLS 1.0 or 1.1)',
            severity: 'HIGH',
            description: 'The application is configured to allow TLS 1.0 or 1.1 connections, which are deprecated protocols with known vulnerabilities (BEAST, POODLE, ROBOT).',
            evidence: 'NSExceptionMinimumTLSVersion: TLSv1.0 or TLSv1.1 in Info.plist',
            location: 'Payload/*.app/Info.plist',
            recommendation: 'Remove NSExceptionMinimumTLSVersion exceptions or set the minimum to TLSv1.2. iOS 12+ defaults to TLS 1.2 minimum; ensure your servers support TLS 1.2 or 1.3.',
            cwe: 'CWE-326',
            owasp: 'M5: Insufficient Cryptography'
        });
    }
    if (/NSExceptionRequiresForwardSecrecy\s*<\/key>\s*<false\s*\/>/.test(content)) {
        findings.push({
            id: nextId(),
            category: 'API_SECURITY',
            title: 'Forward Secrecy Disabled in ATS Configuration',
            severity: 'MEDIUM',
            description: 'NSExceptionRequiresForwardSecrecy is set to false, disabling the requirement for perfect forward secrecy cipher suites. This reduces protection against future decryption of recorded traffic.',
            evidence: 'NSExceptionRequiresForwardSecrecy: false',
            location: 'Payload/*.app/Info.plist',
            recommendation: 'Remove this exception and ensure the server supports forward secrecy cipher suites (ECDHE). Perfect forward secrecy ensures session keys cannot be reconstructed even if the long-term private key is compromised.',
            cwe: 'CWE-326',
            owasp: 'M5: Insufficient Cryptography'
        });
    }
}
function checkDebugEndpoints(allFilePaths, binaryStrings, findings) {
    const debugPatterns = [
        /https?:\/\/localhost(:[0-9]+)?/gi,
        /https?:\/\/127\.0\.0\.1(:[0-9]+)?/gi,
        /https?:\/\/10\.\d+\.\d+\.\d+(:[0-9]+)?/gi,
        /https?:\/\/192\.168\.\d+\.\d+(:[0-9]+)?/gi,
        /https?:\/\/staging\.[a-zA-Z0-9\-\.]+/gi,
        /https?:\/\/dev\.[a-zA-Z0-9\-\.]+/gi,
        /https?:\/\/test\.[a-zA-Z0-9\-\.]+/gi
    ];
    const debugEndpoints = new Set();
    const textExtensions = ['.swift', '.m', '.h', '.js', '.json', '.plist', '.strings', '.xcconfig'];
    for (const filePath of allFilePaths) {
        const ext = path.extname(filePath).toLowerCase();
        if (textExtensions.includes(ext)) {
            try {
                const content = fs.readFileSync(filePath, 'utf-8');
                for (const pat of debugPatterns) {
                    for (const match of content.matchAll(pat)) {
                        debugEndpoints.add(match[0]);
                    }
                }
            }
            catch { }
        }
    }
    const binaryText = binaryStrings.join('\n');
    for (const pat of debugPatterns) {
        for (const match of binaryText.matchAll(pat)) {
            debugEndpoints.add(match[0]);
        }
    }
    if (debugEndpoints.size > 0) {
        findings.push({
            id: nextId(),
            category: 'API_SECURITY',
            title: 'Development or Staging Endpoint Detected',
            severity: 'MEDIUM',
            description: 'The application contains references to development, staging, or local network endpoints. These may indicate a development build shipped as release, or leaked internal infrastructure details.',
            evidence: [...debugEndpoints].slice(0, 4).join('\n'),
            location: 'Application files / Binary',
            recommendation: 'Remove all references to development and staging endpoints from production builds. Use build configurations (Debug/Release) to switch endpoints at compile time, ensuring development URLs do not appear in release binaries.',
            cwe: 'CWE-489',
            owasp: 'M7: Client Code Quality'
        });
    }
}
function checkOpenRedirects(allFilePaths, binaryStrings, findings) {
    const customSchemePattern = /[a-zA-Z][a-zA-Z0-9+\-\.]*:\/\/[^\s"'<>]{0,80}/g;
    const schemes = new Set();
    const knownSafe = new Set(['http', 'https', 'mailto', 'tel', 'ftp', 'data', 'blob', 'file', 'ws', 'wss']);
    const binaryText = binaryStrings.join('\n');
    for (const match of binaryText.matchAll(customSchemePattern)) {
        const rawScheme = match[0].split('://')[0];
        const scheme = rawScheme.toLowerCase();
        // Filter out artifacts like "batchttps" (adjacent string to https://)
        if (scheme.endsWith('http') || scheme.endsWith('https')) {
            continue;
        }
        // Filter out Apple OS system schemes (e.g. x-apple-reminderkit, apple-reference)
        if (scheme.startsWith('x-apple-') || scheme.startsWith('apple-') || scheme.startsWith('x-coredata')) {
            continue;
        }
        if (!knownSafe.has(scheme) && scheme.length >= 3 && /^[a-zA-Z][a-zA-Z0-9+\-\.]*$/.test(rawScheme)) {
            schemes.add(match[0].slice(0, 80));
        }
    }
    if (schemes.size > 0) {
        findings.push({
            id: nextId(),
            category: 'API_SECURITY',
            title: 'Custom URL Scheme Detected',
            severity: 'INFO',
            description: 'The application registers or uses custom URL schemes. These can be exploited for open redirect attacks or unauthorized deep-link invocations if not validated properly.',
            evidence: [...schemes].slice(0, 4).join('\n'),
            location: 'Binary (Mach-O strings)',
            recommendation: 'Validate all incoming URL scheme parameters before processing. Use Universal Links (HTTPS-based) instead of custom URL schemes where possible. Implement strict input validation for all deep-link parameters.',
            cwe: 'CWE-601',
            owasp: 'M1: Improper Platform Usage'
        });
    }
}
function checkFirebaseDatabaseAndStorage(allFilePaths, binaryStrings, findings) {
    const fbDbPattern = /https:\/\/[a-zA-Z0-9\-]+(?:\.firebaseio\.com|\.firebasedatabase\.app)/gi;
    const fbStoragePattern = /[a-zA-Z0-9\-]+\.appspot\.com/gi;
    const foundDb = new Set();
    const foundStorage = new Set();
    for (const filePath of allFilePaths) {
        if (path.basename(filePath) === 'GoogleService-Info.plist' || filePath.endsWith('.json') || filePath.endsWith('.plist')) {
            try {
                const content = fs.readFileSync(filePath, 'utf-8');
                for (const m of content.matchAll(fbDbPattern)) {
                    foundDb.add(m[0]);
                }
                for (const m of content.matchAll(fbStoragePattern)) {
                    foundStorage.add(m[0]);
                }
            }
            catch { }
        }
    }
    const binaryText = binaryStrings.join('\n');
    for (const m of binaryText.matchAll(fbDbPattern)) {
        foundDb.add(m[0]);
    }
    for (const m of binaryText.matchAll(fbStoragePattern)) {
        foundStorage.add(m[0]);
    }
    if (foundDb.size > 0 || foundStorage.size > 0) {
        const evidenceParts = [];
        if (foundDb.size > 0) {
            evidenceParts.push(`Realtime Database URLs:\n${[...foundDb].join('\n')}\nAudit Endpoint Probe: ${[...foundDb][0]}/.json`);
        }
        if (foundStorage.size > 0) {
            evidenceParts.push(`Cloud Storage Buckets:\n${[...foundStorage].join('\n')}`);
        }
        findings.push({
            id: nextId(),
            category: 'API_SECURITY',
            title: 'Firebase Database / Storage Endpoint Detected (Security Rules Audit Required)',
            severity: 'MEDIUM',
            confidence: 'CONFIRMED',
            description: 'A Firebase Realtime Database or Cloud Storage endpoint was identified in the application bundle. If database security rules are misconfigured with public allow-all ({ ".read": true, ".write": true }), all database records can be publicly dumped unauthenticated simply by requesting the /.json endpoint.',
            evidence: evidenceParts.join('\n\n'),
            location: 'GoogleService-Info.plist / Application Binary',
            recommendation: 'Inspect Firebase Console > Realtime Database > Rules. Ensure rules require authentication (e.g. auth != null) and enforce strict per-user authorization. Never deploy default test rules (".read": true) in production. Verify in development: curl <database_url>/.json - expect HTTP 401/403 Permission Denied.',
            cwe: 'CWE-276: Incorrect Default Permissions',
            owasp: 'M1: Improper Platform Usage'
        });
    }
}
//# sourceMappingURL=apiSecurity.js.map