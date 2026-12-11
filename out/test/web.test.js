"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const assert = __importStar(require("node:assert/strict"));
const learning_1 = require("../learning");
const server_1 = require("../web/server");
const SECRET = 'x'.repeat(40);
function memoryStore() {
    const rows = new Map();
    const seen = new Map();
    return {
        async touchPresence(u, pose) { seen.set(u.toLowerCase(), { name: u, pose, at: Date.now() }); },
        async listPresence(ms) { return [...seen.values()].filter(p => Date.now() - p.at < ms).map(({ name, pose }) => ({ name, pose })); },
        async listLearners() { return [...rows.values()].map(r => ({ name: r.account.username, state: structuredClone(r.state) })); },
        async hasUsers() { return rows.size > 0; },
        async get(u) { const r = rows.get(u.toLowerCase()); return r && structuredClone(r); },
        async create(u) { if (rows.has(u.account.username.toLowerCase())) {
            return false;
        } rows.set(u.account.username.toLowerCase(), structuredClone(u)); return true; },
        async saveState(u, s) { rows.get(u.toLowerCase()).state = structuredClone(s); }
    };
}
const find = (ms, type) => ms.find(m => m.type === type);
(0, node_test_1.test)('web: tokens verify, expire and resist tampering', () => {
    const now = new Date('2026-11-26T00:00:00Z');
    const t = (0, server_1.issueToken)(SECRET, 'P-0042', now);
    assert.equal((0, server_1.verifyToken)(SECRET, t, now), 'P-0042');
    assert.equal((0, server_1.verifyToken)('y'.repeat(40), t, now), undefined);
    assert.equal((0, server_1.verifyToken)(SECRET, t.replace(/^[^.]+/, Buffer.from('admin').toString('base64url')), now), undefined);
    assert.equal((0, server_1.verifyToken)(SECRET, t, new Date('2027-01-01T00:00:00Z')), undefined);
});
(0, node_test_1.test)('web: register, quiz, fix with edited files, export; bad paths and sessions refused', async () => {
    const opts = { store: memoryStore(), secret: SECRET };
    const call = (request, token) => (0, server_1.handleWeb)({ request, token }, opts);
    let r = await call({ command: 'register', username: 'P-0042', password: 'secret12' });
    const token = r.token;
    assert.ok(token && find(r.messages, 'session')?.loggedIn);
    r = await call({ command: 'register', username: 'p-0042', password: 'secret12' });
    assert.match(find(r.messages, 'session').loggedIn === false ? find(r.messages, 'session').error : '', /taken/);
    r = await call({ command: 'login', username: 'P-0042', password: 'wrong-pass' });
    assert.equal(r.token, undefined);
    const quiz = learning_1.CHALLENGES.find(c => c.kind === 'quiz' && c.difficulty === 1);
    r = await call({ command: 'submitQuiz', id: quiz.id, answers: quiz.questions.map(q => q.answer) }, token);
    assert.equal(find(r.messages, 'challengeResult').result.passed, true);
    const fix = learning_1.CHALLENGES.find(c => c.kind === 'fix' && c.difficulty === 1);
    r = await call({ command: 'openChallenge', id: fix.id }, token);
    assert.deepEqual(find(r.messages, 'challengeOpened').files, fix.files);
    r = await call({ command: 'submitFix', id: fix.id, files: fix.files }, token);
    assert.equal(find(r.messages, 'challengeResult').result.passed, false);
    r = await call({ command: 'submitFix', id: fix.id, files: fix.solution }, token);
    assert.equal(find(r.messages, 'challengeResult').result.passed, true);
    r = await call({ command: 'submitFix', id: fix.id, files: [{ path: '../../etc/passwd', content: 'x' }] }, token);
    assert.match(find(r.messages, 'error').message, /not part of this challenge/);
    r = await call({ command: 'exportLearning', format: 'csv' }, token);
    assert.match(find(r.messages, 'download').filename, /^isentinel-learning-P-0042-.*\.csv$/);
    r = await call({ command: 'assessProject', source: 'file', upload: { name: 'a.exe', data: 'AA==' } }, token);
    assert.match(find(r.messages, 'error').message, /apk, \.ipa and \.zip/);
    r = await call({ command: 'submitQuiz', id: quiz.id, answers: [] }, 'forged.token.value');
    assert.equal(r.token, null);
    assert.ok(find(r.messages, 'error'));
});
(0, node_test_1.test)('web: demo accounts are rebuilt on entry, reserved, and have no usable password', async () => {
    const fs = await Promise.resolve().then(() => __importStar(require('fs')));
    const opts = { store: memoryStore(), secret: SECRET, sampleApk: fs.readFileSync(require.resolve('../test-fixtures/VulnApp.apk')) };
    const call = (request, token) => (0, server_1.handleWeb)({ request, token }, opts);
    const summary = (r) => find(r.messages, 'state').state.summary;
    assert.equal(summary(await call({ command: 'demoLogin', profile: 'demo-new' })).completedChallenges, 0);
    const mid = summary(await call({ command: 'demoLogin', profile: 'demo-mid' }));
    assert.equal(mid.completedChallenges, 5);
    assert.ok(mid.pretest && !mid.posttest && mid.failedAttempts > 0 && mid.scans.length === 1);
    let r = await call({ command: 'demoLogin', profile: 'demo-pro' });
    const pro = summary(r);
    assert.equal(pro.completedChallenges, 14);
    assert.ok(pro.posttest && pro.questionnaire && pro.posttest.score > pro.pretest.score);
    // A visitor's progress in a demo account is wiped the next time anyone enters it.
    const quiz = learning_1.CHALLENGES.find(c => c.id === 'NET-QUIZ-1');
    await call({ command: 'submitQuiz', id: quiz.id, answers: quiz.questions.map(q => q.answer) }, (await call({ command: 'demoLogin', profile: 'demo-new' })).token);
    assert.equal(summary(await call({ command: 'demoLogin', profile: 'demo-new' })).completedChallenges, 0);
    r = await call({ command: 'register', username: 'demo-x', password: 'secret12' });
    assert.match(find(r.messages, 'session').error, /reserved/);
    r = await call({ command: 'login', username: 'demo-pro', password: 'secret12' });
    assert.equal(r.token, undefined);
    r = await call({ command: 'demoLogin', profile: 'admin' });
    assert.match(find(r.messages, 'error').message, /Unknown demo/);
});
(0, node_test_1.test)('web: multiplayer presence and leaderboard', async () => {
    const opts = { store: memoryStore(), secret: SECRET };
    const call = (request, token) => (0, server_1.handleWeb)({ request, token }, opts);
    const a = (await call({ command: 'register', username: 'ann', password: 'secret12' })).token;
    const b = (await call({ command: 'register', username: 'ben', password: 'secret12' })).token;
    await call({ command: 'demoLogin', profile: 'demo-new' });
    await call({ command: 'presence', pose: { x: 1, y: 2, z: 3, yaw: 0.5, anim: 'Walking' } }, a);
    let r = await call({ command: 'presence' }, b); // Classic view: online, not drawn
    const players = find(r.messages, 'players');
    assert.equal(players.online, 2);
    assert.deepEqual(players.players, [{ name: 'ann', x: 1, y: 2, z: 3, yaw: 0.5, anim: 'Walking' }]);
    await call({ command: 'presence', pose: { x: 1e9, y: 0, z: 0, yaw: 0, anim: 'Walking' } }, b);
    r = await call({ command: 'presence' }, a);
    assert.deepEqual(find(r.messages, 'players').players, [], 'an out-of-world pose is dropped');
    r = await call({ command: 'presence' }, 'forged.token.x');
    assert.ok(!find(r.messages, 'players'));
    const quiz = learning_1.CHALLENGES.find(c => c.id === 'NET-QUIZ-1');
    await call({ command: 'submitQuiz', id: quiz.id, answers: quiz.questions.map(q => q.answer) }, b);
    r = await call({ command: 'leaderboard' }, a);
    const rows = find(r.messages, 'leaderboard').rows;
    assert.deepEqual(rows.map(x => x.name), ['ben', 'ann'], 'ranked by points; demo accounts hidden from real learners');
    assert.ok(rows[1].you && rows[0].online && rows[0].sealed === 1);
});
//# sourceMappingURL=web.test.js.map