/**
 * Learning engine tests (run with "npm test").
 */
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Finding, Report, SECURITY_TOPICS } from '../analyzer/models';
import {
  CHALLENGES, getChallenge, materializeChallenge, assessFixChallenge, assessQuiz, explainFinding, TOPIC_CONTENT,
  LEVELS, ACHIEVEMENTS, levelFor, newLearnerState, points, recordChallengeAttempt, recordScan, recordEvent, summarize,
  KNOWLEDGE_TEST, scoreKnowledgeTest, recordKnowledgeTest, QUESTIONNAIRE, recordQuestionnaire,
  createAccount, authenticate, learningReportCsv, learningReportHtml, learningReportJson, AssessmentResult, LearnerState
} from '../learning';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-learning-'));
process.on('exit', () => fs.rmSync(tmpRoot, { recursive: true, force: true }));

const PASS: AssessmentResult = { passed: true, checks: [{ ok: true, message: 'ok' }], remaining: [] };
const FAIL: AssessmentResult = { passed: false, checks: [{ ok: false, message: 'still broken' }], remaining: [] };
const T0 = new Date('2026-11-20T10:00:00Z');
const roundTrip = (s: LearnerState): LearnerState => JSON.parse(JSON.stringify(s));

test('challenge catalogue: 15 challenges, 1 quiz + 2 fixes per topic, unique ids, valid points', () => {
  assert.equal(CHALLENGES.length, 15);
  assert.equal(new Set(CHALLENGES.map(c => c.id)).size, CHALLENGES.length);
  for (const t of SECURITY_TOPICS) {
    const own = CHALLENGES.filter(c => c.topic === t);
    assert.equal(own.filter(c => c.kind === 'quiz').length, 1, t);
    assert.deepEqual(own.filter(c => c.kind === 'fix').map(c => c.difficulty).sort()[0], 1, t);
    assert.equal(own.filter(c => c.kind === 'fix').length, 2, t);
    assert.ok(TOPIC_CONTENT[t].references.length > 0);
  }
  for (const c of CHALLENGES) {
    if (c.kind === 'quiz') {
      assert.ok(c.points >= 30 && c.points <= 50, c.id);
      assert.ok(c.questions!.length >= 3 && c.questions!.length <= 4, c.id);
      for (const q of c.questions!) { assert.ok(q.answer >= 0 && q.answer < q.options.length, c.id); }
    } else {
      assert.ok(c.points >= 60 && c.points <= 120, c.id);
      assert.ok(c.files!.some(f => f.path === c.entryFile), c.id);
      assert.ok(c.assessment!.mustNotFire.length > 0, c.id);
      assert.ok((c.assessment!.mustContain?.length ?? 0) + (c.assessment!.mustNotContain?.length ?? 0) > 0, c.id);
    }
  }
  assert.equal(getChallenge('NET-FIX-1')?.topic, 'NETWORK');
  assert.equal(getChallenge('nope'), undefined);
});

for (const ch of CHALLENGES.filter(c => c.kind === 'fix')) {
  test(`${ch.id}: starter fails, solution passes`, async () => {
    const dir = path.join(tmpRoot, ch.id);
    materializeChallenge(ch, dir);
    const before = await assessFixChallenge(ch, dir);
    assert.equal(before.passed, false);
    assert.ok(before.checks.some(c => !c.ok));

    for (const f of ch.solution!) { fs.writeFileSync(path.join(dir, f.path), f.content); }
    const after = await assessFixChallenge(ch, dir);
    assert.deepEqual(after.checks.filter(c => !c.ok).map(c => c.message), [], 'solution should pass every check');
    assert.equal(after.passed, true);

    // Reset restores the starter.
    materializeChallenge(ch, dir);
    assert.equal(fs.readFileSync(path.join(dir, ch.files![0].path), 'utf-8'), ch.files![0].content);
  });

  // Ties each challenge to the real scanner: every mustNotFire rule must be reported on the starter.
  test(`${ch.id}: scanner reports ${ch.assessment!.mustNotFire.join(', ')} on the starter`, async () => {
    const dir = path.join(tmpRoot, `${ch.id}-rules`);
    materializeChallenge(ch, dir);
    const result = await assessFixChallenge(ch, dir);
    const reported = new Set(result.remaining.map(r => r.ruleId));
    assert.deepEqual(ch.assessment!.mustNotFire.filter(r => !reported.has(r)), [], 'rules not reported by the scanner');
  });
}

