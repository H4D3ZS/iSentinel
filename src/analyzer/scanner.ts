import * as path from 'path';
import { loadTarget, extractStringsFromBinary, readAppMetadata, readAndroidMetadata, relativeTo, ExtractedIPA, DEFAULT_EXCLUDED_DIRS } from './ipaExtractor';
import { parseMachoBinary } from './machoParser';
import { checkBinaryProtections } from './checks/binaryAnalysis';
import { checkInsecureApis } from './checks/insecureApis';
import { checkWeakCrypto } from './checks/weakCrypto';
import { checkPermissionsAndPrivacy } from './checks/permissionsPrivacy';
import { checkCodeAnalysis } from './checks/codeAnalysis';
import { checkHardcodedSecrets } from './checks/hardcodedSecrets';
import { checkInsecureStorage, findStorageWrites } from './checks/insecureStorage';
import { checkApiSecurity } from './checks/apiSecurity';
import { checkAuthSession } from './checks/authSession';
import { checkAccessControl } from './checks/accessControl';
import { checkWebView } from './checks/webView';
import { Report, Finding, BinarySource, computeRiskScore, buildSeveritySummary, buildCategorySummary, isCoreFinding } from './models';

export interface ScanProgress {
  stage: string;
  percent: number;
}

export type ProgressCallback = (progress: ScanProgress) => void;

