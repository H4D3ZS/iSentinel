import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { CHALLENGES } from '../learning';
import { HubMessage, HubRequest } from '../hub/protocol';
import { WebStore, WebUser, handleWeb, issueToken, verifyToken } from '../web/server';

const SECRET = 'x'.repeat(40);

function memoryStore(): WebStore {
  const rows = new Map<string, WebUser>();
  const seen = new Map<string, { name: string; pose: any; at: number }>();
  return {
    async touchPresence(u, pose) { seen.set(u.toLowerCase(), { name: u, pose, at: Date.now() }); },
    async listPresence(ms) { return [...seen.values()].filter(p => Date.now() - p.at < ms).map(({ name, pose }) => ({ name, pose })); },
    async listLearners() { return [...rows.values()].map(r => ({ name: r.account.username, state: structuredClone(r.state) })); },
    async hasUsers() { return rows.size > 0; },
    async get(u) { const r = rows.get(u.toLowerCase()); return r && structuredClone(r); },
    async create(u) { if (rows.has(u.account.username.toLowerCase())) { return false; } rows.set(u.account.username.toLowerCase(), structuredClone(u)); return true; },
    async saveState(u, s) { rows.get(u.toLowerCase())!.state = structuredClone(s); }
  };
}

const find = <T extends HubMessage['type']>(ms: HubMessage[], type: T) => ms.find(m => m.type === type) as Extract<HubMessage, { type: T }> | undefined;

test('web: tokens verify, expire and resist tampering', () => {
  const now = new Date('2026-11-26T00:00:00Z');
  const t = issueToken(SECRET, 'P-0042', now);
  assert.equal(verifyToken(SECRET, t, now), 'P-0042');
  assert.equal(verifyToken('y'.repeat(40), t, now), undefined);
  assert.equal(verifyToken(SECRET, t.replace(/^[^.]+/, Buffer.from('admin').toString('base64url')), now), undefined);
  assert.equal(verifyToken(SECRET, t, new Date('2027-01-01T00:00:00Z')), undefined);
});

test('web: register, quiz, fix with edited files, export; bad paths and sessions refused', async () => {
  const opts = { store: memoryStore(), secret: SECRET };
  const call = (request: HubRequest, token?: string) => handleWeb({ request, token }, opts);

  let r = await call({ command: 'register', username: 'P-0042', password: 'secret12' });
  const token = r.token!;
  assert.ok(token && find(r.messages, 'session')?.loggedIn);
  r = await call({ command: 'register', username: 'p-0042', password: 'secret12' });
  assert.match(find(r.messages, 'session')!.loggedIn === false ? (find(r.messages, 'session') as any).error : '', /taken/);
  r = await call({ command: 'login', username: 'P-0042', password: 'wrong-pass' });
  assert.equal(r.token, undefined);

  const quiz = CHALLENGES.find(c => c.kind === 'quiz' && c.difficulty === 1)!;
  r = await call({ command: 'submitQuiz', id: quiz.id, answers: quiz.questions!.map(q => q.answer) }, token);
  assert.equal(find(r.messages, 'challengeResult')!.result.passed, true);

  const fix = CHALLENGES.find(c => c.kind === 'fix' && c.difficulty === 1)!;
  r = await call({ command: 'openChallenge', id: fix.id }, token);
  assert.deepEqual(find(r.messages, 'challengeOpened')!.files, fix.files);
  r = await call({ command: 'submitFix', id: fix.id, files: fix.files }, token);
  assert.equal(find(r.messages, 'challengeResult')!.result.passed, false);
  r = await call({ command: 'submitFix', id: fix.id, files: fix.solution }, token);
  assert.equal(find(r.messages, 'challengeResult')!.result.passed, true);
  r = await call({ command: 'submitFix', id: fix.id, files: [{ path: '../../etc/passwd', content: 'x' }] }, token);
  assert.match(find(r.messages, 'error')!.message, /not part of this challenge/);

  r = await call({ command: 'exportLearning', format: 'csv' }, token);
  assert.match(find(r.messages, 'download')!.filename, /^isentinel-learning-P-0042-.*\.csv$/);

  r = await call({ command: 'assessProject', source: 'file', upload: { name: 'a.exe', data: 'AA==' } }, token);
  assert.match(find(r.messages, 'error')!.message, /apk, \.ipa and \.zip/);

  r = await call({ command: 'submitQuiz', id: quiz.id, answers: [] }, 'forged.token.value');
  assert.equal(r.token, null);
  assert.ok(find(r.messages, 'error'));
});

