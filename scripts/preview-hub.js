#!/usr/bin/env node
/**
 * Preview the Learning Hub webview in a normal browser, without VS Code.
 *   npm run compile && node scripts/preview-hub.js [--no-serve]
 * Writes tmp/hub-preview/index.html with a mock host (window.__ISENTINEL_MOCK__) built from the real
 * compiled learning engine, then serves the repo on a random local port (module scripts do not load
 * from file://). Preview only: the mock is never shipped in the extension.
 */
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'tmp', 'hub-preview');
const { generateHubHtml } = require(path.join(root, 'out/hub/hubTemplate.js'));
const L = require(path.join(root, 'out/learning/index.js'));
const { TOPIC_LABELS, SECURITY_TOPICS } = require(path.join(root, 'out/analyzer/models.js'));

// ---- a realistic learner: two challenges passed, one failed fix attempt, one project scan ----
const byId = id => L.CHALLENGES.find(c => c.id === id);
const pass = { passed: true, checks: [{ ok: true, message: 'All expected conditions met.' }], remaining: [] };
const fail = { passed: false, checks: [{ ok: false, message: 'Hard-coded secret still present.' }], remaining: [] };
const t0 = Date.now() - 3 * 86400e3;
let s = L.newLearnerState('P-0042', new Date(t0));
s = L.recordChallengeAttempt(s, byId('AUTH-QUIZ-1'), pass, new Date(t0 + 3600e3)).state;
s = L.recordChallengeAttempt(s, byId('NET-FIX-1'), fail, new Date(t0 + 7200e3)).state;
s = L.recordChallengeAttempt(s, byId('NET-FIX-1'), pass, new Date(t0 + 8000e3)).state;
s = L.recordChallengeAttempt(s, byId('DATA-FIX-1'), fail, new Date(t0 + 9000e3)).state;
s = { ...s, scans: [{ at: new Date(t0 + 86400e3).toISOString(), app: 'CampusWallet', inputKind: 'source', coreFindings: 9, byTopic: { AUTH_SESSION: 2, NETWORK: 3, SENSITIVE_DATA: 3, ACCESS_CONTROL: 1, WEBVIEW: 0 } }] };
s = L.recordEvent(s, 'project_scanned', 'CampusWallet:demo', undefined, 'CampusWallet', new Date(t0 + 86400e3)).state;
// Top up to just below the next level so the first pass in the preview shows a level-up banner.
const summary0 = L.summarize(s);
const gap = (summary0.level.nextAt ?? summary0.points) - 15 - summary0.points;
if (gap > 0) { s = L.recordEvent(s, 'finding_resolved', 'CampusWallet:API-001', gap, 'Hard-coded API key removed', new Date(t0 + 90000e3)).state; }
const summary = L.summarize(s);