test('fix assessment: deleted file and missing folder fail with a clear message', async () => {
  const ch = getChallenge('NET-FIX-1')!;
  const dir = path.join(tmpRoot, 'deleted');
  materializeChallenge(ch, dir);
  for (const f of ch.solution!) { fs.writeFileSync(path.join(dir, f.path), f.content); }
  fs.rmSync(path.join(dir, 'app/src/main/java/app/campusbank/ApiClient.kt'));
  const r = await assessFixChallenge(ch, dir);
  assert.equal(r.passed, false);
  assert.ok(r.checks.some(c => !c.ok && /ApiClient\.kt is missing/.test(c.message)));

  const missing = await assessFixChallenge(ch, path.join(tmpRoot, 'does-not-exist'));
  assert.equal(missing.passed, false);
  assert.match(missing.checks[0].message, /does not exist/);
});

test('fix assessment: message names rule, file and line', async () => {
  const ch = getChallenge('NET-FIX-1')!;
  const dir = path.join(tmpRoot, 'messages');
  materializeChallenge(ch, dir);
  const r = await assessFixChallenge(ch, dir);
  assert.ok(r.checks.some(c => /^API-001 is still reported at app\/src\/main\/java\/app\/campusbank\/ApiClient\.kt:\d+ — the endpoint still uses plain http/.test(c.message)), JSON.stringify(r.checks));
});

test('quiz scoring: 75% threshold and invalid input', () => {
  const quiz = getChallenge('AUTH-QUIZ-1')!;
  const key = quiz.questions!.map(q => q.answer);
  assert.equal(assessQuiz(quiz, key).passed, true);
  const oneWrong = key.map((a, i) => i === 0 ? (a + 1) % quiz.questions![0].options.length : a);
  assert.equal(assessQuiz(quiz, oneWrong).passed, true, '3 of 4 passes');
  const twoWrong = oneWrong.map((a, i) => i === 1 ? (a + 1) % quiz.questions![1].options.length : a);
  assert.equal(assessQuiz(quiz, twoWrong).passed, false);
  assert.equal(assessQuiz(quiz, twoWrong).checks.filter(c => !c.ok).length, 2);

  for (const bad of [[], [0, 0], [0, 0, 0, 9], [0, 0, 0, -1], [0, 0, 0, 1.5]]) {
    const r = assessQuiz(quiz, bad);
    assert.equal(r.passed, false);
    assert.equal(r.checks.length, 1);
  }
  assert.equal(assessQuiz(quiz, null as unknown as number[]).passed, false);
  assert.equal(assessQuiz(getChallenge('NET-FIX-1')!, []).passed, false);
});

test('awards are idempotent across retries and a JSON round-trip (restart)', () => {
  const ch = getChallenge('NET-QUIZ-1')!;
  let s = newLearnerState('P-017', T0);
  const fail1 = recordChallengeAttempt(s, ch, FAIL, T0);
  assert.equal(fail1.pointsEarned, 0);
  s = fail1.state;
  const pass1 = recordChallengeAttempt(s, ch, PASS, T0);
  assert.equal(pass1.pointsEarned, ch.points, 'no first-try bonus after a failed attempt');
  s = roundTrip(pass1.state);
  const pass2 = recordChallengeAttempt(s, ch, PASS, T0);
  assert.equal(pass2.pointsEarned, 0);
  assert.equal(pass2.state.attempts.length, 3, 'every attempt is kept');
  assert.equal(points(pass2.state), ch.points);
  assert.deepEqual(pass2.newAchievements, []);
  // Purity: input state not mutated.
  assert.equal(s.attempts.length, 2);
});

test('first-try bonus and achievements returned once', () => {
  const ch = getChallenge('WV-QUIZ-1')!;
  const s = newLearnerState('P-001', T0);
  const out = recordChallengeAttempt(s, ch, PASS, T0);
  assert.equal(out.pointsEarned, ch.points + 15);
  assert.deepEqual(out.newAchievements.map(a => a.id).sort(), ['first-challenge', 'first-try']);
  assert.equal(out.state.achievements['first-try'], T0.toISOString());
  const again = recordChallengeAttempt(roundTrip(out.state), ch, PASS, T0);
  assert.deepEqual(again.newAchievements, []);
  assert.equal(s.events.length, 0, 'input not mutated');
});

