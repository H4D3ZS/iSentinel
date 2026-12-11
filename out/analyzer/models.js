"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SEVERITY_WEIGHTS = exports.CATEGORY_LABELS = exports.TOPIC_LABELS = exports.SECURITY_TOPICS = exports.CORE_CATEGORIES = void 0;
exports.topicOf = topicOf;
exports.computeRiskScore = computeRiskScore;
exports.buildSeveritySummary = buildSeveritySummary;
exports.buildCategorySummary = buildCategorySummary;
exports.isCoreFinding = isCoreFinding;
exports.redactSecret = redactSecret;
/**
 * The six thesis categories are the "core" scope and the only ones counted in
 * the evaluation. The other five are supplementary checks inherited from the
 * MobSF-style audit and can be switched off (isentinel.includeSupplementaryChecks).
 */
exports.CORE_CATEGORIES = ['HARDCODED_SECRET', 'INSECURE_STORAGE', 'API_SECURITY', 'AUTH_SESSION', 'ACCESS_CONTROL', 'WEBVIEW'];
exports.SECURITY_TOPICS = ['AUTH_SESSION', 'NETWORK', 'SENSITIVE_DATA', 'ACCESS_CONTROL', 'WEBVIEW'];
exports.TOPIC_LABELS = {
    AUTH_SESSION: 'Authentication & Session Security',
    NETWORK: 'Network Communication Security',
    SENSITIVE_DATA: 'Sensitive Data Exposure',
    ACCESS_CONTROL: 'Access Control',
    WEBVIEW: 'WebView Security'
};
/** Rule-level exceptions to the per-prefix topic mapping below. */
const RULE_TOPIC_OVERRIDES = {
    'API-002': 'AUTH_SESSION',
    'API-013': 'AUTH_SESSION',
    'API-009': 'WEBVIEW'
};
/** Maps a finding to one of the five paper topics; undefined for supplementary findings. */
function topicOf(f) {
    const rule = (f.ruleId ?? f.id).split('.')[0];
    if (RULE_TOPIC_OVERRIDES[rule]) {
        return RULE_TOPIC_OVERRIDES[rule];
    }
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
exports.CATEGORY_LABELS = {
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
        apiSecurity: findings.filter(f => f.category === 'API_SECURITY').length,
        authSession: findings.filter(f => f.category === 'AUTH_SESSION').length,
        accessControl: findings.filter(f => f.category === 'ACCESS_CONTROL').length,
        webView: findings.filter(f => f.category === 'WEBVIEW').length
    };
}
function isCoreFinding(f) {
    return exports.CORE_CATEGORIES.includes(f.category);
}
/**
 * Redacts a secret for display and export (thesis, Legal and Ethical Considerations):
 * keeps a short prefix and suffix so the developer can still recognise the value.
 */
function redactSecret(value) {
    if (value.length <= 8) {
        return '*'.repeat(value.length);
    }
    const keep = value.length >= 20 ? 4 : 2;
    return value.slice(0, keep) + '*'.repeat(Math.min(12, value.length - keep * 2)) + value.slice(-keep);
}
//# sourceMappingURL=models.js.map