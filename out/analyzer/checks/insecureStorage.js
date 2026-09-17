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
exports.checkInsecureStorage = checkInsecureStorage;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const ipaExtractor_1 = require("../ipaExtractor");
let counter = 0;
function nextId() {
    return `IS-${String(++counter).padStart(3, '0')}`;
}
const SENSITIVE_KEY_PATTERNS = [
    /password/i, /passwd/i, /secret/i, /token/i, /api[_-]?key/i,
    /auth/i, /credential/i, /private/i, /pin/i, /ssn/i,
    /social.?security/i, /credit.?card/i, /cvv/i, /dob/i
];
function looksLikeSensitiveKey(key) {
    return SENSITIVE_KEY_PATTERNS.some(p => p.test(key));
}
function checkInsecureStorage(infoPlistPath, allPlistPaths, allFilePaths, appDir, binaryStrings) {
    const findings = [];
    checkAtsExceptions(infoPlistPath, findings);
    checkNSUserDefaults(allFilePaths, binaryStrings, findings);
    checkWeakKeychainAccessibility(binaryStrings, findings);
    checkUnencryptedDatabases(allFilePaths, findings);
    checkSensitivePlists(allPlistPaths, infoPlistPath, findings);
    checkMissingDataProtection(infoPlistPath, findings);
    checkBackupFlag(infoPlistPath, findings);
    return findings;
}
function checkAtsExceptions(infoPlistPath, findings) {
    if (!infoPlistPath) {
        return;
    }
    const content = (0, ipaExtractor_1.readPlistAsText)(infoPlistPath);
    const relPath = 'Payload/*.app/Info.plist';
    if (/NSAllowsArbitraryLoads\s*<\/key>\s*<true\s*\/>/.test(content)) {
        findings.push({
            id: nextId(),
            category: 'INSECURE_STORAGE',
            title: 'App Transport Security Fully Disabled',
            severity: 'CRITICAL',
            description: 'NSAllowsArbitraryLoads is set to true in Info.plist, completely disabling App Transport Security (ATS). This allows all HTTP connections without encryption.',
            evidence: 'NSAllowsArbitraryLoads: true',
            location: relPath,
            recommendation: 'Remove NSAllowsArbitraryLoads or set it to false. Ensure all connections use HTTPS. If third-party domains require HTTP, use NSExceptionDomains for specific domains only.',
            cwe: 'CWE-319',
            owasp: 'M3: Insecure Communication'
        });
    }
    if (/NSAllowsArbitraryLoadsForMedia\s*<\/key>\s*<true\s*\/>/.test(content)) {
        findings.push({
            id: nextId(),
            category: 'INSECURE_STORAGE',
            title: 'ATS Disabled for Media',
            severity: 'MEDIUM',
            description: 'NSAllowsArbitraryLoadsForMedia is enabled, allowing insecure HTTP for media content.',
            evidence: 'NSAllowsArbitraryLoadsForMedia: true',
            location: relPath,
            recommendation: 'Serve all media content over HTTPS. Remove this exception unless absolutely required.',
            cwe: 'CWE-319',
            owasp: 'M3: Insecure Communication'
        });
    }
    if (/NSAllowsArbitraryLoadsInWebContent\s*<\/key>\s*<true\s*\/>/.test(content)) {
        findings.push({
            id: nextId(),
            category: 'INSECURE_STORAGE',
            title: 'ATS Disabled for Web Content',
            severity: 'HIGH',
            description: 'NSAllowsArbitraryLoadsInWebContent is enabled, which bypasses ATS for WKWebView and SFSafariViewController content.',
            evidence: 'NSAllowsArbitraryLoadsInWebContent: true',
            location: relPath,
            recommendation: 'Remove this exception. If web views must load mixed content, ensure all sensitive data transmission uses HTTPS.',
            cwe: 'CWE-319',
            owasp: 'M3: Insecure Communication'
        });
    }
    const domainExceptionMatches = [...content.matchAll(/NSExceptionAllowsInsecureHTTPLoads\s*<\/key>\s*<true\s*\/>/g)];
    if (domainExceptionMatches.length > 0) {
        findings.push({
            id: nextId(),
            category: 'INSECURE_STORAGE',
            title: 'Per-Domain ATS Exception Allows HTTP',
            severity: 'HIGH',
            description: `${domainExceptionMatches.length} domain(s) have NSExceptionAllowsInsecureHTTPLoads set to true, permitting unencrypted HTTP for those domains.`,
            evidence: `NSExceptionAllowsInsecureHTTPLoads: true (${domainExceptionMatches.length} occurrence(s))`,
            location: relPath,
            recommendation: 'Migrate all listed domains to HTTPS and remove the HTTP exception. If a domain cannot support HTTPS, evaluate the risk of the data transmitted.',
            cwe: 'CWE-319',
            owasp: 'M3: Insecure Communication'
        });
    }
}
function checkNSUserDefaults(allFilePaths, binaryStrings, findings) {
    const sensitiveUserDefaultsKeys = [];
    const userDefaultsPattern = /\[NSUserDefaults\s+standardUserDefaults\].*?setObject:.*?forKey:@"([^"]+)"/g;
    const swiftPattern = /UserDefaults\.standard\.set\([^,]+,\s*forKey:\s*"([^"]+)"\)/g;
    const binaryText = binaryStrings.join('\n');
    for (const match of [...binaryText.matchAll(userDefaultsPattern), ...binaryText.matchAll(swiftPattern)]) {
        const key = match[1];
        if (looksLikeSensitiveKey(key)) {
            sensitiveUserDefaultsKeys.push(key);
        }
    }
    for (const filePath of allFilePaths) {
        const ext = path.extname(filePath).toLowerCase();
        if (['.swift', '.m', '.h'].includes(ext)) {
            try {
                const content = fs.readFileSync(filePath, 'utf-8');
                for (const match of [...content.matchAll(userDefaultsPattern), ...content.matchAll(swiftPattern)]) {
                    const key = match[1];
                    if (looksLikeSensitiveKey(key) && !sensitiveUserDefaultsKeys.includes(key)) {
                        sensitiveUserDefaultsKeys.push(key);
                    }
                }
            }
            catch { }
        }
    }
    if (sensitiveUserDefaultsKeys.length > 0) {
        findings.push({
            id: nextId(),
            category: 'INSECURE_STORAGE',
            title: 'Sensitive Data Stored in NSUserDefaults',
            severity: 'HIGH',
            description: 'Sensitive data (credentials, tokens, or private information) appears to be stored in NSUserDefaults, which is not encrypted and is accessible without authentication.',
            evidence: `Keys found: ${sensitiveUserDefaultsKeys.slice(0, 5).join(', ')}${sensitiveUserDefaultsKeys.length > 5 ? ` (+${sensitiveUserDefaultsKeys.length - 5} more)` : ''}`,
            location: 'Binary / Source files',
            recommendation: 'Use the iOS Keychain to store sensitive values. NSUserDefaults is a preference store, not a secure credential store.',
            cwe: 'CWE-312',
            owasp: 'M2: Insecure Data Storage'
        });
    }
}
function checkWeakKeychainAccessibility(binaryStrings, findings) {
    const weakAttributes = [
        { key: 'kSecAttrAccessibleAlways', label: 'kSecAttrAccessibleAlways' },
        { key: 'kSecAttrAccessibleAlwaysThisDeviceOnly', label: 'kSecAttrAccessibleAlwaysThisDeviceOnly' }
    ];
    const binaryText = binaryStrings.join(' ');
    const found = [];
    for (const attr of weakAttributes) {
        if (binaryText.includes(attr.key)) {
            found.push(attr.label);
        }
    }
    if (found.length > 0) {
        findings.push({
            id: nextId(),
            category: 'INSECURE_STORAGE',
            title: 'Weak Keychain Accessibility Attribute',
            severity: 'HIGH',
            description: 'The application uses weak Keychain accessibility attributes that allow data to be accessed even when the device is locked, potentially exposing sensitive Keychain items.',
            evidence: `Attributes detected: ${found.join(', ')}`,
            location: 'Binary (Mach-O strings)',
            recommendation: 'Use kSecAttrAccessibleWhenUnlocked or kSecAttrAccessibleWhenUnlockedThisDeviceOnly for sensitive Keychain items. These attributes ensure data is only accessible when the device is unlocked by the user.',
            cwe: 'CWE-312',
            owasp: 'M2: Insecure Data Storage'
        });
    }
}
function checkUnencryptedDatabases(allFilePaths, findings) {
    const dbExtensions = ['.sqlite', '.sqlite3', '.db', '.realm'];
    const unencryptedDbs = [];
    for (const filePath of allFilePaths) {
        const ext = path.extname(filePath).toLowerCase();
        if (dbExtensions.includes(ext)) {
            const relPath = filePath.split(/[/\\]Payload[/\\]/)[1] || path.basename(filePath);
            unencryptedDbs.push(relPath);
        }
    }
    if (unencryptedDbs.length > 0) {
        findings.push({
            id: nextId(),
            category: 'INSECURE_STORAGE',
            title: 'Unencrypted Database File Found in Bundle',
            severity: 'MEDIUM',
            description: 'One or more database files were found directly in the application bundle. Bundled databases may contain sensitive data that is accessible without authentication if the device is compromised.',
            evidence: unencryptedDbs.slice(0, 3).join(', ') + (unencryptedDbs.length > 3 ? ` (+${unencryptedDbs.length - 3} more)` : ''),
            location: unencryptedDbs[0],
            recommendation: 'If databases contain sensitive data, use SQLCipher for encryption. Do not ship pre-populated databases with user-specific sensitive content. Apply NSFileProtectionComplete to database files.',
            cwe: 'CWE-312',
            owasp: 'M2: Insecure Data Storage'
        });
    }
}
function checkSensitivePlists(allPlistPaths, infoPlistPath, findings) {
    for (const plistPath of allPlistPaths) {
        if (plistPath === infoPlistPath) {
            continue;
        }
        if (path.basename(plistPath) === 'GoogleService-Info.plist') {
            continue;
        }
        try {
            const content = (0, ipaExtractor_1.readPlistAsText)(plistPath);
            const plist = (0, ipaExtractor_1.parseSimplePlist)(content);
            const sensitiveKeys = Object.keys(plist).filter(looksLikeSensitiveKey);
            if (sensitiveKeys.length > 0) {
                const relPath = plistPath.split(/[/\\]Payload[/\\]/)[1] || path.basename(plistPath);
                findings.push({
                    id: nextId(),
                    category: 'INSECURE_STORAGE',
                    title: 'Sensitive Keys Found in Plist File',
                    severity: 'HIGH',
                    description: 'A property list file contains keys that suggest storage of sensitive information such as passwords, tokens, or credentials.',
                    evidence: `Keys: ${sensitiveKeys.slice(0, 4).join(', ')}`,
                    location: relPath,
                    recommendation: 'Do not store sensitive values in plist files. Plists are not encrypted and are readable by anyone with access to the device filesystem. Use the iOS Keychain instead.',
                    cwe: 'CWE-312',
                    owasp: 'M2: Insecure Data Storage'
                });
            }
        }
        catch { }
    }
}
function checkMissingDataProtection(infoPlistPath, findings) {
    if (!infoPlistPath) {
        return;
    }
    const content = (0, ipaExtractor_1.readPlistAsText)(infoPlistPath);
    if (!content.includes('NSFileProtection') && !content.includes('com.apple.developer.default-data-protection')) {
        findings.push({
            id: nextId(),
            category: 'INSECURE_STORAGE',
            title: 'No Data Protection Entitlement Detected',
            severity: 'LOW',
            description: 'The application does not appear to declare NSFileProtection or the default-data-protection entitlement. Without explicit data protection, app files may not use the highest encryption class.',
            evidence: 'No NSFileProtection or com.apple.developer.default-data-protection found in Info.plist',
            location: 'Payload/*.app/Info.plist',
            recommendation: 'Enable Data Protection by adding the com.apple.developer.default-data-protection entitlement set to NSFileProtectionComplete. Apply NSFileProtectionComplete attribute to sensitive files created at runtime.',
            cwe: 'CWE-312',
            owasp: 'M2: Insecure Data Storage'
        });
    }
}
function checkBackupFlag(infoPlistPath, findings) {
    if (!infoPlistPath) {
        return;
    }
    const content = (0, ipaExtractor_1.readPlistAsText)(infoPlistPath);
    if (content.includes('NSApplicationQueriesSchemes') || true) {
        // Check for UIFileSharingEnabled
        if (/UIFileSharingEnabled\s*<\/key>\s*<true\s*\/>/.test(content)) {
            findings.push({
                id: nextId(),
                category: 'INSECURE_STORAGE',
                title: 'iTunes File Sharing Enabled',
                severity: 'MEDIUM',
                description: 'UIFileSharingEnabled is set to true, making the application\'s Documents folder accessible via iTunes and Finder file sharing. This can expose sensitive application data.',
                evidence: 'UIFileSharingEnabled: true',
                location: 'Payload/*.app/Info.plist',
                recommendation: 'Disable UIFileSharingEnabled unless file sharing is a required feature. If needed, ensure no sensitive data is stored in the Documents directory.',
                cwe: 'CWE-312',
                owasp: 'M2: Insecure Data Storage'
            });
        }
    }
}
//# sourceMappingURL=insecureStorage.js.map