export interface ScanOptions {
  /**
   * Release Mode: the build is treated as shippable. Development/staging endpoints are raised
   * to Medium and an active debug entitlement (get-task-allow) is reported.
   * Debug Mode: development endpoints are expected and reported as Info only.
   */
  targetMode?: 'Release' | 'Debug';
  /** Include the five supplementary categories that are outside the thesis scope (default true). */
  includeSupplementary?: boolean;
  /** Folder names skipped when scanning source projects. */
  excludedDirs?: string[];
}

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
export async function scanIPA(
  inputPath: string,
  onProgress?: ProgressCallback,
  options?: ScanOptions
): Promise<Report> {
  const targetMode = options?.targetMode ?? 'Release';
  const includeSupplementary = options?.includeSupplementary ?? true;
  let extracted: ExtractedIPA | null = null;

  try {
    onProgress?.({ stage: 'Extracting and indexing files...', percent: 10 });
    extracted = await loadTarget(inputPath, options?.excludedDirs ?? DEFAULT_EXCLUDED_DIRS);
    const root = extracted.rootDir;

    onProgress?.({ stage: 'Reading application metadata & entitlements...', percent: 20 });
    const inputName = path.basename(inputPath).replace(/\.(zip|apk)$/i, '');
    const appMetadata = !extracted.infoPlistPath && extracted.androidManifestPath
      ? readAndroidMetadata(extracted.androidManifestPath, inputName, extracted.kind === 'apk')
      : readAppMetadata(extracted.infoPlistPath, extracted.appDir, extracted.entitlementsXml);
    if (extracted.kind !== 'ipa' && extracted.kind !== 'apk' && appMetadata.appName === path.basename(extracted.appDir, '.app')) {
      appMetadata.appName = inputName;
    }

    // Strings from compiled code: the iOS Mach-O binary, or DEX / resources.arsc / native libraries for APKs.
    let binaryStrings: string[] = [];
    const binarySources: BinarySource[] = [...extracted.binarySources];
    const machoAnalysis = extracted.binaryPath ? parseMachoBinary(extracted.binaryPath) : EMPTY_MACHO;
    if (extracted.binaryPath && !machoAnalysis.isEncrypted) {
      onProgress?.({ stage: 'Parsing Mach-O binary...', percent: 30 });
      binaryStrings = extractStringsFromBinary(extracted.binaryPath);
      binarySources.unshift({ rel: `${relativeTo(root, extracted.binaryPath)} (binary strings)`, strings: binaryStrings });
    }

    const notes: string[] = [];
    if (machoAnalysis.isEncrypted) {
      notes.push('The app binary is FairPlay-encrypted (App Store download), so no strings could be read from it. Binary-based checks are incomplete; scan a build you compiled yourself instead.');
    }
    if (extracted.kind === 'ipa' || extracted.kind === 'apk') {
      notes.push('Compiled apps contain no source code, so source-only checks (e.g. UserDefaults and SharedPreferences writes, disabled certificate validation) cannot run, and findings in compiled code point to a file rather than a line. Scan the source project for full coverage.');
    }

    const allFindings: Finding[] = [];

    // Core modules (thesis scope). Secrets run first so that later modules can skip values it already reported.
    onProgress?.({ stage: 'Hardcoded Secrets Detection...', percent: 45 });
    allFindings.push(...checkHardcodedSecrets(extracted.allFilePaths, binarySources, root));

    onProgress?.({ stage: 'Insecure Data Storage Detection...', percent: 60 });
    const storageWrites = findStorageWrites(extracted.allFilePaths, root);
    allFindings.push(...checkInsecureStorage(
      extracted.infoPlistPath,
      extracted.allPlistPaths,
      extracted.allFilePaths,
      root,
      binarySources,
      extracted.entitlementsXml,
      storageWrites
    ));

    onProgress?.({ stage: 'API & Network Security Detection...', percent: 75 });
    allFindings.push(...checkApiSecurity(
      extracted.infoPlistPath,
      extracted.allFilePaths,
      binarySources,
      root,
      storageWrites,
      targetMode
    ));

    onProgress?.({ stage: 'Authentication & Session Detection...', percent: 78 });
    allFindings.push(...checkAuthSession(extracted.allFilePaths, root));

    // Runs on APKs too: their binary manifest is decoded to a text AndroidManifest.xml.
    onProgress?.({ stage: 'Access Control Detection...', percent: 80 });
    allFindings.push(...checkAccessControl(extracted.allFilePaths, root));

    onProgress?.({ stage: 'WebView Security Detection...', percent: 82 });
    allFindings.push(...checkWebView(extracted.allFilePaths, root, targetMode));

    if (includeSupplementary) {
      onProgress?.({ stage: 'Supplementary checks (binary, crypto, privacy, code)...', percent: 85 });
      if (extracted.binaryPath && extracted.kind === 'ipa') {
        allFindings.push(...checkBinaryProtections(machoAnalysis, extracted.binaryPath, targetMode));
        allFindings.push(...checkInsecureApis(binaryStrings));
      }
      // The supplementary checks were written for iOS (Mach-O symbols, Info.plist, UIKit APIs).
      if (extracted.kind !== 'apk') {
        allFindings.push(...checkWeakCrypto(binaryStrings, extracted.allFilePaths));
        allFindings.push(...checkPermissionsAndPrivacy(extracted.infoPlistPath));
        allFindings.push(...checkCodeAnalysis(extracted.allFilePaths, binaryStrings, targetMode));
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
    const { score, level } = computeRiskScore(findings);

    const report: Report = {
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
      severitySummary: buildSeveritySummary(findings),
      categorySummary: buildCategorySummary(findings)
    };

    onProgress?.({ stage: 'Analysis complete.', percent: 100 });
    return report;

  } finally {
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
function dedupe(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  return findings.filter(f => {
    if (!f.fingerprint) { return true; }
    const key = `${f.file ?? f.location}:${f.fingerprint}`;
    if (seen.has(key)) { return false; }
    seen.add(key);
    return true;
  });
}

/** Rule IDs are stable across scans; repeated hits get a suffix (HS-005, HS-005.2, ...). */
function assignIds(findings: Finding[]): Finding[] {
  const counts = new Map<string, number>();
  return findings.map(f => {
    const ruleId = f.ruleId ?? f.id;
    const n = (counts.get(ruleId) ?? 0) + 1;
    counts.set(ruleId, n);
    return { ...f, ruleId, id: n === 1 ? ruleId : `${ruleId}.${n}` };
  });
}

export { isCoreFinding };
