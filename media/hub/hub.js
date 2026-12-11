// Learning Hub UI: login, HUD, challenge dossier, dashboard panels. All assessment and scoring
// happens in the extension host (src/hub/protocol.ts); this file only renders and posts requests.
import { createGame, SECTORS, TOPICS } from './game.js';

const host = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : window.__ISENTINEL_MOCK__;
// Website build: code fixes are edited in the page, scans take an uploaded file, exports download.
const WEB = !!window.__ISENTINEL_WEB__;
const send = msg => host?.postMessage(msg);
const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = n => Number(n || 0).toLocaleString('en-US');
const date = iso => iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';

const ui = {
  session: null, state: null, panel: null, challengeId: null, near: null, busy: '',
  register: false, results: {}, hints: {}, returnFocus: null, files: {}, edTab: {}, lastReport: null, online: 0, leaderboard: null,
  mode: loadMode()
};

// '3d' = the Bastion game, 'classic' = a plain problem-list layout (CodeChum style) with no WebGL.
function loadMode() {
  let m = host?.getState?.()?.mode;
  try { m = m || localStorage.getItem('isentinel.hubMode'); } catch { /* storage blocked: default */ }
  return m === 'classic' ? 'classic' : '3d';
}
const classic = () => ui.mode === 'classic';

const ICONS = {
  dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  scan: 'M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M7 12h10',
  evaluation: 'M9 4h6v3H9zM6 6h3M15 6h3v15H6V6M9 12l2 2 4-4M9 17h6',
  reports: 'M6 3h9l4 4v14H6zM14 3v5h5M12 11v7M9 15l3 3 3-3',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01',
  logout: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
  close: 'M6 6l12 12M18 6L6 18',
  folder: 'M3 6h6l2 2h10v11H3z',
  package: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  flask: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9',
  shield: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z',
  code: 'M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12',
  leaderboard: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3',
  cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  file: 'M6 3h9l4 4v14H6zM14 3v5h5',
  table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
  braces: 'M9 4c-2 0-3 1-3 3v2c0 1.5-1 2.5-2 3 1 .5 2 1.5 2 3v2c0 2 1 3 3 3M15 4c2 0 3 1 3 3v2c0 1.5 1 2.5 2 3-1 .5-2 1.5-2 3v2c0 2-1 3-3 3',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  check: 'M5 12.5l4.5 4.5L19 7'
};
const icon = (name, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

// Achievement emblems: one drawn glyph per badge (24x24, stroked).
const BADGE_GLYPHS = {
  'first-scan': 'M12 3a9 9 0 1 0 9 9M12 7.5a4.5 4.5 0 1 0 4.5 4.5M12 12l6.5-6.5',
  'first-challenge': 'M6 21V4M6 4h11l-2.5 4L17 12H6',
  'first-try': 'M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5M8.5 12a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0',
  mastery: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4',
  'all-challenges': 'M4 18h16M4.5 18L3 8l5 4 4-7 4 7 5-4-1.5 10',
  'first-fix-verified': 'M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4M9 12l2 2 4-4',
  'ai-reviewer': 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  'pretest-done': 'M4 20h16M7 17V11M12 17V7M17 17v-3',
  'posttest-done': 'M4 18l5.5-5.5 4 4L20 9M14.5 9H20v5.5',
  'points-500': 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.5 2.9 1-6.1-4.4-4.3 6.1-.9z'
};
function badgeEmblem(a, earned = true, size = 'md') {
  const topic = a.id.startsWith('mastery-') ? a.id.slice(8) : null;
  const glyph = BADGE_GLYPHS[topic ? 'mastery' : a.id] || BADGE_GLYPHS['points-500'];
  const tc = topic && SECTORS[topic] ? SECTORS[topic].color : 'var(--signal)';
  return `<span class="emblem-badge ${size}${earned ? '' : ' locked'}" style="--bc:${tc}" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${glyph}"/></svg></span>`;
}

// Hexagonal progress seal: the hub's recurring "sealed / not yet sealed" mark.
const HEX = '50,3 91,26.5 91,73.5 50,97 9,73.5 9,26.5';
function hexRing(p, content = '', cls = '') {
  const v = Math.max(0, Math.min(1, p || 0)) * 100;
  return `<span class="hexring ${cls}" aria-hidden="true"><svg viewBox="0 0 100 100"><polygon class="hr-track" points="${HEX}"/><polygon class="hr-fill" points="${HEX}" pathLength="100" stroke-dasharray="${v.toFixed(1)} 100"/></svg>${content ? `<span class="hr-in">${content}</span>` : ''}</span>`;
}

// Tiny highlighter for the Kotlin / Java / Swift / XML snippets in challenges. Tokenises the raw
// text and escapes each token, so nothing from the snippet is ever interpreted as markup.
const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(<\/?[\w:.-]+|\/?>)|([\w:.-]+(?==))|(@\w+)|\b(val|var|fun|func|class|object|interface|if|else|return|import|package|private|public|internal|protected|override|true|false|null|nil|new|this|self|when|try|catch|let|static|final|void|for|while|in|is|as|throw|suspend|const|data|enum|struct|guard)\b|\b(\d+(?:\.\d+)?)\b/g;
const TOKEN_CLASS = ['', 'tk-c', 'tk-s', 'tk-t', 'tk-a', 'tk-n', 'tk-k', 'tk-d'];
function highlight(src) {
  const text = String(src ?? '').replace(/\t/g, '  ');
  const lines = [''];
  const push = (chunk, cls) => chunk.split('\n').forEach((part, i) => {
    if (i) { lines.push(''); }
    if (part) { lines[lines.length - 1] += cls ? `<span class="${cls}">${esc(part)}</span>` : esc(part); }
  });
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    push(text.slice(last, m.index), '');
    push(m[0], TOKEN_CLASS[m.slice(1).findIndex(x => x !== undefined) + 1]);
    last = m.index + m[0].length;
  }
  push(text.slice(last), '');
  if (lines.length > 1 && !lines[lines.length - 1]) { lines.pop(); }
  return lines.map(l => `<span class="ln">${l || ' '}</span>`).join('');
}
const codeBlock = (src, label = '') => `<figure class="code-fig">${label ? `<figcaption class="file">${esc(label)}</figcaption>` : ''}<pre class="code"><code>${highlight(src)}</code></pre></figure>`;

// ---------- 3D world ----------
let game = null;
// Created on first use, so Classic mode never starts WebGL (weak laptops, no GPU).
function ensureGame() {
  if (game || document.body.classList.contains('no-webgl')) { return game; }
  try {
    game = createGame({
      canvas: $('#scene'), labels: $('#labels'), reducedMotion,
      onNear: id => { ui.near = id; renderPrompt(); },
      onEngage: id => openChallenge(id),
      onFall: () => toast('Signal lost over the abyss. Respawned at the Core.', 'info')
    });
    if (ui.state) { game.setState(ui.state); }
  } catch (err) {
    console.error(err);
    document.body.classList.add('no-webgl');
  }
  return game;
}

function setMode(mode) {
  ui.mode = mode === 'classic' ? 'classic' : '3d';
  try { host?.setState?.({ ...(host.getState?.() || {}), mode: ui.mode }); } catch { /* mock host */ }
  try { localStorage.setItem('isentinel.hubMode', ui.mode); } catch { /* storage blocked */ }
  ui.panel = null; ui.challengeId = null; ui.near = null;
  renderApp();
}