test('level up, topic mastery, all challenges and points milestone', () => {
  assert.equal(LEVELS.length, 5);
  assert.equal(levelFor(0).name, 'Recruit');
  assert.equal(levelFor(LEVELS[1].minPoints).level, 2);
  assert.equal(levelFor(1e6).nextAt, undefined);
  assert.ok(ACHIEVEMENTS.length >= 10);

  let s = newLearnerState('P-002', T0);
  const seen: string[] = [];
  let levelUps = 0;
  for (const ch of CHALLENGES) {
    const out = recordChallengeAttempt(s, ch, PASS, T0);
    seen.push(...out.newAchievements.map(a => a.id));
    if (out.levelUp) { levelUps++; assert.ok(out.levelUp.level > levelFor(points(s)).level); }
    s = out.state;
  }
  assert.equal(levelFor(points(s)).name, 'Sentinel');
  assert.equal(levelUps, 4);
  for (const t of SECURITY_TOPICS) { assert.ok(seen.includes(`mastery-${t}`), t); }
  assert.ok(seen.includes('all-challenges'));
  assert.ok(seen.includes('points-500'));
  assert.equal(new Set(seen).size, seen.length, 'each achievement returned once');

  const sum = summarize(s);
  assert.equal(sum.completedChallenges, 15);
  assert.deepEqual(sum.practiceAreas, []);
  assert.equal(sum.recentEvents.length, 10);
  assert.ok(sum.topics.every(t => t.completed === t.total && t.points > 0));
});

test('topic mastery needs every challenge of the topic; practice areas follow failures', () => {
  let s = newLearnerState('P-003', T0);
  const auth = CHALLENGES.filter(c => c.topic === 'AUTH_SESSION');
  for (const ch of auth.slice(0, 2)) { s = recordChallengeAttempt(s, ch, PASS, T0).state; }
  assert.equal(s.achievements['mastery-AUTH_SESSION'], undefined);
  s = recordChallengeAttempt(s, getChallenge('WV-FIX-2')!, FAIL, T0).state;
  s = recordChallengeAttempt(s, getChallenge('WV-FIX-2')!, FAIL, T0).state;
  const out = recordChallengeAttempt(s, auth[2], PASS, T0);
  assert.ok(out.newAchievements.some(a => a.id === 'mastery-AUTH_SESSION'));
  const sum = summarize(out.state);
  assert.equal(sum.practiceAreas[0], 'WEBVIEW');
  assert.ok(!sum.practiceAreas.includes('AUTH_SESSION'));
  assert.equal(sum.failedAttempts, 2);
  assert.deepEqual(out.state.attempts.filter(a => !a.passed)[0].failed, ['still broken']);
});

function fakeReport(app: string, findings: Partial<Finding>[]): Report {
  return {
    appMetadata: { appName: app, bundleId: 'x', version: '1', buildVersion: '1', minimumOSVersion: '', buildMode: 'Release', entitlements: {} },
    analyzedAt: T0.toISOString(), ipaPath: '/tmp/x', inputKind: 'source-folder', targetMode: 'Release', includeSupplementary: false,
    notes: [], findings: findings.map((f, i) => ({ id: `X-${i}`, title: 't', description: 'd', evidence: '', location: '', recommendation: 'r', severity: 'HIGH', category: 'API_SECURITY', ...f }) as Finding),
    riskScore: 0, riskLevel: 'Low',
    severitySummary: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
    categorySummary: { binaryAnalysis: 0, insecureApis: 0, weakCrypto: 0, permissionsPrivacy: 0, codeAnalysis: 0, hardcodedSecrets: 0, insecureStorage: 0, apiSecurity: 0, authSession: 0, accessControl: 0, webView: 0 }
  };
}

