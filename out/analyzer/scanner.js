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
exports.isCoreFinding = void 0;
exports.scanIPA = scanIPA;
const path = __importStar(require("path"));
const ipaExtractor_1 = require("./ipaExtractor");
const machoParser_1 = require("./machoParser");
const binaryAnalysis_1 = require("./checks/binaryAnalysis");
const insecureApis_1 = require("./checks/insecureApis");
const weakCrypto_1 = require("./checks/weakCrypto");
const permissionsPrivacy_1 = require("./checks/permissionsPrivacy");
const codeAnalysis_1 = require("./checks/codeAnalysis");
const hardcodedSecrets_1 = require("./checks/hardcodedSecrets");
const insecureStorage_1 = require("./checks/insecureStorage");
const apiSecurity_1 = require("./checks/apiSecurity");
const authSession_1 = require("./checks/authSession");
const accessControl_1 = require("./checks/accessControl");
const webView_1 = require("./checks/webView");
const models_1 = require("./models");
Object.defineProperty(exports, "isCoreFinding", { enumerable: true, get: function () { return models_1.isCoreFinding; } });
const EMPTY_MACHO = {
    isMacho: false,
    arch: 'Unknown',
    isPie: false,
    hasStackCanary: false,
    hasArc: false,
    isEncrypted: false,
    cryptid: 0,
    isStripped: false,
    symbolCount: 0,
    hasRestrictedSegment: false,
    hasRpath: false,
    rpaths: [],
    loadedDylibs: []
};
/** Scans an .ipa, a source-code .zip or a source folder. */
async function scanIPA(inputPath, onProgress, options) {
    const targetMode = options?.targetMode ?? 'Release';
    const includeSupplementary = options?.includeSupplementary ?? true;
    let extracted = null;
    try {
        onProgress?.({ stage: 'Extracting and indexing files...', percent: 10 });
        extracted = await (0, ipaExtractor_1.loadTarget)(inputPath, options?.excludedDirs ?? ipaExtractor_1.DEFAULT_EXCLUDED_DIRS);
        const root = extracted.rootDir;
        onProgress?.({ stage: 'Reading application metadata & entitlements...', percent: 20 });
        const inputName = path.basename(inputPath).replace(/\.(zip|apk)$/i, '');
        const appMetadata = !extracted.infoPlistPath && extracted.androidManifestPath
            ? (0, ipaExtractor_1.readAndroidMetadata)(extracted.androidManifestPath, inputName, extracted.kind === 'apk')
            : (0, ipaExtractor_1.readAppMetadata)(extracted.infoPlistPath, extracted.appDir, extracted.entitlementsXml);
        if (extracted.kind !== 'ipa' && extracted.kind !== 'apk' && appMetadata.appName === path.basename(extracted.appDir, '.app')) {
            appMetadata.appName = inputName;
        }
        // Strings from compiled code: the iOS Mach-O binary, or DEX / resources.arsc / native libraries for APKs.
        let binaryStrings = [];
        const binarySources = [...extracted.binarySources];
        const machoAnalysis = extracted.binaryPath ? (0, machoParser_1.parseMachoBinary)(extracted.binaryPath) : EMPTY_MACHO;
        if (extracted.binaryPath && !machoAnalysis.isEncrypted) {
            onProgress?.({ stage: 'Parsing Mach-O binary...', percent: 30 });
            binaryStrings = (0, ipaExtractor_1.extractStringsFromBinary)(extracted.binaryPath);
            binarySources.unshift({ rel: `${(0, ipaExtractor_1.relativeTo)(root, extracted.binaryPath)} (binary strings)`, strings: binaryStrings });
        }
        const notes = [];
        if (machoAnalysis.isEncrypted) {
            notes.push('The app binary is FairPlay-encrypted (App Store download), so no strings could be read from it. Binary-based checks are incomplete; scan a build you compiled yourself instead.');
        }
        if (extracted.kind === 'ipa' || extracted.kind === 'apk') {
            notes.push('Compiled apps contain no source code, so source-only checks (e.g. UserDefaults and SharedPreferences writes, disabled certificate validation) cannot run, and findings in compiled code point to a file rather than a line. Scan the source project for full coverage.');
        }
        const allFindings = [];
        // Core modules (thesis scope). Secrets run first so that later modules can skip values it already reported.
        onProgress?.({ stage: 'Hardcoded Secrets Detection...', percent: 45 });
        allFindings.push(...(0, hardcodedSecrets_1.checkHardcodedSecrets)(extracted.allFilePaths, binarySources, root));
        onProgress?.({ stage: 'Insecure Data Storage Detection...', percent: 60 });
        const storageWrites = (0, insecureStorage_1.findStorageWrites)(extracted.allFilePaths, root);
        allFindings.push(...(0, insecureStorage_1.checkInsecureStorage)(extracted.infoPlistPath, extracted.allPlistPaths, extracted.allFilePaths, root, binarySources, extracted.entitlementsXml, storageWrites));
        onProgress?.({ stage: 'API & Network Security Detection...', percent: 75 });
        allFindings.push(...(0, apiSecurity_1.checkApiSecurity)(extracted.infoPlistPath, extracted.allFilePaths, binarySources, root, storageWrites, targetMode));
        onProgress?.({ stage: 'Authentication & Session Detection...', percent: 78 });
        allFindings.push(...(0, authSession_1.checkAuthSession)(extracted.allFilePaths, root));
        // Runs on APKs too: their binary manifest is decoded to a text AndroidManifest.xml.
        onProgress?.({ stage: 'Access Control Detection...', percent: 80 });
        allFindings.push(...(0, accessControl_1.checkAccessControl)(extracted.allFilePaths, root));
        onProgress?.({ stage: 'WebView Security Detection...', percent: 82 });
        allFindings.push(...(0, webView_1.checkWebView)(extracted.allFilePaths, root, targetMode));
        if (includeSupplementary) {
            onProgress?.({ stage: 'Supplementary checks (binary, crypto, privacy, code)...', percent: 85 });
            if (extracted.binaryPath && extracted.kind === 'ipa') {
                allFindings.push(...(0, binaryAnalysis_1.checkBinaryProtections)(machoAnalysis, extracted.binaryPath, targetMode));
                allFindings.push(...(0, insecureApis_1.checkInsecureApis)(binaryStrings));
            }
            // The supplementary checks were written for iOS (Mach-O symbols, Info.plist, UIKit APIs).
            if (extracted.kind !== 'apk') {
                allFindings.push(...(0, weakCrypto_1.checkWeakCrypto)(binaryStrings, extracted.allFilePaths));
                allFindings.push(...(0, permissionsPrivacy_1.checkPermissionsAndPrivacy)(extracted.infoPlistPath));
                allFindings.push(...(0, codeAnalysis_1.checkCodeAnalysis)(extracted.allFilePaths, binaryStrings, targetMode));
            }
        }
        // Core release check, independent of the supplementary toggle: a debug build must not ship.
        if (targetMode === 'Release' && appMetadata.buildMode === 'Debug') {
            const android = !extracted.infoPlistPath && !!extracted.androidManifestPath;
            allFindings.unshift({
                id: 'BIN-DBG',
                category: 'BINARY_ANALYSIS',
                title: android ? 'Debuggable Build (android:debuggable) in Release Scan' : 'Debug Entitlement (get-task-allow) Active in Release Scan',
                severity: 'HIGH',
                description: android
                    ? 'The app was scanned in Release Mode but the manifest sets android:debuggable="true", which lets a debugger attach and exposes app data through run-as. Debug builds should not be distributed.'
                    : 'The app was scanned in Release Mode but is signed with get-task-allow = true, which lets a debugger attach to the process. Development-signed builds should not be distributed.',
                evidence: android ? 'Analysis Mode: Release | android:debuggable="true"' : 'Analysis Mode: Release | get-task-allow: true (code signature entitlements)',
                location: android ? 'AndroidManifest.xml' : 'Entitlements (code signature)',
                recommendation: android
                    ? 'Build with the release build type (debuggable false is the default) and remove android:debuggable from the manifest.'
                    : 'Distribute builds signed with an App Store or Ad Hoc distribution profile, which sets get-task-allow to false.',
                cwe: 'CWE-489: Active Debug Code',
                owasp: 'M7: Insufficient Binary Protections'
            });
        }
        onProgress?.({ stage: 'Classifying and de-duplicating findings...', percent: 95 });
        const findings = assignIds(dedupe(allFindings));
        const { score, level } = (0, models_1.computeRiskScore)(findings);
        const report = {
            appMetadata,
            analyzedAt: new Date().toISOString(),
            ipaPath: inputPath,
            inputKind: extracted.kind,
            targetMode,
            includeSupplementary,
            sourceRoot: extracted.kind === 'source-folder' ? root : undefined,
            notes,
            findings,
            riskScore: score,
            riskLevel: level,
            severitySummary: (0, models_1.buildSeveritySummary)(findings),
            categorySummary: (0, models_1.buildCategorySummary)(findings)
        };
        onProgress?.({ stage: 'Analysis complete.', percent: 100 });
        return report;
    }
    finally {
        if (extracted) {
            extracted.cleanup();
        }
    }
}
/**
 * Each check belongs to exactly one module, but a single value can still match two rules,
 * e.g. a key inside a URL query (API-002) that the secrets module already reported.
 * The first report of a value in a file wins.
 */
function dedupe(findings) {
    const seen = new Set();
    return findings.filter(f => {
        if (!f.fingerprint) {
            return true;
        }
        const key = `${f.file ?? f.location}:${f.fingerprint}`;
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}
/** Rule IDs are stable across scans; repeated hits get a suffix (HS-005, HS-005.2, ...). */
function assignIds(findings) {
    const counts = new Map();
    return findings.map(f => {
        const ruleId = f.ruleId ?? f.id;
        const n = (counts.get(ruleId) ?? 0) + 1;
        counts.set(ruleId, n);
        return { ...f, ruleId, id: n === 1 ? ruleId : `${ruleId}.${n}` };
    });
}
//# sourceMappingURL=scanner.js.map