// ---------- messages ----------
window.addEventListener('message', e => {
  const m = e.data;
  if (!m || typeof m.type !== 'string') { return; }
  // Multiplayer polls arrive every second; they must not clear a running submission's status.
  if (!['busy', 'players', 'leaderboard'].includes(m.type)) { setBusy(''); }
  switch (m.type) {
    case 'session':
      ui.session = m;
      if (!m.loggedIn) { shown.points = shown.pct = null; ui.state = null; ui.panel = null; ui.challengeId = null; ui.register = ui.register || !m.hasAccounts; }
      renderApp();
      break;
    case 'state':
      ui.state = m.state;
      game?.setState(m.state);
      if (ui.session?.loggedIn) { renderHud(); renderProblems(); renderPanel(); renderChallenge(); renderPrompt(); }
      break;
    case 'challengeOpened':
      if (WEB && m.files) {
        const draft = m.reset ? null : loadDraft(m.id);
        ui.files[m.id] = draft || m.files.map(f => ({ ...f }));
        if (m.reset) { saveDraft(m.id); toast('The challenge files were reset to their starting state.', 'info'); }
        if (!ui.edTab[m.id]) { ui.edTab[m.id] = m.file || m.files[0]?.path; }
        if (ui.challengeId === m.id) { renderChallenge(); }
        break;
      }
      toast(m.file ? `Opened ${m.file} in the editor. Fix it, save, then submit.` : 'Challenge files opened in the editor.', 'info');
      break;
    case 'players':
      game?.setPeers(classic() ? [] : m.players);
      if (ui.online !== m.online) { ui.online = m.online; renderOnline(); }
      break;
    case 'leaderboard':
      ui.leaderboard = m.rows;
      if (ui.panel === 'leaderboard') { renderPanel(); }
      break;
    case 'download': {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([m.content], { type: m.mime }));
      a.download = m.filename;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      toast(`Saved ${m.filename}.`, 'info');
      break;
    }
    case 'report':
      if (ui.lastReport) { URL.revokeObjectURL(ui.lastReport.url); }
      ui.lastReport = { url: URL.createObjectURL(new Blob([m.html], { type: 'text/html' })), app: m.app, coreFindings: m.coreFindings };
      toast(`${m.coreFindings} core finding${m.coreFindings === 1 ? '' : 's'} in ${m.app}. Open the report from Project Scan.`, 'info', 'Scan complete');
      ui.panel = 'scan'; ui.challengeId = null;
      renderChallenge(); renderHud(); renderPanel(); renderProblems(); renderPrompt();
      break;
    case 'challengeResult': onResult(m); break;
    case 'award': celebrateAward(m.award, null, m.reason); break;
    case 'busy': setBusy(m.message); break;
    case 'error':
      if (!ui.session?.loggedIn) { ui.session = { ...(ui.session || { loggedIn: false, hasAccounts: true }), error: m.message }; renderApp(); }
      toast(m.message, 'error');
      break;
  }
});

function renderApp() {
  const s = ui.session;
  const app = $('#app');
  document.body.classList.toggle('classic', classic());
  if (classic()) { game?.setMode('off'); } else { ensureGame(); }
  if (!s) { app.innerHTML = '<div class="boot">Starting the Bastion…</div>'; return; }
  document.body.dataset.screen = s.loggedIn ? 'game' : 'login';
  if (!s.loggedIn) {
    if (!classic()) { game?.setMode('attract'); }
    app.innerHTML = loginHtml(s);
    app.querySelector('input')?.focus();
    return;
  }
  app.innerHTML = `
    <header class="hud" id="hud"></header>
    <div class="prompt-wrap" id="prompt"></div>
    <div class="status" id="status" role="status" aria-live="polite"></div>
    <aside class="panel" id="panel" hidden></aside>
    <div class="overlay" id="overlay" hidden></div>
    <div class="nowebgl">The 3D view needs WebGL. Switch to the <button class="link" data-act="mode:classic">Classic view</button>, or open every challenge from the <button class="link" data-act="panel:dashboard">Dashboard</button>.</div>`;
  if (classic()) {
    app.innerHTML = `
    <header class="hud" id="hud"></header>
    <div class="classic-shell">
      <nav class="problems" id="problems" aria-label="Challenges"></nav>
      <div class="workspace"><div class="overlay" id="overlay" hidden></div><aside class="panel" id="panel" hidden></aside></div>
    </div>
    <div class="status" id="status" role="status" aria-live="polite"></div>`;
    renderHud(); renderProblems(); renderPanel(); renderChallenge(); setBusy(ui.busy);
    return;
  }
  game?.setMode('play');
  renderHud(); renderPanel(); renderChallenge(); renderPrompt(); setBusy(ui.busy);
  $('#scene').focus({ preventScroll: true });
}

function loginHtml(s) {
  const reg = ui.register;
  return `
  <section class="login" aria-labelledby="login-title">
    <div class="login-brand">
      <p class="kicker"><span class="kicker-mark" aria-hidden="true"></span>Secure mobile development · training ground</p>
      <h1 id="login-title" class="wordmark">i<span>Sentinel</span></h1>
      <p class="lede">Five sectors of the Bastion are under breach. Walk in, read the brief, patch real code, and the scanner decides when a breach is sealed.</p>
      <ul class="legend" aria-label="The five sectors">${TOPICS.map((t, i) => `<li style="--tc:${SECTORS[t].color};--i:${i}">${hexRing(0, '', 'xs')}<b>${esc(SECTORS[t].name)}</b><span>${esc(SECTORS[t].short)}</span></li>`).join('')}</ul>
    </div>
    <form class="login-card cut" data-form="${reg ? 'register' : 'login'}" novalidate>
      <p class="kicker">${reg ? 'New participant' : 'Returning participant'}</p>
      <h2>${reg ? 'Create a participant profile' : 'Sign in to the Bastion'}</h2>
      <p class="muted">${reg ? 'Use the participant code your instructor gave you. No real names are needed.' : 'Use your participant code and password.'}</p>
      <label for="f-user">Participant code</label>
      <input id="f-user" name="username" autocomplete="username" required spellcheck="false" placeholder="e.g. P-0042">
      <label for="f-pass">Password</label>
      <input id="f-pass" name="password" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required>
      ${s.error ? `<p class="form-error" role="alert">${esc(s.error)}</p>` : ''}
      <button class="btn primary wide" type="submit">${reg ? 'Create profile and enter' : 'Enter the Bastion'}${icon('arrow')}</button>
      <button class="link" type="button" data-act="toggleRegister">${reg ? 'I already have a profile, sign in' : 'New participant? Create a profile'}</button>
      ${modeSwitch()}
      ${WEB ? demoHtml() : ''}
      <p class="fineprint">${icon('lock')}${WEB ? 'Your progress is saved to your iSentinel account.' : 'Your progress is stored locally in VS Code on this machine.'}</p>
    </form>
  </section>`;
}

// Website: one-click demo learners (rebuilt on every entry, so each demo starts the same).
const DEMOS = [
  ['demo-new', 'New student', 'Nothing done yet', 0],
  ['demo-mid', 'Mid-course', 'Pre-test, 5 sealed, a few misses', 0.33],
  ['demo-pro', 'Advanced', '14 sealed, post-test, questionnaire', 0.93]
];
const demoHtml = () => `<div class="demo-accts" role="group" aria-labelledby="demo-title">
  <p class="kicker" id="demo-title">Or try a demo account</p>
  ${DEMOS.map(([id, name, text, p]) => `<button type="button" class="demo-acct" data-act="demo:${id}">${hexRing(p, '', 'xs')}<span><b>${name}</b><small>${text}</small></span>${icon('arrow')}</button>`).join('')}
</div>`;

const modeSwitch = () => `<div class="mode-switch" role="group" aria-label="View">
  <button type="button" class="${classic() ? '' : 'on'}" data-act="mode:3d" aria-pressed="${!classic()}">${icon('cube')}3D world</button>
  <button type="button" class="${classic() ? 'on' : ''}" data-act="mode:classic" aria-pressed="${classic()}">${icon('list')}Classic</button></div>`;

// ---------- HUD ----------
function levelProgress(sum) {
  const l = sum.level;
  const next = ui.state?.levels?.find(x => x.level === l.level + 1);
  if (l.nextAt === undefined || l.nextAt === null) { return { pct: 100, text: 'Max level', next: null }; }
  const pct = Math.max(0, Math.min(100, (sum.points - l.minPoints) / (l.nextAt - l.minPoints) * 100));
  return { pct, text: `${fmt(l.nextAt - sum.points)} XP to ${next ? next.name : `level ${l.level + 1}`}`, next };
}

// Points tick up and the XP bar fills from where they last were, so every award is visible.
const shown = { points: null, pct: null };
function tickHud(points, pct) {
  const num = $('#hud-points'), bar = $('#hud-xp');
  const from = shown.points ?? points, fromPct = shown.pct ?? pct;
  shown.points = points; shown.pct = pct;
  if (bar) {
    bar.style.width = `${fromPct}%`;
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = `${pct}%`; }));
  }
  if (!num || from === points || reducedMotion) { if (num) { num.textContent = fmt(points); } return; }
  const t0 = performance.now(), dur = 900;
  num.closest('.hud-id')?.classList.add('gaining');
  const step = now => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    num.textContent = fmt(Math.round(from + (points - from) * e));
    if (k < 1) { requestAnimationFrame(step); } else { setTimeout(() => num.closest('.hud-id')?.classList.remove('gaining'), 400); }
  };
  requestAnimationFrame(step);
}

