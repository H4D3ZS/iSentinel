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
exports.classifyStorageKey = classifyStorageKey;
exports.findStorageWrites = findStorageWrites;
exports.checkInsecureStorage = checkInsecureStorage;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const ipaExtractor_1 = require("../ipaExtractor");
const textScan_1 = require("../textScan");
/**
 * Insecure Data Storage Detection Module (thesis Scope, submodules):
 *   iOS NSUserDefaults Detection          -> IS-001
 *   Keychain Configuration Detection      -> IS-002
 *   Unencrypted Database Detection        -> IS-003
 *   (sensitive values in bundled plists)  -> IS-004
 *   Data Protection entitlement           -> IS-005
 *   File-Sharing Configuration Detection  -> IS-006
 *   Android SharedPreferences Detection   -> IS-007 (source code only)
 *   Android backup of app data            -> IS-008 (android:allowBackup="true")
 *   iOS files written without protection  -> IS-009 (source code only)
 *   Sensitive values written to logs     -> IS-010 (source code only)
 *
 * Token-like keys (token, jwt, session, auth...) written to these stores at runtime are reported
 * once, by the API & Network module as API-013 "Insecure API Token Storage".
 */
const MASVS_STORAGE = 'MASVS-STORAGE-1';
const TOKEN_KEY = /(^|[^a-z])(access_?token|auth_?token|refresh_?token|id_?token|token|jwt|bearer|session(_?id)?|auth)([^a-z]|$)/i;
const SENSITIVE_KEY = /(^|[^a-z])(password|passwd|passcode|secret|api_?key|private_?key|credential|pin|ssn|social_?security|credit_?card|card_?number|cvv)([^a-z]|$)/i;
/** Splits camelCase so word boundaries work on keys like "userPassword" or "authToken". */
function normaliseKey(key) {
    return key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}
