import { Report, Finding, SeverityLevel, SecurityTopic, CATEGORY_LABELS, SECURITY_TOPICS, TOPIC_LABELS, topicOf } from '../analyzer/models';
import { explainFinding } from '../learning/content';
import { isEditableSource } from '../remediation/aiRemediation';

export interface ReportBodyOptions {
  /** Webview only: "Explain" and "Propose AI fix" actions. Never set for exported files. */
  interactive?: boolean;
  /** Webview only: comparison with the previous scan of the same input. */
  rescan?: { resolved: number; stillPresent: number; added: number };
  /** Learning Performance Summary fragment (learningReportHtml) appended to the report. */
  learningHtml?: string;
}

/** Topic colours and sector names: mirrors SECTORS in media/hub/game.js so the scanner and the hub read as one product. */
export const TOPIC_STYLE: Record<SecurityTopic, { color: string; sector: string; short: string }> = {
  AUTH_SESSION: { color: '#f2c14e', sector: 'Keyward', short: 'Auth & Session' },
  NETWORK: { color: '#3cc6e8', sector: 'Relay Span', short: 'Network' },
  SENSITIVE_DATA: { color: '#ff6fae', sector: 'The Vaults', short: 'Sensitive Data' },
  ACCESS_CONTROL: { color: '#6d8dff', sector: 'Warden Gate', short: 'Access Control' },
  WEBVIEW: { color: '#b48cff', sector: 'Glass Quarter', short: 'WebView' }
};
const OTHER_COLOR = '#8a93a8';

const SEVERITY_COLORS: Record<SeverityLevel, string> = {
  CRITICAL: '#ff4d5e',
  HIGH: '#ff8c42',
  MEDIUM: '#e3c55a',
  LOW: '#5fd39a',
  INFO: '#8a93a8'
};

const CONFIDENCE_LABEL: Record<string, string> = { CONFIRMED: 'Confirmed', HIGH: 'High confidence', MEDIUM: 'Medium confidence', LOW: 'Heuristic' };