function renderHud() {
  const el = $('#hud');
  if (!el) { return; }
  const st = ui.state;
  if (!st) { el.innerHTML = '<div class="hud-id cut"><span class="muted">Loading your progress…</span></div>'; return; }
  const sum = st.summary;
  const lp = levelProgress(sum);
  const earned = sum.achievements.filter(a => a.earnedAt).length;
  const nav = [['dashboard', 'Dashboard'], ...(WEB ? [['leaderboard', 'Leaderboard']] : []), ['scan', 'Project Scan'], ['evaluation', 'Evaluation'], ['reports', 'Reports'], ['help', 'Help']];
  el.innerHTML = `
    <div class="hud-id cut">
      <div class="emblem" aria-hidden="true"><span>${sum.level.level}</span></div>
      <div class="hud-who">
        <p class="kicker">LV ${sum.level.level} · ${esc(ui.session.username)}</p>
        <p class="hud-level">${esc(sum.level.name)} <span class="hud-pts"><b id="hud-points">${fmt(shown.points ?? sum.points)}</b> XP</span></p>
        <div class="xp" role="progressbar" aria-label="Experience toward the next level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(lp.pct)}" aria-valuetext="${esc(lp.text)}"><i id="hud-xp"></i></div>
        <p class="hud-num"><span>${esc(lp.text)}</span><span>${earned}/${sum.achievements.length} badges</span></p>
        ${WEB ? '<p class="hud-online" id="hud-online"></p>' : ''}
      </div>
    </div>
    <ul class="pips" aria-label="Sector progress">
      ${sum.topics.map(t => {
        const sec = SECTORS[t.topic];
        const tip = `${sec.name} · ${st.topicLabels[t.topic] || sec.short}: ${t.completed} of ${t.total} sealed`;
        return `<li tabindex="0" style="--tc:${sec.color}" aria-label="${esc(tip)}" data-tip="${esc(tip)}"${t.total && t.completed === t.total ? ' class="full"' : ''}>${hexRing(t.total ? t.completed / t.total : 0, `${t.completed}`, 'sm')}</li>`;
      }).join('')}
    </ul>
    <nav class="hud-nav" aria-label="Hub">
      ${nav.map(([k, label]) => `<button class="hud-btn${ui.panel === k ? ' on' : ''}" data-act="panel:${k}" aria-label="${label}" aria-pressed="${ui.panel === k}" title="${label}">${icon(k)}<span>${label}</span></button>`).join('')}
      <span class="nav-sep" aria-hidden="true"></span>
      ${classic()
        ? `<button class="hud-btn" data-act="mode:3d" aria-label="Switch to the 3D world" title="Switch to the 3D world">${icon('cube')}<span>3D world</span></button>`
        : `<button class="hud-btn" data-act="mode:classic" aria-label="Switch to the classic view" title="Switch to the classic list view">${icon('list')}<span>Classic</span></button>`}
      <button class="hud-btn" data-act="logout" aria-label="Log out" title="Log out">${icon('logout')}<span>Log out</span></button>
    </nav>`;
  tickHud(sum.points, lp.pct);
  renderOnline();
}

function renderOnline() {
  const el = $('#hud-online');
  if (!el) { return; }
  const others = Math.max(0, ui.online - 1);
  el.innerHTML = ui.online ? `<i aria-hidden="true"></i>${others ? `${others} other student${others === 1 ? '' : 's'} online` : 'Only you online'}` : '';
}

// ---------- multiplayer heartbeat (website) ----------
// Every second in the 3D world (pose drawn by others), every 5 s in Classic (counted online only).
let beatAt = 0;
setInterval(() => {
  if (!WEB || !ui.session?.loggedIn || document.hidden) { return; }
  const now = Date.now();
  if (now - beatAt < (classic() ? 5000 : 1000)) { return; }
  beatAt = now;
  send({ command: 'presence', pose: classic() ? undefined : game?.getPose() || undefined });
  if (ui.panel === 'leaderboard' && now - (ui.boardAt || 0) > 10000) { ui.boardAt = now; send({ command: 'leaderboard' }); }
}, 250);

function renderPrompt() {
  const el = $('#prompt');
  if (!el) { return; }
  const ch = ui.near && ui.state?.challenges.find(c => c.id === ui.near);
  if (!ch || ui.challengeId || ui.panel) {
    el.innerHTML = ui.state && !ui.panel && !ui.challengeId ? '<p class="controls-hint"><kbd>W A S D</kbd> move <kbd>Shift</kbd> sprint <kbd>Space</kbd> jump <span class="sep"></span> drag to look <span class="sep"></span> walk up to a red crystal</p>' : '';
    return;
  }
  const status = ch.completed ? 'Sealed' : ch.locked ? 'Locked' : 'Breach';
  el.innerHTML = `<button class="prompt cut" data-act="engage:${esc(ch.id)}" style="--tc:${SECTORS[ch.topic].color}">
    <kbd>E</kbd><span class="prompt-txt"><small>${esc(SECTORS[ch.topic].name)} · ${esc(ch.id)}</small><b>${esc(ch.title)}</b></span><span class="tag ${status.toLowerCase()}">${status}</span></button>`;
}

function setBusy(message) {
  ui.busy = message || '';
  const el = $('#status');
  if (el) { el.innerHTML = ui.busy ? `<span class="spinner" aria-hidden="true"></span>${esc(ui.busy)}` : ''; }
  const form = document.querySelector('.login-card button[type=submit]');
  if (form) { form.disabled = !!ui.busy; }
}

// ---------- challenge dossier ----------
const challenge = id => ui.state?.challenges.find(c => c.id === id);

function openChallenge(id) {
  if (!challenge(id)) { return; }
  ui.returnFocus = document.activeElement;
  ui.challengeId = id;
  const ch = challenge(id);
  if (WEB && ch.kind === 'fix' && !ch.locked && !ui.files[id]) { send({ command: 'openChallenge', id }); }
  ui.panel = null;
  renderPanel(); renderHud(); renderProblems();
  renderChallenge(true);
}

function closeOverlay() {
  ui.challengeId = null;
  if (classic()) { renderChallenge(); renderProblems(); renderPanel(); renderHud(); $('#problems button')?.focus(); return; }
  renderChallenge();
  renderPrompt();
  (ui.returnFocus && document.contains(ui.returnFocus) ? ui.returnFocus : $('#scene'))?.focus({ preventScroll: true });
}

function difficultyPips(d) {
  const names = ['', 'Introductory', 'Intermediate', 'Advanced'];
  return `<span class="diff" role="img" aria-label="Difficulty ${d} of 3: ${names[d] || ''}" title="${names[d] || ''}">${[1, 2, 3].map(i => `<i class="${i <= d ? 'on' : ''}"></i>`).join('')}<em>${names[d] || ''}</em></span>`;
}

