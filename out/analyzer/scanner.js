"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.scanIPA = scanIPA;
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
const models_1 = require("./models");
async function scanIPA(ipaPath, onProgress, options) {
    let extracted = null;
    try {
        onProgress?.({ stage: 'Extracting IPA archive...', percent: 10 });
        extracted = await (0, ipaExtractor_1.extractIPA)(ipaPath);
        onProgress?.({ stage: 'Reading manifest & privacy permissions...', percent: 20 });
        const appMetadata = (0, ipaExtractor_1.readAppMetadata)(extracted.infoPlistPath, extracted.appDir);
        onProgress?.({ stage: 'Parsing Mach-O binary & compiler flags...', percent: 30 });
        let binaryStrings = [];
        if (extracted.binaryPath) {
            binaryStrings = (0, ipaExtractor_1.extractStringsFromBinary)(extracted.binaryPath);
        }
        const machoAnalysis = extracted.binaryPath
            ? (0, machoParser_1.parseMachoBinary)(extracted.binaryPath)
            : {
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
        const allFindings = [];
        // 1. Binary Analysis (Mach-O Protections: PIE, Stack Canary, ARC, DRM, Symbols)
        onProgress?.({ stage: 'Auditing binary security (PIE, ARC, Stack Canary)...', percent: 40 });
        const binaryFindings = (0, binaryAnalysis_1.checkBinaryProtections)(machoAnalysis, extracted.binaryPath, options?.targetMode);
        allFindings.push(...binaryFindings);
        // 2. Insecure C/C++ APIs (strcpy, sprintf, system, etc.)
        onProgress?.({ stage: 'Scanning for banned C APIs & memory safety...', percent: 50 });
        const apiCFindings = (0, insecureApis_1.checkInsecureApis)(binaryStrings);
        allFindings.push(...apiCFindings);
        // 3. Weak Cryptography & PRNG (MD5, SHA1, DES, RC4, ECB, rand)
        onProgress?.({ stage: 'Analyzing cryptography & random number generators...', percent: 60 });
        const cryptoFindings = (0, weakCrypto_1.checkWeakCrypto)(binaryStrings, extracted.allFilePaths);
        allFindings.push(...cryptoFindings);
        // 4. Permissions & Privacy (Info.plist, Background Modes, Schemes)
        onProgress?.({ stage: 'Auditing privacy permissions & background execution...', percent: 70 });
        const permFindings = (0, permissionsPrivacy_1.checkPermissionsAndPrivacy)(extracted.infoPlistPath);
        allFindings.push(...permFindings);
        // 5. Code & Framework Analysis (UIWebView, Pasteboard, Logging, Jailbreak detection)
        onProgress?.({ stage: 'Auditing WebViews, Pasteboard & Code patterns...', percent: 75 });
        const codeFindings = (0, codeAnalysis_1.checkCodeAnalysis)(extracted.allFilePaths, binaryStrings, options?.targetMode);
        allFindings.push(...codeFindings);
        // 6. Hardcoded Secrets
        onProgress?.({ stage: 'Scanning for hardcoded secrets...', percent: 80 });
        const secretFindings = (0, hardcodedSecrets_1.checkHardcodedSecrets)(extracted.allFilePaths, binaryStrings);
        allFindings.push(...secretFindings);
        // 7. Insecure Data Storage & Plists
        onProgress?.({ stage: 'Checking insecure data storage & ATS...', percent: 85 });
        const storageFindings = (0, insecureStorage_1.checkInsecureStorage)(extracted.infoPlistPath, extracted.allPlistPaths, extracted.allFilePaths, extracted.appDir, binaryStrings);
        allFindings.push(...storageFindings);
        // 8. API & Network Security
        onProgress?.({ stage: 'Analyzing API & transport security...', percent: 90 });
        const apiFindings = (0, apiSecurity_1.checkApiSecurity)(extracted.infoPlistPath, extracted.allFilePaths, binaryStrings);
        allFindings.push(...apiFindings);
        // Build Mode Integrity Check
        onProgress?.({ stage: 'Evaluating build mode integrity...', percent: 95 });
        if (options?.targetMode === 'Release' && appMetadata.buildMode === 'Debug') {
            allFindings.unshift({
                id: 'SEC-MODE-001',
                category: 'INSECURE_STORAGE',
                title: 'Debug Entitlement (get-task-allow) Active in Release Scan',
                severity: 'CRITICAL',
                description: 'The IPA was targeted for Release evaluation, but has debug entitlements (get-task-allow: true) enabled. Debuggable applications allow attackers to attach lldb, hook functions via Cycript/Frida, and dump decrypted memory.',
                evidence: `Audit Mode: Release | Detected Build Mode: Debug | get-task-allow: true`,
                location: 'Payload/*.app/Info.plist & Entitlements',
                recommendation: 'Build the iOS application with an App Store or Ad-Hoc Distribution provisioning profile with get-task-allow set to false and debugging symbols stripped.',
                cwe: 'CWE-489: Active Debug Code',
                owasp: 'M7: Client Code Quality'
            });
        }
        const { score, level } = (0, models_1.computeRiskScore)(allFindings);
        const report = {
            appMetadata,
            analyzedAt: new Date().toISOString(),
            ipaPath,
            findings: allFindings,
            riskScore: score,
            riskLevel: level,
            severitySummary: (0, models_1.buildSeveritySummary)(allFindings),
            categorySummary: (0, models_1.buildCategorySummary)(allFindings)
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
//# sourceMappingURL=scanner.js.map