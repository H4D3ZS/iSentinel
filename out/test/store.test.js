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
/**
 * Data Storage Module and hub read-model tests (run with "npm test").
 */
const node_test_1 = require("node:test");
const assert = __importStar(require("node:assert/strict"));
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const learning_1 = require("../learning");
const store_1 = require("../hub/store");
const views_1 = require("../hub/views");
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-store-'));
process.on('exit', () => fs.rmSync(tmpRoot, { recursive: true, force: true }));
const freshStore = (name) => new store_1.HubStore(path.join(tmpRoot, name));
const PASS = { passed: true, checks: [{ ok: true, message: 'ok' }], remaining: [] };
(0, node_test_1.test)('store: accounts and learner state round-trip; missing files give empty defaults', () => {
    const store = freshStore('roundtrip');
    assert.deepEqual(store.loadAccounts(), []);
    assert.equal(store.loadLearner('Alice01').learnerId, 'Alice01');
    const accounts = (0, learning_1.createAccount)([], 'Alice01', 'secret123');
    store.saveAccounts(accounts);
    assert.deepEqual(store.loadAccounts(), accounts);
    const state = (0, learning_1.recordChallengeAttempt)((0, learning_1.newLearnerState)('Alice01'), learning_1.CHALLENGES[0], PASS).state;
    store.saveLearner('Alice01', state);
    assert.deepEqual(store.loadLearner('alice01'), state, 'usernames are case-insensitive on disk');
    assert.ok(fs.existsSync(path.join(store.root, 'learners', 'alice01.json')));
});
(0, node_test_1.test)('store: a corrupt file is backed up, never silently dropped', () => {
    const store = freshStore('corrupt');
    fs.mkdirSync(store.root, { recursive: true });
    fs.writeFileSync(path.join(store.root, 'accounts.json'), '{not json');
    assert.deepEqual(store.loadAccounts(), []);
    const files = fs.readdirSync(store.root);
    assert.ok(!files.includes('accounts.json'));
    const backup = files.find(f => f.startsWith('accounts.json.corrupt-'));
    assert.ok(backup, 'backup created');
    assert.equal(fs.readFileSync(path.join(store.root, backup), 'utf8'), '{not json');
    // Valid JSON of the wrong shape is treated the same way.
    fs.mkdirSync(path.join(store.root, 'learners'), { recursive: true });
    fs.writeFileSync(path.join(store.root, 'learners', 'bob.json'), '{"events": 3}');
    assert.deepEqual(store.loadLearner('bob').events, []);
    assert.ok(fs.readdirSync(path.join(store.root, 'learners')).some(f => f.startsWith('bob.json.corrupt-')));
});
(0, node_test_1.test)('store: atomic writes leave no temp files; unsafe names are refused', () => {
    const store = freshStore('atomic');
    store.saveAccounts([]);
    store.saveAccounts((0, learning_1.createAccount)([], 'carol', 'secret123'));
    store.saveLearner('carol', (0, learning_1.newLearnerState)('carol'));
    const all = [...fs.readdirSync(store.root), ...fs.readdirSync(path.join(store.root, 'learners'))];
    assert.deepEqual(all.filter(f => f.includes('.tmp-')), []);
    assert.throws(() => store.challengeDir('../evil', 'X'));
    assert.throws(() => store.challengeDir('...', 'X'));
    assert.equal(store.challengeDir('Carol', 'AS-FIX-1'), path.join(store.root, 'challenges', 'carol', 'as-fix-1'));
});
(0, node_test_1.test)('views: quiz answers stripped, solution hidden until passed, lock rule', () => {
    const quiz = learning_1.CHALLENGES.find(c => c.kind === 'quiz');
    const fresh = (0, learning_1.newLearnerState)('dave');
    const view = (0, views_1.toChallengeView)(quiz, fresh);
    for (const q of view.questions ?? []) {
        assert.deepEqual(Object.keys(q).sort(), ['code', 'options', 'prompt']);
    }
    assert.equal(view.debrief, undefined);
    assert.equal(view.solution, undefined);
    assert.equal(view.completed, false);
    const hub = (0, views_1.buildHubState)(fresh, false);
    assert.ok(!JSON.stringify(hub).includes('"answer"'), 'no answer keys anywhere in HubState');
    assert.ok(!JSON.stringify(hub).includes('"explanation"'));
    for (const c of hub.challenges) {
        assert.equal(c.locked, c.difficulty > 1);
    }
    const intro = learning_1.CHALLENGES.find(c => c.difficulty === 1 && learning_1.CHALLENGES.some(o => o.topic === c.topic && o.difficulty > 1));
    const passed = (0, learning_1.recordChallengeAttempt)(fresh, intro, PASS).state;
    const after = (0, views_1.buildHubState)(passed, false);
    const introView = after.challenges.find(c => c.id === intro.id);
    assert.equal(introView.completed, true);
    assert.equal(introView.attempts, 1);
    assert.equal(introView.debrief, intro.debrief);
    assert.deepEqual(introView.solution, intro.solution);
    for (const c of after.challenges.filter(v => v.difficulty > 1)) {
        assert.equal(c.locked, c.topic !== intro.topic, `${c.id} lock follows its topic`);
    }
});
(0, node_test_1.test)('views: compareScans counts resolved, still present and new core findings', () => {
    const f = (ruleId, file, severity = 'HIGH') => ({ id: ruleId, ruleId, category: 'HARDCODED_SECRET', title: ruleId, severity, description: '', evidence: '', location: '', recommendation: '', file });
    const report = (findings) => ({ findings });
    const before = report([f('HS-001', 'a.kt'), f('HS-002', 'b.kt'), f('HS-003', 'c.kt', 'INFO')]);
    const after = report([f('HS-002', 'b.kt'), f('HS-004', 'd.kt')]);
    assert.deepEqual((0, views_1.compareScans)(before, after), { resolved: ['HS-001:a.kt'], stillPresent: 1, added: 1 });
});
//# sourceMappingURL=store.test.js.map