import { Report } from '../analyzer/models';
import { generateReportHtml } from './reportTemplate';

export interface WorkspaceIPA {
  label: string;
  fsPath: string;
  sizeFormatted: string;
}

export function generateDashboardHtml(sampleIpaPath?: string, workspaceIpas: WorkspaceIPA[] = []): string {
  const sampleAvailable = !!sampleIpaPath;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>iSentinel - iOS Security Scanner</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap');

  :root {
    --bg-base: #0a0d12;
    --bg-primary: #0d1117;
    --bg-secondary: #161b22;
    --bg-tertiary: #1c2128;
    --bg-card: #13171f;
    --border: #30363d;
    --border-subtle: #21262d;
    --border-glow: rgba(88, 166, 255, 0.35);
    --text-primary: #e6edf3;
    --text-secondary: #8b949e;
    --text-muted: #6e7681;
    --accent-red: #f85149;
    --accent-blue: #58a6ff;
    --accent-green: #3fb950;
    --accent-yellow: #d29922;
    --accent-purple: #bc8cff;
    --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    --font-mono: 'JetBrains Mono', 'Cascadia Code', 'Fira Code', monospace;
  }

  * { margin: 0; padding: 0; box-sizing: border-box; }

  body {
    background: var(--bg-base);
    color: var(--text-primary);
    font-family: var(--font-sans);
    font-size: 13px;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
    min-height: 100vh;
    overflow-x: hidden;
  }

  /* Container */
  .container {
    max-width: 1100px;
    margin: 0 auto;
    padding: 24px 20px 60px;
  }

  /* Top Navbar */
  .navbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 20px;
    margin-bottom: 24px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .nav-brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .nav-logo-icon {
    width: 32px;
    height: 32px;
    background: linear-gradient(135deg, rgba(88,166,255,0.2), rgba(188,140,255,0.1));
    border: 1px solid var(--border-glow);
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 0 16px rgba(88,166,255,0.15);
  }

  .nav-title {
    font-size: 18px;
    font-weight: 800;
    letter-spacing: -0.4px;
    background: linear-gradient(120deg, #58a6ff, #bc8cff);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
  }

  .nav-subtitle {
    font-size: 11px;
    color: var(--text-secondary);
    font-weight: 500;
  }

  .nav-actions {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .nav-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    background: var(--bg-tertiary);
    border: 1px solid var(--border);
    color: var(--text-primary);
    border-radius: 6px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .nav-btn:hover {
    background: #262c36;
    border-color: var(--accent-blue);
    color: var(--accent-blue);
  }

  /* View wrappers */
  .view-pane {
    animation: fadeIn 0.25s ease-out;
  }

  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }

  /* ====================================================
     VIEW 1: UPLOAD & LAUNCH SCREEN (MobSF Style)
     ==================================================== */
  .hero-banner {
    text-align: center;
    margin-bottom: 28px;
  }

  .hero-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 12px;
    background: rgba(88,166,255,0.1);
    border: 1px solid rgba(88,166,255,0.25);
    border-radius: 20px;
    font-size: 11px;
    font-weight: 600;
    color: var(--accent-blue);
    margin-bottom: 12px;
  }

  .hero-badge-pulse {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent-blue);
    box-shadow: 0 0 8px var(--accent-blue);
    animation: pulse 2s infinite;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.4; transform: scale(0.8); }
  }

  .hero-title {
    font-size: 26px;
    font-weight: 800;
    letter-spacing: -0.5px;
    margin-bottom: 6px;
  }

  .hero-desc {
    font-size: 14px;
    color: var(--text-secondary);
    max-width: 600px;
    margin: 0 auto;
  }

  /* Mode Selector */
  .section-label {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    color: var(--text-muted);
    margin-bottom: 10px;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .mode-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    margin-bottom: 24px;
  }

  .mode-card {
    background: var(--bg-secondary);
    border: 2px solid var(--border-subtle);
    border-radius: 10px;
    padding: 16px 18px;
    cursor: pointer;
    transition: all 0.2s ease;
    position: relative;
  }

  .mode-card:hover {
    border-color: var(--border);
    transform: translateY(-1px);
  }

  .mode-card.active {
    background: rgba(88,166,255,0.06);
    border-color: var(--accent-blue);
    box-shadow: 0 0 20px rgba(88,166,255,0.12);
  }

  .mode-card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
  }

  .mode-card-title {
    font-size: 14px;
    font-weight: 700;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .mode-radio {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 2px solid var(--border);
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.2s ease;
  }

  .mode-card.active .mode-radio {
    border-color: var(--accent-blue);
  }

  .mode-radio-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: transparent;
    transition: all 0.2s ease;
  }

  .mode-card.active .mode-radio-dot {
    background: var(--accent-blue);
  }

  .mode-card-desc {
    font-size: 12px;
    color: var(--text-secondary);
    line-height: 1.5;
  }

  /* Drag & Drop Upload Zone */
  .drop-zone {
    background: var(--bg-card);
    border: 2px dashed var(--border);
    border-radius: 12px;
    padding: 44px 24px;
    text-align: center;
    cursor: pointer;
    transition: all 0.25s ease;
    margin-bottom: 24px;
    position: relative;
    overflow: hidden;
  }

  .drop-zone:hover, .drop-zone.dragover {
    border-color: var(--accent-blue);
    background: rgba(88,166,255,0.04);
    box-shadow: 0 0 30px rgba(88,166,255,0.12);
    transform: translateY(-2px);
  }

  .drop-icon-wrap {
    width: 64px;
    height: 64px;
    margin: 0 auto 16px;
    background: var(--bg-secondary);
    border: 1px solid var(--border);
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.25s ease;
  }

  .drop-zone:hover .drop-icon-wrap {
    background: rgba(88,166,255,0.15);
    border-color: var(--accent-blue);
    transform: scale(1.08);
  }

  .drop-main-text {
    font-size: 16px;
    font-weight: 700;
    color: var(--text-primary);
    margin-bottom: 6px;
  }

  .drop-sub-text {
    font-size: 12px;
    color: var(--text-secondary);
    margin-bottom: 18px;
  }

  .btn-browse {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 9px 22px;
    background: var(--accent-blue);
    color: #0d1117;
    border: none;
    border-radius: 6px;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;
    box-shadow: 0 2px 8px rgba(88,166,255,0.25);
  }

  .btn-browse:hover {
    background: #79b8ff;
    box-shadow: 0 4px 14px rgba(88,166,255,0.4);
    transform: translateY(-1px);
  }

  /* Quick-Start Cards */
  .quick-start-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 12px;
    margin-bottom: 28px;
  }

  .sample-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: linear-gradient(90deg, rgba(88,166,255,0.06), rgba(188,140,255,0.04));
    border: 1px solid var(--border-glow);
    border-radius: 8px;
    padding: 14px 18px;
  }

  .sample-info {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .sample-icon {
    font-size: 20px;
  }

  .sample-name {
    font-weight: 700;
    font-size: 13px;
    color: var(--text-primary);
  }

  .sample-desc {
    font-size: 11px;
    color: var(--text-secondary);
  }

  .btn-scan-sample {
    padding: 7px 16px;
    background: rgba(88,166,255,0.15);
    border: 1px solid var(--accent-blue);
    color: var(--accent-blue);
    border-radius: 6px;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .btn-scan-sample:hover {
    background: var(--accent-blue);
    color: #0d1117;
  }

  /* Feature Matrix */
  .feature-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 14px;
    margin-top: 10px;
  }

  .feature-card {
    background: var(--bg-secondary);
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    padding: 14px;
  }

  .feature-card-header {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 700;
    margin-bottom: 8px;
  }

  .feature-card p {
    font-size: 11px;
    color: var(--text-secondary);
    line-height: 1.5;
  }

  /* ====================================================
     VIEW 2: ACTIVE SCANNING CONSOLE (MobSF Style)
     ==================================================== */
  .scan-container {
    background: var(--bg-secondary);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 32px 28px;
    text-align: center;
  }

  .radar-wrap {
    width: 90px;
    height: 90px;
    margin: 0 auto 20px;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .radar-circle {
    position: absolute;
    border-radius: 50%;
    border: 1px solid rgba(88,166,255,0.3);
  }

  .radar-c1 { width: 30px; height: 30px; }
  .radar-c2 { width: 60px; height: 60px; }
  .radar-c3 { width: 90px; height: 90px; border-color: rgba(88,166,255,0.4); }

  .radar-sweep {
    position: absolute;
    width: 45px;
    height: 45px;
    top: 0;
    left: 45px;
    transform-origin: bottom left;
    background: linear-gradient(45deg, rgba(88,166,255,0.4), transparent);
    border-radius: 0 45px 0 0;
    animation: radarSweep 2s linear infinite;
  }

  @keyframes radarSweep {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }

  .scan-header-title {
    font-size: 18px;
    font-weight: 800;
    margin-bottom: 4px;
  }

  .scan-sub-meta {
    font-size: 12px;
    color: var(--text-secondary);
    margin-bottom: 24px;
  }

  .scan-meta-pill {
    display: inline-block;
    padding: 2px 8px;
    background: rgba(88,166,255,0.12);
    color: var(--accent-blue);
    border-radius: 4px;
    font-weight: 600;
    margin-left: 6px;
  }

  .progress-wrap {
    max-width: 650px;
    margin: 0 auto 24px;
  }

  .progress-bar-track {
    height: 8px;
    background: var(--bg-tertiary);
    border-radius: 4px;
    overflow: hidden;
    margin-bottom: 8px;
  }

  .progress-bar-fill {
    height: 100%;
    width: 5%;
    background: linear-gradient(90deg, var(--accent-blue), var(--accent-purple));
    border-radius: 4px;
    transition: width 0.3s ease;
  }

  .progress-status-row {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .scan-stage-name {
    font-weight: 600;
    color: var(--text-primary);
  }

  .scan-percent-val {
    font-family: var(--font-mono);
    font-weight: 700;
    color: var(--accent-blue);
  }

  /* Console Output */
  .terminal-box {
    background: #010409;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    padding: 14px 16px;
    max-width: 750px;
    margin: 0 auto;
    text-align: left;
    font-family: var(--font-mono);
    font-size: 11px;
    line-height: 1.6;
    max-height: 240px;
    overflow-y: auto;
  }

  .terminal-line {
    color: var(--text-secondary);
    display: flex;
    gap: 8px;
  }

  .terminal-time { color: var(--text-muted); }
  .terminal-tag-info { color: var(--accent-blue); }
  .terminal-tag-scan { color: var(--accent-purple); }
  .terminal-tag-alert { color: var(--accent-red); font-weight: 700; }
  .terminal-tag-done { color: var(--accent-green); font-weight: 700; }

  /* ====================================================
     VIEW 3: REPORT DASHBOARD
     ==================================================== */
  #report-content-slot {
    width: 100%;
  }

  /* Utilities */
  .hidden { display: none !important; }
</style>
</head>
<body>

<div class="container">
  <!-- Top Navigation Bar -->
  <header class="navbar">
    <div class="nav-brand">
      <div class="nav-logo-icon">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#58a6ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          <path d="M12 8v4"/>
          <circle cx="12" cy="15" r="1" fill="#58a6ff"/>
        </svg>
      </div>
      <div>
        <div class="nav-title">iSentinel</div>
        <div class="nav-subtitle">iOS Security Analysis &amp; SAST Framework</div>
      </div>
    </div>
    <div class="nav-actions">
      <button id="btn-back-upload" class="nav-btn hidden" onclick="showUploadView()">
        &#8592; Upload Another IPA
      </button>
      <button id="btn-export-csv" class="nav-btn hidden" onclick="exportCsvReport()">
        &#128202; Export CSV
      </button>
      <button id="btn-export-json" class="nav-btn hidden" onclick="exportJsonReport()">
        &#128196; Export JSON
      </button>
      <button id="btn-export-html" class="nav-btn hidden" onclick="exportHtmlReport()">
        &#128190; Export HTML
      </button>
    </div>
  </header>

  <!-- VIEW 1: UPLOAD & CONFIGURATION SCREEN -->
  <main id="view-upload" class="view-pane">
    <div class="hero-banner">
      <div class="hero-badge">
        <span class="hero-badge-pulse"></span>
        STATIC APPLICATION SECURITY TESTING (SAST)
      </div>
      <h1 class="hero-title">Automated iOS Vulnerability Scanner</h1>
      <p class="hero-desc">
        Extract and inspect iOS .ipa packages for hardcoded credentials, insecure data storage, App Transport Security bypasses, and API vulnerabilities.
      </p>
    </div>

    <!-- Mode Selector -->
    <div class="section-label">&#9881; Analysis Evaluation Mode</div>
    <div class="mode-grid">
      <div id="mode-release" class="mode-card active" onclick="selectMode('Release')">
        <div class="mode-card-header">
          <div class="mode-card-title">&#128640; Release Mode (Production SAST)</div>
          <div class="mode-radio"><div class="mode-radio-dot"></div></div>
        </div>
        <p class="mode-card-desc">
          Strict production readiness audit. Validates that debug entitlements (<code>get-task-allow</code>) are disabled, flags unstripped test endpoints, and strictly enforces App Transport Security.
        </p>
      </div>

      <div id="mode-debug" class="mode-card" onclick="selectMode('Debug')">
        <div class="mode-card-header">
          <div class="mode-card-title">&#128736;&#65039; Debug Mode (Development Audit)</div>
          <div class="mode-radio"><div class="mode-radio-dot"></div></div>
        </div>
        <p class="mode-card-desc">
          Development build audit. Detects internal API keys, plaintext SQLite/Realm databases, sensitive <code>NSUserDefaults</code>, while logging development configurations.
        </p>
      </div>
    </div>

    <!-- Drag & Drop Upload Zone -->
    <div class="section-label">&#128229; Upload Package</div>
    <div id="drop-zone" class="drop-zone" onclick="triggerBrowse()">
      <div class="drop-icon-wrap">
        <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="#58a6ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="17 8 12 3 7 8"/>
          <line x1="12" y1="3" x2="12" y2="15"/>
        </svg>
      </div>
      <div class="drop-main-text">Drag &amp; Drop iOS application archive (.ipa) here</div>
      <div class="drop-sub-text">Click anywhere in this box to browse local files</div>
      <button type="button" class="btn-browse" onclick="event.stopPropagation(); triggerBrowse();">
        &#128194; Browse Local .ipa File
      </button>
    </div>

    <!-- Quick Scan Sample / Workspace IPAs -->
    <div class="section-label">&#9889; Quick Start Fixtures</div>
    <div class="quick-start-grid">
      <div class="sample-card">
        <div class="sample-info">
          <div class="sample-icon">&#128737;&#65039;</div>
          <div>
            <div class="sample-name">Test Sample: VulnApp.ipa (Built-in Fixture)</div>
            <div class="sample-desc">Synthetic test IPA with 25 known vulnerabilities across all 3 categories (AWS keys, ATS disabled, cleartext HTTP, SQLite, weak Keychain).</div>
          </div>
        </div>
        <button class="btn-scan-sample" onclick="scanSample()">
          Scan VulnApp.ipa
        </button>
      </div>

      ${workspaceIpas.map(item => `
        <div class="sample-card">
          <div class="sample-info">
            <div class="sample-icon">&#128193;</div>
            <div>
              <div class="sample-name">${escapeHtml(item.label)}</div>
              <div class="sample-desc">Workspace file (${item.sizeFormatted})</div>
            </div>
          </div>
          <button class="btn-scan-sample" onclick="scanWorkspaceIpa('${escapeHtml(item.fsPath)}')">
            Scan This File
          </button>
        </div>
      `).join('')}
    </div>

    <!-- Security Check Pillars -->
    <div class="section-label">&#128373; Scanner Detection Engines</div>
    <div class="feature-grid">
      <div class="feature-card">
        <div class="feature-card-header" style="color:var(--accent-red)">
          &#128273; Hardcoded Secrets (8 Engines)
        </div>
        <p>Regex &amp; entropy scans for AWS Access Keys, Private Keys, Stripe Live Keys, Firebase APIs, GitHub PATs, and Slack bot tokens in code and binary strings.</p>
      </div>

      <div class="feature-card">
        <div class="feature-card-header" style="color:var(--accent-yellow)">
          &#128190; Insecure Data Storage (9 Checks)
        </div>
        <p>App Transport Security (ATS) exceptions, sensitive keys in NSUserDefaults/plists, weak Keychain attributes, unencrypted SQLite/Realm, and iTunes file sharing.</p>
      </div>

      <div class="feature-card">
        <div class="feature-card-header" style="color:var(--accent-blue)">
          &#127760; API &amp; Network Security (7 Checks)
        </div>
        <p>Cleartext HTTP endpoints, query-param tokens, weak TLS protocol negotiation (TLS 1.0/1.1), missing Certificate Pinning indicators, and custom URL schemes.</p>
      </div>
    </div>
  </main>

  <!-- VIEW 2: ACTIVE SCANNING CONSOLE -->
  <section id="view-scanning" class="view-pane hidden">
    <div class="scan-container">
      <div class="radar-wrap">
        <div class="radar-circle radar-c1"></div>
        <div class="radar-circle radar-c2"></div>
        <div class="radar-circle radar-c3"></div>
        <div class="radar-sweep"></div>
      </div>

      <h2 class="scan-header-title">Analyzing iOS Application Package</h2>
      <div class="scan-sub-meta">
        Target: <span id="scan-target-name" style="color:var(--text-primary);font-weight:700">App.ipa</span>
        &bull; Evaluation Mode: <span id="scan-target-mode" class="scan-meta-pill">Release</span>
      </div>

      <div class="progress-wrap">
        <div class="progress-bar-track">
          <div id="scan-progress-bar" class="progress-bar-fill"></div>
        </div>
        <div class="progress-status-row">
          <span id="scan-stage-text" class="scan-stage-name">Extracting archive...</span>
          <span id="scan-percent-text" class="scan-percent-val">5%</span>
        </div>
      </div>

      <div id="terminal-console" class="terminal-box">
        <div class="terminal-line">
          <span class="terminal-time">[INIT]</span>
          <span class="terminal-tag-info">iSentinel SAST Engine v1.0.0 initialized</span>
        </div>
      </div>
    </div>
  </section>

  <!-- VIEW 3: REPORT DASHBOARD SLOT -->
  <section id="view-report" class="view-pane hidden">
    <div id="report-content-slot"></div>
  </section>
</div>

<script>
  // Acquire VS Code Webview API safely once at top level
  const vscode = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;

  let currentMode = 'Release';
  let activeReport = null;

  function selectMode(mode) {
    currentMode = mode;
    document.getElementById('mode-release').classList.toggle('active', mode === 'Release');
    document.getElementById('mode-debug').classList.toggle('active', mode === 'Debug');
  }

  function triggerBrowse() {
    if (vscode) {
      vscode.postMessage({ command: 'browseFile', mode: currentMode });
    }
  }

  function scanSample() {
    if (vscode) {
      vscode.postMessage({ command: 'scanSample', mode: currentMode });
    }
  }

  function scanWorkspaceIpa(filePath) {
    if (vscode) {
      vscode.postMessage({ command: 'scanPath', ipaPath: filePath, mode: currentMode });
    }
  }

  function showUploadView() {
    document.getElementById('view-upload').classList.remove('hidden');
    document.getElementById('view-scanning').classList.add('hidden');
    document.getElementById('view-report').classList.add('hidden');
    document.getElementById('btn-back-upload').classList.add('hidden');
    document.getElementById('btn-export-html').classList.add('hidden');
    document.getElementById('btn-export-json').classList.add('hidden');
  }

  function showScanningView(targetName, mode) {
    document.getElementById('view-upload').classList.add('hidden');
    document.getElementById('view-scanning').classList.remove('hidden');
    document.getElementById('view-report').classList.add('hidden');
    document.getElementById('btn-back-upload').classList.add('hidden');
    document.getElementById('btn-export-html').classList.add('hidden');
    document.getElementById('btn-export-json').classList.add('hidden');

    document.getElementById('scan-target-name').textContent = targetName || 'Application.ipa';
    document.getElementById('scan-target-mode').textContent = mode || currentMode;
    document.getElementById('scan-progress-bar').style.width = '5%';
    document.getElementById('scan-stage-text').textContent = 'Initializing extraction...';
    document.getElementById('scan-percent-text').textContent = '5%';

    const consoleBox = document.getElementById('terminal-console');
    consoleBox.innerHTML = \`
      <div class="terminal-line">
        <span class="terminal-time">[INIT]</span>
        <span class="terminal-tag-info">Target: \${escapeHtml(targetName)} (\${mode} Mode)</span>
      </div>
    \`;
  }

  function appendTerminalLog(stage, percent) {
    const consoleBox = document.getElementById('terminal-console');
    const d = new Date();
    const timeStr = d.toTimeString().split(' ')[0];

    let tagClass = 'terminal-tag-scan';
    let tagText = 'SCAN';
    if (percent === 100) {
      tagClass = 'terminal-tag-done';
      tagText = 'DONE';
    } else if (stage.includes('secret') || stage.includes('storage') || stage.includes('API')) {
      tagClass = 'terminal-tag-info';
      tagText = 'AUDIT';
    }

    const line = document.createElement('div');
    line.className = 'terminal-line';
    line.innerHTML = \`
      <span class="terminal-time">[\${timeStr}]</span>
      <span class="\${tagClass}">[\${tagText}]</span>
      <span>\${escapeHtml(stage)}</span>
    \`;
    consoleBox.appendChild(line);
    consoleBox.scrollTop = consoleBox.scrollHeight;
  }

  function updateProgress(stage, percent) {
    const bar = document.getElementById('scan-progress-bar');
    const stageText = document.getElementById('scan-stage-text');
    const percentText = document.getElementById('scan-percent-text');

    if (bar) bar.style.width = percent + '%';
    if (stageText) stageText.textContent = stage;
    if (percentText) percentText.textContent = percent + '%';

    appendTerminalLog(stage, percent);
  }

  function showUploadView() {
    document.getElementById('view-report').classList.add('hidden');
    document.getElementById('view-scanning').classList.add('hidden');
    document.getElementById('view-upload').classList.remove('hidden');

    document.getElementById('btn-back-upload').classList.add('hidden');
    document.getElementById('btn-export-html').classList.add('hidden');
    document.getElementById('btn-export-json').classList.add('hidden');
    document.getElementById('btn-export-csv').classList.add('hidden');
  }

  function showReportView(reportHtml, reportObj) {
    activeReport = reportObj;
    document.getElementById('view-upload').classList.add('hidden');
    document.getElementById('view-scanning').classList.add('hidden');
    document.getElementById('view-report').classList.remove('hidden');

    document.getElementById('btn-back-upload').classList.remove('hidden');
    document.getElementById('btn-export-html').classList.remove('hidden');
    document.getElementById('btn-export-json').classList.remove('hidden');
    document.getElementById('btn-export-csv').classList.remove('hidden');

    const slot = document.getElementById('report-content-slot');
    slot.innerHTML = reportHtml;
  }

  function exportHtmlReport() {
    if (vscode) {
      vscode.postMessage({ command: 'exportHtml' });
    }
  }

  function exportJsonReport() {
    if (vscode) {
      vscode.postMessage({ command: 'exportJson' });
    }
  }

  function exportCsvReport() {
    if (vscode) {
      vscode.postMessage({ command: 'exportCsv' });
    }
  }

  function toggleFinding(index) {
    const detail = document.getElementById('detail-' + index);
    const chevron = document.getElementById('chevron-' + index);
    if (detail && chevron) {
      detail.classList.toggle('open');
      chevron.classList.toggle('open');
    }
  }

  function toggleReviewed(e, index) {
    e.stopPropagation();
    const row = document.getElementById('finding-row-' + index);
    const btn = document.getElementById('review-btn-' + index);
    if (!row || !btn) return;
    const isReviewed = row.classList.toggle('reviewed');
    if (isReviewed) {
      btn.textContent = '✓ Reviewed';
      btn.classList.add('active');
    } else {
      btn.textContent = 'Mark Reviewed';
      btn.classList.remove('active');
    }
  }

  let currentSeverity = 'ALL';
  let currentCategory = 'ALL';
  let currentConfidence = 'ALL';
  let currentSearchQuery = '';

  function handleSearch(query) {
    currentSearchQuery = (query || '').toLowerCase().trim();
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

  // Setup Drag & Drop Handlers
  const dropZone = document.getElementById('drop-zone');
  ['dragenter', 'dragover'].forEach(name => {
    dropZone.addEventListener(name, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.add('dragover');
    });
  });

  ['dragleave', 'drop'].forEach(name => {
    dropZone.addEventListener(name, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.remove('dragover');
    });
  });

  dropZone.addEventListener('drop', (e) => {
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      const file = files[0];
      // If path is accessible in Electron
      if (file.path && file.path.endsWith('.ipa')) {
        if (vscode) {
          vscode.postMessage({ command: 'scanPath', ipaPath: file.path, mode: currentMode });
        }
      } else {
        // If sandboxed, trigger native browse
        triggerBrowse();
      }
    }
  });

  // Listen to messages from extension backend
  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg) return;

    switch (msg.type) {
      case 'startScan':
        showScanningView(msg.ipaName, msg.mode);
        break;
      case 'progress':
        updateProgress(msg.stage, msg.percent);
        break;
      case 'reportReady':
        showReportView(msg.reportHtml, msg.report);
        break;
      case 'showUpload':
        showUploadView();
        break;
    }
  });

  function escapeHtml(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
</script>
</body>
</html>`;
}

function escapeHtml(text: string): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