const passed = new Set(s.events.filter(e => e.type === 'challenge_passed').map(e => e.key.split(':')[1]));
const challenges = L.CHALLENGES.map(c => {
  const completed = passed.has(c.id);
  const view = {
    id: c.id, topic: c.topic, kind: c.kind, difficulty: c.difficulty, title: c.title, objective: c.objective, brief: c.brief,
    points: c.points, hints: c.hints, reference: c.reference, entryFile: c.entryFile,
    questions: c.questions && c.questions.map(q => ({ prompt: q.prompt, code: q.code, options: q.options })),
    completed, attempts: s.attempts.filter(a => a.challengeId === c.id).length,
    locked: c.difficulty > 1 && !L.CHALLENGES.some(o => o.topic === c.topic && o.difficulty === 1 && passed.has(o.id))
  };
  if (completed) { Object.assign(view, { debrief: c.debrief, solution: c.solution }); }
  return view;
});
const strip = inst => ({ version: inst.version, questions: inst.questions.map(q => ({ topic: q.topic, prompt: q.prompt, options: q.options })) });
const data = {
  state: {
    summary, challenges, topicLabels: TOPIC_LABELS, levels: L.LEVELS,
    knowledgeTest: strip(L.KNOWLEDGE_TEST), questionnaire: L.QUESTIONNAIRE, aiConfigured: false
  },
  reveal: Object.fromEntries(L.CHALLENGES.map(c => [c.id, { debrief: c.debrief, solution: c.solution }])),
  fixFailure: Object.fromEntries(L.CHALLENGES.filter(c => c.kind === 'fix').map(c => [c.id, {
    passed: false,
    checks: [
      ...(c.assessment.mustNotFire || []).map(r => ({ ok: false, message: `The scanner still reports ${r}.` })),
      ...(c.assessment.mustContain || []).map(m => ({ ok: true, message: `Expected secure pattern present in ${m.file}.` })),
      ...(c.assessment.mustNotContain || []).map(m => ({ ok: false, message: m.message }))
    ],
    remaining: (c.assessment.mustNotFire || []).map(r => ({ ruleId: r, title: 'Vulnerable pattern still present', file: c.entryFile, line: 12 }))
  }])),
  topics: SECURITY_TOPICS
};

