export type SeverityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
export type ConfidenceLevel = 'CONFIRMED' | 'HIGH' | 'MEDIUM' | 'LOW';
export type FindingCategory =
  | 'BINARY_ANALYSIS'
  | 'INSECURE_APIS'
  | 'WEAK_CRYPTO'
  | 'PERMISSIONS_PRIVACY'
  | 'CODE_ANALYSIS'
  | 'HARDCODED_SECRET'
  | 'INSECURE_STORAGE'
  | 'API_SECURITY'
  | 'AUTH_SESSION'
  | 'ACCESS_CONTROL'
  | 'WEBVIEW';
export type RiskLevel = 'Critical' | 'High' | 'Medium' | 'Low';

/**
 * The six thesis categories are the "core" scope and the only ones counted in
 * the evaluation. The other five are supplementary checks inherited from the
 * MobSF-style audit and can be switched off (isentinel.includeSupplementaryChecks).
 */
export const CORE_CATEGORIES: FindingCategory[] = ['HARDCODED_SECRET', 'INSECURE_STORAGE', 'API_SECURITY', 'AUTH_SESSION', 'ACCESS_CONTROL', 'WEBVIEW'];

/**
 * The five vulnerability topics of the revised paper (Scope: Automated Mobile Application
 * Vulnerability Detection Module). Every core finding maps to exactly one topic; the learning
 * challenges, progress tracking and reports are organised by these topics.
 */
export type SecurityTopic = 'AUTH_SESSION' | 'NETWORK' | 'SENSITIVE_DATA' | 'ACCESS_CONTROL' | 'WEBVIEW';

export const SECURITY_TOPICS: SecurityTopic[] = ['AUTH_SESSION', 'NETWORK', 'SENSITIVE_DATA', 'ACCESS_CONTROL', 'WEBVIEW'];

export const TOPIC_LABELS: Record<SecurityTopic, string> = {
  AUTH_SESSION: 'Authentication & Session Security',
  NETWORK: 'Network Communication Security',
  SENSITIVE_DATA: 'Sensitive Data Exposure',
  ACCESS_CONTROL: 'Access Control',
  WEBVIEW: 'WebView Security'
};

/** Rule-level exceptions to the per-prefix topic mapping below. */
const RULE_TOPIC_OVERRIDES: Record<string, SecurityTopic> = {
  'API-002': 'AUTH_SESSION',
  'API-013': 'AUTH_SESSION',
  'API-009': 'WEBVIEW'
};

/** Maps a finding to one of the five paper topics; undefined for supplementary findings. */
export function topicOf(f: Pick<Finding, 'ruleId' | 'id' | 'category'>): SecurityTopic | undefined {
  const rule = (f.ruleId ?? f.id).split('.')[0];
  if (RULE_TOPIC_OVERRIDES[rule]) { return RULE_TOPIC_OVERRIDES[rule]; }
  switch (f.category) {
    case 'HARDCODED_SECRET':
    case 'INSECURE_STORAGE': return 'SENSITIVE_DATA';
    case 'API_SECURITY': return 'NETWORK';
    case 'AUTH_SESSION': return 'AUTH_SESSION';
    case 'ACCESS_CONTROL': return 'ACCESS_CONTROL';
    case 'WEBVIEW': return 'WEBVIEW';
    default: return undefined;
  }
}

export const CATEGORY_LABELS: Record<FindingCategory, string> = {
  HARDCODED_SECRET: 'Hardcoded Secrets',
  INSECURE_STORAGE: 'Insecure Data Storage',
  API_SECURITY: 'API & Network Security',
  AUTH_SESSION: 'Authentication & Session',
  ACCESS_CONTROL: 'Access Control',
  WEBVIEW: 'WebView Security',
  BINARY_ANALYSIS: 'Binary Protections (supplementary)',
  INSECURE_APIS: 'Insecure C APIs (supplementary)',
  WEAK_CRYPTO: 'Weak Cryptography (supplementary)',
  PERMISSIONS_PRIVACY: 'Permissions & Privacy (supplementary)',
  CODE_ANALYSIS: 'Code Analysis (supplementary)'
};

export interface Finding {
  /** Per-report sequence number, assigned by the scanner (e.g. HS-003). */
  id: string;
  /** Stable rule identifier used for ground-truth matching (e.g. HS-001). */
  ruleId?: string;
  category: FindingCategory;
  title: string;
  severity: SeverityLevel;
  confidence?: ConfidenceLevel;
  description: string;
  evidence: string;
  location: string;
  recommendation: string;
  cwe?: string;
  owasp?: string;
  masvs?: string;
  /** Path relative to the scanned root, when the finding comes from a single file. */
  file?: string;
  /** 1-based line number, only for text/source files. */
  line?: number;
  /** Hash of the matched secret value, used to drop cross-module duplicates. Never the raw value. */
  fingerprint?: string;
}

