/**
 * Data Storage Module and hub read-model tests (run with "npm test").
 */
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Finding, Report } from '../analyzer/models';
import { CHALLENGES, AssessmentResult, createAccount, newLearnerState, recordChallengeAttempt } from '../learning';
import { HubStore } from '../hub/store';
import { buildHubState, compareScans, toChallengeView } from '../hub/views';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-store-'));
process.on('exit', () => fs.rmSync(tmpRoot, { recursive: true, force: true }));
const freshStore = (name: string) => new HubStore(path.join(tmpRoot, name));
const PASS: AssessmentResult = { passed: true, checks: [{ ok: true, message: 'ok' }], remaining: [] };

test('store: accounts and learner state round-trip; missing files give empty defaults', () => {
  const store = freshStore('roundtrip');
  assert.deepEqual(store.loadAccounts(), []);
  assert.equal(store.loadLearner('Alice01').learnerId, 'Alice01');

  const accounts = createAccount([], 'Alice01', 'secret123');
  store.saveAccounts(accounts);
  assert.deepEqual(store.loadAccounts(), accounts);

  const state = recordChallengeAttempt(newLearnerState('Alice01'), CHALLENGES[0], PASS).state;
  store.saveLearner('Alice01', state);
  assert.deepEqual(store.loadLearner('alice01'), state, 'usernames are case-insensitive on disk');
  assert.ok(fs.existsSync(path.join(store.root, 'learners', 'alice01.json')));
});

test('store: a corrupt file is backed up, never silently dropped', () => {
  const store = freshStore('corrupt');
  fs.mkdirSync(store.root, { recursive: true });
  fs.writeFileSync(path.join(store.root, 'accounts.json'), '{not json');
  assert.deepEqual(store.loadAccounts(), []);
  const files = fs.readdirSync(store.root);
  assert.ok(!files.includes('accounts.json'));
  const backup = files.find(f => f.startsWith('accounts.json.corrupt-'));
  assert.ok(backup, 'backup created');
  assert.equal(fs.readFileSync(path.join(store.root, backup!), 'utf8'), '{not json');

  // Valid JSON of the wrong shape is treated the same way.
  fs.mkdirSync(path.join(store.root, 'learners'), { recursive: true });
  fs.writeFileSync(path.join(store.root, 'learners', 'bob.json'), '{"events": 3}');
  assert.deepEqual(store.loadLearner('bob').events, []);
  assert.ok(fs.readdirSync(path.join(store.root, 'learners')).some(f => f.startsWith('bob.json.corrupt-')));
});

test('store: atomic writes leave no temp files; unsafe names are refused', () => {
  const store = freshStore('atomic');
  store.saveAccounts([]);
  store.saveAccounts(createAccount([], 'carol', 'secret123'));
  store.saveLearner('carol', newLearnerState('carol'));
  const all = [...fs.readdirSync(store.root), ...fs.readdirSync(path.join(store.root, 'learners'))];
  assert.deepEqual(all.filter(f => f.includes('.tmp-')), []);
  assert.throws(() => store.challengeDir('../evil', 'X'));
  assert.throws(() => store.challengeDir('...', 'X'));
  assert.equal(store.challengeDir('Carol', 'AS-FIX-1'), path.join(store.root, 'challenges', 'carol', 'as-fix-1'));
});

test('views: quiz answers stripped, solution hidden until passed, lock rule', () => {
  const quiz = CHALLENGES.find(c => c.kind === 'quiz')!;
  const fresh = newLearnerState('dave');
  const view = toChallengeView(quiz, fresh);
  for (const q of view.questions ?? []) {
    assert.deepEqual(Object.keys(q).sort(), ['code', 'options', 'prompt']);
  }
  assert.equal(view.debrief, undefined);
  assert.equal(view.solution, undefined);
  assert.equal(view.completed, false);

  const hub = buildHubState(fresh, false);
  assert.ok(!JSON.stringify(hub).includes('"answer"'), 'no answer keys anywhere in HubState');
  assert.ok(!JSON.stringify(hub).includes('"explanation"'));
  for (const c of hub.challenges) { assert.equal(c.locked, c.difficulty > 1); }

  const intro = CHALLENGES.find(c => c.difficulty === 1 && CHALLENGES.some(o => o.topic === c.topic && o.difficulty > 1))!;
  const passed = recordChallengeAttempt(fresh, intro, PASS).state;
  const after = buildHubState(passed, false);
  const introView = after.challenges.find(c => c.id === intro.id)!;
  assert.equal(introView.completed, true);
  assert.equal(introView.attempts, 1);
  assert.equal(introView.debrief, intro.debrief);
  assert.deepEqual(introView.solution, intro.solution);
  for (const c of after.challenges.filter(v => v.difficulty > 1)) {
    assert.equal(c.locked, c.topic !== intro.topic, `${c.id} lock follows its topic`);
  }
});

test('views: compareScans counts resolved, still present and new core findings', () => {
  const f = (ruleId: string, file: string, severity: Finding['severity'] = 'HIGH'): Finding =>
    ({ id: ruleId, ruleId, category: 'HARDCODED_SECRET', title: ruleId, severity, description: '', evidence: '', location: '', recommendation: '', file });
  const report = (findings: Finding[]) => ({ findings } as unknown as Report);
  const before = report([f('HS-001', 'a.kt'), f('HS-002', 'b.kt'), f('HS-003', 'c.kt', 'INFO')]);
  const after = report([f('HS-002', 'b.kt'), f('HS-004', 'd.kt')]);
  assert.deepEqual(compareScans(before, after), { resolved: ['HS-001:a.kt'], stillPresent: 1, added: 1 });
});