// Runs in the browser: plays the extension host.
function mockHost(D) {
  const st = D.state;
  const tries = {};
  const emit = (m, ms = 250) => setTimeout(() => window.dispatchEvent(new MessageEvent('message', { data: m })), ms);
  const now = () => new Date().toISOString();
  const levelFor = p => [...st.levels].reverse().find(l => p >= l.minPoints);
  const award = (pts, achIds, detail, type) => {
    const sum = st.summary, before = sum.level.level;
    sum.points += pts;
    sum.level = levelFor(sum.points);
    sum.recentEvents.unshift({ key: type + Date.now(), type, points: pts, at: now(), detail });
    const fresh = achIds.map(id => sum.achievements.find(a => a.id === id)).filter(a => a && !a.earnedAt);
    fresh.forEach(a => { a.earnedAt = now(); });
    return { pointsEarned: pts, newAchievements: fresh.map(({ earnedAt, ...a }) => a), levelUp: sum.level.level > before ? sum.level : undefined };
  };
  const passChallenge = id => {
    const ch = st.challenges.find(c => c.id === id);
    const first = ch.attempts === 0;
    ch.attempts++;
    ch.completed = true;
    Object.assign(ch, D.reveal[id]);
    st.challenges.forEach(c => { if (c.topic === ch.topic) { c.locked = false; } });
    const tp = st.summary.topics.find(t => t.topic === ch.topic);
    tp.completed++;
    st.summary.completedChallenges++;
    st.summary.attempts++;
    const a = award(ch.points + (first ? 15 : 0), first ? ['first-try'] : [], ch.title, 'challenge_passed');
    tp.points += a.pointsEarned;
    return { a, ch };
  };
  window.__ISENTINEL_MOCK__ = {
    postMessage(req) {
      console.log('[mock host] <-', req.command);
      switch (req.command) {
        case 'ready': emit({ type: 'session', loggedIn: false, hasAccounts: true }); break;
        case 'login': case 'register':
          emit({ type: 'busy', message: 'Signing in…' }, 0);
          emit({ type: 'session', loggedIn: true, username: req.username }, 400);
          emit({ type: 'state', state: st }, 450);
          break;
        case 'logout': emit({ type: 'session', loggedIn: false, hasAccounts: true }); break;
        case 'openChallenge': emit({ type: 'challengeOpened', id: req.id, file: st.challenges.find(c => c.id === req.id).entryFile }); break;
        case 'resetChallenge': emit({ type: 'busy', message: 'Restoring the original challenge files…' }, 0); emit({ type: 'state', state: st }, 600); break;
        case 'submitQuiz': {
          emit({ type: 'busy', message: 'Checking your answers…' }, 0);
          const { a, ch } = passChallenge(req.id);
          const result = { passed: true, checks: ch.questions.map((q, i) => ({ ok: true, message: `Question ${i + 1}: correct.` })), remaining: [] };
          emit({ type: 'challengeResult', id: req.id, result, award: a, challenge: ch }, 700);
          emit({ type: 'state', state: st }, 750);
          break;
        }
        case 'submitFix': {
          emit({ type: 'busy', message: 'Running the iSentinel scanner on the challenge folder…' }, 0);
          tries[req.id] = (tries[req.id] || 0) + 1;
          if (tries[req.id] === 1) {
            const ch = st.challenges.find(c => c.id === req.id);
            ch.attempts++;
            st.summary.attempts++; st.summary.failedAttempts++;
            emit({ type: 'challengeResult', id: req.id, result: D.fixFailure[req.id], award: { pointsEarned: 0, newAchievements: [] }, challenge: ch }, 1200);
          } else {
            const { a, ch } = passChallenge(req.id);
            emit({ type: 'challengeResult', id: req.id, result: { passed: true, checks: D.fixFailure[req.id].checks.map(c => ({ ...c, ok: true })), remaining: [] }, award: a, challenge: ch }, 1200);
          }
          emit({ type: 'state', state: st }, 1250);
          break;
        }
        case 'assessProject':
          emit({ type: 'busy', message: `Scanning (${req.source})…` }, 0);
          emit({ type: 'award', reason: 'Scanned DemoBank', award: award(10, ['first-scan'], 'DemoBank', 'project_scanned') }, 1200);
          emit({ type: 'state', state: st }, 1250);
          break;
        case 'submitTest': {
          const r = { version: 'preview', at: now(), score: req.answers.filter((x, i) => x === i % 4).length, total: req.answers.length, answers: req.answers, byTopic: {} };
          st.summary[req.phase === 'pre' ? 'pretest' : 'posttest'] = r;
          emit({ type: 'award', reason: `${req.phase === 'pre' ? 'Pre' : 'Post'}-test recorded`, award: award(20, [req.phase === 'pre' ? 'pretest-done' : 'posttest-done'], `${r.score}/${r.total}`, `${req.phase}test_completed`) });
          emit({ type: 'state', state: st }, 300);
          break;
        }
        case 'submitQuestionnaire':
          st.summary.questionnaire = { version: 'preview', at: now(), ratings: req.ratings, comment: req.comment };
          emit({ type: 'award', reason: 'Questionnaire submitted', award: award(20, [], '', 'questionnaire_completed') });
          emit({ type: 'state', state: st }, 300);
          break;
        default:
          emit({ type: 'busy', message: `(preview) ${req.command} runs in VS Code` }, 0);
          emit({ type: 'state', state: st }, 900);
      }
    }
  };
}

const nonce = crypto.randomBytes(16).toString('base64');
let html = generateHubHtml({
  cspSource: "'self'", nonce,
  threeUri: '/node_modules/three/build/three.module.min.js',
  addonsBaseUri: '/node_modules/three/examples/jsm/',
  scriptUri: '/media/hub/hub.js',
  styleUri: '/media/hub/hub.css'
});
const mock = `<script nonce="${nonce}">(${mockHost.toString()})(${JSON.stringify(data).replace(/</g, '\\u003c')});</script>\n`;
html = html.replace('</head>', `${mock}</head>`);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'index.html'), html);
console.log(`Wrote ${path.relative(root, path.join(outDir, 'index.html'))}`);

if (!process.argv.includes('--no-serve')) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (url === '/') { res.writeHead(302, { Location: '/tmp/hub-preview/index.html' }); res.end(); return; }
    const file = path.join(root, url);
    // Serve only inside the repo.
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  const port = Number((process.argv.find(a => a.startsWith('--port=')) || '').slice(7)) || 0;
  server.listen(port, '127.0.0.1', () => console.log(`Preview: http://127.0.0.1:${server.address().port}/`));
}