function renderChallenge(focus = false) {
  const el = $('#overlay');
  if (!el) { return; }
  const ch = ui.challengeId && challenge(ui.challengeId);
  game?.setInputEnabled(!ch && !ui.panel);
  if (!ch) { el.hidden = true; el.innerHTML = ''; return; }
  const sector = SECTORS[ch.topic];
  const res = ui.results[ch.id];
  const label = ui.state.topicLabels[ch.topic] || sector.short;
  const status = ch.completed ? 'sealed' : ch.locked ? 'locked' : 'breach';
  const body = [];

  body.push(`<div class="brief">
    <div class="objective"><p class="kicker">Objective</p><p class="obj-text">${esc(ch.objective)}</p></div>
    <p class="kicker">Scenario</p><p>${esc(ch.brief)}</p><p class="ref">${icon('shield')}Reference · ${esc(ch.reference)}</p></div>`);

  if (ch.locked && !ch.completed) {
    body.push(`<div class="note locked-note">${icon('lock')}<div><b>Sealed off.</b> Pass the introductory challenge in ${esc(sector.name)} to unlock this node.</div></div>`);
  } else if (ch.kind === 'quiz' && !ch.completed) {
    body.push(`<form class="quiz" data-form="quiz">${(ch.questions || []).map((q, i) => `
      <fieldset class="q"><legend><span class="qn">${String(i + 1).padStart(2, '0')}</span><span>${esc(q.prompt)}</span></legend>
        ${q.code ? codeBlock(q.code) : ''}
        <div class="opts">${q.options.map((o, j) => `<label class="opt"><input type="radio" name="q${i}" value="${j}" required><span class="opt-key" aria-hidden="true">${'ABCDEFGH'[j]}</span><span class="opt-txt">${esc(o)}</span></label>`).join('')}</div>
      </fieldset>`).join('')}
      <div class="form-foot"><p class="form-error" id="quiz-error" role="alert" hidden></p>
      <button class="btn primary" type="submit">Submit answers${icon('arrow')}</button></div></form>`);
  } else if (ch.kind === 'fix' && !ch.completed && WEB) {
    body.push(editorHtml(ch));
  } else if (ch.kind === 'fix' && !ch.completed) {
    body.push(`<div class="fix">
      <p class="kicker">Procedure</p>
      <ol class="steps">
        <li><b>Open the vulnerable code</b>${ch.entryFile ? `<code class="path">${esc(ch.entryFile)}</code>` : '<span>The challenge files open in the editor.</span>'}</li>
        <li><b>Patch it</b><span>Remove the weakness while keeping the app working, then save the file.</span></li>
        <li><b>Submit for assessment</b><span>The real iSentinel scanner runs on the challenge folder, then the expected-condition checks run on your files.</span></li></ol>
      <div class="row">
        <button class="btn primary" data-act="openCode">${icon('code')}Open code in editor</button>
        <button class="btn" data-act="submitFix">${icon('check')}Submit fix for assessment</button>
        <button class="btn ghost" data-act="reset">Reset files</button>
      </div></div>`);
  }

  if (res) { body.push(feedbackHtml(ch, res)); }

  if (!ch.completed && !ch.locked && ch.hints.length) {
    const shownHints = ui.hints[ch.id] || 0;
    body.push(`<div class="hints"><p class="kicker">Hints · ${shownHints}/${ch.hints.length} revealed</p>
      ${ch.hints.slice(0, shownHints).map((h, i) => `<p class="hint"><span>${i + 1}</span>${esc(h)}</p>`).join('')}
      ${shownHints < ch.hints.length ? `<button class="btn ghost small" data-act="hint">Reveal hint ${shownHints + 1} of ${ch.hints.length}</button>` : ''}</div>`);
  }

  if (ch.completed) {
    body.push(`<div class="debrief"><p class="kicker">${icon('check')}Debrief</p><p>${esc(ch.debrief || 'Breach sealed.')}</p>
      ${(ch.solution || []).length ? '<p class="kicker">Reference solution</p>' : ''}
      ${(ch.solution || []).map(f => codeBlock(f.content, f.path)).join('')}</div>`);
  }

  // Website code fixes: brief and feedback on the left, the editor on the right (wide screens).
  const split = WEB && ch.kind === 'fix' && !ch.completed && !ch.locked;
  const statusText = status === 'sealed' ? 'Sealed' : status === 'locked' ? 'Locked' : 'Breach active';
  setHtmlKeep(el, `
    <div class="dossier cut${split ? ' wide' : ''}" ${classic() ? 'role="region"' : 'role="dialog" aria-modal="true"'} aria-labelledby="dossier-title" style="--tc:${sector.color}">
      <header class="dossier-head">
        <div class="band"><span class="band-sector">${esc(sector.name)}</span><span class="band-topic">${esc(label)}</span><span class="band-id">${esc(ch.id)} · ${ch.kind === 'fix' ? 'Code fix' : 'Spot the flaw'}</span></div>
        <div class="head-main">
          <h2 id="dossier-title" tabindex="-1">${esc(ch.title)}</h2>
          <div class="chips">${difficultyPips(ch.difficulty)}<span class="chip pts">${ch.points} pts</span>
            <span class="tag ${status}">${statusText}</span>
            ${ch.attempts ? `<span class="chip">${ch.attempts} attempt${ch.attempts === 1 ? '' : 's'}</span>` : ''}</div>
        </div>
        <button class="icon-btn" data-act="close" aria-label="Close challenge">${icon('close')}</button>
      </header>
      <div class="dossier-body${split ? ' split' : ''}">${body.join('')}</div>
    </div>`);
  el.hidden = false;
  if (focus) { el.querySelector('#dossier-title')?.focus(); }
}

// ---------- in-page code editor (website) ----------
const draftKey = id => `isentinel.draft.${ui.session?.username || ''}.${id}`;
function loadDraft(id) {
  try { const v = JSON.parse(localStorage.getItem(draftKey(id)) || 'null'); return Array.isArray(v) ? v : null; } catch { return null; }
}
function saveDraft(id) {
  try { localStorage.setItem(draftKey(id), JSON.stringify(ui.files[id] || [])); } catch { /* storage blocked: draft lives in memory only */ }
}
const lineNumbers = src => Array.from({ length: src.split('\n').length }, (_, i) => i + 1).join('\n');

function editorHtml(ch) {
  const files = ui.files[ch.id];
  if (!files) { return '<div class="editor loading"><span class="spinner" aria-hidden="true"></span>Loading the challenge files…</div>'; }
  const active = files.find(f => f.path === ui.edTab[ch.id]) || files[0];
  const base = p => p.split('/').pop();
  return `<div class="editor">
    <div class="ed-tabs" role="tablist" aria-label="Challenge files">${files.map(f => `<button role="tab" class="ed-tab${f === active ? ' on' : ''}" aria-selected="${f === active}" data-act="edTab:${esc(f.path)}" title="${esc(f.path)}">${icon('file')}${esc(base(f.path))}</button>`).join('')}</div>
    <div class="ed-wrap">
      <pre class="ed-gutter" aria-hidden="true">${lineNumbers(active.content)}</pre>
      <div class="ed-area">
        <pre class="ed-hl" aria-hidden="true"><code>${highlight(active.content)} </code></pre>
        <textarea class="ed-text" name="ed:${esc(active.path)}" data-path="${esc(active.path)}" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="Edit ${esc(active.path)}">${esc(active.content)}</textarea>
      </div>
    </div>
    <div class="ed-foot"><span class="ed-path">${esc(active.path)}</span><span class="ed-keys"><kbd>Tab</kbd> indents · <kbd>Shift</kbd>+<kbd>Tab</kbd> leaves the editor · drafts save in this browser</span></div>
    <div class="row">
      <button class="btn primary" data-act="submitFix">${icon('check')}Submit fix for assessment</button>
      <button class="btn ghost" data-act="reset">Reset files</button>
    </div>
    <p class="muted small">The real iSentinel scanner runs on your files, then the expected-condition checks run.</p>
  </div>`;
}

function onEditorInput(t) {
  const id = ui.challengeId, files = ui.files[id];
  const f = files?.find(x => x.path === t.dataset.path);
  if (!f) { return; }
  f.content = t.value;
  const wrap = t.closest('.ed-wrap');
  wrap.querySelector('.ed-hl code').innerHTML = `${highlight(t.value)} `;
  wrap.querySelector('.ed-gutter').textContent = lineNumbers(t.value);
  syncEditorScroll(t);
  clearTimeout(onEditorInput.timer);
  onEditorInput.timer = setTimeout(() => saveDraft(id), 400);
}
function syncEditorScroll(t) {
  const wrap = t.closest('.ed-wrap');
  wrap.querySelector('.ed-hl').scrollTop = t.scrollTop;
  wrap.querySelector('.ed-hl').scrollLeft = t.scrollLeft;
  wrap.querySelector('.ed-gutter').scrollTop = t.scrollTop;
}
document.addEventListener('input', e => { if (e.target.matches?.('.ed-text')) { onEditorInput(e.target); } });
document.addEventListener('scroll', e => { if (e.target.matches?.('.ed-text')) { syncEditorScroll(e.target); } }, true);
document.addEventListener('keydown', e => {
  const t = e.target;
  if (e.key !== 'Tab' || e.shiftKey || !t.matches?.('.ed-text')) { return; }
  e.preventDefault();
  t.setRangeText('    ', t.selectionStart, t.selectionEnd, 'end');
  onEditorInput(t);
});

