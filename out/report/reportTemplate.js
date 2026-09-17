"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateReportBody = generateReportBody;
exports.generateReportHtml = generateReportHtml;
const SEVERITY_COLORS = {
    CRITICAL: '#f85149',
    HIGH: '#d29922',
    MEDIUM: '#58a6ff',
    LOW: '#3fb950',
    INFO: '#8b949e'
};
const SEVERITY_BG = {
    CRITICAL: 'rgba(248,81,73,0.12)',
    HIGH: 'rgba(210,153,34,0.12)',
    MEDIUM: 'rgba(88,166,255,0.12)',
    LOW: 'rgba(63,185,80,0.12)',
    INFO: 'rgba(139,148,158,0.12)'
};
function riskColor(score) {
    if (score >= 70) {
        return '#f85149';
    }
    if (score >= 40) {
        return '#d29922';
    }
    if (score >= 15) {
        return '#58a6ff';
    }
    return '#3fb950';
}
function escapeHtml(text) {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
function buildRiskRing(score) {
    const color = riskColor(score);
    const circumference = 2 * Math.PI * 54;
    const offset = circumference - (score / 100) * circumference;
    return `
    <div class="risk-ring-container">
      <svg viewBox="0 0 120 120" class="risk-ring-svg">
        <circle cx="60" cy="60" r="54" fill="none" stroke="#21262d" stroke-width="8"/>
        <circle cx="60" cy="60" r="54" fill="none" stroke="${color}" stroke-width="8"
          stroke-dasharray="${circumference}"
          stroke-dashoffset="${offset}"
          stroke-linecap="round"
          transform="rotate(-90 60 60)"
          class="risk-ring-progress"/>
      </svg>
      <div class="risk-ring-label">
        <span class="risk-ring-score" style="color:${color}">${score}</span>
        <span class="risk-ring-unit">/100</span>
      </div>
    </div>`;
}
function buildFindingRow(finding, index) {
    const sevColor = SEVERITY_COLORS[finding.severity];
    const sevBg = SEVERITY_BG[finding.severity];
    const categoryLabel = finding.category.replace(/_/g, ' ');
    const references = [];
    if (finding.cwe) {
        references.push(finding.cwe);
    }
    if (finding.owasp) {
        references.push(finding.owasp);
    }
    const confidence = finding.confidence || 'HIGH';
    let confColor = '#58a6ff';
    let confBg = 'rgba(88,166,255,0.12)';
    let confBorder = 'rgba(88,166,255,0.3)';
    let confLabel = 'HIGH';
    if (confidence === 'CONFIRMED') {
        confColor = '#3fb950';
        confBg = 'rgba(63,185,80,0.12)';
        confBorder = 'rgba(63,185,80,0.3)';
        confLabel = 'CONFIRMED';
    }
    else if (confidence === 'MEDIUM') {
        confColor = '#d29922';
        confBg = 'rgba(210,153,34,0.12)';
        confBorder = 'rgba(210,153,34,0.3)';
        confLabel = 'MEDIUM';
    }
    else if (confidence === 'LOW') {
        confColor = '#8b949e';
        confBg = 'rgba(139,148,158,0.12)';
        confBorder = 'rgba(139,148,158,0.3)';
        confLabel = 'HEURISTIC';
    }
    const searchText = `${finding.title} ${finding.description} ${finding.cwe || ''} ${finding.owasp || ''} ${finding.location} ${finding.id} ${confidence} ${confLabel}`.toLowerCase();
    return `
    <div class="finding-row" id="finding-row-${index}" data-severity="${finding.severity}" data-category="${finding.category}" data-confidence="${confidence}" data-text="${escapeHtml(searchText)}">
      <div class="finding-header" onclick="toggleFinding(${index})">
        <div class="finding-header-left">
          <span class="severity-badge" style="color:${sevColor};background:${sevBg}">${finding.severity}</span>
          <span class="confidence-badge" style="color:${confColor};background:${confBg};border:1px solid ${confBorder}" title="Detection Confidence: ${confidence}">${confLabel}</span>
          <span class="finding-id">${escapeHtml(finding.id)}</span>
          <span class="finding-title">${escapeHtml(finding.title)}</span>
        </div>
        <div class="finding-header-right">
          <button class="review-status-btn" onclick="toggleReviewed(event, ${index})" title="Toggle reviewed status" id="review-btn-${index}">Mark Reviewed</button>
          <span class="category-tag">${escapeHtml(categoryLabel)}</span>
          <span class="chevron" id="chevron-${index}">&#9662;</span>
        </div>
      </div>
      <div class="finding-detail" id="detail-${index}">
        <div class="detail-grid">
          <div class="detail-section">
            <h4>Description</h4>
            <p>${escapeHtml(finding.description)}</p>
          </div>
          <div class="detail-section">
            <h4>Evidence</h4>
            <pre class="evidence-block">${escapeHtml(finding.evidence)}</pre>
          </div>
          <div class="detail-section">
            <h4>Location</h4>
            <p class="location-text">${escapeHtml(finding.location)}</p>
          </div>
          <div class="detail-section">
            <h4>Recommendation</h4>
            <p>${escapeHtml(finding.recommendation)}</p>
          </div>
          ${references.length > 0 ? `
          <div class="detail-section">
            <h4>References</h4>
            <div class="ref-tags">${references.map(r => `<span class="ref-tag">${escapeHtml(r)}</span>`).join('')}</div>
          </div>` : ''}
        </div>
      </div>
    </div>`;
}
function buildNarrative(report) {
    const { riskScore, riskLevel, severitySummary, categorySummary, appMetadata } = report;
    const total = report.findings.length;
    if (total === 0) {
        return `<p>No security findings were detected in <strong>${escapeHtml(appMetadata.appName)}</strong> within the scope of the analysis. This does not guarantee the absence of all vulnerabilities; it means none of the defined security indicators were triggered.</p>`;
    }
    const parts = [];
    parts.push(`The analysis of <strong>${escapeHtml(appMetadata.appName)}</strong> (${escapeHtml(appMetadata.bundleId)}) identified <strong>${total}</strong> security finding${total !== 1 ? 's' : ''} with an overall risk score of <strong>${riskScore}/100</strong> (<strong>${riskLevel}</strong>).`);
    if (severitySummary.critical > 0) {
        parts.push(`<span class="narrative-critical">${severitySummary.critical} critical-severity finding${severitySummary.critical !== 1 ? 's were' : ' was'} detected, requiring immediate attention.</span>`);
    }
    if (severitySummary.high > 0) {
        parts.push(`${severitySummary.high} high-severity finding${severitySummary.high !== 1 ? 's were' : ' was'} identified.`);
    }
    const catParts = [];
    if (categorySummary.binaryAnalysis > 0) {
        catParts.push(`binary protections (${categorySummary.binaryAnalysis})`);
    }
    if (categorySummary.insecureApis > 0) {
        catParts.push(`insecure C APIs (${categorySummary.insecureApis})`);
    }
    if (categorySummary.weakCrypto > 0) {
        catParts.push(`weak cryptography (${categorySummary.weakCrypto})`);
    }
    if (categorySummary.permissionsPrivacy > 0) {
        catParts.push(`permissions & privacy (${categorySummary.permissionsPrivacy})`);
    }
    if (categorySummary.codeAnalysis > 0) {
        catParts.push(`code & webviews (${categorySummary.codeAnalysis})`);
    }
    if (categorySummary.hardcodedSecrets > 0) {
        catParts.push(`hardcoded secrets (${categorySummary.hardcodedSecrets})`);
    }
    if (categorySummary.insecureStorage > 0) {
        catParts.push(`insecure data storage (${categorySummary.insecureStorage})`);
    }
    if (categorySummary.apiSecurity > 0) {
        catParts.push(`API security (${categorySummary.apiSecurity})`);
    }
    if (catParts.length > 0) {
        parts.push(`Findings span the following categories: ${catParts.join(', ')}.`);
    }
    return `<p>${parts.join(' ')}</p>`;
}
function generateReportBody(report) {
    const { appMetadata, riskScore, riskLevel, severitySummary, findings } = report;
    const modeColor = appMetadata.buildMode === 'Debug' ? '#d29922' : appMetadata.buildMode === 'Release' ? '#3fb950' : '#8b949e';
    const scanDate = new Date(report.analyzedAt).toLocaleString();
    const findingRows = findings.map((f, i) => buildFindingRow(f, i)).join('');
    return `
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>iSentinel Report</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');

  :root {
    --bg-primary: #0d1117;
    --bg-secondary: #161b22;
    --bg-tertiary: #1c2128;
    --border: #30363d;
    --border-subtle: #21262d;
    --text-primary: #e6edf3;
    --text-secondary: #8b949e;
    --text-muted: #6e7681;
    --accent-red: #f85149;
    --accent-blue: #58a6ff;
    --accent-green: #3fb950;
    --accent-yellow: #d29922;
    --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    --font-mono: 'JetBrains Mono', 'Cascadia Code', 'Fira Code', monospace;
  }

  * { margin: 0; padding: 0; box-sizing: border-box; }

  body {
    background: var(--bg-primary);
    color: var(--text-primary);
    font-family: var(--font-sans);
    font-size: 13px;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }

  .report-wrapper {
    max-width: 960px;
    margin: 0 auto;
    padding: 24px 20px 48px;
  }

  /* Header */
  .report-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    padding: 20px 24px;
    background: var(--bg-secondary);
    border: 1px solid var(--border);
    border-radius: 8px;
    margin-bottom: 20px;
  }

  .header-brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .brand-icon {
    width: 36px;
    height: 36px;
    border-radius: 8px;
    background: linear-gradient(135deg, #f85149 0%, #d29922 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 16px;
    color: #fff;
    flex-shrink: 0;
  }

  .brand-text h1 {
    font-size: 18px;
    font-weight: 700;
    letter-spacing: -0.3px;
    color: var(--text-primary);
  }

  .brand-text p {
    font-size: 11px;
    color: var(--text-secondary);
    margin-top: 1px;
  }

  .header-meta {
    text-align: right;
    font-size: 11px;
    color: var(--text-secondary);
    line-height: 1.7;
  }

  .header-meta strong { color: var(--text-primary); font-weight: 600; }

  /* App Info Bar */
  .app-info-bar {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 12px;
    margin-bottom: 20px;
  }

  .info-card {
    background: var(--bg-secondary);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 14px 16px;
  }

  .info-card-label {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--text-muted);
    margin-bottom: 4px;
    font-weight: 600;
  }

  .info-card-value {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-primary);
    word-break: break-all;
  }

  .mode-badge {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 600;
  }

  /* Risk + Severity Row */
  .risk-severity-row {
    display: grid;
    grid-template-columns: 240px 1fr;
    gap: 16px;
    margin-bottom: 20px;
  }

  @media (max-width: 640px) {
    .risk-severity-row { grid-template-columns: 1fr; }
  }

  .risk-card {
    background: var(--bg-secondary);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }

  .risk-card h3 {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--text-muted);
    margin-bottom: 12px;
    font-weight: 600;
  }

  .risk-ring-container {
    position: relative;
    width: 120px;
    height: 120px;
  }

  .risk-ring-svg { width: 100%; height: 100%; }

  .risk-ring-progress {
    transition: stroke-dashoffset 1.2s ease-out;
  }

  .risk-ring-label {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    text-align: center;
  }

  .risk-ring-score {
    font-size: 28px;
    font-weight: 700;
    display: block;
    line-height: 1;
  }

  .risk-ring-unit {
    font-size: 11px;
    color: var(--text-muted);
  }

  .risk-level-label {
    margin-top: 8px;
    font-size: 12px;
    font-weight: 600;
  }

  .severity-summary-card {
    background: var(--bg-secondary);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 20px;
  }

  .severity-summary-card h3 {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--text-muted);
    margin-bottom: 16px;
    font-weight: 600;
  }

  .severity-bars {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .severity-bar-row {
    display: grid;
    grid-template-columns: 70px 1fr 36px;
    align-items: center;
    gap: 10px;
  }

  .severity-bar-label {
    font-size: 11px;
    font-weight: 600;
  }

  .severity-bar-track {
    height: 8px;
    background: var(--bg-primary);
    border-radius: 4px;
    overflow: hidden;
  }

  .severity-bar-fill {
    height: 100%;
    border-radius: 4px;
    transition: width 0.8s ease-out;
  }

  .severity-bar-count {
    font-size: 13px;
    font-weight: 700;
    text-align: right;
    font-family: var(--font-mono);
  }

  /* Filters */
  .filter-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 16px;
    flex-wrap: wrap;
  }

  .filter-btn {
    padding: 5px 12px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--bg-secondary);
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.15s ease;
    font-family: var(--font-sans);
  }

  .filter-btn:hover {
    border-color: var(--accent-blue);
    color: var(--accent-blue);
  }

  .filter-btn.active {
    background: rgba(88,166,255,0.12);
    border-color: var(--accent-blue);
    color: var(--accent-blue);
  }

  .filter-label {
    font-size: 11px;
    color: var(--text-muted);
    font-weight: 600;
    margin-right: 4px;
  }

  .filter-divider {
    width: 1px;
    height: 20px;
    background: var(--border);
    margin: 0 4px;
  }

  /* Findings */
  .findings-section {
    margin-bottom: 20px;
  }

  .section-title {
    font-size: 14px;
    font-weight: 700;
    margin-bottom: 12px;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .section-count {
    font-size: 11px;
    font-weight: 600;
    color: var(--text-muted);
    background: var(--bg-tertiary);
    padding: 2px 8px;
    border-radius: 10px;
  }

  .finding-row {
    background: var(--bg-secondary);
    border: 1px solid var(--border);
    border-radius: 8px;
    margin-bottom: 8px;
    overflow: hidden;
    transition: border-color 0.15s ease;
  }

  .finding-row:hover {
    border-color: #484f58;
  }

  .finding-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 16px;
    cursor: pointer;
    user-select: none;
    gap: 12px;
  }

  .finding-header-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .finding-header-right {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
  }

  .severity-badge {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 4px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.3px;
    flex-shrink: 0;
  }

  .confidence-badge {
    display: inline-block;
    padding: 2px 6px;
    border-radius: 4px;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.4px;
    text-transform: uppercase;
    flex-shrink: 0;
  }

  .finding-id {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--text-muted);
    flex-shrink: 0;
  }

  .finding-title {
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .category-tag {
    font-size: 10px;
    padding: 2px 8px;
    border-radius: 4px;
    background: var(--bg-tertiary);
    color: var(--text-secondary);
    text-transform: uppercase;
    letter-spacing: 0.3px;
    font-weight: 600;
    white-space: nowrap;
  }

  .chevron {
    font-size: 12px;
    color: var(--text-muted);
    transition: transform 0.2s ease;
  }

  .finding-row.reviewed {
    opacity: 0.55;
    border-color: rgba(63, 185, 80, 0.4);
    background: rgba(63, 185, 80, 0.03);
  }

  .review-status-btn {
    padding: 3px 8px;
    font-size: 10px;
    border-radius: 4px;
    background: transparent;
    border: 1px solid var(--border);
    color: var(--text-muted);
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .review-status-btn:hover {
    border-color: #3fb950;
    color: #3fb950;
  }

  .review-status-btn.active {
    background: rgba(63, 185, 80, 0.15);
    border-color: #3fb950;
    color: #3fb950;
    font-weight: 600;
  }

  .search-bar-wrap {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
  }

  .search-input {
    flex: 1;
    padding: 8px 14px;
    background: var(--bg-tertiary);
    border: 1px solid var(--border);
    border-radius: 6px;
    color: var(--text-primary);
    font-size: 12px;
    outline: none;
    transition: border-color 0.15s ease;
  }

  .search-input:focus {
    border-color: var(--accent-blue);
    box-shadow: 0 0 0 2px rgba(88, 166, 255, 0.2);
  }

  .search-stats {
    font-size: 11px;
    color: var(--text-muted);
    white-space: nowrap;
  }

  .footer-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .export-btn-primary {
    background: #238636 !important;
    border-color: rgba(240, 246, 252, 0.1) !important;
    color: #ffffff !important;
  }

  .export-btn-primary:hover {
    background: #2ea043 !important;
  }

  .finding-detail {
    display: none;
    padding: 0 16px 16px;
    border-top: 1px solid var(--border-subtle);
  }

  .finding-detail.open {
    display: block;
  }

  .detail-grid {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-top: 14px;
  }

  .detail-section h4 {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--text-muted);
    margin-bottom: 6px;
    font-weight: 700;
  }

  .detail-section p {
    font-size: 12px;
    color: var(--text-secondary);
    line-height: 1.6;
  }

  .evidence-block {
    font-family: var(--font-mono);
    font-size: 11px;
    background: var(--bg-primary);
    border: 1px solid var(--border-subtle);
    border-radius: 6px;
    padding: 10px 14px;
    color: var(--accent-yellow);
    overflow-x: auto;
    white-space: pre-wrap;
    word-break: break-all;
  }

  .location-text {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--accent-blue) !important;
  }

  .ref-tags {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .ref-tag {
    font-size: 10px;
    padding: 3px 8px;
    border-radius: 4px;
    background: rgba(88,166,255,0.08);
    border: 1px solid rgba(88,166,255,0.2);
    color: var(--accent-blue);
    font-family: var(--font-mono);
    font-weight: 500;
  }

  /* Risk Assessment narrative */
  .narrative-card {
    background: var(--bg-secondary);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 20px 24px;
    margin-bottom: 20px;
  }

  .narrative-card h3 {
    font-size: 14px;
    font-weight: 700;
    margin-bottom: 12px;
  }

  .narrative-card p {
    font-size: 12px;
    color: var(--text-secondary);
    line-height: 1.7;
  }

  .narrative-critical {
    color: var(--accent-red);
    font-weight: 600;
  }

  /* Empty State */
  .empty-state {
    text-align: center;
    padding: 48px 24px;
    color: var(--text-muted);
  }

  .empty-icon {
    font-size: 40px;
    margin-bottom: 12px;
    opacity: 0.4;
  }

  .empty-state h3 {
    font-size: 16px;
    color: var(--text-secondary);
    margin-bottom: 6px;
  }

  .empty-state p {
    font-size: 12px;
  }

  /* Footer */
  .report-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 0;
    border-top: 1px solid var(--border);
    margin-top: 24px;
  }

  .footer-text {
    font-size: 11px;
    color: var(--text-muted);
  }

  .export-btn {
    padding: 7px 16px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--bg-secondary);
    color: var(--text-primary);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    font-family: var(--font-sans);
    transition: all 0.15s ease;
  }

  .export-btn:hover {
    border-color: var(--accent-blue);
    color: var(--accent-blue);
  }

  /* Disclaimer */
  .disclaimer {
    margin-top: 16px;
    padding: 12px 16px;
    background: rgba(210,153,34,0.06);
    border: 1px solid rgba(210,153,34,0.2);
    border-radius: 8px;
    font-size: 11px;
    color: var(--text-secondary);
    line-height: 1.6;
  }

  .disclaimer strong {
    color: var(--accent-yellow);
  }
</style>
</head>
<body>
<div class="report-wrapper">

  <!-- Header -->
  <div class="report-header">
    <div class="header-brand">
      <div class="brand-icon">iS</div>
      <div class="brand-text">
        <h1>iSentinel</h1>
        <p>iOS Security Analysis Report</p>
      </div>
    </div>
    <div class="header-meta">
      <div>Scan: <strong>${escapeHtml(scanDate)}</strong></div>
      <div>Findings: <strong>${findings.length}</strong></div>
    </div>
  </div>

  <!-- App Info Bar -->
  <div class="app-info-bar">
    <div class="info-card">
      <div class="info-card-label">Application</div>
      <div class="info-card-value">${escapeHtml(appMetadata.appName)}</div>
    </div>
    <div class="info-card">
      <div class="info-card-label">Bundle ID</div>
      <div class="info-card-value">${escapeHtml(appMetadata.bundleId)}</div>
    </div>
    <div class="info-card">
      <div class="info-card-label">Version</div>
      <div class="info-card-value">${escapeHtml(appMetadata.version)} (${escapeHtml(appMetadata.buildVersion)})</div>
    </div>
    <div class="info-card">
      <div class="info-card-label">Build Mode</div>
      <div class="info-card-value">
        <span class="mode-badge" style="color:${modeColor};background:${modeColor}18">${escapeHtml(appMetadata.buildMode)}</span>
      </div>
    </div>
    <div class="info-card">
      <div class="info-card-label">Min iOS Version</div>
      <div class="info-card-value">${escapeHtml(appMetadata.minimumOSVersion)}</div>
    </div>
  </div>

  <!-- Risk + Severity -->
  <div class="risk-severity-row">
    <div class="risk-card">
      <h3>Risk Score</h3>
      ${buildRiskRing(riskScore)}
      <div class="risk-level-label" style="color:${riskColor(riskScore)}">${escapeHtml(riskLevel)}</div>
    </div>
    <div class="severity-summary-card">
      <h3>Severity Distribution</h3>
      <div class="severity-bars">
        ${buildSeverityBar('Critical', severitySummary.critical, SEVERITY_COLORS.CRITICAL, findings.length)}
        ${buildSeverityBar('High', severitySummary.high, SEVERITY_COLORS.HIGH, findings.length)}
        ${buildSeverityBar('Medium', severitySummary.medium, SEVERITY_COLORS.MEDIUM, findings.length)}
        ${buildSeverityBar('Low', severitySummary.low, SEVERITY_COLORS.LOW, findings.length)}
        ${buildSeverityBar('Info', severitySummary.info, SEVERITY_COLORS.INFO, findings.length)}
      </div>
    </div>
  </div>

  <!-- Risk Assessment -->
  <div class="narrative-card">
    <h3>Risk Assessment</h3>
    ${buildNarrative(report)}
  </div>

  <!-- Findings -->
  <div class="findings-section">
    <div class="section-title">
      Detailed Findings
      <span class="section-count">${findings.length}</span>
    </div>

    ${findings.length > 0 ? `
    <div class="search-bar-wrap">
      <input type="text" id="findings-search" class="search-input" placeholder="🔍 Search findings by title, CWE, OWASP, location or keyword..." oninput="handleSearch(this.value)" />
      <div class="search-stats" id="search-stats">Showing <span id="visible-count">${findings.length}</span> of ${findings.length} findings</div>
    </div>
    <div class="filter-bar">
      <span class="filter-label">Severity:</span>
      <button class="filter-btn active" onclick="filterSeverity('ALL')">All</button>
      <button class="filter-btn" onclick="filterSeverity('CRITICAL')">Critical</button>
      <button class="filter-btn" onclick="filterSeverity('HIGH')">High</button>
      <button class="filter-btn" onclick="filterSeverity('MEDIUM')">Medium</button>
      <button class="filter-btn" onclick="filterSeverity('LOW')">Low</button>
      <button class="filter-btn" onclick="filterSeverity('INFO')">Info</button>
      <div class="filter-divider"></div>
      <span class="filter-label">Category:</span>
      <button class="filter-btn active" onclick="filterCategory('ALL')">All</button>
      <button class="filter-btn" onclick="filterCategory('BINARY_ANALYSIS')">Binary</button>
      <button class="filter-btn" onclick="filterCategory('INSECURE_APIS')">C APIs</button>
      <button class="filter-btn" onclick="filterCategory('WEAK_CRYPTO')">Crypto</button>
      <button class="filter-btn" onclick="filterCategory('PERMISSIONS_PRIVACY')">Privacy</button>
      <button class="filter-btn" onclick="filterCategory('CODE_ANALYSIS')">Code</button>
      <button class="filter-btn" onclick="filterCategory('HARDCODED_SECRET')">Secrets</button>
      <button class="filter-btn" onclick="filterCategory('INSECURE_STORAGE')">Storage</button>
      <button class="filter-btn" onclick="filterCategory('API_SECURITY')">API</button>
      <div class="filter-divider"></div>
      <span class="filter-label">Confidence:</span>
      <button class="filter-btn active" onclick="filterConfidence('ALL')">All</button>
      <button class="filter-btn" onclick="filterConfidence('CONFIRMED')">Confirmed Only</button>
      <button class="filter-btn" onclick="filterConfidence('HIGH')">High &amp; Confirmed</button>
      <button class="filter-btn" onclick="filterConfidence('LOW')">Heuristic / Low</button>
    </div>
    ` : ''}

    <div id="findings-list">
      ${findings.length > 0 ? findingRows : `
        <div class="empty-state">
          <div class="empty-icon">&#10003;</div>
          <h3>No Findings Detected</h3>
          <p>No security indicators were triggered within the defined analysis scope.</p>
        </div>
      `}
    </div>
  </div>

  <!-- Footer -->
  <div class="report-footer">
    <span class="footer-text">iSentinel v1.0.0 &bull; Automated Security Analysis</span>
    <div class="footer-actions">
      <button class="export-btn" onclick="exportCsvReport()">📊 Export CSV</button>
      <button class="export-btn" onclick="exportJsonReport()">📄 Export JSON</button>
      <button class="export-btn export-btn-primary" onclick="exportReport()">💾 Export HTML Report</button>
    </div>
  </div>

  <div class="disclaimer">
    <strong>Disclaimer:</strong> This report presents findings based on automated static analysis of the selected IPA file within a defined scope covering hardcoded secrets, insecure data storage, and selected API security issues. The absence of findings does not guarantee the absence of vulnerabilities. This tool is intended for authorized security analysis only.
  </div>

</div>`;
}
function generateReportHtml(report) {
    const bodyContent = generateReportBody(report);
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>iSentinel Report - ${escapeHtml(report.appMetadata.appName)}</title>
</head>
<body>
${bodyContent}
<script>
  function toggleFinding(index) {
    const detail = document.getElementById('detail-' + index);
    const chevron = document.getElementById('chevron-' + index);
    if (detail && chevron) {
      detail.classList.toggle('open');
      chevron.classList.toggle('open');
    }
  }

  let currentSeverity = 'ALL';
  let currentCategory = 'ALL';
  let currentConfidence = 'ALL';
  let currentSearchQuery = '';

  function toggleReviewed(event, index) {
    if (event) {
      event.stopPropagation();
    }
    const row = document.getElementById('finding-row-' + index);
    const btn = document.getElementById('review-btn-' + index);
    if (row && btn) {
      row.classList.toggle('reviewed');
      const isRev = row.classList.contains('reviewed');
      btn.classList.toggle('active', isRev);
      btn.textContent = isRev ? '✓ Reviewed' : 'Mark Reviewed';
    }
  }

  function handleSearch(query) {
    currentSearchQuery = (query || '').trim().toLowerCase();
    applyFilters();
  }

  function filterSeverity(sev) {
    currentSeverity = sev;
    applyFilters();
    document.querySelectorAll('.filter-bar .filter-btn').forEach(btn => {
      if (btn.getAttribute('onclick')?.includes('filterSeverity')) {
        btn.classList.toggle('active', btn.textContent.trim().toUpperCase() === sev || (sev === 'ALL' && btn.textContent.trim() === 'All'));
      }
    });
  }

  function filterCategory(cat) {
    currentCategory = cat;
    applyFilters();
    document.querySelectorAll('.filter-bar .filter-btn').forEach(btn => {
      if (btn.getAttribute('onclick')?.includes('filterCategory')) {
        const btnCat = btn.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
        btn.classList.toggle('active', btnCat === cat);
      }
    });
  }

  function filterConfidence(conf) {
    currentConfidence = conf;
    applyFilters();
    document.querySelectorAll('.filter-bar .filter-btn').forEach(btn => {
      if (btn.getAttribute('onclick')?.includes('filterConfidence')) {
        const btnConf = btn.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
        btn.classList.toggle('active', btnConf === conf);
      }
    });
  }

  function applyFilters() {
    let visibleCount = 0;
    document.querySelectorAll('.finding-row').forEach(row => {
      const sev = row.getAttribute('data-severity');
      const cat = row.getAttribute('data-category');
      const conf = row.getAttribute('data-confidence') || 'HIGH';
      const text = (row.getAttribute('data-text') || row.innerText || '').toLowerCase();

      const matchSev = currentSeverity === 'ALL' || sev === currentSeverity;
      const matchCat = currentCategory === 'ALL' || cat === currentCategory;
      let matchConf = true;
      if (currentConfidence === 'CONFIRMED') {
        matchConf = conf === 'CONFIRMED';
      } else if (currentConfidence === 'HIGH') {
        matchConf = conf === 'CONFIRMED' || conf === 'HIGH';
      } else if (currentConfidence === 'LOW') {
        matchConf = conf === 'LOW' || conf === 'MEDIUM';
      }
      const matchSearch = !currentSearchQuery || text.includes(currentSearchQuery);

      const isVisible = matchSev && matchCat && matchConf && matchSearch;
      row.style.display = isVisible ? '' : 'none';
      if (isVisible) {
        visibleCount++;
      }
    });

    const statsEl = document.getElementById('visible-count');
    if (statsEl) {
      statsEl.textContent = visibleCount;
    }
  }

  function exportReport() {
    window.print();
  }

  function exportJsonReport() {
    alert('Export available within IDE panel');
  }

  function exportCsvReport() {
    alert('Export available within IDE panel');
  }
</script>
</body>
</html>`;
}
function buildSeverityBar(label, count, color, total) {
    const pct = total > 0 ? Math.max(2, (count / total) * 100) : 0;
    const width = count === 0 ? 0 : pct;
    return `
    <div class="severity-bar-row">
      <span class="severity-bar-label" style="color:${color}">${label}</span>
      <div class="severity-bar-track">
        <div class="severity-bar-fill" style="width:${width}%;background:${color}"></div>
      </div>
      <span class="severity-bar-count" style="color:${color}">${count}</span>
    </div>`;
}
//# sourceMappingURL=reportTemplate.js.map