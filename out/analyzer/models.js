"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SEVERITY_WEIGHTS = void 0;
exports.computeRiskScore = computeRiskScore;
exports.buildSeveritySummary = buildSeveritySummary;
exports.buildCategorySummary = buildCategorySummary;
exports.SEVERITY_WEIGHTS = {
    CRITICAL: 40,
    HIGH: 15,
    MEDIUM: 5,
    LOW: 1,
    INFO: 0
};
function computeRiskScore(findings) {
    const raw = findings.reduce((sum, f) => sum + exports.SEVERITY_WEIGHTS[f.severity], 0);
    const score = Math.min(100, raw);
    let level;
    if (score >= 70) {
        level = 'Critical';
    }
    else if (score >= 40) {
        level = 'High';
    }
    else if (score >= 15) {
        level = 'Medium';
    }
    else {
        level = 'Low';
    }
    return { score, level };
}
function buildSeveritySummary(findings) {
    return {
        critical: findings.filter(f => f.severity === 'CRITICAL').length,
        high: findings.filter(f => f.severity === 'HIGH').length,
        medium: findings.filter(f => f.severity === 'MEDIUM').length,
        low: findings.filter(f => f.severity === 'LOW').length,
        info: findings.filter(f => f.severity === 'INFO').length
    };
}
function buildCategorySummary(findings) {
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
//# sourceMappingURL=models.js.map