function feedbackHtml(ch, { result, award, fresh }) {
  const checks = `<ul class="checks">${result.checks.map(c => `<li class="${c.ok ? 'ok' : 'bad'}"><span class="ck" role="img" aria-label="${c.ok ? 'Passed' : 'Failing'}">${c.ok ? icon('check') : icon('close')}</span><span>${esc(c.message)}</span></li>`).join('')}</ul>`;
  if (result.passed) {
    const pts = award?.pointsEarned || 0;
    return `<div class="feedback pass${fresh ? ' fresh' : ''}" role="status">
      <div class="seal" aria-hidden="true">${hexRing(1, icon('check'), 'seal-hex')}<span class="seal-word">Sealed</span></div>
      <div class="fb-main"><p class="fb-title">Breach sealed</p>
        ${pts ? `<p class="fb-pts"><b>+${pts}</b> points${award.levelUp ? ` · reached <strong>${esc(award.levelUp.name)}</strong>` : ''}</p>` : ''}
        ${checks}</div></div>`;
  }
  const failed = result.checks.filter(c => !c.ok);
  const next = ch.kind === 'quiz'
    ? 'Re-read the questions marked above, check the code snippets line by line, and submit again.'
    : result.remaining.length
      ? `The scanner still reports ${result.remaining.length} finding${result.remaining.length === 1 ? '' : 's'}. Open the file at the line shown, fix that pattern, save, and submit again.`
      : 'The scanner is satisfied, but an expected condition is not met yet. Address the highlighted check, save, and submit again.';
  const passedN = result.checks.length - failed.length;
  return `<div class="feedback fail" role="alert">
    <div class="fb-head"><p class="fb-title">Not sealed yet</p><span class="fb-meter" role="img" aria-label="${passedN} of ${result.checks.length} checks passing">${result.checks.map(c => `<i class="${c.ok ? 'ok' : ''}"></i>`).join('')}<b>${passedN}/${result.checks.length} passing</b></span></div>
    ${checks}
    ${result.remaining.length ? `<p class="kicker">Still reported by the scanner</p><ul class="remaining">${result.remaining.map(r => `<li><code>${esc(r.ruleId)}</code><span>${esc(r.title)}</span>${r.file ? `<span class="loc">${esc(r.file)}${r.line ? `:${r.line}` : ''}</span>` : ''}</li>`).join('')}</ul>` : ''}
    <p class="next"><b>Next step</b>${esc(next)}${ch.hints.length ? ' A hint is open below.' : ''}</p></div>`;
}

function onResult(m) {
  ui.results[m.id] = { result: m.result, award: m.award, fresh: true };
  // The seal stamp plays once, not on every later re-render of the dossier.
  setTimeout(() => { if (ui.results[m.id]) { ui.results[m.id].fresh = false; } }, 1600);
  if (ui.state) {
    ui.state = { ...ui.state, challenges: ui.state.challenges.map(c => c.id === m.id ? m.challenge : c) };
    game?.setState(ui.state);
    renderProblems();
  }
  if (m.result.passed) {
    game?.celebrate(m.id);
    celebrateAward(m.award, m.id);
  } else if (!(ui.hints[m.id] > 0) && m.challenge.hints.length) {
    ui.hints[m.id] = 1;
  }
  if (ui.challengeId === m.id) {
    renderChallenge();
    $('#overlay .feedback')?.scrollIntoView({ block: 'start' }); // instant: a smooth scroll would be undone by the state re-render that follows
  }
}

// ---------- feedback effects ----------
function celebrateAward(award, nodeId, reason) {
  if (!award) { return; }
  if (award.pointsEarned > 0) {
    const p = nodeId && !ui.challengeId ? game?.screenPoint(nodeId) : null;
    floatText(`+${award.pointsEarned}`, p);
    if (reason) { toast(reason, 'info', `+${award.pointsEarned} points`); }
  }
  award.newAchievements.forEach((a, i) => setTimeout(() => toast(a.description, 'badge', a.title, badgeEmblem(a, true, 'sm')), 500 + i * 700));
  if (award.levelUp) { setTimeout(() => levelBanner(award.levelUp), 300); }
}

function floatText(text, point) {
  const el = document.createElement('div');
  el.className = 'float-pts';
  el.innerHTML = `<b>${esc(text)}</b><span>points</span>${reducedMotion ? '' : '<i></i><i></i><i></i><i></i><i></i><i></i>'}`;
  el.style.left = `${point ? point.x : window.innerWidth / 2}px`;
  el.style.top = `${point ? point.y : window.innerHeight * 0.4}px`;
  $('#fx').append(el);
  setTimeout(() => el.remove(), 1900);
}

function levelBanner(level) {
  const el = document.createElement('div');
  el.className = 'level-banner';
  el.innerHTML = `<div class="lb-emblem">${hexRing(1, `<b>${level.level}</b>`, 'lb-hex')}</div>
    <div><p class="kicker">Level up · level ${level.level}</p><p class="lb-name">${esc(level.name)}</p><p class="lb-sub">The sky over the Bastion brightens.</p></div>`;
  $('#fx').append(el);
  toast(`You reached level ${level.level}: ${level.name}.`, 'badge', 'Level up', `<span class="emblem mini" aria-hidden="true"><span>${level.level}</span></span>`);
  setTimeout(() => el.remove(), 3400);
}

function toast(text, kind = 'info', title = '', art = '') {
  const el = document.createElement('div');
  el.className = `toast cut ${kind}${art ? ' has-art' : ''}`;
  el.innerHTML = `${art}<div>${title ? `<b>${esc(title)}</b>` : ''}<span>${esc(text)}</span></div>`;
  $('#toasts').append(el);
  setTimeout(() => el.classList.add('out'), kind === 'error' ? 7000 : 4200);
  setTimeout(() => el.remove(), kind === 'error' ? 7600 : 4800);
}

// ---------- classic problem list ----------
function renderProblems() {
  const el = $('#problems');
  if (!el) { return; }
  const st = ui.state;
  if (!st) { el.innerHTML = '<p class="muted pl-pad">Loading challenges…</p>'; return; }
  const s = st.summary;
  const scroll = el.scrollTop;
  el.innerHTML = `<div class="pl-head"><p class="kicker">Challenges</p><p class="pl-count"><b>${s.completedChallenges}</b> / ${s.totalChallenges} solved</p>
      <div class="pl-bar" role="progressbar" aria-label="Challenges solved" aria-valuemin="0" aria-valuemax="${s.totalChallenges}" aria-valuenow="${s.completedChallenges}"><i style="width:${s.totalChallenges ? s.completedChallenges / s.totalChallenges * 100 : 0}%"></i></div></div>
    ${TOPICS.map(t => {
      const list = st.challenges.filter(c => c.topic === t).sort((a, b) => a.difficulty - b.difficulty);
      const done = list.filter(c => c.completed).length;
      return `<section class="pl-topic" style="--tc:${SECTORS[t].color}"><h3><span>${esc(st.topicLabels[t] || SECTORS[t].short)}</span><em>${done}/${list.length}</em></h3>
        <ul>${list.map(c => {
          const state = c.completed ? 'sealed' : c.locked ? 'locked' : 'breach';
          const label = c.completed ? 'Solved' : c.locked ? 'Locked' : 'Not solved';
          const on = ui.challengeId === c.id;
          return `<li><button class="pl-item ${state}${on ? ' on' : ''}" data-act="engage:${esc(c.id)}"${on ? ' aria-current="true"' : ''}>
            <span class="pl-ico" role="img" aria-label="${label}">${c.completed ? icon('check') : c.locked ? icon('lock') : ''}</span>
            <span class="pl-txt"><b>${esc(c.title)}</b><small>${c.kind === 'fix' ? 'Code fix' : 'Quiz'} · ${['', 'Easy', 'Medium', 'Hard'][c.difficulty]} · ${c.points} pts${c.attempts && !c.completed ? ` · ${c.attempts} ${c.attempts === 1 ? 'try' : 'tries'}` : ''}</small></span></button></li>`;
        }).join('')}</ul></section>`;
    }).join('')}`;
  el.scrollTop = scroll;
}

// ---------- panels ----------
const PANELS = {
  dashboard: ['Student Dashboard', 'Progress across the five sectors'],
  leaderboard: ['Leaderboard', 'Every student in iSentinel, ranked by points'],
  scan: ['Project Scan', 'Assess a real mobile app'],
  evaluation: ['Evaluation', 'Pre-test, post-test and questionnaire'],
  reports: ['Reports', 'Export your learning record'],
  help: ['Controls & help', 'Moving around the Bastion']
};

function renderPanel() {
  const el = $('#panel');
  if (!el) { return; }
  game?.setInputEnabled(!ui.panel && !ui.challengeId);
  // Classic mode always shows something: the dashboard is its home page.
  if (classic() && !ui.panel && !ui.challengeId) { ui.panel = 'dashboard'; }
  if (!ui.panel || !ui.state) { el.hidden = true; el.innerHTML = ''; return; }
  const [title, sub] = PANELS[ui.panel];
  const html = { dashboard: dashboardHtml, leaderboard: leaderboardHtml, scan: scanHtml, evaluation: evaluationHtml, reports: reportsHtml, help: helpHtml }[ui.panel](ui.state);
  setHtmlKeep(el, `<div class="panel-inner" role="dialog" aria-modal="false" aria-labelledby="panel-title">
    <header class="panel-head"><div class="ph-icon" aria-hidden="true">${icon(ui.panel)}</div><div><h2 id="panel-title" tabindex="-1">${title}</h2><p class="ph-sub">${sub}</p></div>
      <button class="icon-btn" data-act="closePanel" aria-label="Close panel">${icon('close')}</button></header>
    <div class="panel-body">${html}</div></div>`);
  el.hidden = false;
}

