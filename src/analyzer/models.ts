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
  | 'API_SECURITY';
export type RiskLevel = 'Critical' | 'High' | 'Medium' | 'Low';

export interface Finding {
  id: string;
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
}

export interface SeveritySummary {
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
}

export interface Report {
  appMetadata: AppMetadata;
  analyzedAt: string;
  ipaPath: string;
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
    apiSecurity: findings.filter(f => f.category === 'API_SECURITY').length
  };
}