export interface AppMetadata {
  appName: string;
  bundleId: string;
  version: string;
  buildVersion: string;
  minimumOSVersion: string;
  buildMode: 'Debug' | 'Release' | 'Unknown';
  entitlements: Record<string, unknown>;
}

export interface CategorySummary {
  binaryAnalysis: number;
  insecureApis: number;
  weakCrypto: number;
  permissionsPrivacy: number;
  codeAnalysis: number;
  hardcodedSecrets: number;
  insecureStorage: number;
  apiSecurity: number;
  authSession: number;
  accessControl: number;
  webView: number;
}

export interface SeveritySummary {
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
}

export type InputKind = 'ipa' | 'apk' | 'source-zip' | 'source-folder';

/** Printable strings pulled from a compiled file (Mach-O, DEX, resources.arsc, native .so). */
export interface BinarySource {
  /** Display path, e.g. "classes.dex (strings)". */
  rel: string;
  strings: string[];
}

export interface Report {
  appMetadata: AppMetadata;
  analyzedAt: string;
  ipaPath: string;
  inputKind: InputKind;
  targetMode: 'Release' | 'Debug';
  includeSupplementary: boolean;
  /** Absolute root of the scanned folder (folder scans only), used for editor diagnostics. */
  sourceRoot?: string;
  /** Limitations that affect this particular scan (e.g. an encrypted binary). */
  notes: string[];
  findings: Finding[];
  riskScore: number;
  riskLevel: RiskLevel;
  severitySummary: SeveritySummary;
  categorySummary: CategorySummary;
}

export const SEVERITY_WEIGHTS: Record<SeverityLevel, number> = {
  CRITICAL: 40,
  HIGH: 15,
  MEDIUM: 5,
  LOW: 1,
  INFO: 0
};

export function computeRiskScore(findings: Finding[]): { score: number; level: RiskLevel } {
  const raw = findings.reduce((sum, f) => sum + SEVERITY_WEIGHTS[f.severity], 0);
  const score = Math.min(100, raw);

  let level: RiskLevel;
  if (score >= 70) { level = 'Critical'; }
  else if (score >= 40) { level = 'High'; }
  else if (score >= 15) { level = 'Medium'; }
  else { level = 'Low'; }

  return { score, level };
}

export function buildSeveritySummary(findings: Finding[]): SeveritySummary {
  return {
    critical: findings.filter(f => f.severity === 'CRITICAL').length,
    high: findings.filter(f => f.severity === 'HIGH').length,
    medium: findings.filter(f => f.severity === 'MEDIUM').length,
    low: findings.filter(f => f.severity === 'LOW').length,
    info: findings.filter(f => f.severity === 'INFO').length
  };
}

export function buildCategorySummary(findings: Finding[]): CategorySummary {
  return {
    binaryAnalysis: findings.filter(f => f.category === 'BINARY_ANALYSIS').length,
    insecureApis: findings.filter(f => f.category === 'INSECURE_APIS').length,
    weakCrypto: findings.filter(f => f.category === 'WEAK_CRYPTO').length,
    permissionsPrivacy: findings.filter(f => f.category === 'PERMISSIONS_PRIVACY').length,
    codeAnalysis: findings.filter(f => f.category === 'CODE_ANALYSIS').length,
    hardcodedSecrets: findings.filter(f => f.category === 'HARDCODED_SECRET').length,
    insecureStorage: findings.filter(f => f.category === 'INSECURE_STORAGE').length,
    apiSecurity: findings.filter(f => f.category === 'API_SECURITY').length,
    authSession: findings.filter(f => f.category === 'AUTH_SESSION').length,
    accessControl: findings.filter(f => f.category === 'ACCESS_CONTROL').length,
    webView: findings.filter(f => f.category === 'WEBVIEW').length
  };
}

export function isCoreFinding(f: Finding): boolean {
  return CORE_CATEGORIES.includes(f.category);
}

/**
 * Redacts a secret for display and export (thesis, Legal and Ethical Considerations):
 * keeps a short prefix and suffix so the developer can still recognise the value.
 */
export function redactSecret(value: string): string {
  if (value.length <= 8) { return '*'.repeat(value.length); }
  const keep = value.length >= 20 ? 4 : 2;
  return value.slice(0, keep) + '*'.repeat(Math.min(12, value.length - keep * 2)) + value.slice(-keep);
}