const empty = (title, text, action = '') => `<div class="empty"><span class="empty-mark" aria-hidden="true">${hexRing(0)}</span><div><b>${title}</b><p>${text}</p>${action}</div></div>`;
const nextChallenge = (st, t) => st.challenges.filter(c => c.topic === t && !c.completed && !c.locked).sort((a, b) => a.difficulty - b.difficulty)[0];

function dashboardHtml(st) {
  const s = st.summary;
  const earned = s.achievements.filter(a => a.earnedAt);
  const lp = levelProgress(s);
  const stat = (v, l, cls = '') => `<div class="stat ${cls}"><b>${v}</b><span>${l}</span></div>`;

  const hero = `<section class="dash-hero">
    ${hexRing(s.totalChallenges ? s.completedChallenges / s.totalChallenges : 0, `<b>${s.completedChallenges}</b><span>of ${s.totalChallenges}</span>`, 'big')}
    <div class="dh-main"><p class="kicker">Challenges sealed</p>
      <p class="dh-level"><span class="emblem mini" aria-hidden="true"><span>${s.level.level}</span></span>${esc(s.level.name)}<span class="muted"> · ${esc(lp.text)}</span></p>
      <div class="stats">${stat(fmt(s.points), 'Points', 'accent')}${stat(s.attempts, 'Attempts')}${stat(s.failedAttempts, 'Failed')}${stat(`${earned.length}/${s.achievements.length}`, 'Badges')}</div>
    </div></section>`;

  const practice = s.practiceAreas.length
    ? `<div class="callouts">${s.practiceAreas.map(t => {
        const tp = s.topics.find(x => x.topic === t) || { completed: 0, total: 0, failedAttempts: 0 };
        const nx = nextChallenge(st, t);
        return `<div class="callout" style="--tc:${SECTORS[t].color}"><div><p class="kicker">${esc(SECTORS[t].name)}</p><b>${esc(st.topicLabels[t] || t)}</b>
          <p class="muted small">${tp.completed}/${tp.total} sealed${tp.failedAttempts ? ` · ${tp.failedAttempts} failed attempt${tp.failedAttempts === 1 ? '' : 's'}` : ''}</p></div>
          ${nx ? `<button class="btn small" data-act="engage:${esc(nx.id)}">Practise: ${esc(nx.title)}${icon('arrow')}</button>` : ''}</div>`;
      }).join('')}</div>`
    : empty('Nothing to practise right now', 'Every sector is sealed. Run a Project Scan on your own app to keep going.');

  const byTopic = TOPICS.map(t => {
    const tp = s.topics.find(x => x.topic === t) || { completed: 0, total: 0, points: 0, failedAttempts: 0 };
    const list = st.challenges.filter(c => c.topic === t).sort((a, b) => a.difficulty - b.difficulty);
    return `<section class="sector${tp.total && tp.completed === tp.total ? ' full' : ''}" style="--tc:${SECTORS[t].color}">
      <header>${hexRing(tp.total ? tp.completed / tp.total : 0, `${tp.completed}/${tp.total}`, 'md')}
        <div><p class="kicker">${esc(SECTORS[t].name)}</p><h4>${esc(st.topicLabels[t] || SECTORS[t].short)}</h4>
        <p class="sector-meta">${fmt(tp.points)} pts earned · ${tp.failedAttempts} failed attempt${tp.failedAttempts === 1 ? '' : 's'}</p></div></header>
      <ul class="missions">${list.map(c => `<li class="${c.completed ? 'sealed' : c.locked ? 'locked' : 'breach'}">
        <span class="dot" aria-hidden="true"></span><span class="m-title">${esc(c.title)} <span class="muted">${esc(c.id)} · ${c.kind === 'fix' ? 'code fix' : 'quiz'} · ${c.points} pts</span></span>
        <span class="sr-only">${c.completed ? 'Sealed' : c.locked ? 'Locked' : 'Open breach'}</span>
        <button class="btn small ${c.completed || c.locked ? 'ghost' : ''}" data-act="engage:${esc(c.id)}" aria-label="${c.completed ? 'Review' : c.locked ? 'View locked' : 'Engage'} ${esc(c.title)}">${c.completed ? 'Review' : c.locked ? `${icon('lock')}Locked` : 'Engage'}</button></li>`).join('')}</ul>
    </section>`;
  }).join('');

  const sorted = [...s.achievements].sort((a, b) => (b.earnedAt ? 1 : 0) - (a.earnedAt ? 1 : 0));
  const badges = `<ul class="badges">${sorted.map(a => `<li class="${a.earnedAt ? 'earned' : 'locked'}">
      ${badgeEmblem(a, !!a.earnedAt)}<div><b>${esc(a.title)}</b>
      ${a.earnedAt ? `<span>${esc(a.description)}</span><em>Earned ${date(a.earnedAt)}</em>` : `<span><span class="sr-only">Locked. </span>How to earn: ${esc(a.description)}</span>`}</div></li>`).join('')}</ul>`;

  const eventKind = type => type.startsWith('challenge') ? 'mission' : type.includes('test') || type.startsWith('questionnaire') ? 'eval' : 'scan';
  const events = s.recentEvents.length
    ? `<ol class="timeline">${s.recentEvents.slice(0, 8).map(e => `<li class="tl-${eventKind(e.type)}"><span class="tl-dot" aria-hidden="true"></span>
        <div><b>${esc(eventLabel(e))}</b><span class="muted">${date(e.at)}</span></div><span class="tl-pts">+${e.points}</span></li>`).join('')}</ol>`
    : empty('No activity yet', 'Walk up to a red crystal and engage it. Every pass, scan and verified fix shows up here.');

  const recent = s.scans.slice(-5).reverse();
  const maxF = Math.max(1, ...recent.flatMap(sc => TOPICS.map(t => sc.byTopic?.[t] || 0)));
  const scans = recent.length
    ? `<ul class="scans">${recent.map(sc => `<li>
        <div class="scan-meta"><b>${esc(sc.app)}</b><span class="muted">${esc(sc.inputKind)} · ${date(sc.at)}</span><span class="scan-total">${sc.coreFindings}<small> findings</small></span></div>
        <div class="minibars" role="img" aria-label="Findings by topic: ${TOPICS.map(t => `${SECTORS[t].short} ${sc.byTopic?.[t] || 0}`).join(', ')}">
          ${TOPICS.map(t => { const v = sc.byTopic?.[t] || 0; return `<span class="mb" style="--tc:${SECTORS[t].color}" title="${esc(SECTORS[t].short)}: ${v}"><i style="height:${v ? Math.max(8, v / maxF * 100) : 0}%"></i><b>${v}</b><em>${esc(SECTORS[t].short)}</em></span>`; }).join('')}
        </div></li>`).join('')}</ul>`
    : empty('No project scans yet', 'Scan your own app or the sample app to see findings by topic here.', '<button class="btn small" data-act="panel:scan">Open Project Scan</button>');

  return `${hero}
    <h3>Areas requiring further practice</h3>${practice}
    <h3>Sectors and missions</h3><div class="sectors">${byTopic}</div>
    <h3>Achievements <span class="h-count">${earned.length}/${s.achievements.length}</span></h3>${earned.length ? '' : '<p class="muted small">No badges yet. Your first one comes with your first passed challenge.</p>'}${badges}
    <h3>Recent activity</h3>${events}
    <h3>Recent project scans</h3>${scans}`;
}