test('recordScan: counts core findings by topic, awards once per app per day', () => {
  const report = fakeReport('CampusBank', [
    { ruleId: 'API-001', category: 'API_SECURITY' },
    { ruleId: 'API-013', category: 'API_SECURITY' },
    { ruleId: 'HS-006', category: 'HARDCODED_SECRET' },
    { ruleId: 'API-003', category: 'API_SECURITY', severity: 'INFO' },
    { ruleId: 'WC-001', category: 'WEAK_CRYPTO' }
  ]);
  const first = recordScan(newLearnerState('P-004', T0), report, T0);
  assert.equal(first.pointsEarned, 10);
  assert.deepEqual(first.newAchievements.map(a => a.id), ['first-scan']);
  const rec = first.state.scans[0];
  assert.equal(rec.coreFindings, 3);
  assert.deepEqual(rec.byTopic, { AUTH_SESSION: 1, NETWORK: 1, SENSITIVE_DATA: 1, ACCESS_CONTROL: 0, WEBVIEW: 0 });
  const sameDay = recordScan(first.state, report, new Date('2026-11-20T18:00:00Z'));
  assert.equal(sameDay.pointsEarned, 0);
  assert.equal(sameDay.state.scans.length, 2);
  assert.equal(recordScan(sameDay.state, report, new Date('2026-11-21T09:00:00Z')).pointsEarned, 10);
});

test('recordEvent: default points, idempotent keys, achievements', () => {
  let s = newLearnerState('P-005', T0);
  const r1 = recordEvent(s, 'finding_resolved', 'CampusBank:API-001:ApiClient.kt', undefined, undefined, T0);
  assert.equal(r1.pointsEarned, 20);
  assert.deepEqual(r1.newAchievements.map(a => a.id), ['first-fix-verified']);
  s = roundTrip(r1.state);
  assert.equal(recordEvent(s, 'finding_resolved', 'CampusBank:API-001:ApiClient.kt').pointsEarned, 0);
  const ai = recordEvent(s, 'ai_proposal_reviewed', 'p1', undefined, undefined, T0);
  assert.equal(ai.pointsEarned, 10);
  assert.ok(ai.newAchievements.some(a => a.id === 'ai-reviewer'));
  assert.equal(recordEvent(s, 'finding_explained', 'f1', 7).pointsEarned, 7);
});

test('knowledge test: validation, scoring by topic, pre/post ordering, no retakes', () => {
  assert.equal(KNOWLEDGE_TEST.questions.length, 15);
  for (const t of SECURITY_TOPICS) { assert.equal(KNOWLEDGE_TEST.questions.filter(q => q.topic === t).length, 3); }
  assert.throws(() => scoreKnowledgeTest([0, 1]), /15 questions/);
  assert.throws(() => scoreKnowledgeTest(new Array(15).fill(4)), /Answer 1/);
  const key = KNOWLEDGE_TEST.questions.map(q => q.answer);
  const full = scoreKnowledgeTest(key, T0);
  assert.equal(full.score, 15);
  assert.deepEqual(full.byTopic.NETWORK, { correct: 3, total: 3 });
  const partial = scoreKnowledgeTest(key.map((a, i) => i < 3 ? (a + 1) % 4 : a), T0);
  assert.equal(partial.score, 12);
  assert.deepEqual(partial.byTopic.AUTH_SESSION, { correct: 0, total: 3 });

  const s = newLearnerState('P-006', T0);
  assert.throws(() => recordKnowledgeTest(s, 'post', full), /pre-test before/);
  const pre = recordKnowledgeTest(s, 'pre', partial);
  assert.equal(pre.pointsEarned, 20);
  assert.ok(pre.newAchievements.some(a => a.id === 'pretest-done'));
  assert.throws(() => recordKnowledgeTest(pre.state, 'pre', full), /only be taken once/);
  const post = recordKnowledgeTest(pre.state, 'post', full);
  assert.equal(post.state.pretest!.score, 12, 'first pre-test kept');
  assert.equal(post.state.posttest!.score, 15);
  assert.throws(() => recordKnowledgeTest(post.state, 'post', full), /only be taken once/);
});

test('questionnaire: every item rated 1..5, comment trimmed and limited, once only', () => {
  assert.equal(QUESTIONNAIRE.items.length, 10);
  for (const c of ['clarity', 'usefulness', 'ease', 'engagement', 'usability']) {
    assert.equal(QUESTIONNAIRE.items.filter(i => i.construct === c).length, 2);
  }
  const all = Object.fromEntries(QUESTIONNAIRE.items.map(i => [i.id, 4]));
  const s = newLearnerState('P-007', T0);
  assert.throws(() => recordQuestionnaire(s, { ...all, 'clarity-1': 6 }, ''), /clarity-1/);
  assert.throws(() => recordQuestionnaire(s, { ...all, 'ease-2': 2.5 }, ''), /ease-2/);
  const { ['usability-2']: _, ...missing } = all;
  assert.throws(() => recordQuestionnaire(s, missing, ''), /usability-2/);
  assert.throws(() => recordQuestionnaire(s, { ...all, extra: 3 }, ''), /Unknown/);
  assert.throws(() => recordQuestionnaire(s, all, 'x'.repeat(2001)), /too long/);
  const out = recordQuestionnaire(s, all, '  helpful  ', T0);
  assert.equal(out.state.questionnaire!.comment, 'helpful');
  assert.equal(out.pointsEarned, 20);
  assert.throws(() => recordQuestionnaire(out.state, all, ''), /only be answered once/);
});

