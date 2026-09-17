import * as path from 'path';
import { extractIPA, extractStringsFromBinary, readAppMetadata, ExtractedIPA } from './ipaExtractor';
import { parseMachoBinary } from './machoParser';
import { checkBinaryProtections } from './checks/binaryAnalysis';
import { checkInsecureApis } from './checks/insecureApis';
import { checkWeakCrypto } from './checks/weakCrypto';
import { checkPermissionsAndPrivacy } from './checks/permissionsPrivacy';
import { checkCodeAnalysis } from './checks/codeAnalysis';
import { checkHardcodedSecrets } from './checks/hardcodedSecrets';
import { checkInsecureStorage } from './checks/insecureStorage';
import { checkApiSecurity } from './checks/apiSecurity';
import { Report, Finding, computeRiskScore, buildSeveritySummary, buildCategorySummary } from './models';

export interface ScanProgress {
  stage: string;
  percent: number;
}

export type ProgressCallback = (progress: ScanProgress) => void;

export interface ScanOptions {
  targetMode?: 'Release' | 'Debug';
}

export async function scanIPA(
  ipaPath: string,
  onProgress?: ProgressCallback,
  options?: ScanOptions
): Promise<Report> {
  let extracted: ExtractedIPA | null = null;

  try {
    onProgress?.({ stage: 'Extracting IPA archive...', percent: 10 });
    extracted = await extractIPA(ipaPath);

    onProgress?.({ stage: 'Reading manifest & privacy permissions...', percent: 20 });
    const appMetadata = readAppMetadata(extracted.infoPlistPath, extracted.appDir);

    onProgress?.({ stage: 'Parsing Mach-O binary & compiler flags...', percent: 30 });
    let binaryStrings: string[] = [];
    if (extracted.binaryPath) {
      binaryStrings = extractStringsFromBinary(extracted.binaryPath);
    }
    const machoAnalysis = extracted.binaryPath
      ? parseMachoBinary(extracted.binaryPath)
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

    const allFindings: Finding[] = [];

    // 1. Binary Analysis (Mach-O Protections: PIE, Stack Canary, ARC, DRM, Symbols)
    onProgress?.({ stage: 'Auditing binary security (PIE, ARC, Stack Canary)...', percent: 40 });
    const binaryFindings = checkBinaryProtections(machoAnalysis, extracted.binaryPath, options?.targetMode);
    allFindings.push(...binaryFindings);

    // 2. Insecure C/C++ APIs (strcpy, sprintf, system, etc.)
    onProgress?.({ stage: 'Scanning for banned C APIs & memory safety...', percent: 50 });
    const apiCFindings = checkInsecureApis(binaryStrings);
    allFindings.push(...apiCFindings);

    // 3. Weak Cryptography & PRNG (MD5, SHA1, DES, RC4, ECB, rand)
    onProgress?.({ stage: 'Analyzing cryptography & random number generators...', percent: 60 });
    const cryptoFindings = checkWeakCrypto(binaryStrings, extracted.allFilePaths);
    allFindings.push(...cryptoFindings);

    // 4. Permissions & Privacy (Info.plist, Background Modes, Schemes)
    onProgress?.({ stage: 'Auditing privacy permissions & background execution...', percent: 70 });
    const permFindings = checkPermissionsAndPrivacy(extracted.infoPlistPath);
    allFindings.push(...permFindings);

    // 5. Code & Framework Analysis (UIWebView, Pasteboard, Logging, Jailbreak detection)
    onProgress?.({ stage: 'Auditing WebViews, Pasteboard & Code patterns...', percent: 75 });
    const codeFindings = checkCodeAnalysis(extracted.allFilePaths, binaryStrings, options?.targetMode);
    allFindings.push(...codeFindings);

    // 6. Hardcoded Secrets
    onProgress?.({ stage: 'Scanning for hardcoded secrets...', percent: 80 });
    const secretFindings = checkHardcodedSecrets(extracted.allFilePaths, binaryStrings);
    allFindings.push(...secretFindings);

    // 7. Insecure Data Storage & Plists
    onProgress?.({ stage: 'Checking insecure data storage & ATS...', percent: 85 });
    const storageFindings = checkInsecureStorage(
      extracted.infoPlistPath,
      extracted.allPlistPaths,
      extracted.allFilePaths,
      extracted.appDir,
      binaryStrings
    );
    allFindings.push(...storageFindings);

    // 8. API & Network Security
    onProgress?.({ stage: 'Analyzing API & transport security...', percent: 90 });
    const apiFindings = checkApiSecurity(
      extracted.infoPlistPath,
      extracted.allFilePaths,
      binaryStrings
    );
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

    const { score, level } = computeRiskScore(allFindings);

    const report: Report = {
      appMetadata,
      analyzedAt: new Date().toISOString(),
      ipaPath,
      findings: allFindings,
      riskScore: score,
      riskLevel: level,
      severitySummary: buildSeveritySummary(allFindings),
      categorySummary: buildCategorySummary(allFindings)
    };

    onProgress?.({ stage: 'Analysis complete.', percent: 100 });

    return report;

  } finally {
    if (extracted) {
      extracted.cleanup();
    }
  }
}