function classifyStorageKey(key) {
    const k = normaliseKey(key);
    if (TOKEN_KEY.test(k)) {
        return 'token';
    }
    if (SENSITIVE_KEY.test(k)) {
        return 'sensitive';
    }
    return 'none';
}
const STORAGE_WRITE_PATTERNS = [
    // Swift: UserDefaults.standard.set(value, forKey: "key") and custom suites
    { store: 'UserDefaults', pattern: /UserDefaults(?:\.standard|\(suiteName:[^)]*\)!?)\.set(?:Value)?\([^\n]*?forKey:\s*"([^"]+)"/g },
    // Swift: let defaults = UserDefaults.standard; defaults.set(x, forKey: "key")
    { store: 'UserDefaults', pattern: /\bdefaults\.set(?:Value)?\([^\n]*?forKey:\s*"([^"]+)"/g },
    // SwiftUI property wrapper
    { store: 'UserDefaults', pattern: /@AppStorage\(\s*"([^"]+)"/g },
    // Objective-C
    { store: 'UserDefaults', pattern: /\[\s*(?:\[NSUserDefaults\s+standardUserDefaults\]|defaults)\s+set\w*:[^\n]*?forKey:\s*@"([^"]+)"/g },
    // Android Java/Kotlin: prefs.edit().putString("key", value)
    { store: 'SharedPreferences', pattern: /\.put(?:String|StringSet|Int|Long|Boolean|Float)\(\s*"([^"]+)"/g }
];
function findStorageWrites(allFilePaths, rootDir) {
    const writes = [];
    for (const filePath of allFilePaths) {
        if (!textScan_1.SOURCE_CODE_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
            continue;
        }
        const content = (0, textScan_1.readTextFile)(filePath);
        if (content === null) {
            continue;
        }
        const rel = (0, ipaExtractor_1.relativeTo)(rootDir, filePath);
        const isAndroidFile = /\.(java|kt)$/i.test(filePath);
        const usesSharedPrefs = /SharedPreferences|getSharedPreferences|PreferenceManager/.test(content);
        // EncryptedSharedPreferences encrypts values, so writes in that file are not plaintext.
        const usesEncryptedPrefs = /EncryptedSharedPreferences/.test(content);
        for (const { store, pattern } of STORAGE_WRITE_PATTERNS) {
            if (store === 'SharedPreferences' && (!isAndroidFile || !usesSharedPrefs || usesEncryptedPrefs)) {
                continue;
            }
            pattern.lastIndex = 0;
            for (const m of content.matchAll(pattern)) {
                const key = m[1];
                const kind = classifyStorageKey(key);
                if (kind === 'none') {
                    continue;
                }
                const line = (0, textScan_1.lineAt)(content, m.index || 0);
                writes.push({ store, key, kind, file: rel, line, evidence: (0, textScan_1.lineText)(content, line).slice(0, 200) });
            }
        }
    }
    return writes;
}
function checkInsecureStorage(infoPlistPath, allPlistPaths, allFilePaths, rootDir, binarySources, entitlementsXml, storageWrites) {
    const findings = [];
    reportSensitiveWrites(storageWrites, findings);
    checkWeakKeychainAccessibility(allFilePaths, rootDir, binarySources, findings);
    checkUnencryptedDatabases(allFilePaths, rootDir, findings);
    checkSensitivePlists(allPlistPaths, infoPlistPath, rootDir, findings);
    checkMissingDataProtection(entitlementsXml, findings);
    checkFileSharing(infoPlistPath, rootDir, findings);
    checkAndroidBackup(allFilePaths, rootDir, findings);
    checkNoFileProtection(allFilePaths, rootDir, findings);
    checkSensitiveLogging(allFilePaths, rootDir, findings);
    return findings;
}
function reportSensitiveWrites(writes, findings) {
    for (const w of writes) {
        if (w.kind !== 'sensitive') {
            continue;
        }
        const ios = w.store === 'UserDefaults';
        findings.push({
            id: ios ? 'IS-001' : 'IS-007',
            ruleId: ios ? 'IS-001' : 'IS-007',
            category: 'INSECURE_STORAGE',
            title: ios ? 'Sensitive Data Stored in UserDefaults' : 'Sensitive Data Stored in SharedPreferences',
            severity: 'HIGH',
            confidence: (0, textScan_1.isTestOrDocPath)(w.file) ? 'LOW' : 'MEDIUM',
            description: ios
                ? `A value under the key "${w.key}" is written to UserDefaults, a plaintext property list in the app container that is included in backups.`
                : `A value under the key "${w.key}" is written to SharedPreferences, a plaintext XML file in the app's data directory.`,
            evidence: w.evidence,
            location: `${w.file}:${w.line}`,
            file: w.file,
            line: w.line,
            recommendation: ios
                ? 'Store passwords, keys and other secrets in the Keychain (kSecClassGenericPassword) instead of UserDefaults.'
                : 'Store secrets with the Android Keystore, e.g. through EncryptedSharedPreferences or a Keystore-wrapped key.',
            cwe: 'CWE-312: Cleartext Storage of Sensitive Information',
            owasp: 'M9: Insecure Data Storage',
            masvs: MASVS_STORAGE
        });
    }
}
const WEAK_KEYCHAIN = /\b_?(kSecAttrAccessibleAlways(?:ThisDeviceOnly)?)\b/g;
function checkWeakKeychainAccessibility(allFilePaths, rootDir, binarySources, findings) {
    const push = (attr, location, file, line, evidence) => {
        findings.push({
            id: 'IS-002',
            ruleId: 'IS-002',
            category: 'INSECURE_STORAGE',
            title: 'Weak Keychain Accessibility Attribute',
            severity: 'MEDIUM',
            confidence: 'HIGH',
            description: `${attr} makes the Keychain item readable while the device is locked. Apple deprecated these attributes in iOS 12.`,
            evidence,
            location,
            file,
            line,
            recommendation: 'Use kSecAttrAccessibleWhenUnlockedThisDeviceOnly (or AfterFirstUnlockThisDeviceOnly for background access) for sensitive Keychain items.',
            cwe: 'CWE-312: Cleartext Storage of Sensitive Information',
            owasp: 'M9: Insecure Data Storage',
            masvs: MASVS_STORAGE
        });
    };
    for (const filePath of allFilePaths) {
        if (!/\.(swift|m|mm|h)$/i.test(filePath)) {
            continue;
        }
        const content = (0, textScan_1.readTextFile)(filePath);
        if (content === null) {
            continue;
        }
        const rel = (0, ipaExtractor_1.relativeTo)(rootDir, filePath);
        WEAK_KEYCHAIN.lastIndex = 0;
        for (const m of content.matchAll(WEAK_KEYCHAIN)) {
            const line = (0, textScan_1.lineAt)(content, m.index || 0);
            push(m[1], `${rel}:${line}`, rel, line, (0, textScan_1.lineText)(content, line).slice(0, 200));
        }
    }
    for (const bin of binarySources) {
        const found = new Set();
        for (const s of bin.strings) {
            WEAK_KEYCHAIN.lastIndex = 0;
            for (const m of s.matchAll(WEAK_KEYCHAIN)) {
                found.add(m[1]);
            }
        }
        if (found.size > 0) {
            push([...found].join(', '), bin.rel, bin.rel, undefined, `Symbols referenced: ${[...found].join(', ')}`);
        }
    }
}
function checkUnencryptedDatabases(allFilePaths, rootDir, findings) {
    const dbExtensions = ['.sqlite', '.sqlite3', '.db', '.realm'];
    for (const filePath of allFilePaths) {
        if (!dbExtensions.includes(path.extname(filePath).toLowerCase())) {
            continue;
        }
        // A readable SQLite header means the file is not encrypted (SQLCipher files look random).
        let header = '';
        try {
            const fd = fs.openSync(filePath, 'r');
            const buf = Buffer.alloc(16);
            fs.readSync(fd, buf, 0, 16, 0);
            fs.closeSync(fd);
            header = buf.toString('latin1');
        }
        catch {
            continue;
        }
        const isPlainSqlite = header.startsWith('SQLite format 3');
        const isRealm = filePath.toLowerCase().endsWith('.realm');
        if (!isPlainSqlite && !isRealm) {
            continue;
        }
        const rel = (0, ipaExtractor_1.relativeTo)(rootDir, filePath);
        findings.push({
            id: 'IS-003',
            ruleId: 'IS-003',
            category: 'INSECURE_STORAGE',
            title: 'Unencrypted Database File',
            severity: 'MEDIUM',
            confidence: isPlainSqlite ? 'CONFIRMED' : 'LOW',
            description: isPlainSqlite
                ? 'A database file with a plaintext SQLite header is shipped with the app. Its contents can be read by anyone who extracts the package.'
                : 'A Realm database file is shipped with the app. Realm files are unencrypted unless an encryption key is configured.',
            evidence: isPlainSqlite ? `${rel} (header: "SQLite format 3")` : rel,
            location: rel,
            file: rel,
            recommendation: 'Do not ship databases containing sensitive data. Encrypt databases that hold user data (SQLCipher, Realm encryptionKey) and apply NSFileProtectionComplete.',
            cwe: 'CWE-311: Missing Encryption of Sensitive Data',
            owasp: 'M9: Insecure Data Storage',
            masvs: MASVS_STORAGE
        });
    }
}
function checkSensitivePlists(allPlistPaths, infoPlistPath, rootDir, findings) {
    for (const plistPath of allPlistPaths) {
        const base = path.basename(plistPath);
        if (plistPath === infoPlistPath || base === 'Info.plist' || base === 'GoogleService-Info.plist') {
            continue;
        }
        const plist = (0, ipaExtractor_1.parseSimplePlist)((0, ipaExtractor_1.readPlistAsText)(plistPath));
        // Keys that hold a non-empty value. Token values in bundled files are reported as hardcoded secrets.
        const sensitiveKeys = Object.keys(plist).filter(k => {
            const v = plist[k];
            return classifyStorageKey(k) === 'sensitive' && typeof v === 'string' && v.length >= 4 && !(0, textScan_1.isPlaceholder)(v);
        });
        if (sensitiveKeys.length === 0) {
            continue;
        }
        const rel = (0, ipaExtractor_1.relativeTo)(rootDir, plistPath);
        findings.push({
            id: 'IS-004',
            ruleId: 'IS-004',
            category: 'INSECURE_STORAGE',
            title: 'Sensitive Values in Bundled Plist File',
            severity: 'HIGH',
            confidence: 'MEDIUM',
            description: 'A property list shipped with the app contains keys that suggest passwords, secrets or other sensitive values. Plists are plaintext and readable from the app package.',
            evidence: `Keys: ${sensitiveKeys.slice(0, 5).join(', ')}`,
            location: rel,
            file: rel,
            recommendation: 'Do not ship secrets in plist files. Store runtime secrets in the Keychain and keep server-side secrets on the server.',
            cwe: 'CWE-312: Cleartext Storage of Sensitive Information',
            owasp: 'M9: Insecure Data Storage',
            masvs: MASVS_STORAGE
        });
    }
}
function checkMissingDataProtection(entitlementsXml, findings) {
    // Only meaningful when entitlements were actually found (signed IPA or .entitlements file).
    if (!entitlementsXml || entitlementsXml.includes('com.apple.developer.default-data-protection')) {
        return;
    }
    findings.push({
        id: 'IS-005',
        ruleId: 'IS-005',
        category: 'INSECURE_STORAGE',
        title: 'Default Data Protection Class Not Raised',
        severity: 'INFO',
        confidence: 'HIGH',
        description: 'The entitlements do not set com.apple.developer.default-data-protection, so app files use the system default class (NSFileProtectionCompleteUntilFirstUserAuthentication). This is not a vulnerability by itself.',
        evidence: 'com.apple.developer.default-data-protection not present in entitlements',
        location: 'Entitlements',
        recommendation: 'If the app stores sensitive files, set the entitlement to NSFileProtectionComplete or apply that protection to the specific files.',
        cwe: 'CWE-311: Missing Encryption of Sensitive Data',
        owasp: 'M9: Insecure Data Storage',
        masvs: MASVS_STORAGE
    });
}
function checkFileSharing(infoPlistPath, rootDir, findings) {
    if (!infoPlistPath) {
        return;
    }
    const content = (0, ipaExtractor_1.readPlistAsText)(infoPlistPath);
    if (!/UIFileSharingEnabled\s*<\/key>\s*<true\s*\/>/.test(content)) {
        return;
    }
    const rel = (0, ipaExtractor_1.relativeTo)(rootDir, infoPlistPath);
    findings.push({
        id: 'IS-006',
        ruleId: 'IS-006',
        category: 'INSECURE_STORAGE',
        title: 'File Sharing Enabled (UIFileSharingEnabled)',
        severity: 'LOW',
        confidence: 'CONFIRMED',
        description: 'UIFileSharingEnabled exposes the app\'s Documents folder through Finder / iTunes file sharing. Anything stored there can be copied off the device.',
        evidence: 'UIFileSharingEnabled: true',
        location: rel,
        file: rel,
        recommendation: 'Disable file sharing unless it is a feature, and never keep sensitive data in Documents/.',
        cwe: 'CWE-538: Insertion of Sensitive Information into Externally-Accessible File or Directory',
        owasp: 'M9: Insecure Data Storage',
        masvs: 'MASVS-STORAGE-2'
    });
}
function checkAndroidBackup(allFilePaths, rootDir, findings) {
    for (const filePath of allFilePaths) {
        if (path.basename(filePath) !== 'AndroidManifest.xml') {
            continue;
        }
        const content = (0, textScan_1.readTextFile)(filePath);
        if (content === null) {
            continue;
        }
        const m = /android:allowBackup\s*=\s*"true"/.exec(content);
        if (!m) {
            continue;
        }
        const rel = (0, ipaExtractor_1.relativeTo)(rootDir, filePath);
        const line = (0, textScan_1.lineAt)(content, m.index);
        findings.push({
            id: 'IS-008',
            ruleId: 'IS-008',
            category: 'INSECURE_STORAGE',
            title: 'App Data Backup Allowed (android:allowBackup)',
            severity: 'LOW',
            confidence: 'CONFIRMED',
            description: 'android:allowBackup="true" lets the app\'s private files, databases and SharedPreferences be copied off the device through Android backup (adb backup on older versions, cloud and device-to-device transfer on newer ones).',
            evidence: (0, textScan_1.lineText)(content, line).slice(0, 200),
            location: `${rel}:${line}`,
            file: rel,
            line,
            recommendation: 'Set android:allowBackup="false", or use android:dataExtractionRules / fullBackupContent to exclude files that hold tokens, credentials or personal data.',
            cwe: 'CWE-530: Exposure of Backup File to an Unauthorized Control Sphere',
            owasp: 'M9: Insecure Data Storage',
            masvs: 'MASVS-STORAGE-2'
        });
    }
}
const NO_FILE_PROTECTION = /\.noFileProtection\b|FileProtectionType\.none\b|\bNSFileProtectionNone\b|\bNSDataWritingFileProtectionNone\b|\.completeFileProtectionNone\b/g;
function checkNoFileProtection(allFilePaths, rootDir, findings) {
    for (const filePath of allFilePaths) {
        if (!/\.(swift|m|mm)$/i.test(filePath)) {
            continue;
        }
        const content = (0, textScan_1.readTextFile)(filePath);
        if (content === null) {
            continue;
        }
        const rel = (0, ipaExtractor_1.relativeTo)(rootDir, filePath);
        NO_FILE_PROTECTION.lastIndex = 0;
        for (const m of content.matchAll(NO_FILE_PROTECTION)) {
            const line = (0, textScan_1.lineAt)(content, m.index || 0);
            const text = (0, textScan_1.lineText)(content, line);
            // Only uses that set the protection count; comments and comparisons (isEqualToString:, ==) do not.
            if ((0, textScan_1.isInComment)(content, m.index || 0) || /isEqual|[=!]=|\bcase\b|switch/.test(text)) {
                continue;
            }
            findings.push({
                id: 'IS-009',
                ruleId: 'IS-009',
                category: 'INSECURE_STORAGE',
                title: 'File Written Without Data Protection',
                severity: 'MEDIUM',
                confidence: (0, textScan_1.isTestOrDocPath)(rel) ? 'LOW' : 'HIGH',
                description: `${m[0].replace(/^\./, '')} stores the file without iOS Data Protection encryption, so it stays readable even while the device is locked.`,
                evidence: (0, textScan_1.lineText)(content, line).slice(0, 200),
                location: `${rel}:${line}`,
                file: rel,
                line,
                recommendation: 'Use .completeFileProtection (NSFileProtectionComplete) for files that contain sensitive data.',
                cwe: 'CWE-311: Missing Encryption of Sensitive Data',
                owasp: 'M9: Insecure Data Storage',
                masvs: MASVS_STORAGE
            });
        }
    }
}
const LOG_CALL = /(?<![\w.])(?:Log\.[dviwe]|System\.(?:out|err)\.print(?:ln)?|Timber\.[dviwe]|println|print|debugPrint|NSLog|console\.(?:log|debug|info|warn|error))\s*\(/g;
const SENSITIVE_LOG_NAME = /token|password|passwd|pwd|secret|session|otp|pin\b|cvv|card_?number|creditcard/i;
/** Keeps the code outside string literals plus the interpolations inside them ($x, ${x}, \(x)). */
function loggedValues(args) {
    return args.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, s => (s.match(/\$\{[^}]*\}|\$\w+|\\\([^)]*\)/g) ?? []).join(' '));
}
function checkSensitiveLogging(allFilePaths, rootDir, findings) {
    for (const filePath of allFilePaths) {
        if (!textScan_1.SOURCE_CODE_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
            continue;
        }
        const content = (0, textScan_1.readTextFile)(filePath);
        if (content === null) {
            continue;
        }
        const rel = (0, ipaExtractor_1.relativeTo)(rootDir, filePath);
        LOG_CALL.lastIndex = 0;
        for (const m of content.matchAll(LOG_CALL)) {
            if ((0, textScan_1.isInComment)(content, m.index || 0)) {
                continue;
            }
            const values = loggedValues((0, textScan_1.callArgs)(content, (m.index || 0) + m[0].length - 1));
            const name = values.match(SENSITIVE_LOG_NAME);
            if (!name) {
                continue;
            }
            const line = (0, textScan_1.lineAt)(content, m.index || 0);
            findings.push({
                id: 'IS-010',
                ruleId: 'IS-010',
                category: 'INSECURE_STORAGE',
                title: 'Sensitive Value Written to Logs',
                severity: 'MEDIUM',
                confidence: (0, textScan_1.isTestOrDocPath)(rel) ? 'LOW' : 'MEDIUM',
                description: `A value whose name contains "${name[0]}" is passed to ${m[0].replace(/\s*\($/, '')}(). Device logs can be read over USB (adb logcat, Xcode console), are collected by crash and analytics tools, and on old Android versions by other apps, so the value can leak.`,
                evidence: (0, textScan_1.lineText)(content, line).slice(0, 200),
                location: `${rel}:${line}`,
                file: rel,
                line,
                recommendation: 'Never log tokens, passwords, OTPs, PINs or card data. Remove the call, log only a non-sensitive event ("login succeeded"), and strip debug logging from release builds (R8 -assumenosideeffects for android.util.Log, os_log with .private on iOS).',
                cwe: 'CWE-532: Insertion of Sensitive Information into Log File',
                owasp: 'M9: Insecure Data Storage',
                masvs: 'MASVS-STORAGE-2'
            });
        }
    }
}
//# sourceMappingURL=insecureStorage.js.map