test('accounts: create, duplicate, validation, authenticate', () => {
  let accounts = createAccount([], 'P-042', 'correct horse', T0);
  assert.equal(accounts.length, 1);
  assert.ok(!JSON.stringify(accounts).includes('correct horse'));
  assert.equal(accounts[0].salt.length, 32);
  assert.throws(() => createAccount(accounts, 'p-042', 'another1'), /already taken/);
  assert.throws(() => createAccount(accounts, 'ab', 'secret12'), /3 to 32/);
  assert.throws(() => createAccount(accounts, 'has space', 'secret12'), /3 to 32/);
  assert.throws(() => createAccount(accounts, '...', 'secret12'), /3 to 32/);
  assert.throws(() => createAccount(accounts, 'P-043', '12345'), /at least 6/);
  accounts = createAccount(accounts, 'P-043', 'correct horse');
  assert.notEqual(accounts[0].hash, accounts[1].hash, 'random salt');
  assert.equal(authenticate(accounts, 'P-042', 'correct horse'), true);
  assert.equal(authenticate(accounts, 'p-042', 'correct horse'), true);
  assert.equal(authenticate(accounts, 'P-042', 'wrong password'), false);
  assert.equal(authenticate(accounts, 'nobody', 'correct horse'), false);
});

test('explainFinding: rule-specific text, topic content, undefined for supplementary', () => {
  const base = { id: 'X', title: 't', severity: 'HIGH' as const, evidence: '', location: '', description: 'Host api.x.app uses HTTP.', recommendation: 'Use HTTPS.' };
  const ex = explainFinding({ ...base, ruleId: 'API-001', category: 'API_SECURITY', masvs: 'MASVS-NETWORK-1' })!;
  assert.equal(ex.topic, 'NETWORK');
  assert.match(ex.whatItMeans, /plain http:\/\/.*In this app: Host api\.x\.app/);
  assert.equal(ex.howToFix[0], 'Use HTTPS.');
  assert.ok(ex.references.includes('MASVS-NETWORK-1'));
  assert.equal(explainFinding({ ...base, ruleId: 'API-013', category: 'API_SECURITY' })!.topic, 'AUTH_SESSION');
  assert.equal(explainFinding({ ...base, ruleId: 'ZZ-999', category: 'WEBVIEW' })!.whatItMeans, base.description);
  assert.equal(explainFinding({ ...base, ruleId: 'WC-001', category: 'WEAK_CRYPTO' }), undefined);
});

test('learning report: CSV quoting with CRLF, HTML escaping, JSON separation', () => {
  let s = newLearnerState('P,"9"\nx', T0);
  s = recordChallengeAttempt(s, getChallenge('AUTH-QUIZ-1')!, PASS, T0).state;
  s = recordQuestionnaire(s, Object.fromEntries(QUESTIONNAIRE.items.map(i => [i.id, 5])), 'great, "really"', T0).state;
  const sum = summarize(s);

  const csv = learningReportCsv(sum);
  assert.ok(csv.startsWith('section,key,value\r\n'));
  assert.ok(csv.endsWith('\r\n'));
  assert.ok(csv.includes('summary,learner,"P,""9""\nx"\r\n'));
  assert.ok(csv.includes('questionnaire,comment,"great, ""really"""\r\n'));
  assert.ok(csv.includes('achievement,first-try,'));

  const html = learningReportHtml({ ...sum, learnerId: '<script>alert(1)</script>' });
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('Learning Performance Summary'));
  assert.ok(!/style=/.test(html));
  assert.ok(/class="lr-summary"/.test(html));
  assert.match(html, /do not certify/);

  const json = learningReportJson(sum) as { disclaimer: string; achievements: unknown[] };
  assert.match(json.disclaimer, /do not certify/);
  assert.equal(json.achievements.length, 2);
});
