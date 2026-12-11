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
exports.isDevelopmentHost = isDevelopmentHost;
const path = __importStar(require("path"));
const models_1 = require("../models");
const ipaExtractor_1 = require("../ipaExtractor");
const textScan_1 = require("../textScan");
/**
 * API and Network Security Detection Module (thesis Objective 5 and Scope, submodules):
 *   Exposed API Credential Detection          -> API-002 (credentials in URL query strings)
 *   Development and Staging Endpoint Detection -> API-006
 *   Cleartext HTTP Detection                   -> API-001 (URLs), API-007..API-010 (iOS ATS), API-014 (Android)
 *   Insecure API Token Storage Detection       -> API-013
 *   TLS Configuration Detection                -> API-004, API-005 (iOS ATS), API-015 (disabled certificate validation),
 *                                                 API-016 (Android config trusts user-installed CAs)
 *   Certificate Pinning Indicator Detection    -> API-003 (informational)
 *
 * Hardcoded key literals belong to the Hardcoded Secrets module; this module only reports
 * credentials found inside URLs, and the scanner drops a value already reported there.
 */
const MASVS_NETWORK = 'MASVS-NETWORK-1';
const OWASP_COMM = 'M5: Insecure Communication';
function checkApiSecurity(infoPlistPath, allFilePaths, binarySources, rootDir, storageWrites, targetMode) {
    const findings = [];
    const sources = [];
    for (const filePath of allFilePaths) {
        if (!(0, textScan_1.isTextFile)(filePath)) {
            continue;
        }
        const content = (0, textScan_1.readTextFile)(filePath);
        if (content !== null) {
            sources.push({ rel: (0, ipaExtractor_1.relativeTo)(rootDir, filePath), content, isBinary: false });
        }
        else if (filePath.endsWith('.plist')) {
            // Binary plist: decoded to XML, but line numbers would not match the file, so none are reported.
            sources.push({ rel: (0, ipaExtractor_1.relativeTo)(rootDir, filePath), content: (0, ipaExtractor_1.readPlistAsText)(filePath), isBinary: true });
        }
    }
    for (const bin of binarySources) {
        if (bin.strings.length > 0) {
            sources.push({ rel: bin.rel, content: bin.strings.join('\n'), isBinary: true });
        }
    }
    checkCleartextEndpoints(sources, findings);
    checkCredentialsInUrls(sources, findings);
    checkDevelopmentEndpoints(sources, targetMode, findings);
    checkAtsConfiguration(infoPlistPath, rootDir, findings);
    checkAndroidCleartext(sources, findings);
    checkUserCertificatesTrusted(sources, findings);
    checkDisabledCertificateValidation(sources, findings);
    checkInsecureTokenStorage(storageWrites, findings);
    checkCertificatePinning(sources, findings);
    return findings;
}
/** Location and evidence for a regex match, with file:line for text files. */
function where(src, index, evidence) {
    if (src.isBinary) {
        return { location: src.rel, file: src.rel, line: undefined, evidence: evidence ?? '' };
    }
    const line = (0, textScan_1.lineAt)(src.content, index);
    return { location: `${src.rel}:${line}`, file: src.rel, line, evidence: evidence ?? (0, textScan_1.lineText)(src.content, line).slice(0, 200) };
}
// Hosts that appear as XML namespaces, DTDs, licenses and certificate URLs rather than API endpoints.
const BOILERPLATE_HOSTS = /^(www\.)?(apple\.com|certs\.apple\.com|crl\.apple\.com|ocsp\d?\.apple\.com|w3\.org|ns\.adobe\.com|purl\.org|schemas\.xmlsoap\.org|schemas\.android\.com|xml\.org|apache\.org|opensource\.org|mit-license\.org|gnu\.org|json-schema\.org|example\.(com|org|net)|crl\d?\.[a-z0-9.-]+|ocsp\.[a-z0-9.-]+)$/i;
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|10\.0\.2\.2)$/;
const URL_PATTERN = /\b(https?):\/\/([a-zA-Z0-9.-]+)(:\d+)?(\/[^\s"'<>\\)]*)?/g;
/** Config formats whose comments (`#` or `//`) hold doc links rather than endpoints. */
const COMMENTED_CONFIG_EXTENSIONS = new Set(['.xml', '.gradle', '.kts', '.properties', '.pro', '.toml', '.yml', '.yaml']);
/** Open-source license and attribution files list project websites, not endpoints the app calls. */
const ATTRIBUTION_FILE = /(^|\/)(about_?libraries|licen[cs]es?|notices?|third[_-]?party[_-]?(licen[cs]es?|notices?)|open_?source_?licen[cs]es?|oss_licen[cs]es?|credits|attributions?)[^/]*$/i;
/** URLs in comments (license headers, doc links) are not endpoints the app calls. */
function inCodeComment(src, index) {
    const ext = path.extname(src.rel).toLowerCase();
    return !src.isBinary && (textScan_1.SOURCE_CODE_EXTENSIONS.has(ext) || COMMENTED_CONFIG_EXTENSIONS.has(ext)) && (0, textScan_1.isInComment)(src.content, index);
}
function checkCleartextEndpoints(sources, findings) {
    for (const src of sources) {
        if (!src.isBinary && ATTRIBUTION_FILE.test(src.rel)) {
            continue;
        }
        // One finding per host per file; repeated links to the same site are listed in the description.
        const byHost = new Map();
        URL_PATTERN.lastIndex = 0;
        for (const m of src.content.matchAll(URL_PATTERN)) {
            const [url, scheme, host] = m;
            if (scheme !== 'http' || BOILERPLATE_HOSTS.test(host) || LOCAL_HOST.test(host) || !host.includes('.')) {
                continue;
            }
            if (isDevelopmentHost(host)) {
                continue;
            } // reported by API-006
            if (inCodeComment(src, m.index || 0)) {
                continue;
            }
            const key = host.toLowerCase();
            const entry = byHost.get(key) ?? { index: m.index || 0, urls: [], lines: [] };
            if (!entry.urls.includes(url)) {
                entry.urls.push(url.slice(0, 120));
            }
            if (!src.isBinary) {
                entry.lines.push((0, textScan_1.lineAt)(src.content, m.index || 0));
            }
            byHost.set(key, entry);
        }
        if (byHost.size === 0) {
            continue;
        }
        if (src.isBinary) {
            const list = [...byHost.values()].flatMap(e => e.urls);
            findings.push({
                id: 'API-001', ruleId: 'API-001', category: 'API_SECURITY',
                title: 'Cleartext HTTP Endpoints in Compiled Code',
                severity: 'MEDIUM', confidence: 'LOW',
                description: 'Plain-HTTP URLs were found in compiled code. Some may come from third-party libraries; confirm whether the app sends data to them.',
                ...where(src, 0, list.slice(0, 5).join('\n') + (list.length > 5 ? `\n(+${list.length - 5} more)` : '')),
                recommendation: 'Use HTTPS for every endpoint and keep platform cleartext protections enabled (ATS on iOS, cleartextTrafficPermitted="false" on Android).',
                cwe: 'CWE-319: Cleartext Transmission of Sensitive Information',
                owasp: OWASP_COMM, masvs: MASVS_NETWORK
            });
            continue;
        }
        for (const [host, entry] of byHost) {
            const more = entry.lines.length > 1 ? ` It appears ${entry.lines.length} times in this file (lines ${entry.lines.slice(0, 8).join(', ')}${entry.lines.length > 8 ? ', ...' : ''}).` : '';
            findings.push({
                id: 'API-001', ruleId: 'API-001', category: 'API_SECURITY',
                title: 'Cleartext HTTP Endpoint',
                severity: 'MEDIUM',
                confidence: (0, textScan_1.isTestOrDocPath)(src.rel) ? 'LOW' : 'MEDIUM',
                description: `The host ${host} is accessed over plain HTTP (${entry.urls[0]}). Requests to it can be read or modified by anyone on the network path.${more}`,
                ...where(src, entry.index),
                recommendation: 'Use HTTPS for every endpoint. On iOS keep App Transport Security enabled; on Android set cleartextTrafficPermitted="false".',
                cwe: 'CWE-319: Cleartext Transmission of Sensitive Information',
                owasp: OWASP_COMM, masvs: MASVS_NETWORK
            });
        }
    }
}
const CREDENTIAL_IN_URL = /https?:\/\/[^\s"'<>]*?[?&]((?:api[_-]?key|apikey|key|token|access_token|auth|secret|client_secret|password)=)([A-Za-z0-9\-_.~%]{8,})/gi;
function checkCredentialsInUrls(sources, findings) {
    for (const src of sources) {
        CREDENTIAL_IN_URL.lastIndex = 0;
        for (const m of src.content.matchAll(CREDENTIAL_IN_URL)) {
            const value = m[2];
            if ((0, textScan_1.isPlaceholder)(value) || /^[%$]|\\\(|\{/.test(value)) {
                continue;
            }
            const redactedUrl = m[0].replace(value, (0, models_1.redactSecret)(value)).slice(0, 160);
            const loc = where(src, m.index || 0, redactedUrl);
            if (!src.isBinary) {
                loc.evidence = loc.evidence.split(value).join((0, models_1.redactSecret)(value));
            }
            findings.push({
                id: 'API-002', ruleId: 'API-002', category: 'API_SECURITY',
                title: 'API Credential Exposed in URL Query String',
                severity: 'HIGH',
                confidence: (0, textScan_1.isTestOrDocPath)(src.rel) ? 'LOW' : 'HIGH',
                description: `A credential is passed as the "${m[1].slice(0, -1)}" query parameter. It is hardcoded in the app, and query strings are also written to server, proxy and analytics logs.`,
                ...loc,
                recommendation: 'Remove the credential from the app. Send runtime credentials in the Authorization header, never in the URL.',
                cwe: 'CWE-598: Use of GET Request Method With Sensitive Query Strings',
                owasp: 'M1: Improper Credential Usage', masvs: MASVS_NETWORK,
                fingerprint: (0, textScan_1.fingerprint)(value)
            });
        }
    }
}
const DEV_LABELS = new Set(['dev', 'develop', 'development', 'staging', 'stage', 'stg', 'test', 'testing', 'qa', 'uat', 'sandbox', 'internal', 'preprod', 'local']);
function isDevelopmentHost(host) {
    if (LOCAL_HOST.test(host)) {
        return true;
    }
    const labels = host.toLowerCase().split('.');
    // Ignore the registrable domain (last two labels) so e.g. "test.com" itself is not flagged.
    return labels.slice(0, -2).some(label => label.split('-').some(part => DEV_LABELS.has(part)));
}
function checkDevelopmentEndpoints(sources, targetMode, findings) {
    // Release Mode: development endpoints should not ship, so they are raised to Medium.
    // Debug Mode: they are expected during development and only reported as Info.
    const severity = targetMode === 'Release' ? 'MEDIUM' : 'INFO';
    for (const src of sources) {
        const seenInFile = new Set();
        URL_PATTERN.lastIndex = 0;
        for (const m of src.content.matchAll(URL_PATTERN)) {
            const host = m[2];
            if (!isDevelopmentHost(host) || inCodeComment(src, m.index || 0)) {
                continue;
            }
            const key = `${host}${m[3] || ''}`;
            if (src.isBinary && seenInFile.has(key)) {
                continue;
            }
            seenInFile.add(key);
            findings.push({
                id: 'API-006', ruleId: 'API-006', category: 'API_SECURITY',
                title: 'Development, Staging or Internal Endpoint',
                severity,
                confidence: (0, textScan_1.isTestOrDocPath)(src.rel) ? 'LOW' : 'MEDIUM',
                description: `The endpoint ${m[0].slice(0, 120)} points to a development, staging, local or internal environment. ${targetMode === 'Release'
                    ? 'In a release build this exposes non-production infrastructure, which is often less protected.'
                    : 'This is reported as informational in Debug Mode; it must be removed before release.'}`,
                ...where(src, m.index || 0, src.isBinary ? m[0].slice(0, 120) : undefined),
                recommendation: 'Select endpoints per build configuration (Debug/Release schemes, Gradle build types) so non-production URLs are not compiled into release builds.',
                cwe: 'CWE-489: Active Debug Code',
                owasp: 'M8: Security Misconfiguration'
            });
        }
    }
}
function checkAtsConfiguration(infoPlistPath, rootDir, findings) {
    if (!infoPlistPath) {
        return;
    }
    const content = (0, ipaExtractor_1.readPlistAsText)(infoPlistPath);
    const rel = (0, ipaExtractor_1.relativeTo)(rootDir, infoPlistPath);
    const base = { category: 'API_SECURITY', location: rel, file: rel, owasp: OWASP_COMM, masvs: MASVS_NETWORK, confidence: 'CONFIRMED' };
    const flag = (key) => new RegExp(`${key}\\s*</key>\\s*<true\\s*/>`).test(content);
    if (flag('NSAllowsArbitraryLoads')) {
        findings.push({
            ...base, id: 'API-007', ruleId: 'API-007',
            title: 'App Transport Security Disabled (NSAllowsArbitraryLoads)',
            severity: 'HIGH',
            description: 'NSAllowsArbitraryLoads disables App Transport Security for all connections, allowing plain HTTP and weak TLS anywhere in the app.',
            evidence: 'NSAppTransportSecurity > NSAllowsArbitraryLoads = true',
            recommendation: 'Remove NSAllowsArbitraryLoads. If a specific host still needs HTTP, add a narrow NSExceptionDomains entry for that host only.',
            cwe: 'CWE-319: Cleartext Transmission of Sensitive Information'
        });
    }
    if (flag('NSAllowsArbitraryLoadsForMedia')) {
        findings.push({
            ...base, id: 'API-008', ruleId: 'API-008',
            title: 'ATS Disabled for Media (NSAllowsArbitraryLoadsForMedia)',
            severity: 'LOW',
            description: 'Media loaded through AVFoundation may use plain HTTP.',
            evidence: 'NSAppTransportSecurity > NSAllowsArbitraryLoadsForMedia = true',
            recommendation: 'Serve media over HTTPS and remove the exception.',
            cwe: 'CWE-319: Cleartext Transmission of Sensitive Information'
        });
    }
    if (flag('NSAllowsArbitraryLoadsInWebContent')) {
        findings.push({
            ...base, id: 'API-009', ruleId: 'API-009',
            title: 'ATS Disabled for Web Content (NSAllowsArbitraryLoadsInWebContent)',
            severity: 'MEDIUM',
            description: 'Content loaded in WKWebView is exempt from App Transport Security and may use plain HTTP.',
            evidence: 'NSAppTransportSecurity > NSAllowsArbitraryLoadsInWebContent = true',
            recommendation: 'Remove the exception unless the app is a browser; load web content over HTTPS.',
            cwe: 'CWE-319: Cleartext Transmission of Sensitive Information'
        });
    }
    const insecureDomains = [...content.matchAll(/<key>([^<]+)<\/key>\s*<dict>(?:(?!<\/?dict>)[\s\S])*?NSExceptionAllowsInsecureHTTPLoads\s*<\/key>\s*<true\s*\/>/g)].map(m => m[1]);
    if (insecureDomains.length > 0) {
        findings.push({
            ...base, id: 'API-010', ruleId: 'API-010',
            title: 'ATS Exception Allows HTTP for Specific Domains',
            severity: 'MEDIUM',
            description: `NSExceptionAllowsInsecureHTTPLoads permits plain HTTP to: ${insecureDomains.join(', ')}.`,
            evidence: `NSExceptionDomains: ${insecureDomains.join(', ')} > NSExceptionAllowsInsecureHTTPLoads = true`,
            recommendation: 'Move these hosts to HTTPS and remove the exception.',
            cwe: 'CWE-319: Cleartext Transmission of Sensitive Information'
        });
    }
    const weakTls = content.match(/NSExceptionMinimumTLSVersion\s*<\/key>\s*<string>(TLSv1\.[01])<\/string>/);
    if (weakTls) {
        findings.push({
            ...base, id: 'API-004', ruleId: 'API-004',
            title: `Weak TLS Version Allowed (${weakTls[1]})`,
            severity: 'MEDIUM',
            description: `An ATS exception lowers the minimum TLS version to ${weakTls[1]}. TLS 1.0 and 1.1 are deprecated (RFC 8996).`,
            evidence: `NSExceptionMinimumTLSVersion = ${weakTls[1]}`,
            recommendation: 'Remove the exception so the ATS default of TLS 1.2 applies, and upgrade the server.',
            cwe: 'CWE-326: Inadequate Encryption Strength'
        });
    }
    if (/NSExceptionRequiresForwardSecrecy\s*<\/key>\s*<false\s*\/>/.test(content)) {
        findings.push({
            ...base, id: 'API-005', ruleId: 'API-005',
            title: 'Forward Secrecy Not Required (NSExceptionRequiresForwardSecrecy)',
            severity: 'LOW',
            description: 'An ATS exception accepts cipher suites without forward secrecy for some hosts.',
            evidence: 'NSExceptionRequiresForwardSecrecy = false',
            recommendation: 'Enable ECDHE cipher suites on the server and remove the exception.',
            cwe: 'CWE-326: Inadequate Encryption Strength'
        });
    }
}
/** Android source projects: manifest and network security config (APK binary XML is out of scope here). */
function checkAndroidCleartext(sources, findings) {
    const patterns = [
        { re: /android:usesCleartextTraffic\s*=\s*"true"/g, what: 'android:usesCleartextTraffic="true" in AndroidManifest.xml' },
        { re: /cleartextTrafficPermitted\s*=\s*"true"/g, what: 'cleartextTrafficPermitted="true" in the network security config' }
    ];
    for (const src of sources) {
        if (src.isBinary || path.extname(src.rel).toLowerCase() !== '.xml') {
            continue;
        }
        for (const { re, what } of patterns) {
            re.lastIndex = 0;
            for (const m of src.content.matchAll(re)) {
                findings.push({
                    id: 'API-014', ruleId: 'API-014', category: 'API_SECURITY',
                    title: 'Cleartext Traffic Permitted (Android)',
                    severity: 'MEDIUM', confidence: 'CONFIRMED',
                    description: `${what} allows the app to send unencrypted HTTP traffic.`,
                    ...where(src, m.index || 0),
                    recommendation: 'Remove the setting (cleartext is blocked by default since Android 9) or limit it to specific debug domains in network_security_config.xml.',
                    cwe: 'CWE-319: Cleartext Transmission of Sensitive Information',
                    owasp: OWASP_COMM, masvs: MASVS_NETWORK
                });
            }
        }
    }
}
const DISABLED_VALIDATION = [
    // Android
    { re: /checkServerTrusted\s*\([^)]*\)\s*(?::\s*Unit\s*)?(?:throws\s+[\w.]+(?:\s*,\s*[\w.]+)*\s*)?\{\s*\}/g, what: 'X509TrustManager.checkServerTrusted() with an empty body accepts every certificate' },
    { re: /HostnameVerifier\s*\{\s*\w+\s*,\s*\w+\s*->\s*true\s*\}/g, what: 'a HostnameVerifier lambda that accepts every hostname' },
    { re: /verify\s*\(\s*(?:String\s+)?\w+\s*(?::\s*String\??\s*)?,\s*(?:SSLSession\s+)?\w+\s*(?::\s*SSLSession\??\s*)?\)\s*(?::\s*Boolean\s*)?(?:=\s*true|\{\s*return\s+true\s*;?\s*\})/g, what: 'a HostnameVerifier.verify() that always returns true' },
    { re: /ALLOW_ALL_HOSTNAME_VERIFIER|NoopHostnameVerifier/g, what: 'an allow-all hostname verifier' },
    { re: /onReceivedSslError[\s\S]{0,300}?\.proceed\(\)/g, what: 'a WebView that calls handler.proceed() on SSL errors' },
    // iOS
    { re: /allowsInvalidSSLCertificate\s*=\s*(?:YES|true)/g, what: 'AFNetworking allowsInvalidSSLCertificate = YES' },
    { re: /DisabledTrustEvaluator\(\)|DisabledEvaluator\(\)/g, what: 'an Alamofire DisabledTrustEvaluator' },
    { re: /setAllowsAnyHTTPSCertificate/g, what: 'the private setAllowsAnyHTTPSCertificate API' },
    { re: /kCFStreamSSLValidatesCertificateChain\s*:\s*(?:false|kCFBooleanFalse|@NO)/g, what: 'kCFStreamSSLValidatesCertificateChain set to false' }
];
function checkDisabledCertificateValidation(sources, findings) {
    for (const src of sources) {
        if (src.isBinary || !textScan_1.SOURCE_CODE_EXTENSIONS.has(path.extname(src.rel).toLowerCase())) {
            continue;
        }
        for (const { re, what } of DISABLED_VALIDATION) {
            re.lastIndex = 0;
            for (const m of src.content.matchAll(re)) {
                findings.push({
                    id: 'API-015', ruleId: 'API-015', category: 'API_SECURITY',
                    title: 'TLS Certificate Validation Disabled',
                    severity: 'HIGH',
                    confidence: (0, textScan_1.isTestOrDocPath)(src.rel) ? 'LOW' : 'HIGH',
                    description: `The code uses ${what}. An attacker on the network can then intercept HTTPS traffic with any certificate.`,
                    ...where(src, m.index || 0),
                    recommendation: 'Use the platform\'s default certificate validation. To trust a private CA, configure it explicitly (network_security_config / pinned certificates) instead of disabling validation.',
                    cwe: 'CWE-295: Improper Certificate Validation',
                    owasp: OWASP_COMM, masvs: MASVS_NETWORK
                });
            }
        }
    }
}
function checkInsecureTokenStorage(writes, findings) {
    const push = (w) => {
        findings.push({
            id: 'API-013', ruleId: 'API-013', category: 'API_SECURITY',
            title: `API Token Stored Insecurely (${w.store})`,
            severity: 'HIGH',
            confidence: (0, textScan_1.isTestOrDocPath)(w.file) ? 'LOW' : 'MEDIUM',
            description: `A token-like value (key "${w.key}") is written to ${w.store}, which is stored unencrypted. Static analysis cannot see a login happen; it reports token-named keys written to plaintext storage.`,
            evidence: w.evidence,
            location: w.line ? `${w.file}:${w.line}` : w.file,
            file: w.file,
            line: w.line,
            recommendation: 'Store session and API tokens in the iOS Keychain or in Android Keystore-backed storage (EncryptedSharedPreferences / DataStore with Tink).',
            cwe: 'CWE-922: Insecure Storage of Sensitive Information',
            owasp: 'M9: Insecure Data Storage', masvs: 'MASVS-STORAGE-1'
        });
    };
    // Tokens written to plaintext stores at runtime. Tokens shipped inside bundled files are
    // hardcoded secrets and are reported once, by the Hardcoded Secrets module.
    for (const w of writes) {
        if (w.kind === 'token') {
            push(w);
        }
    }
}
// Library class names alone (e.g. okhttp3.CertificatePinner, bundled in every OkHttp app) do not
// prove pinning is used, so Android needs an actual pin value or a <pin-set>.
const PINNING_INDICATORS = [
    'TrustKit', 'pinnedCertificates', 'pinnedPublicKeys', 'SSLPinningMode', 'AFSSLPinningMode', 'PinnedCertificatesTrustEvaluator',
    'PublicKeysTrustEvaluator', 'NSPinnedDomains', 'SecTrustCopyKey', 'SecCertificateCopyData', '<pin-set', '<pin digest'
];
const PIN_VALUE = /sha256\/[A-Za-z0-9+/]{43}=/;
function checkCertificatePinning(sources, findings) {
    const found = PINNING_INDICATORS.some(ind => sources.some(s => s.content.includes(ind)))
        || sources.some(s => PIN_VALUE.test(s.content));
    if (found) {
        return;
    }
    findings.push({
        id: 'API-003', ruleId: 'API-003', category: 'API_SECURITY',
        title: 'No Certificate Pinning Indicators Found',
        severity: 'INFO', confidence: 'LOW',
        description: 'No common certificate-pinning API or library was found. Missing pinning is not a vulnerability by itself; it only matters for apps whose threat model includes a compromised or user-installed CA.',
        evidence: `Searched for: ${PINNING_INDICATORS.join(', ')}, sha256/ pin values`,
        location: 'Whole application',
        recommendation: 'If the threat model calls for it, pin the server public key (NSPinnedDomains on iOS 14+, OkHttp CertificatePinner or <pin-set> on Android) and plan for key rotation.',
        cwe: 'CWE-295: Improper Certificate Validation',
        owasp: OWASP_COMM, masvs: 'MASVS-NETWORK-2'
    });
}
/** Android network security config that trusts user-installed CAs outside <debug-overrides>. */
function checkUserCertificatesTrusted(sources, findings) {
    for (const src of sources) {
        if (src.isBinary || !src.content.includes('<network-security-config')) {
            continue;
        }
        // Remove debug-overrides blocks: trusting user CAs only in debug builds is the recommended setup.
        const withoutDebug = src.content.replace(/<debug-overrides[\s\S]*?<\/debug-overrides>/g, m => m.replace(/[^\n]/g, ' '));
        const re = /<certificates[^>]*\bsrc\s*=\s*"user"/g;
        for (const m of withoutDebug.matchAll(re)) {
            findings.push({
                id: 'API-016', ruleId: 'API-016', category: 'API_SECURITY',
                title: 'User-Installed CA Certificates Trusted (Android)',
                severity: 'MEDIUM', confidence: 'CONFIRMED',
                description: 'The network security config trusts user-installed certificate authorities in release builds, so anyone who can add a CA to the device (or trick the user into it) can intercept the app\'s HTTPS traffic.',
                ...where(src, m.index || 0),
                recommendation: 'Trust only system CAs in <base-config>. If user CAs are needed for testing, put them inside <debug-overrides>.',
                cwe: 'CWE-295: Improper Certificate Validation',
                owasp: OWASP_COMM, masvs: MASVS_NETWORK
            });
        }
    }
}
//# sourceMappingURL=apiSecurity.js.map