function leaderboardHtml() {
  const rows = ui.leaderboard;
  if (!rows) { return '<p class="muted"><span class="spinner" aria-hidden="true"></span> Loading the leaderboard…</p>'; }
  if (!rows.length) { return empty('No students yet', 'Be the first: pass a challenge to get on the board.'); }
  const medal = i => i < 3 ? ` medal m${i + 1}` : '';
  return `<p class="lead">Points come from passed challenges, first-try bonuses, project scans and the study steps. Updates every few seconds.</p>
    <ol class="board">${rows.map((r, i) => `<li class="${r.you ? 'you' : ''}">
      <span class="rank${medal(i)}">${i + 1}</span>
      <span class="emblem mini" aria-hidden="true"><span>${r.level}</span></span>
      <span class="who"><b>${esc(r.name)}${r.you ? ' <em>you</em>' : ''}</b><small>${esc(r.levelName)} · ${r.sealed}/15 sealed · ${r.badges} badge${r.badges === 1 ? '' : 's'}</small></span>
      ${r.online ? '<span class="on-dot" title="Online now"><i aria-hidden="true"></i><span class="sr-only">online</span></span>' : '<span></span>'}
      <span class="pts"><b>${fmt(r.points)}</b> XP</span></li>`).join('')}</ol>`;
}

function eventLabel(e) {
  const names = {
    challenge_passed: 'Challenge passed', challenge_first_try: 'First-try bonus', project_scanned: 'Project scanned',
    finding_explained: 'Finding explained', finding_resolved: 'Finding resolved', ai_proposal_reviewed: 'AI proposal reviewed',
    pretest_completed: 'Pre-test completed', posttest_completed: 'Post-test completed', questionnaire_completed: 'Questionnaire submitted'
  };
  return `${names[e.type] || e.type}${e.detail ? `: ${e.detail}` : ''}`;
}

const choice = (act, ico, title, text) => `<button class="choice cut" data-act="${act}"><span class="choice-ico" aria-hidden="true">${icon(ico)}</span><span><b>${title}</b><span>${text}</span></span>${icon('arrow', 'ico go')}</button>`;

function scanHtml() {
  if (WEB) {
    const r = ui.lastReport;
    return `<p class="lead">Assess a real mobile app with the same scanner the challenges use. Findings are grouped by the five topics, explained, and earn points the first time each app is scanned on a day.</p>
    <div class="choices">
      ${choice('pickFile', 'package', 'Upload APK, IPA or ZIP', 'A built Android APK, an iOS IPA, or a ZIP of your project source folder (up to 3 MB).')}
      ${choice('scan:sample', 'flask', 'Sample app', 'A deliberately vulnerable demo app, handy for a first look.')}
    </div>
    <input type="file" id="scan-file" accept=".apk,.ipa,.zip" hidden>
    <div class="aside-card"><div><b>Security report</b><p class="muted small">${r ? `Last scan: ${esc(r.app)}, ${r.coreFindings} core finding${r.coreFindings === 1 ? '' : 's'}. Severity, evidence, explanations and remediation for every finding.` : 'Run a scan to get a full report with severity, evidence, explanations and remediation.'}</p></div>
    ${r ? `<a class="btn" href="${r.url}" target="_blank" rel="noopener">${icon('shield')}Open the security report</a>` : ''}</div>`;
  }
  return `<p class="lead">Assess a real mobile app with the same scanner the challenges use. Findings are grouped by the five topics, explained, and earn points the first time each app is scanned on a day.</p>
    <div class="choices">
      ${choice('scan:folder', 'folder', 'Source folder', 'An Android or iOS project folder on disk.')}
      ${choice('scan:file', 'package', 'APK, IPA or ZIP', 'A built Android APK, a ZIP of a source tree, or selected iOS materials (IPA, Info.plist).')}
      ${choice('scan:sample', 'flask', 'Sample app', 'A deliberately vulnerable demo app, handy for a first look.')}
    </div>
    <div class="aside-card"><div><b>Security dashboard</b><p class="muted small">Full findings with severity, evidence and remediation, rescans, and exportable security reports.</p></div>
    <button class="btn" data-act="secdash">${icon('shield')}Open the security dashboard</button></div>`;
}

function evaluationHtml(st) {
  const s = st.summary;
  const test = phase => {
    const done = phase === 'pre' ? s.pretest : s.posttest;
    const title = phase === 'pre' ? 'Pre-test' : 'Post-test';
    if (done) { return `<section class="eval done"><header><h3>${title}</h3><span class="tag sealed">Completed</span></header><p class="score"><b>${done.score}</b>/${done.total}<span class="muted"> · ${date(done.at)}</span></p></section>`; }
    if (phase === 'post' && !s.pretest) { return `<section class="eval locked"><header><h3>${title}</h3><span class="tag locked">Locked</span></header><p class="muted">Complete the pre-test first. Take the post-test after you have worked through the challenges.</p></section>`; }
    return `<section class="eval"><header><h3>${title}</h3><span class="chip">${st.knowledgeTest.questions.length} questions · once only</span></header>
      <p class="muted">Answer on your own. This test can be taken only once and is used for the study; points are given for completing it, not for the score.</p>
      <form data-form="test" data-phase="${phase}">${st.knowledgeTest.questions.map((q, i) => `
        <fieldset class="q"><legend><span class="qn">${String(i + 1).padStart(2, '0')}</span><span>${esc(q.prompt)}</span></legend>
        <div class="opts one">${q.options.map((o, j) => `<label class="opt"><input type="radio" name="${phase}${i}" value="${j}"><span class="opt-key" aria-hidden="true">${'ABCDEFGH'[j]}</span><span class="opt-txt">${esc(o)}</span></label>`).join('')}</div></fieldset>`).join('')}
        <div class="form-foot"><p class="form-error" role="alert" hidden></p>
        <button class="btn primary" type="submit">Submit ${title.toLowerCase()}</button></div></form></section>`;
  };
  const scale = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'];
  const qn = s.questionnaire
    ? `<section class="eval done"><header><h3>Questionnaire</h3><span class="tag sealed">Submitted</span></header><p class="muted">Thank you. Submitted ${date(s.questionnaire.at)}.</p></section>`
    : `<section class="eval"><header><h3>Questionnaire</h3><span class="chip">${st.questionnaire.items.length} items · once only</span></header>
      <p class="muted">Rate each statement from 1 (strongly disagree) to 5 (strongly agree).</p>
      <form data-form="questionnaire">${st.questionnaire.items.map((it, i) => `
        <fieldset class="likert"><legend><span class="qn">${String(i + 1).padStart(2, '0')}</span><span>${esc(it.text)}</span></legend>
        <div class="scale">${scale.map((lab, j) => `<label title="${lab}"><input type="radio" name="lk-${esc(it.id)}" value="${j + 1}"><span>${j + 1}</span><em>${lab}</em></label>`).join('')}</div></fieldset>`).join('')}
        <label for="qn-comment">Comments (optional)</label>
        <textarea id="qn-comment" name="comment" rows="3" maxlength="2000"></textarea>
        <div class="form-foot"><p class="form-error" role="alert" hidden></p>
        <button class="btn primary" type="submit">Submit questionnaire</button></div></form></section>`;
  const steps = [['Pre-test', !!s.pretest], ['Challenges', s.completedChallenges > 0], ['Post-test', !!s.posttest], ['Questionnaire', !!s.questionnaire]];
  return `<ol class="study-track" aria-label="Study steps">${steps.map(([n, ok]) => `<li class="${ok ? 'ok' : ''}"><span aria-hidden="true">${ok ? icon('check') : ''}</span>${n}<span class="sr-only">${ok ? ' (done)' : ' (not done)'}</span></li>`).join('')}</ol>
    ${test('pre')}${test('post')}${qn}`;
}

function reportsHtml() {
  return `<p class="lead">Export your learning record: progress per topic, challenge attempts, achievements, project scans and evaluation results.</p>
    <div class="choices">
      ${choice('export:html', 'file', 'HTML report', 'Readable report to print or share with your instructor.')}
      ${choice('export:json', 'braces', 'JSON data', 'The full record, for analysis.')}
      ${choice('export:csv', 'table', 'CSV rows', 'One row per event, for a spreadsheet.')}
    </div>
    <p class="muted small">${WEB ? 'The security report of a scanned app opens from Project Scan; save it from the browser.' : 'Security reports for a scanned app (HTML, JSON, CSV) are exported from the security dashboard.'}</p>`;
}

