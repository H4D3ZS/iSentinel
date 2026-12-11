"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateDashboardHtml = generateDashboardHtml;
const models_1 = require("../analyzer/models");
const reportTemplate_1 = require("./reportTemplate");
const ICON = {
    package: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
    folder: 'M3 6h6l2 2h10v11H3z',
    zip: 'M6 3h9l4 4v14H6zM14 3v5h5M10 6h2M10 9h2M10 12h2M9.5 15h3v3h-3z',
    flask: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9',
    file: 'M6 3h9l4 4v14H6zM14 3v5h5',
    hub: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 8v8M8 10l4 2 4-2',
    back: 'M10 6l-6 6 6 6M4 12h16',
    rescan: 'M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4',
    down: 'M12 4v11M7 10l5 5 5-5M5 20h14',
    arrow: 'M5 12h14M13 6l6 6-6 6'
};
const icon = (name) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[name]}"/></svg>`;
function generateDashboardHtml(sampleIpaPath, workspaceIpas = [], sampleApkAvailable = false) {
    const sample = (ico, name, desc, action, label) => `
      <div class="sample-card">
        <span class="sample-ico">${icon(ico)}</span>
        <div class="sample-info"><b>${name}</b><span>${desc}</span></div>
        <button type="button" class="btn small" onclick="${action}">${label}</button>
      </div>`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>iSentinel - Mobile Security Scanner</title>
<style>
  /* No web fonts: the extension works offline and makes no network requests.
     Same tokens as the Learning Hub (media/hub/hub.css). */
  :root {
    --ink: #05070d; --panel: #0b0f1a; --raise: #121827; --raise-2: #182033; --well: #04060b;
    --line: #222b3e; --line-hi: #34405a;
    --text: #e6edf3; --text-2: #a3aec0; --text-3: #8591a5;
    --signal: #ffb547; --signal-ink: #1d1203; --breach: #ff4d5e; --sealed: #3fdc8a; --blue: #6cb0ff;
    --sans: 'Segoe UI Variable Text', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Inter', Roboto, sans-serif;
    --display: 'Bahnschrift SemiCondensed', 'Bahnschrift', 'DIN Alternate', 'DIN Condensed', 'Avenir Next Condensed', 'Roboto Condensed', 'Arial Narrow', sans-serif;
    --mono: 'Cascadia Code', 'JetBrains Mono', 'SF Mono', 'Fira Code', Consolas, monospace;
    --hex: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
    color-scheme: dark;
  }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; overflow-x: hidden; color: var(--text); font: 13px/1.5 var(--sans); -webkit-font-smoothing: antialiased;
    background: radial-gradient(ellipse 80% 50% at 50% -10%, rgba(255, 181, 71, 0.07), transparent 70%), var(--ink); }
  button { font: inherit; color: inherit; }
  :focus-visible { outline: 2px solid var(--signal); outline-offset: 2px; }
  .ico { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .kicker { margin: 0; font: 600 10.5px/1.4 var(--mono); letter-spacing: 0.14em; text-transform: uppercase; color: var(--text-3); }
  .hidden { display: none !important; }
  .container { max-width: 1080px; margin: 0 auto; padding: 18px 24px 64px; }

  /* nav */
  .navbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 16px; margin-bottom: 26px; border-bottom: 1px solid var(--line); }
  .nav-brand { display: flex; align-items: center; gap: 12px; }
  .brand-mark { width: 34px; height: 38px; display: grid; place-items: center; background: linear-gradient(160deg, #ffd38a, var(--signal) 45%, #c9761a); clip-path: var(--hex); font: 700 15px var(--display); color: var(--signal-ink); }
  .nav-title { font: 700 22px/1 var(--display); letter-spacing: -0.01em; }
  .nav-title span { color: var(--signal); }
  .nav-subtitle { font-size: 11.5px; color: var(--text-3); }
  .nav-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 8px 14px; font-weight: 600; font-size: 12.5px; color: var(--text); background: var(--raise); border: 1px solid var(--line-hi); cursor: pointer; transition: border-color 0.15s, background 0.15s; }
  .btn .ico { width: 16px; height: 16px; }
  .btn:hover { border-color: var(--signal); background: var(--raise-2); }
  .btn.primary { color: var(--signal-ink); background: var(--signal); border-color: var(--signal); }
  .btn.primary:hover { background: #ffc871; }
  .btn.ghost { background: transparent; }
  .btn.small { padding: 6px 12px; font-size: 12px; }
  .nav-sep { width: 1px; height: 20px; margin: 0 4px; background: var(--line-hi); }

  .view-pane { animation: rise 0.3s cubic-bezier(.2, .8, .2, 1); }
  @keyframes rise { from { opacity: 0; transform: translateY(8px); } }

  /* upload */
  .hero { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 24px; align-items: end; margin-bottom: 26px; }
  .hero h1 { margin: 8px 0 8px; font: 700 clamp(34px, 5vw, 52px)/0.95 var(--display); letter-spacing: -0.01em; }
  .hero h1 span { color: var(--signal); }
  .hero p:not(.kicker) { margin: 0; max-width: 60ch; font-size: 14px; color: var(--text-2); }
  .section-label { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; font: 600 10.5px/1.4 var(--mono); letter-spacing: 0.14em; text-transform: uppercase; color: var(--text-3); }
  .section-label::after { content: ''; flex: 1; height: 1px; background: var(--line); }

  .mode { min-width: 300px; }
  .mode-toggle { display: inline-flex; padding: 3px; margin-top: 6px; background: var(--panel); border: 1px solid var(--line-hi); border-radius: 999px; }
  .mode-card { padding: 7px 18px; border: 0; border-radius: 999px; background: transparent; color: var(--text-2); font-weight: 600; cursor: pointer; transition: background 0.15s, color 0.15s; }
  .mode-card:hover { color: var(--text); }
  .mode-card.active { color: var(--signal-ink); background: var(--signal); }
  .mode-desc { margin: 8px 0 0; max-width: 46ch; font-size: 12px; color: var(--text-2); }
  .mode-desc code { font: 11px var(--mono); color: #ffd28a; }

  .drop-zone { position: relative; margin-bottom: 28px; padding: 16px; background: var(--panel); border: 1px dashed var(--line-hi); transition: border-color 0.2s, background 0.2s; }
  .drop-zone.dragover { border-color: var(--signal); background: rgba(255, 181, 71, 0.05); }
  .source-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .source-card { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; min-height: 150px; padding: 18px; text-align: left; background: var(--raise); border: 1px solid var(--line); border-top: 2px solid var(--signal); cursor: pointer; transition: background 0.15s, transform 0.15s, border-color 0.15s; }
  .source-card:hover { background: var(--raise-2); border-color: var(--line-hi); border-top-color: var(--signal); transform: translateY(-2px); }
  .source-ico { display: grid; place-items: center; width: 40px; height: 45px; margin-bottom: 6px; color: var(--signal); background: rgba(255, 181, 71, 0.1); clip-path: var(--hex); }
  .source-ico .ico { width: 20px; height: 20px; }
  .source-card > b { font: 700 19px/1.15 var(--display); }
  .source-card span.desc { font-size: 12px; color: var(--text-2); }
  .source-card .desc b { color: var(--text); font-family: var(--mono); font-size: 11.5px; }
  .source-card .go { margin-top: auto; display: inline-flex; align-items: center; gap: 6px; font: 600 11px var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--signal); }
  .source-card .go .ico { width: 14px; height: 14px; transition: transform 0.2s; }
  .source-card:hover .go .ico { transform: translateX(3px); }
  .drop-hint { margin: 12px 2px 0; font-size: 12px; color: var(--text-3); text-align: center; }

  .quick-start-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 8px; margin-bottom: 30px; }
  .sample-card { display: flex; align-items: center; gap: 14px; padding: 12px 14px; background: var(--panel); border: 1px solid var(--line); }
  .sample-ico { display: grid; place-items: center; width: 34px; height: 38px; flex: none; color: var(--text-2); background: var(--raise); clip-path: var(--hex); }
  .sample-info { flex: 1; min-width: 0; }
  .sample-info b { display: block; font-size: 13px; }
  .sample-info span { display: block; font-size: 11.5px; color: var(--text-3); }

  .topic-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
  .topic-card { padding: 14px; background: var(--panel); border: 1px solid var(--line); border-top: 2px solid var(--tc); }
  .topic-card .kicker { color: var(--tc); }
  .topic-card b { display: block; margin: 4px 0 6px; font: 700 15px/1.2 var(--display); }
  .topic-card p { margin: 0; font-size: 11.5px; color: var(--text-2); line-height: 1.5; }

  /* scanning */
  .scan-container { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 28px; align-items: center; padding: 28px; background: var(--panel); border: 1px solid var(--line); border-top: 2px solid var(--signal); }
  .radar-wrap { position: relative; width: 180px; height: 200px; margin: 0 auto; display: grid; place-items: center; }
  .radar-hex { position: absolute; clip-path: var(--hex); background: var(--line-hi); }
  .radar-hex::after { content: ''; position: absolute; inset: 1.5px; clip-path: var(--hex); background: var(--panel); }
  .radar-c1 { width: 60px; height: 68px; }
  .radar-c2 { width: 120px; height: 136px; }
  .radar-c3 { width: 178px; height: 200px; }
  .radar-sweep { position: absolute; width: 178px; height: 200px; clip-path: var(--hex); overflow: hidden; }
  .radar-sweep::before { content: ''; position: absolute; inset: -10%; background: conic-gradient(from 0deg, rgba(255, 181, 71, 0.4), transparent 22%); animation: sweep 2.2s linear infinite; }
  .radar-core { position: absolute; width: 14px; height: 16px; clip-path: var(--hex); background: var(--signal); box-shadow: 0 0 12px var(--signal); }
  @keyframes sweep { to { transform: rotate(360deg); } }
  .scan-header-title { margin: 6px 0 4px; font: 700 30px/1.05 var(--display); }
  .scan-sub-meta { margin-bottom: 18px; font-size: 12.5px; color: var(--text-2); }
  .scan-sub-meta b { color: var(--text); }
  .scan-meta-pill { display: inline-block; margin-left: 4px; padding: 1px 8px; font: 600 11px var(--mono); color: var(--signal); border: 1px solid rgba(255, 181, 71, 0.4); }
  .progress-bar-track { position: relative; height: 8px; margin-bottom: 8px; background: #161d2c; overflow: hidden; }
  .progress-bar-fill { height: 100%; width: 5%; background: linear-gradient(90deg, #c9761a, var(--signal)); box-shadow: 0 0 12px var(--signal); transition: width 0.35s ease; }
  .progress-status-row { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; color: var(--text-2); }
  .scan-stage-name { font-weight: 600; color: var(--text); }
  .scan-percent-val { font: 700 13px var(--mono); color: var(--signal); }
  .terminal-box { grid-column: 1 / -1; max-height: 260px; overflow-y: auto; padding: 12px 16px; font: 11.5px/1.7 var(--mono); background: var(--well); border: 1px solid var(--line); }
  .terminal-line { display: flex; gap: 10px; color: var(--text-2); }
  .terminal-time { color: var(--text-3); }
  .terminal-tag-info { color: var(--blue); }
  .terminal-tag-scan { color: #c9a2ff; }
  .terminal-tag-alert { color: var(--breach); font-weight: 700; }
  .terminal-tag-done { color: var(--sealed); font-weight: 700; }

  @media (max-width: 900px) {
    .hero { grid-template-columns: 1fr; }
    .source-grid { grid-template-columns: 1fr; }
    .source-card { min-height: 0; }
    .topic-grid { grid-template-columns: repeat(2, 1fr); }
    .scan-container { grid-template-columns: 1fr; }
    .nav-actions .btn span { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition: none !important; }
  }
</style>
</head>
<body>

<div class="container">
  <header class="navbar">
    <div class="nav-brand">
      <div class="brand-mark" aria-hidden="true">iS</div>
      <div>
        <div class="nav-title">i<span>Sentinel</span></div>
        <div class="nav-subtitle">Android &amp; iOS security scanner</div>
      </div>
    </div>
    <nav class="nav-actions" aria-label="Scanner actions">
      <button id="btn-back-upload" class="btn ghost hidden" onclick="showUploadView()" title="New scan">${icon('back')}<span>New scan</span></button>
      <button id="btn-rescan" class="btn hidden" onclick="rescan()" title="Rescan the same input">${icon('rescan')}<span>Rescan</span></button>
      <button id="btn-export-csv" class="btn hidden" onclick="exportCsvReport()" title="Export CSV">${icon('down')}<span>CSV</span></button>
      <button id="btn-export-json" class="btn hidden" onclick="exportJsonReport()" title="Export JSON">${icon('down')}<span>JSON</span></button>
      <button id="btn-export-html" class="btn hidden" onclick="exportHtmlReport()" title="Export HTML report">${icon('down')}<span>HTML report</span></button>
      <span id="nav-sep" class="nav-sep hidden" aria-hidden="true"></span>
      <button class="btn" onclick="vscode && vscode.postMessage({ command: 'openLearningHub' })" title="Open Learning Hub">${icon('hub')}<span>Learning Hub</span></button>
    </nav>
  </header>

  <!-- VIEW 1: choose what to scan -->
  <main id="view-upload" class="view-pane">
    <section class="hero">
      <div>
        <p class="kicker">Static analysis · five secure-coding topics</p>
        <h1>Scan a mobile app<span>.</span></h1>
        <p>Point iSentinel at an Android or iOS build or its source. Every finding is grouped by topic, explained, and comes with a concrete fix.</p>
      </div>
      <div class="mode" role="radiogroup" aria-label="Scan mode">
        <p class="kicker">Scan mode</p>
        <div class="mode-toggle">
          <button type="button" id="mode-release" class="mode-card active" role="radio" aria-checked="true" onclick="selectMode('Release')">Release</button>
          <button type="button" id="mode-debug" class="mode-card" role="radio" aria-checked="false" onclick="selectMode('Debug')">Debug</button>
        </div>
        <p class="mode-desc" id="mode-desc-release">For builds you intend to ship. Development and local endpoints count as <b>Medium</b>, and a debuggable build (<code>get-task-allow</code>, <code>android:debuggable</code>) is reported.</p>
        <p class="mode-desc hidden" id="mode-desc-debug">For builds still in development. All checks run, but development, staging and local endpoints are expected and reported as <b>Info</b> only.</p>
      </div>
    </section>

    <h2 class="section-label">Choose what to scan</h2>
    <div id="drop-zone" class="drop-zone">
      <div class="source-grid">
        <button type="button" class="source-card" onclick="triggerBrowse()">
          <span class="source-ico">${icon('package')}</span><b>App package</b>
          <span class="desc">A built Android <b>.apk</b> or iOS <b>.ipa</b>: manifest, network config, binaries and resources.</span>
          <span class="go">Browse file ${icon('arrow')}</span>
        </button>
        <button type="button" class="source-card" onclick="triggerBrowseFolder()">
          <span class="source-ico">${icon('folder')}</span><b>Source folder</b>
          <span class="desc">An Android or iOS project on disk. Findings link to file and line, and AI fix proposals are available.</span>
          <span class="go">Choose folder ${icon('arrow')}</span>
        </button>
        <button type="button" class="source-card" onclick="triggerBrowse()">
          <span class="source-ico">${icon('zip')}</span><b>Source archive</b>
          <span class="desc">A <b>.zip</b> of a project source tree, for code you received from someone else.</span>
          <span class="go">Browse file ${icon('arrow')}</span>
        </button>
      </div>
      <p class="drop-hint">Or drop an .apk, .ipa or .zip anywhere in this box.</p>
    </div>

    <h2 class="section-label">Practice samples</h2>
    <div class="quick-start-grid">
      ${sample('flask', 'VulnApp.ipa', 'Synthetic iOS package with 15 seeded issues (fixtures/ground_truth.json).', 'scanSample()', 'Scan sample')}
      ${sampleApkAvailable ? sample('flask', 'VulnApp.apk', 'Synthetic Android package with 14 seeded issues: manifest, network config, DEX, native library.', 'scanSampleApk()', 'Scan sample') : ''}
      ${workspaceIpas.map(item => sample('file', escapeHtml(item.label), `Workspace file · ${escapeHtml(item.sizeFormatted)}`, `scanWorkspaceIpa(${escapeHtml(JSON.stringify(item.fsPath))})`, 'Scan file')).join('')}
    </div>

    <h2 class="section-label">What iSentinel checks</h2>
    <div class="topic-grid">
      ${models_1.SECURITY_TOPICS.map(t => `<div class="topic-card" style="--tc:${reportTemplate_1.TOPIC_STYLE[t].color}"><p class="kicker">${reportTemplate_1.TOPIC_STYLE[t].sector}</p><b>${escapeHtml(models_1.TOPIC_LABELS[t])}</b><p>${TOPIC_BLURB[t]}</p></div>`).join('')}
    </div>
  </main>

  <!-- VIEW 2: scanning console -->
  <section id="view-scanning" class="view-pane hidden" aria-live="polite">
    <div class="scan-container">
      <div class="radar-wrap" aria-hidden="true">
        <div class="radar-hex radar-c3"></div>
        <div class="radar-hex radar-c2"></div>
        <div class="radar-hex radar-c1"></div>
        <div class="radar-sweep"></div>
        <div class="radar-core"></div>
      </div>
      <div>
        <p class="kicker">Scanning</p>
        <h2 class="scan-header-title" id="scan-target-name">App.ipa</h2>
        <div class="scan-sub-meta">Mode <span id="scan-target-mode" class="scan-meta-pill">Release</span></div>
        <div class="progress-bar-track" role="progressbar" aria-label="Scan progress"><div id="scan-progress-bar" class="progress-bar-fill"></div></div>
        <div class="progress-status-row">
          <span id="scan-stage-text" class="scan-stage-name">Extracting archive...</span>
          <span id="scan-percent-text" class="scan-percent-val">5%</span>
        </div>
      </div>
      <div id="terminal-console" class="terminal-box" aria-label="Scanner log">
        <div class="terminal-line"><span class="terminal-time">[INIT]</span><span class="terminal-tag-info">iSentinel SAST engine ready</span></div>
      </div>
    </div>
  </section>

  <!-- VIEW 3: report -->
  <section id="view-report" class="view-pane hidden">
    <div id="report-content-slot"></div>
  </section>
</div>

<script>
  const vscode = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;
  const post = msg => { if (vscode) { vscode.postMessage(msg); } };

  let currentMode = 'Release';
  let activeReport = null;

  function selectMode(mode) {
    currentMode = mode;
    for (const m of ['Release', 'Debug']) {
      const btn = document.getElementById('mode-' + m.toLowerCase());
      btn.classList.toggle('active', m === mode);
      btn.setAttribute('aria-checked', String(m === mode));
      document.getElementById('mode-desc-' + m.toLowerCase()).classList.toggle('hidden', m !== mode);
    }
  }

  function triggerBrowse() { post({ command: 'browseFile', mode: currentMode }); }
  function triggerBrowseFolder() { post({ command: 'browseFolder', mode: currentMode }); }
  function scanSampleApk() { post({ command: 'scanSampleApk', mode: currentMode }); }
  function scanSample() { post({ command: 'scanSample', mode: currentMode }); }
  function scanWorkspaceIpa(filePath) { post({ command: 'scanPath', ipaPath: filePath, mode: currentMode }); }
  function rescan() { post({ command: 'rescan', mode: currentMode }); }
  function exportHtmlReport() { post({ command: 'exportHtml' }); }
  function exportJsonReport() { post({ command: 'exportJson' }); }
  function exportCsvReport() { post({ command: 'exportCsv' }); }

  const REPORT_BUTTONS = ['nav-sep', 'btn-back-upload', 'btn-rescan', 'btn-export-html', 'btn-export-json', 'btn-export-csv'];
  function showView(name) {
    for (const v of ['upload', 'scanning', 'report']) {
      document.getElementById('view-' + v).classList.toggle('hidden', v !== name);
    }
    REPORT_BUTTONS.forEach(id => document.getElementById(id).classList.toggle('hidden', name !== 'report'));
    window.scrollTo(0, 0);
  }

  function showUploadView() { showView('upload'); }

  function showScanningView(targetName, mode) {
    showView('scanning');
    document.getElementById('scan-target-name').textContent = targetName || 'Application';
    document.getElementById('scan-target-mode').textContent = mode || currentMode;
    document.getElementById('scan-progress-bar').style.width = '5%';
    document.getElementById('scan-stage-text').textContent = 'Initializing extraction...';
    document.getElementById('scan-percent-text').textContent = '5%';
    const consoleBox = document.getElementById('terminal-console');
    consoleBox.innerHTML = '<div class="terminal-line"><span class="terminal-time">[INIT]</span><span class="terminal-tag-info">Target: ' + escapeHtml(targetName) + ' (' + escapeHtml(mode) + ' mode)</span></div>';
  }

  function appendTerminalLog(stage, percent) {
    const consoleBox = document.getElementById('terminal-console');
    const timeStr = new Date().toTimeString().split(' ')[0];
    let tagClass = 'terminal-tag-scan', tagText = 'SCAN';
    if (/^Analysis Error/.test(stage)) { tagClass = 'terminal-tag-alert'; tagText = 'FAIL'; }
    else if (percent === 100) { tagClass = 'terminal-tag-done'; tagText = 'DONE'; }
    else if (stage.includes('secret') || stage.includes('storage') || stage.includes('API')) { tagClass = 'terminal-tag-info'; tagText = 'AUDIT'; }
    const line = document.createElement('div');
    line.className = 'terminal-line';
    line.innerHTML = '<span class="terminal-time">[' + timeStr + ']</span><span class="' + tagClass + '">[' + tagText + ']</span><span>' + escapeHtml(stage) + '</span>';
    consoleBox.appendChild(line);
    consoleBox.scrollTop = consoleBox.scrollHeight;
  }

  function updateProgress(stage, percent) {
    document.getElementById('scan-progress-bar').style.width = percent + '%';
    document.getElementById('scan-stage-text').textContent = stage;
    document.getElementById('scan-percent-text').textContent = percent + '%';
    appendTerminalLog(stage, percent);
  }

  function showReportView(reportHtml, reportObj) {
    activeReport = reportObj;
    showView('report');
    // Markup is generated by the extension (reportTemplate.ts) with every value escaped.
    document.getElementById('report-content-slot').innerHTML = reportHtml;
  }

  ${reportTemplate_1.REPORT_SCRIPT}

  function explainFinding(e, index) {
    e.stopPropagation();
    const panel = document.getElementById('explain-' + index);
    if (!panel) { return; }
    const show = panel.hidden;
    panel.hidden = !show;
    e.currentTarget.classList.toggle('active', show);
    if (show) {
      toggleFinding(index, true);
      post({ command: 'explainFinding', index });
    }
  }

  function proposeAiFix(e, index) {
    e.stopPropagation();
    post({ command: 'aiFix', index });
  }

  // Drag & drop onto the source chooser.
  const dropZone = document.getElementById('drop-zone');
  ['dragenter', 'dragover'].forEach(name => dropZone.addEventListener(name, e => { e.preventDefault(); e.stopPropagation(); dropZone.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach(name => dropZone.addEventListener(name, e => { e.preventDefault(); e.stopPropagation(); dropZone.classList.remove('dragover'); }));
  dropZone.addEventListener('drop', e => {
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) { return; }
    // Electron exposes the path; in a sandboxed webview fall back to the native picker.
    if (file.path && /\\.(apk|ipa|zip)$/i.test(file.path)) { post({ command: 'scanPath', ipaPath: file.path, mode: currentMode }); }
    else { triggerBrowse(); }
  });

  window.addEventListener('message', event => {
    const msg = event.data;
    if (!msg) { return; }
    switch (msg.type) {
      case 'startScan': showScanningView(msg.ipaName, msg.mode); break;
      case 'progress': updateProgress(msg.stage, msg.percent); break;
      case 'reportReady': showReportView(msg.reportHtml, msg.report); break;
      case 'showUpload': showUploadView(); break;
    }
  });

  function escapeHtml(text) {
    if (!text) { return ''; }
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
</script>
</body>
</html>`;
}
const TOPIC_BLURB = {
    AUTH_SESSION: 'Client-side credential checks, weak biometrics, tokens and session flags stored insecurely.',
    NETWORK: 'Cleartext HTTP, disabled TLS validation, user-trusted CAs, ATS exceptions and pinning gaps.',
    SENSITIVE_DATA: 'Hard-coded secrets, plain-text preferences, unencrypted databases and logged personal data.',
    ACCESS_CONTROL: 'Exported components and content providers without a permission, world-readable files, IDOR-style API paths.',
    WEBVIEW: 'JavaScript bridges, file and content access, URLs taken from intents, mixed content and remote debugging.'
};
function escapeHtml(text) {
    if (!text) {
        return '';
    }
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
//# sourceMappingURL=dashboardTemplate.js.map