function riskColor(score: number): string {
  if (score >= 70) { return SEVERITY_COLORS.CRITICAL; }
  if (score >= 40) { return SEVERITY_COLORS.HIGH; }
  if (score >= 15) { return SEVERITY_COLORS.MEDIUM; }
  return SEVERITY_COLORS.LOW;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/** Half-circle gauge, 0-100. */
function buildRiskGauge(score: number, level: string): string {
  const color = riskColor(score);
  const arc = 'M 14 66 A 52 52 0 0 1 118 66';
  return `
    <div class="gauge" role="img" aria-label="Risk score ${score} of 100, ${escapeHtml(level)}">
      <svg viewBox="0 0 132 74" aria-hidden="true">
        <path d="${arc}" class="gauge-track"/>
        <path d="${arc}" class="gauge-fill" pathLength="100" stroke-dasharray="${score} 100" style="stroke:${color}"/>
      </svg>
      <div class="gauge-label"><b style="color:${color}">${score}</b><span>/100</span></div>
      <p class="gauge-level" style="color:${color}">${escapeHtml(level)} risk</p>
    </div>`;
}

function buildExplainPanel(finding: Finding, index: number): string {
  const x = explainFinding(finding);
  if (!x) { return ''; }
  const steps = x.howToFix.map(i => `<li>${escapeHtml(i)}</li>`).join('');
  const code = (label: string, cls: string, src: string) => `<figure class="code-pane ${cls}"><figcaption>${label}</figcaption><pre>${escapeHtml(src)}</pre></figure>`;
  return `
        <section class="explain-panel" id="explain-${index}" hidden aria-label="Explanation">
          <p class="kicker">Learn · why this was flagged</p>
          <div class="explain-grid">
            <div><h4>What it means</h4><p>${escapeHtml(x.whatItMeans)}</p></div>
            <div><h4>Why it matters</h4><p>${escapeHtml(x.whyItMatters)}</p></div>
          </div>
          <h4>How to fix</h4><ol class="fix-steps">${steps}</ol>
          ${x.insecureExample || x.secureExample ? `<div class="code-compare">
            ${x.insecureExample ? code('Insecure', 'bad', x.insecureExample) : ''}
            ${x.secureExample ? code('Secure', 'good', x.secureExample) : ''}
          </div>` : ''}
          ${x.references.length ? `<p class="explain-refs">${x.references.map(r => `<span class="ref-tag">${escapeHtml(r)}</span>`).join('')}</p>` : ''}
        </section>`;
}

function buildFindingRow(finding: Finding, index: number, report: Report, interactive: boolean): string {
  const topic = topicOf(finding);
  const explain = interactive ? buildExplainPanel(finding, index) : '';
  const canFix = interactive && !!report.sourceRoot && !!finding.file && !!finding.line && isEditableSource(finding.file);
  const sevColor = SEVERITY_COLORS[finding.severity];
  const categoryLabel = CATEGORY_LABELS[finding.category] || finding.category.replace(/_/g, ' ');
  const references: string[] = [];
  if (finding.cwe) { references.push(finding.cwe); }
  if (finding.owasp) { references.push(`OWASP Mobile Top 10 (2024) ${finding.owasp}`); }
  if (finding.masvs) { references.push(finding.masvs); }
  if (finding.ruleId) { references.push(`Rule ${finding.ruleId}`); }

  const confidence = finding.confidence || 'HIGH';
  const confLabel = CONFIDENCE_LABEL[confidence] || confidence;
  const tc = topic ? TOPIC_STYLE[topic].color : OTHER_COLOR;
  const searchText = `${finding.title} ${finding.description} ${finding.cwe || ''} ${finding.owasp || ''} ${finding.location} ${finding.id} ${confidence} ${confLabel} ${topic ? TOPIC_LABELS[topic] : ''}`.toLowerCase();

  return `
    <article class="finding-row" id="finding-row-${index}" style="--tc:${tc};--sev:${sevColor}" data-severity="${finding.severity}" data-category="${finding.category}" data-topic="${topic || 'OTHER'}" data-confidence="${confidence}" data-text="${escapeHtml(searchText)}">
      <div class="finding-header">
        <button type="button" class="finding-toggle" onclick="toggleFinding(${index})" aria-expanded="false" aria-controls="detail-${index}" id="toggle-${index}">
          <span class="severity-badge">${finding.severity}</span>
          <span class="finding-main">
            <span class="finding-title">${escapeHtml(finding.title)}</span>
            <span class="finding-sub"><span class="finding-id">${escapeHtml(finding.id)}</span><span class="finding-loc">${escapeHtml(finding.location)}</span></span>
          </span>
          <span class="confidence-badge conf-${confidence.toLowerCase()}" title="Detection confidence">${escapeHtml(confLabel)}</span>
          <span class="chevron" id="chevron-${index}" aria-hidden="true"></span>
        </button>
        <div class="finding-actions">
          ${explain ? `<button type="button" class="act act-learn" onclick="explainFinding(event, ${index})" aria-controls="explain-${index}">Explain</button>` : ''}
          ${canFix ? `<button type="button" class="act act-ai" onclick="proposeAiFix(event, ${index})" title="Optional: asks the configured AI provider for a patch you review before applying">Propose AI fix <em>optional</em></button>` : ''}
          <button type="button" class="act act-review" onclick="toggleReviewed(event, ${index})" id="review-btn-${index}" aria-pressed="false">Mark reviewed</button>
        </div>
      </div>
      <div class="finding-detail" id="detail-${index}">${explain}
        <div class="detail-grid">
          <div class="detail-section wide">
            <h4>Description</h4>
            <p>${escapeHtml(finding.description)}</p>
          </div>
          <div class="detail-section">
            <h4>Location</h4>
            <p class="location-text">${escapeHtml(finding.location)}</p>
          </div>
          <div class="detail-section">
            <h4>Category</h4>
            <p>${escapeHtml(categoryLabel)}${topic ? ` · ${escapeHtml(TOPIC_LABELS[topic])}` : ''}</p>
          </div>
          <div class="detail-section wide">
            <h4>Evidence <span class="h-note">secrets redacted</span></h4>
            <pre class="evidence-block">${escapeHtml(finding.evidence)}</pre>
          </div>
          <div class="detail-section wide">
            <h4>Recommendation</h4>
            <p>${escapeHtml(finding.recommendation)}</p>
          </div>
          ${references.length > 0 ? `
          <div class="detail-section wide">
            <h4>References</h4>
            <div class="ref-tags">${references.map(r => `<span class="ref-tag">${escapeHtml(r)}</span>`).join('')}</div>
          </div>` : ''}
        </div>
      </div>
    </article>`;
}

function buildNarrative(report: Report): string {
  const { riskScore, riskLevel, severitySummary, categorySummary, appMetadata } = report;
  const total = report.findings.length;

  if (total === 0) {
    return `<p>No security findings were detected in <strong>${escapeHtml(appMetadata.appName)}</strong> within the scope of the analysis. This does not guarantee the absence of all vulnerabilities; it means none of the defined security indicators were triggered.</p>`;
  }

  const parts: string[] = [];
  const inputLabels: Record<string, string> = { ipa: 'iOS app package (IPA)', apk: 'Android app package (APK)', 'source-zip': 'source-code ZIP', 'source-folder': 'source folder' };
  const inputLabel = inputLabels[report.inputKind] ?? 'application';
  parts.push(`Scanned as ${inputLabel} in <strong>${report.targetMode} Mode</strong>. Findings are potential issues that need review; static analysis cannot confirm exploitability.`);
  parts.push(`The analysis of <strong>${escapeHtml(appMetadata.appName)}</strong> (${escapeHtml(appMetadata.bundleId)}) identified <strong>${total}</strong> security finding${total !== 1 ? 's' : ''} with an overall risk score of <strong>${riskScore}/100</strong> (<strong>${riskLevel}</strong>).`);

  if (severitySummary.critical > 0) {
    parts.push(`<span class="narrative-critical">${severitySummary.critical} critical-severity finding${severitySummary.critical !== 1 ? 's were' : ' was'} detected, requiring immediate attention.</span>`);
  }
  if (severitySummary.high > 0) {
    parts.push(`${severitySummary.high} high-severity finding${severitySummary.high !== 1 ? 's were' : ' was'} identified.`);
  }

  const catParts: string[] = [];
  // Core thesis categories first, then the supplementary ones.
  if (categorySummary.hardcodedSecrets > 0) { catParts.push(`hardcoded secrets (${categorySummary.hardcodedSecrets})`); }
  if (categorySummary.insecureStorage > 0) { catParts.push(`insecure data storage (${categorySummary.insecureStorage})`); }
  if (categorySummary.apiSecurity > 0) { catParts.push(`API &amp; network security (${categorySummary.apiSecurity})`); }
  if (categorySummary.authSession > 0) { catParts.push(`authentication &amp; session (${categorySummary.authSession})`); }
  if (categorySummary.accessControl > 0) { catParts.push(`access control (${categorySummary.accessControl})`); }
  if (categorySummary.webView > 0) { catParts.push(`WebView security (${categorySummary.webView})`); }
  if (categorySummary.binaryAnalysis > 0) { catParts.push(`binary protections (${categorySummary.binaryAnalysis}, supplementary)`); }
  if (categorySummary.insecureApis > 0) { catParts.push(`insecure C APIs (${categorySummary.insecureApis}, supplementary)`); }
  if (categorySummary.weakCrypto > 0) { catParts.push(`weak cryptography (${categorySummary.weakCrypto}, supplementary)`); }
  if (categorySummary.permissionsPrivacy > 0) { catParts.push(`permissions &amp; privacy (${categorySummary.permissionsPrivacy}, supplementary)`); }
  if (categorySummary.codeAnalysis > 0) { catParts.push(`code analysis (${categorySummary.codeAnalysis}, supplementary)`); }
  if (catParts.length > 0) {
    parts.push(`Findings span the following categories: ${catParts.join(', ')}.`);
  }

  for (const note of report.notes ?? []) {
    parts.push(`<em>Note: ${escapeHtml(note)}</em>`);
  }

  return `<p>${parts.join(' ')}</p>`;
}

function buildTopicBreakdown(findings: Finding[]): string {
  const counts = new Map<string, number>();
  for (const f of findings) { const t = topicOf(f) || 'OTHER'; counts.set(t, (counts.get(t) || 0) + 1); }
  const max = Math.max(1, ...counts.values());
  const row = (key: string, label: string, sector: string, color: string) => {
    const n = counts.get(key) || 0;
    return `<li style="--tc:${color}" class="${n ? '' : 'zero'}"><span class="tb-name"><b>${escapeHtml(label)}</b><em>${escapeHtml(sector)}</em></span>
      <span class="tb-bar"><i style="width:${n ? Math.max(4, n / max * 100) : 0}%"></i></span><span class="tb-n">${n}</span></li>`;
  };
  return `<ul class="topic-breakdown">${SECURITY_TOPICS.map(t => row(t, TOPIC_LABELS[t], TOPIC_STYLE[t].sector, TOPIC_STYLE[t].color)).join('')}
    ${counts.get('OTHER') ? row('OTHER', 'Supplementary checks', 'Outside the five topics', OTHER_COLOR) : ''}</ul>`;
}

function buildFindingGroups(report: Report, interactive: boolean): string {
  const groups: { key: string; label: string; sector: string; color: string; rows: string[] }[] = [
    ...SECURITY_TOPICS.map(t => ({ key: t as string, label: TOPIC_LABELS[t], sector: TOPIC_STYLE[t].sector, color: TOPIC_STYLE[t].color, rows: [] as string[] })),
    { key: 'OTHER', label: 'Supplementary checks', sector: 'Binary, crypto, privacy and code checks', color: OTHER_COLOR, rows: [] }
  ];
  report.findings.forEach((f, i) => {
    const key = topicOf(f) || 'OTHER';
    groups.find(g => g.key === key)!.rows.push(buildFindingRow(f, i, report, interactive));
  });
  return groups.filter(g => g.rows.length).map(g => `
    <section class="finding-group" data-group="${g.key}" style="--tc:${g.color}">
      <header class="group-head"><span class="group-mark" aria-hidden="true"></span><h3>${escapeHtml(g.label)}</h3><span class="group-sector">${escapeHtml(g.sector)}</span><span class="group-count">${g.rows.length}</span></header>
      ${g.rows.join('')}
    </section>`).join('');
}

export function generateReportBody(report: Report, options: ReportBodyOptions = {}): string {
  const { appMetadata, riskScore, riskLevel, severitySummary, findings } = report;
  const interactive = !!options.interactive;
  const scanDate = new Date(report.analyzedAt).toLocaleString();
  const rescan = options.rescan;
  const inputLabels: Record<string, string> = { ipa: 'iOS package (IPA)', apk: 'Android package (APK)', 'source-zip': 'Source ZIP', 'source-folder': 'Source folder' };
  const sevChip = (label: string, key: SeverityLevel, n: number) => `<li class="sev-chip${n ? '' : ' zero'}" style="--sev:${SEVERITY_COLORS[key]}"><b>${n}</b><span>${label}</span></li>`;
  const filterBtn = (group: string, value: string, label: string, color = '') => `<button type="button" class="filter-btn${value === 'ALL' ? ' active' : ''}" data-filter="${group}" data-value="${value}" aria-pressed="${value === 'ALL'}" onclick="setFilter(this)"${color ? ` style="--tc:${color}"` : ''}>${color ? '<i aria-hidden="true"></i>' : ''}${label}</button>`;
  const hasOther = findings.some(f => !topicOf(f));

  return `
<style>
  /* No web fonts: reports must work offline and send nothing over the network. */
  :root {
    --ink: #05070d; --panel: #0b0f1a; --raise: #121827; --raise-2: #182033; --well: #04060b;
    --line: #222b3e; --line-hi: #34405a;
    --text: #e6edf3; --text-2: #a3aec0; --text-3: #8591a5;
    --signal: #ffb547; --signal-ink: #1d1203; --breach: #ff4d5e; --sealed: #3fdc8a; --blue: #6cb0ff;
    --sans: 'Segoe UI Variable Text', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Inter', Roboto, sans-serif;
    --display: 'Bahnschrift SemiCondensed', 'Bahnschrift', 'DIN Alternate', 'DIN Condensed', 'Avenir Next Condensed', 'Roboto Condensed', 'Arial Narrow', sans-serif;
    --mono: 'Cascadia Code', 'JetBrains Mono', 'SF Mono', 'Fira Code', Consolas, monospace;
    color-scheme: dark;
  }
  .report-wrapper, .report-wrapper * { box-sizing: border-box; }
  body { margin: 0; background: var(--ink); color: var(--text); font: 13px/1.5 var(--sans); -webkit-font-smoothing: antialiased; }
  .report-wrapper { max-width: 1040px; margin: 0 auto; padding: 8px 0 48px; }
  .report-wrapper :focus-visible { outline: 2px solid var(--signal); outline-offset: 2px; }
  .kicker { margin: 0; font: 600 10.5px/1.4 var(--mono); letter-spacing: 0.14em; text-transform: uppercase; color: var(--text-3); }
  .report-wrapper h4 { margin: 0 0 6px; font: 600 10.5px/1.4 var(--mono); letter-spacing: 0.12em; text-transform: uppercase; color: var(--text-3); }

  /* summary */
  .summary { display: grid; grid-template-columns: minmax(0, 1fr) 220px; gap: 1px; background: var(--line); border: 1px solid var(--line); border-top: 2px solid var(--signal); margin-bottom: 16px; }
  .summary > * { background: var(--panel); }
  .sum-app { padding: 20px 22px; }
  .sum-app h1 { margin: 6px 0 4px; font: 700 34px/1.05 var(--display); letter-spacing: 0; overflow-wrap: anywhere; }
  .sum-bundle { margin: 0 0 14px; font: 12px var(--mono); color: var(--text-2); overflow-wrap: anywhere; }
  .meta { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 16px; padding: 0; list-style: none; }
  .meta li { padding: 3px 9px; font-size: 11.5px; color: var(--text-2); background: var(--raise); border: 1px solid var(--line); }
  .meta b { color: var(--text); font-weight: 600; }
  .sev-row { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
  .sev-chip { display: flex; align-items: baseline; gap: 6px; padding: 5px 10px; border: 1px solid color-mix(in srgb, var(--sev) 45%, transparent); background: color-mix(in srgb, var(--sev) 10%, transparent); }
  .sev-chip b { font: 700 16px var(--mono); color: var(--sev); }
  .sev-chip span { font-size: 11.5px; color: var(--text-2); }
  .sev-chip.zero { opacity: 0.45; }
  .sum-risk { display: grid; place-items: center; padding: 16px; }
  .gauge { position: relative; width: 180px; text-align: center; }
  .gauge svg { display: block; width: 100%; }
  .gauge path { fill: none; stroke-width: 11; stroke-linecap: round; }
  .gauge-track { stroke: #1c2436; }
  .gauge-fill { transition: stroke-dasharray 1s ease-out; }
  .gauge-label { position: absolute; left: 0; right: 0; top: 44px; display: flex; justify-content: center; align-items: baseline; gap: 2px; }
  .gauge-label b { font: 700 40px/1 var(--display); }
  .gauge-label span { font: 12px var(--mono); color: var(--text-3); }
  .gauge-level { margin: 6px 0 0; font: 600 12px var(--mono); letter-spacing: 0.12em; text-transform: uppercase; }
  .sum-topics { grid-column: 1 / -1; padding: 16px 22px 18px; }
  .topic-breakdown { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 7px; }
  .topic-breakdown li { display: grid; grid-template-columns: minmax(160px, 300px) 1fr 36px; gap: 14px; align-items: center; }
  .topic-breakdown li.zero { opacity: 0.5; }
  .tb-name { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
  .tb-name b { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tb-name em { font: normal 10.5px var(--mono); color: var(--tc); white-space: nowrap; }
  .tb-bar { height: 8px; background: #161d2c; }
  .tb-bar i { display: block; height: 100%; background: var(--tc); box-shadow: 0 0 10px color-mix(in srgb, var(--tc) 50%, transparent); }
  .tb-n { font: 700 14px var(--mono); color: var(--tc); text-align: right; }

  /* remediation feedback */
  .rescan-banner { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 22px; margin: 0 0 16px; padding: 14px 18px; background: linear-gradient(100deg, rgba(63, 220, 138, 0.14), rgba(63, 220, 138, 0.02) 70%), var(--panel); border: 1px solid rgba(63, 220, 138, 0.35); border-left: 4px solid var(--sealed); }
  .rescan-banner .rb-title { flex: 1 1 220px; }
  .rescan-banner .rb-title b { display: block; font: 700 18px/1.2 var(--display); }
  .rescan-banner .rb-title span { font-size: 12px; color: var(--text-2); }
  .rb-stat { display: flex; flex-direction: column; min-width: 84px; }
  .rb-stat b { font: 700 26px/1 var(--mono); }
  .rb-stat span { font-size: 11px; color: var(--text-2); }
  .rb-stat.resolved b { color: var(--sealed); }
  .rb-stat.still b { color: var(--signal); }
  .rb-stat.added b { color: var(--breach); }

  .narrative-card { margin-bottom: 18px; padding: 16px 20px; background: var(--panel); border: 1px solid var(--line); }
  .narrative-card p:not(.kicker) { margin: 8px 0 0; font-size: 13px; color: var(--text-2); line-height: 1.7; max-width: 92ch; }
  .narrative-card strong { color: var(--text); }
  .narrative-critical { color: #ff8a95; font-weight: 600; }

  /* toolbar */
  .findings-head { display: flex; align-items: baseline; gap: 10px; margin: 26px 0 12px; }
  .findings-head h2 { margin: 0; font: 700 24px/1.1 var(--display); }
  .section-count { font: 600 12px var(--mono); color: var(--text-3); }
  .toolbar { position: sticky; top: 0; z-index: 3; margin-bottom: 14px; padding: 12px 14px; background: rgba(11, 15, 26, 0.96); border: 1px solid var(--line); backdrop-filter: blur(6px); }
  .search-bar-wrap { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
  .search-input { flex: 1; min-width: 0; padding: 9px 12px; background: var(--well); border: 1px solid var(--line-hi); color: var(--text); font: inherit; font-size: 12.5px; outline: none; }
  .search-input:focus { border-color: var(--signal); box-shadow: 0 0 0 1px var(--signal); }
  .search-stats { font-size: 11.5px; color: var(--text-3); white-space: nowrap; }
  .search-stats span { color: var(--text); font-family: var(--mono); }
  .filter-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .filter-bar + .filter-bar { margin-top: 6px; }
  .filter-label { width: 74px; font: 600 10px var(--mono); letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-3); }
  .filter-btn { display: inline-flex; align-items: center; gap: 6px; padding: 4px 11px; border: 1px solid var(--line-hi); border-radius: 999px; background: transparent; color: var(--text-2); font: 500 11.5px var(--sans); cursor: pointer; transition: border-color 0.15s, background 0.15s, color 0.15s; }
  .filter-btn i { width: 8px; height: 8px; transform: rotate(45deg); background: var(--tc); }
  .filter-btn:hover { color: var(--text); border-color: var(--tc, var(--text-3)); }
  .filter-btn.active { color: var(--signal-ink); background: var(--tc, var(--signal)); border-color: var(--tc, var(--signal)); font-weight: 600; }
  .filter-btn.active i { background: var(--signal-ink); }
  .filter-sep { width: 1px; height: 18px; margin: 0 6px; background: var(--line-hi); }

  /* groups + finding cards */
  .finding-group { margin-bottom: 22px; }
  .group-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
  .group-mark { width: 12px; height: 12px; transform: rotate(45deg); background: var(--tc); box-shadow: 0 0 10px var(--tc); }
  .group-head h3 { margin: 0; font: 700 18px/1.2 var(--display); color: var(--text); }
  .group-sector { font: 600 10.5px var(--mono); letter-spacing: 0.1em; text-transform: uppercase; color: var(--tc); }
  .group-count { margin-left: auto; font: 700 13px var(--mono); color: var(--tc); }
  .finding-row { margin-bottom: 6px; background: var(--panel); border: 1px solid var(--line); border-left: 3px solid var(--tc); transition: border-color 0.15s; }
  .finding-row:hover { border-color: var(--line-hi); border-left-color: var(--tc); }
  .finding-row.reviewed { opacity: 0.6; }
  .finding-row.reviewed .finding-title { text-decoration: line-through; text-decoration-color: var(--text-3); }
  .finding-header { display: flex; align-items: center; gap: 8px; padding-right: 10px; }
  .finding-toggle { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 11px 12px 11px 14px; background: none; border: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .severity-badge { flex: none; width: 74px; padding: 2px 0; font: 700 10px/1.6 var(--mono); letter-spacing: 0.1em; text-align: center; color: var(--sev); border: 1px solid var(--sev); background: color-mix(in srgb, var(--sev) 12%, transparent); }
  .finding-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .finding-title { font-size: 13.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .finding-sub { display: flex; gap: 10px; min-width: 0; font: 11px var(--mono); color: var(--text-3); }
  .finding-id { flex: none; color: var(--tc); }
  .finding-loc { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .confidence-badge { flex: none; font-size: 11px; color: var(--text-3); white-space: nowrap; }
  .conf-confirmed { color: var(--sealed); }
  .chevron { flex: none; width: 8px; height: 8px; margin: 0 4px; border-right: 1.5px solid var(--text-3); border-bottom: 1.5px solid var(--text-3); transform: rotate(45deg) translateY(-2px); transition: transform 0.2s; }
  .chevron.open { transform: rotate(225deg) translateY(-2px); }
  .finding-actions { display: flex; flex: none; gap: 6px; }
  .act { padding: 5px 10px; font: 600 11.5px var(--sans); color: var(--text-2); background: transparent; border: 1px solid var(--line-hi); cursor: pointer; transition: color 0.15s, border-color 0.15s, background 0.15s; white-space: nowrap; }
  .act:hover { color: var(--text); border-color: var(--text-3); }
  .act-learn { color: var(--signal); border-color: rgba(255, 181, 71, 0.5); }
  .act-learn:hover, .act-learn.active { color: var(--signal-ink); background: var(--signal); border-color: var(--signal); }
  .act-ai { border-style: dashed; }
  .act-ai em { margin-left: 4px; font: normal 10px var(--mono); color: var(--text-3); }
  .act-review.active { color: var(--sealed); border-color: var(--sealed); background: rgba(63, 220, 138, 0.1); }
  .finding-detail { display: none; padding: 2px 16px 16px 17px; border-top: 1px solid var(--line); }
  .finding-detail.open { display: block; }
  .detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 22px; padding-top: 14px; }
  .detail-section { min-width: 0; }
  .detail-section.wide { grid-column: 1 / -1; }
  .detail-section p { margin: 0; font-size: 12.5px; color: var(--text-2); line-height: 1.6; }
  .h-note { margin-left: 6px; letter-spacing: 0.04em; text-transform: none; color: var(--text-3); font-weight: 400; }
  .evidence-block { margin: 0; padding: 10px 14px; font: 11.5px/1.6 var(--mono); color: #ffd28a; background: var(--well); border: 1px solid var(--line); overflow-x: auto; white-space: pre-wrap; word-break: break-all; }
  .location-text { font-family: var(--mono); font-size: 11.5px !important; color: var(--blue) !important; word-break: break-all; }
  .ref-tags, .explain-refs { display: flex; gap: 6px; flex-wrap: wrap; margin: 0; }
  .ref-tag { padding: 2px 8px; font: 500 10.5px var(--mono); color: var(--text-2); background: var(--raise); border: 1px solid var(--line); }

  /* explain = learning card */
  .explain-panel { margin: 14px 0 4px; padding: 16px 18px; background: linear-gradient(160deg, rgba(255, 181, 71, 0.07), transparent 40%), var(--raise); border: 1px solid rgba(255, 181, 71, 0.3); border-top: 2px solid var(--signal); }
  .explain-panel > .kicker { color: var(--signal); margin-bottom: 12px; }
  .explain-panel p:not(.kicker) { margin: 0; font-size: 12.5px; line-height: 1.6; color: var(--text); }
  .explain-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 14px; }
  .fix-steps { list-style: none; counter-reset: fx; margin: 0 0 14px; padding: 0; display: grid; gap: 6px; }
  .fix-steps li { counter-increment: fx; position: relative; padding-left: 32px; font-size: 12.5px; line-height: 1.55; }
  .fix-steps li::before { content: counter(fx); position: absolute; left: 0; top: -1px; width: 20px; height: 22px; display: grid; place-items: center; font: 700 11px var(--mono); color: var(--signal-ink); background: var(--signal); clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); }
  .code-compare { display: grid; grid-template-columns: 1fr 1fr; align-items: start; gap: 10px; margin-bottom: 12px; }
  .code-pane { margin: 0; min-width: 0; border: 1px solid var(--line); }
  .code-pane figcaption { padding: 5px 10px; font: 700 10.5px var(--mono); letter-spacing: 0.12em; text-transform: uppercase; }
  .code-pane.bad figcaption { color: #ff8a95; background: rgba(255, 77, 94, 0.12); border-bottom: 1px solid rgba(255, 77, 94, 0.3); }
  .code-pane.good figcaption { color: var(--sealed); background: rgba(63, 220, 138, 0.1); border-bottom: 1px solid rgba(63, 220, 138, 0.3); }
  .code-pane pre { margin: 0; padding: 10px 12px; font: 11.5px/1.6 var(--mono); color: #d7e1ee; background: var(--well); overflow-x: auto; white-space: pre; }

  .no-match { padding: 18px; text-align: center; color: var(--text-2); border: 1px dashed var(--line-hi); }
  .empty-state { padding: 40px 24px; text-align: center; background: var(--panel); border: 1px dashed var(--line-hi); }
  .empty-state h3 { margin: 10px 0 4px; font: 700 20px var(--display); color: var(--sealed); }
  .empty-state p { margin: 0; color: var(--text-2); }
  .empty-mark { width: 44px; height: 50px; margin: 0 auto; background: rgba(63, 220, 138, 0.18); border: 0; clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); }

  .lr-summary { margin-top: 24px; padding: 16px 20px; background: var(--panel); border: 1px solid var(--line); }
  .lr-summary table { border-collapse: collapse; width: 100%; margin: 8px 0; font-size: 12px; }
  .lr-summary th, .lr-summary td { border: 1px solid var(--line); padding: 5px 8px; text-align: left; }
  .lr-summary dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 16px; font-size: 12px; }
  .lr-muted, .lr-disclaimer { color: var(--text-2); font-size: 12px; }

  .report-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--line); }
  .footer-text { font: 11px var(--mono); color: var(--text-3); }
  .footer-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .export-btn { padding: 8px 14px; font: 600 12px var(--sans); color: var(--text); background: var(--raise); border: 1px solid var(--line-hi); cursor: pointer; }
  .export-btn:hover { border-color: var(--signal); }
  .export-btn-primary { color: var(--signal-ink); background: var(--signal); border-color: var(--signal); }
  .export-btn-primary:hover { background: #ffc871; }
  .disclaimer { margin-top: 16px; padding: 12px 16px; font-size: 11.5px; line-height: 1.6; color: var(--text-2); border: 1px solid var(--line); border-left: 3px solid var(--text-3); }
  .disclaimer strong { color: var(--text); }

  @media (max-width: 760px) {
    .summary { grid-template-columns: 1fr; }
    .sum-risk { order: -1; }
    .topic-breakdown li { grid-template-columns: minmax(0, 1fr) 80px 28px; }
    .tb-name em { display: none; }
    .finding-header { flex-wrap: wrap; padding: 0 10px 10px 0; }
    .finding-actions { padding-left: 14px; flex-wrap: wrap; }
    .confidence-badge { display: none; }
    .detail-grid, .explain-grid, .code-compare { grid-template-columns: 1fr; }
    .filter-label { width: 100%; }
    .filter-sep { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .report-wrapper *, .report-wrapper *::before { transition: none !important; animation: none !important; }
  }
  /* Printing (browser "Save as PDF"): light colours, every finding expanded, no controls. */
  @media print {
    :root {
      --ink: #ffffff; --panel: #ffffff; --raise: #f6f8fa; --raise-2: #f6f8fa; --well: #f6f8fa;
      --line: #d0d7de; --line-hi: #d0d7de; --text: #1f2328; --text-2: #424a53; --text-3: #6e7781;
      --blue: #0550ae; color-scheme: light;
    }
    body { background: #fff; }
    .finding-detail { display: block !important; }
    .finding-row { break-inside: avoid; }
    .evidence-block { color: #7a4d00; }
    .toolbar, .finding-actions, .chevron, .report-footer .footer-actions, button.export-btn { display: none !important; }
    .finding-title { white-space: normal; }
    .tb-bar i, .group-mark { box-shadow: none; }
    .tb-bar { background: #eaeef2; }
    .gauge-track { stroke: #eaeef2; }
    .tb-name em, .group-sector { color: var(--text-3); }
    .finding-row { border-color: #d0d7de; border-left-color: var(--tc); }
    .summary { border-top-color: #d0d7de; }
  }
</style>
<div class="report-wrapper${interactive ? ' interactive' : ''}">

  <section class="summary" aria-label="Scan summary">
    <div class="sum-app">
      <p class="kicker">iSentinel security report · ${escapeHtml(inputLabels[report.inputKind] ?? 'Application')}</p>
      <h1>${escapeHtml(appMetadata.appName)}</h1>
      <p class="sum-bundle">${escapeHtml(appMetadata.bundleId)}</p>
      <ul class="meta">
        <li>Version <b>${escapeHtml(appMetadata.version)} (${escapeHtml(appMetadata.buildVersion)})</b></li>
        <li>Build <b>${escapeHtml(appMetadata.buildMode)}</b></li>
        <li>Min OS <b>${escapeHtml(appMetadata.minimumOSVersion)}</b></li>
        <li>Scan mode <b>${report.targetMode}</b></li>
        <li>Scanned <b>${escapeHtml(scanDate)}</b></li>
      </ul>
      <ul class="sev-row" aria-label="Findings by severity">
        ${sevChip('Critical', 'CRITICAL', severitySummary.critical)}${sevChip('High', 'HIGH', severitySummary.high)}${sevChip('Medium', 'MEDIUM', severitySummary.medium)}${sevChip('Low', 'LOW', severitySummary.low)}${sevChip('Info', 'INFO', severitySummary.info)}
      </ul>
    </div>
    <div class="sum-risk">${buildRiskGauge(riskScore, riskLevel)}</div>
    <div class="sum-topics">
      <p class="kicker">Findings by topic</p>
      ${buildTopicBreakdown(findings)}
    </div>
  </section>

  ${rescan ? `
  <section class="rescan-banner" role="status" aria-label="Remediation feedback">
    <div class="rb-title"><b>Since your last scan</b><span>Core findings compared with the previous scan of this input.</span></div>
    <div class="rb-stat resolved"><b>${rescan.resolved}</b><span>resolved</span></div>
    <div class="rb-stat still"><b>${rescan.stillPresent}</b><span>still present</span></div>
    <div class="rb-stat added"><b>${rescan.added}</b><span>new</span></div>
  </section>` : ''}

  <section class="narrative-card">
    <p class="kicker">Risk assessment</p>
    ${buildNarrative(report)}
  </section>

  <div class="findings-head"><h2>Findings</h2><span class="section-count">${findings.length} total</span></div>

  ${findings.length > 0 ? `
  <div class="toolbar">
    <div class="search-bar-wrap">
      <input type="search" id="findings-search" class="search-input" aria-label="Search findings" placeholder="Search by title, CWE, OWASP, location or keyword" oninput="handleSearch(this.value)" />
      <div class="search-stats" id="search-stats" aria-live="polite">Showing <span id="visible-count">${findings.length}</span> of ${findings.length}</div>
    </div>
    <div class="filter-bar" role="group" aria-label="Filter by topic">
      <span class="filter-label">Topic</span>
      ${filterBtn('topic', 'ALL', 'All')}
      ${SECURITY_TOPICS.map(t => filterBtn('topic', t, TOPIC_STYLE[t].short, TOPIC_STYLE[t].color)).join('')}
      ${hasOther ? filterBtn('topic', 'OTHER', 'Supplementary', OTHER_COLOR) : ''}
    </div>
    <div class="filter-bar" role="group" aria-label="Filter by severity and confidence">
      <span class="filter-label">Severity</span>
      ${filterBtn('severity', 'ALL', 'All')}${(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'] as SeverityLevel[]).map(s => filterBtn('severity', s, s[0] + s.slice(1).toLowerCase())).join('')}
      <span class="filter-sep" aria-hidden="true"></span>
      <span class="filter-label">Confidence</span>
      ${filterBtn('confidence', 'ALL', 'All')}${filterBtn('confidence', 'CONFIRMED', 'Confirmed')}${filterBtn('confidence', 'HIGH', 'High + confirmed')}${filterBtn('confidence', 'LOW', 'Heuristic')}
    </div>
  </div>` : ''}

  <div id="findings-list">
    ${findings.length > 0 ? buildFindingGroups(report, interactive) + '<p class="no-match" id="no-match" hidden>No findings match these filters.</p>' : `
      <div class="empty-state">
        <div class="empty-mark" aria-hidden="true"></div>
        <h3>No findings detected</h3>
        <p>No security indicators were triggered within the defined analysis scope.</p>
      </div>`}
  </div>

  ${options.learningHtml ?? ''}

  <footer class="report-footer">
    <span class="footer-text">iSentinel v1.0.0 · automated static analysis</span>
    <div class="footer-actions">
      ${interactive ? `
      <button type="button" class="export-btn" onclick="exportCsvReport()">Export CSV</button>
      <button type="button" class="export-btn" onclick="exportJsonReport()">Export JSON</button>
      <button type="button" class="export-btn export-btn-primary" onclick="exportHtmlReport()">Export HTML report</button>` : `
      <button type="button" class="export-btn export-btn-primary" onclick="window.print()">Print or save as PDF</button>`}
    </div>
  </footer>

  <div class="disclaimer">
    <strong>Disclaimer:</strong> This report presents findings from automated static analysis of the selected application package or source project, within a defined scope covering the five topics above and optional supplementary checks. The absence of findings does not guarantee the absence of vulnerabilities. This tool is intended for authorized security analysis only.
  </div>

</div>`;
}

/** Filtering, expanding and "reviewed" marks; shared by the dashboard webview and exported reports. */
export const REPORT_SCRIPT = `
  const reportFilters = { topic: 'ALL', severity: 'ALL', confidence: 'ALL', q: '' };

  function toggleFinding(index, forceOpen) {
    const detail = document.getElementById('detail-' + index);
    if (!detail) { return; }
    const open = forceOpen === undefined ? !detail.classList.contains('open') : forceOpen;
    detail.classList.toggle('open', open);
    document.getElementById('chevron-' + index)?.classList.toggle('open', open);
    document.getElementById('toggle-' + index)?.setAttribute('aria-expanded', String(open));
  }

  function toggleReviewed(event, index) {
    if (event) { event.stopPropagation(); }
    const row = document.getElementById('finding-row-' + index);
    const btn = document.getElementById('review-btn-' + index);
    if (!row || !btn) { return; }
    const on = row.classList.toggle('reviewed');
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.textContent = on ? 'Reviewed' : 'Mark reviewed';
  }

  function handleSearch(query) {
    reportFilters.q = (query || '').trim().toLowerCase();
    applyFilters();
  }

  function setFilter(btn) {
    const group = btn.dataset.filter;
    reportFilters[group] = btn.dataset.value;
    document.querySelectorAll('.filter-btn[data-filter="' + group + '"]').forEach(b => {
      const on = b === btn;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    applyFilters();
  }

  function applyFilters() {
    const f = reportFilters;
    let visible = 0;
    document.querySelectorAll('.finding-row').forEach(row => {
      const conf = row.dataset.confidence || 'HIGH';
      const okConf = f.confidence === 'ALL'
        || (f.confidence === 'CONFIRMED' && conf === 'CONFIRMED')
        || (f.confidence === 'HIGH' && (conf === 'CONFIRMED' || conf === 'HIGH'))
        || (f.confidence === 'LOW' && (conf === 'LOW' || conf === 'MEDIUM'));
      const show = (f.topic === 'ALL' || row.dataset.topic === f.topic)
        && (f.severity === 'ALL' || row.dataset.severity === f.severity)
        && okConf
        && (!f.q || (row.dataset.text || '').includes(f.q));
      row.hidden = !show;
      if (show) { visible++; }
    });
    document.querySelectorAll('.finding-group').forEach(g => { g.hidden = !g.querySelector('.finding-row:not([hidden])'); });
    const count = document.getElementById('visible-count');
    if (count) { count.textContent = visible; }
    const none = document.getElementById('no-match');
    if (none) { none.hidden = visible > 0; }
  }
`;

/** Standalone exported report: never interactive; optionally with the learning summary. */
export function generateReportHtml(report: Report, learningHtml?: string): string {
  const bodyContent = generateReportBody(report, { learningHtml });
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>iSentinel Report - ${escapeHtml(report.appMetadata.appName)}</title>
<style>body { padding: 24px 20px; }</style>
</head>
<body>
${bodyContent}
<script>${REPORT_SCRIPT}</script>
</body>
</html>`;
}