function helpHtml() {
  if (classic()) {
    return `<p class="lead">Pick a challenge from the list on the left. Quizzes are answered on this page. ${WEB ? 'Code fixes are edited right on the page: fix the file, then press <b>Submit fix for assessment</b>.' : 'Code fixes open in the VS Code editor beside it: fix the file, save it, then press <b>Submit fix for assessment</b>.'} The real iSentinel scanner checks your work.</p>
    <ul class="legend-list">
      <li><span class="dot breach"></span><div><b>Not solved</b>Open and ready to attempt.</div></li>
      <li><span class="dot locked"></span><div><b>Locked</b>Solve the topic's easy challenge first.</div></li>
      <li><span class="dot sealed"></span><div><b>Solved</b>Open it again to read the debrief and the reference solution.</div></li>
    </ul>
    <p class="muted small">Prefer the game? <button class="link" data-act="mode:3d">Switch to the 3D world</button>. Your progress is the same in both views.</p>`;
  }
  const rows = [['W A S D / arrows', 'Move'], ['Shift', 'Sprint'], ['Space', 'Jump'], ['Drag', 'Turn the camera'], ['Mouse wheel', 'Zoom'], ['E or click', 'Engage a breach node'], ['Esc', 'Close a panel or challenge'], ['Tab', 'Reach every button; all challenges are also listed in the Dashboard']];
  return `<dl class="keys">${rows.map(([k, v]) => `<dt>${k.split(' / ').map(x => `<kbd>${x}</kbd>`).join(' ')}</dt><dd>${v}</dd>`).join('')}</dl>
    <h3>Reading the Bastion</h3>
    <ul class="legend-list">
      <li><span class="dot breach"></span><div><b>Red crystal</b>An active breach. Engage it to start the challenge.</div></li>
      <li><span class="dot locked"></span><div><b>Caged crystal</b>Locked until you pass the sector's introductory challenge.</div></li>
      <li><span class="dot sealed"></span><div><b>Green beacon</b>Sealed. Engage it to review the debrief and solution.</div></li>
      <li><span class="dot core"></span><div><b>The Core</b>One ring lights per level, and the sky brightens as you level up.</div></li>
      <li><span class="dot gate"></span><div><b>Bridges and gates</b>Their lamps fill as you seal a sector.</div></li>
    </ul>
    <h3>The five sectors</h3>
    <ul class="sector-key">${TOPICS.map(t => `<li style="--tc:${SECTORS[t].color}"><i aria-hidden="true"></i><b>${esc(SECTORS[t].name)}</b><span>${esc(ui.state?.topicLabels?.[t] || SECTORS[t].short)}</span></li>`).join('')}</ul>
    <button class="btn ghost" data-act="respawn">Return to the Core</button>`;
}

// ---------- events ----------
document.addEventListener('change', e => {
  if (e.target.id !== 'scan-file') { return; }
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) { return; }
  if (file.size > 3 * 1024 * 1024) { toast('Files up to 3 MB can be scanned on the website. Zip only the source folder, without build output.', 'error'); return; }
  const reader = new FileReader();
  reader.onload = () => send({ command: 'assessProject', source: 'file', upload: { name: file.name, data: String(reader.result).split(',')[1] || '' } });
  reader.onerror = () => toast('The file could not be read.', 'error');
  reader.readAsDataURL(file);
});

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled) { return; }
  const [act, arg] = t.dataset.act.split(/:(.*)/s);
  const id = ui.challengeId;
  switch (act) {
    case 'mode': setMode(arg); break;
    case 'demo': send({ command: 'demoLogin', profile: arg }); break;
    case 'toggleRegister': ui.register = !ui.register; ui.session = { ...ui.session, error: undefined }; renderApp(); break;
    case 'panel':
      ui.panel = ui.panel === arg ? null : arg;
      if (ui.panel === 'leaderboard') { ui.boardAt = Date.now(); send({ command: 'leaderboard' }); }
      ui.challengeId = null;
      renderChallenge(); renderHud(); renderPanel(); renderPrompt(); renderProblems();
      $('#panel-title')?.focus();
      break;
    case 'closePanel': ui.panel = null; if (classic()) { renderPanel(); renderHud(); break; } renderPanel(); renderHud(); renderPrompt(); $('#scene').focus({ preventScroll: true }); break;
    case 'close': closeOverlay(); break;
    case 'engage': openChallenge(arg); break;
    case 'openCode': send({ command: 'openChallenge', id }); break;
    case 'submitFix':
      if (WEB) { saveDraft(id); send({ command: 'submitFix', id, files: ui.files[id] || [] }); } else { send({ command: 'submitFix', id }); }
      break;
    case 'reset':
      if (WEB && !confirm('Reset the files? Your edits in this challenge will be replaced with the starting files.')) { break; }
      send({ command: 'resetChallenge', id });
      break;
    case 'edTab': ui.edTab[id] = arg; renderChallenge(); document.querySelector('.ed-text')?.focus(); break;
    case 'pickFile': $('#scan-file')?.click(); break;
    case 'hint': ui.hints[id] = (ui.hints[id] || 0) + 1; renderChallenge(); break;
    case 'scan': send({ command: 'assessProject', source: arg }); break;
    case 'secdash': send({ command: 'openSecurityDashboard' }); break;
    case 'export': send({ command: 'exportLearning', format: arg }); break;
    case 'respawn': game?.respawn(); ui.panel = null; renderPanel(); renderHud(); $('#scene').focus(); break;
    case 'logout': game?.setPeers([]); ui.online = 0; send({ command: 'logout' }); break;
  }
});

document.addEventListener('submit', e => {
  const f = e.target;
  e.preventDefault();
  const kind = f.dataset.form;
  const err = msg => { const p = f.querySelector('.form-error'); if (p) { p.textContent = msg; p.hidden = !msg; } };
  const radios = (prefix, n) => Array.from({ length: n }, (_, i) => f.querySelector(`input[name="${prefix}${i}"]:checked`)?.value).map(v => v === undefined ? -1 : Number(v));
  if (kind === 'login' || kind === 'register') {
    const username = f.username.value.trim(), password = f.password.value;
    if (!username || !password) { ui.session = { ...ui.session, error: 'Enter your participant code and password.' }; renderApp(); return; }
    send({ command: kind, username, password });
  } else if (kind === 'quiz') {
    const ch = challenge(ui.challengeId);
    const answers = radios('q', ch.questions.length);
    if (answers.includes(-1)) { err(`Answer every question (${answers.filter(a => a === -1).length} left).`); return; }
    err('');
    send({ command: 'submitQuiz', id: ch.id, answers });
  } else if (kind === 'test') {
    const phase = f.dataset.phase;
    const answers = radios(phase, ui.state.knowledgeTest.questions.length);
    if (answers.includes(-1)) { err(`Answer every question (${answers.filter(a => a === -1).length} left).`); return; }
    send({ command: 'submitTest', phase, answers });
  } else if (kind === 'questionnaire') {
    const ratings = {};
    const missing = ui.state.questionnaire.items.filter(it => {
      const v = f.querySelector(`input[name="lk-${CSS.escape(it.id)}"]:checked`)?.value;
      if (v) { ratings[it.id] = Number(v); }
      return !v;
    });
    if (missing.length) { err(`Rate every statement (${missing.length} left).`); return; }
    send({ command: 'submitQuestionnaire', ratings, comment: f.comment.value.trim() });
  }
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') { return; }
  if (ui.challengeId) { closeOverlay(); } else if (ui.panel && !classic()) { ui.panel = null; renderPanel(); renderHud(); renderPrompt(); $('#scene')?.focus(); }
});

// Re-render without losing typed answers or focus (state can arrive at any time).
function setHtmlKeep(el, html) {
  const saved = [...el.querySelectorAll('input, textarea')].map(i => [i.name, i.type, i.value, i.checked]);
  const scroll = el.querySelector('.dossier-body, .panel-body')?.scrollTop;
  const focusSel = document.activeElement && el.contains(document.activeElement) ? focusKey(document.activeElement) : null;
  el.innerHTML = html;
  for (const [name, type, value, checked] of saved) {
    if (!name) { continue; }
    const sel = type === 'radio' ? `input[name="${CSS.escape(name)}"][value="${CSS.escape(value)}"]` : `[name="${CSS.escape(name)}"]`;
    const input = el.querySelector(sel);
    if (!input) { continue; }
    if (type === 'radio' || type === 'checkbox') { input.checked = checked; } else { input.value = value; }
  }
  const body = el.querySelector('.dossier-body, .panel-body');
  if (body && scroll) { body.scrollTop = scroll; }
  if (focusSel) { el.querySelector(focusSel)?.focus({ preventScroll: true }); }
}
function focusKey(node) {
  if (node.id) { return `#${CSS.escape(node.id)}`; }
  if (node.dataset.act) { return `[data-act="${CSS.escape(node.dataset.act)}"]`; }
  if (node.name) { return node.type === 'radio' ? `input[name="${CSS.escape(node.name)}"][value="${CSS.escape(node.value)}"]` : `[name="${CSS.escape(node.name)}"]`; }
  return null;
}

renderApp();
send({ command: 'ready' });