test('web: demo accounts are rebuilt on entry, reserved, and have no usable password', async () => {
  const fs = await import('fs');
  const opts = { store: memoryStore(), secret: SECRET, sampleApk: fs.readFileSync(require.resolve('../test-fixtures/VulnApp.apk')) };
  const call = (request: HubRequest, token?: string) => handleWeb({ request, token }, opts);
  const summary = (r: Awaited<ReturnType<typeof call>>) => find(r.messages, 'state')!.state.summary;

  assert.equal(summary(await call({ command: 'demoLogin', profile: 'demo-new' })).completedChallenges, 0);
  const mid = summary(await call({ command: 'demoLogin', profile: 'demo-mid' }));
  assert.equal(mid.completedChallenges, 5);
  assert.ok(mid.pretest && !mid.posttest && mid.failedAttempts > 0 && mid.scans.length === 1);
  let r = await call({ command: 'demoLogin', profile: 'demo-pro' });
  const pro = summary(r);
  assert.equal(pro.completedChallenges, 14);
  assert.ok(pro.posttest && pro.questionnaire && pro.posttest.score > pro.pretest!.score);

  // A visitor's progress in a demo account is wiped the next time anyone enters it.
  const quiz = CHALLENGES.find(c => c.id === 'NET-QUIZ-1')!;
  await call({ command: 'submitQuiz', id: quiz.id, answers: quiz.questions!.map(q => q.answer) }, (await call({ command: 'demoLogin', profile: 'demo-new' })).token!);
  assert.equal(summary(await call({ command: 'demoLogin', profile: 'demo-new' })).completedChallenges, 0);

  r = await call({ command: 'register', username: 'demo-x', password: 'secret12' });
  assert.match((find(r.messages, 'session') as any).error, /reserved/);
  r = await call({ command: 'login', username: 'demo-pro', password: 'secret12' });
  assert.equal(r.token, undefined);
  r = await call({ command: 'demoLogin', profile: 'admin' });
  assert.match(find(r.messages, 'error')!.message, /Unknown demo/);
});

test('web: multiplayer presence and leaderboard', async () => {
  const opts = { store: memoryStore(), secret: SECRET };
  const call = (request: HubRequest, token?: string) => handleWeb({ request, token }, opts);
  const a = (await call({ command: 'register', username: 'ann', password: 'secret12' })).token!;
  const b = (await call({ command: 'register', username: 'ben', password: 'secret12' })).token!;
  await call({ command: 'demoLogin', profile: 'demo-new' });

  await call({ command: 'presence', pose: { x: 1, y: 2, z: 3, yaw: 0.5, anim: 'Walking' } }, a);
  let r = await call({ command: 'presence' }, b); // Classic view: online, not drawn
  const players = find(r.messages, 'players')!;
  assert.equal(players.online, 2);
  assert.deepEqual(players.players, [{ name: 'ann', x: 1, y: 2, z: 3, yaw: 0.5, anim: 'Walking' }]);
  await call({ command: 'presence', pose: { x: 1e9, y: 0, z: 0, yaw: 0, anim: 'Walking' } }, b);
  r = await call({ command: 'presence' }, a);
  assert.deepEqual(find(r.messages, 'players')!.players, [], 'an out-of-world pose is dropped');
  r = await call({ command: 'presence' }, 'forged.token.x');
  assert.ok(!find(r.messages, 'players'));

  const quiz = CHALLENGES.find(c => c.id === 'NET-QUIZ-1')!;
  await call({ command: 'submitQuiz', id: quiz.id, answers: quiz.questions!.map(q => q.answer) }, b);
  r = await call({ command: 'leaderboard' }, a);
  const rows = find(r.messages, 'leaderboard')!.rows;
  assert.deepEqual(rows.map(x => x.name), ['ben', 'ann'], 'ranked by points; demo accounts hidden from real learners');
  assert.ok(rows[1].you && rows[0].online && rows[0].sealed === 1);
});
