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
exports.run = run;
/**
 * Runs inside the VS Code extension host (see runTest.ts). Uses plain assertions so no test
 * framework is needed in the extension host.
 */
const vscode = __importStar(require("vscode"));
const assert = __importStar(require("assert"));
const path = __importStar(require("path"));
const dashboardPanel_1 = require("../../report/dashboardPanel");
const fs = __importStar(require("fs"));
const models_1 = require("../../analyzer/models");
const hubPanel_1 = require("../../hub/hubPanel");
const learning_1 = require("../../learning");
const hubReceived = [];
const hubSent = [];
const proto = hubPanel_1.LearningHubPanel.prototype;
const realHandle = proto.handle;
const realPost = proto.post;
proto.handle = function (m) { hubReceived.push(m); return realHandle.call(this, m); };
proto.post = function (m) { hubSent.push(m); realPost.call(this, m); };
async function hub(m) {
    const from = hubSent.length;
    await hubPanel_1.LearningHubPanel.current.handle(m);
    return hubSent.slice(from);
}
const resultOf = (msgs) => msgs.find((x) => x.type === 'challengeResult');
const EXTENSION_ID = 'isentinel-research.isentinel';
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
async function waitFor(what, probe, timeoutMs = 20000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        const value = probe();
        if (value) {
            return value;
        }
        await sleep(100);
    }
    throw new Error(`Timed out waiting for ${what}`);
}
function lastReport() {
    return dashboardPanel_1.DashboardPanel.currentPanel?.lastReport ?? null;
}
const tests = [
    ['extension activates and registers its commands', async () => {
            const ext = vscode.extensions.getExtension(EXTENSION_ID);
            assert.ok(ext, 'extension not found');
            await ext.activate();
            const commands = await vscode.commands.getCommands(true);
            for (const id of ['isentinel.openDashboard', 'isentinel.analyze', 'isentinel.analyzeFolder', 'isentinel.analyzeWorkspace',
                'isentinel.scanSample', 'isentinel.scanSampleApk', 'isentinel.clearDiagnostics',
                'isentinel.openLearningHub', 'isentinel.setAiApiKey', 'isentinel.exportLearningReport', 'isentinel.logout']) {
                assert.ok(commands.includes(id), `missing command ${id}`);
            }
        }],
    ['learning hub webview loads three.js and its modules (posts ready)', async () => {
            await vscode.commands.executeCommand('isentinel.openLearningHub');
            await waitFor('hub panel', () => hubPanel_1.LearningHubPanel.current);
            await waitFor('ready from the hub webview', () => hubReceived.some(m => m.command === 'ready'), 30000);
        }],
    ['student registers, passes a quiz, fails then passes a fix challenge', async () => {
            const user = `it-${Date.now()}`;
            let out = await hub({ command: 'register', username: user, password: 'secret12' });
            assert.ok(out.some(m => m.type === 'session' && m.loggedIn), 'not logged in after register');
            assert.ok(out.some(m => m.type === 'state'), 'no state after register');
            const quiz = (0, learning_1.getChallenge)('NET-QUIZ-1');
            out = await hub({ command: 'submitQuiz', id: quiz.id, answers: quiz.questions.map(q => q.answer) });
            const q = resultOf(out);
            assert.ok(q.result.passed, 'correct quiz answers did not pass');
            assert.equal(q.award.pointsEarned, quiz.points + 15, 'quiz points + first-try bonus');
            const fix = (0, learning_1.getChallenge)('NET-FIX-1');
            await hub({ command: 'openChallenge', id: fix.id });
            const entry = vscode.window.activeTextEditor?.document.uri.fsPath ?? '';
            assert.ok(entry.endsWith(path.basename(fix.entryFile)), `entry file not opened: ${entry}`);
            const dir = entry.slice(0, entry.length - path.normalize(fix.entryFile).length);
            out = await hub({ command: 'submitFix', id: fix.id });
            assert.equal(resultOf(out).result.passed, false, 'vulnerable starter files passed');
            for (const f of fix.solution) {
                fs.writeFileSync(path.join(dir, f.path), f.content);
            }
            out = await hub({ command: 'submitFix', id: fix.id });
            const r = resultOf(out);
            assert.ok(r.result.passed, `solution did not pass: ${JSON.stringify(r.result.checks)}`);
            assert.equal(r.award.pointsEarned, fix.points, 'fix points (no first-try bonus on second attempt)');
            assert.ok(r.challenge.solution, 'solution not revealed after passing');
            out = await hub({ command: 'submitFix', id: fix.id });
            assert.equal(resultOf(out).award.pointsEarned, 0, 'points paid twice');
            const summary = (0, hubPanel_1.currentLearnerSummary)();
            assert.equal(summary.completedChallenges, 2);
            assert.equal(summary.attempts, 4);
        }],
    ['locked challenge is refused and a project scan is recorded for the learner', async () => {
            const out = await hub({ command: 'openChallenge', id: 'WV-FIX-2' });
            assert.ok(out.some(m => m.type === 'error'), 'locked challenge opened');
            const before = (0, hubPanel_1.currentLearnerSummary)().scans.length;
            await vscode.commands.executeCommand('isentinel.scanSampleApk');
            await waitFor('scan recorded', () => (0, hubPanel_1.currentLearnerSummary)().scans.length > before);
        }],
    ['dashboard opens', async () => {
            await vscode.commands.executeCommand('isentinel.openDashboard');
            await waitFor('dashboard panel', () => dashboardPanel_1.DashboardPanel.currentPanel);
        }],
    ['folder scan publishes findings to the Problems panel with correct lines', async () => {
            const folder = vscode.workspace.workspaceFolders[0].uri;
            await vscode.commands.executeCommand('isentinel.analyzeFolder', folder);
            const file = vscode.Uri.file(path.join(folder.fsPath, 'ios', 'VulnSource', 'NetworkManager.swift'));
            const diags = await waitFor('diagnostics', () => {
                const d = vscode.languages.getDiagnostics(file);
                return d.length > 0 ? d : null;
            });
            const aws = diags.find(d => d.code === 'HS-001');
            assert.ok(aws, 'HS-001 diagnostic missing');
            assert.equal(aws.range.start.line, 6, 'HS-001 should be on line 7 (0-based 6)');
            assert.equal(aws.source, 'iSentinel');
            assert.ok(!aws.message.includes('AKIAQ7R3Z5K2M8N4P6W1'), 'secret must not appear in the diagnostic');
            const report = lastReport();
            assert.ok(report, 'no report stored');
            assert.equal(report.inputKind, 'source-folder');
        }],
    ['clear command removes diagnostics', async () => {
            await vscode.commands.executeCommand('isentinel.clearDiagnostics');
            const all = vscode.languages.getDiagnostics().filter(([, d]) => d.some(x => x.source === 'iSentinel'));
            assert.equal(all.length, 0);
        }],
    ['sample IPA scan completes in the dashboard', async () => {
            await vscode.commands.executeCommand('isentinel.scanSample');
            const report = await waitFor('IPA report', () => {
                const r = lastReport();
                return r && r.inputKind === 'ipa' ? r : null;
            });
            assert.equal(report.appMetadata.appName, 'VulnApp');
            assert.ok(report.findings.some(f => f.ruleId === 'API-007'));
        }],
    ['sample APK scan completes in the dashboard', async () => {
            await vscode.commands.executeCommand('isentinel.scanSampleApk');
            const report = await waitFor('APK report', () => {
                const r = lastReport();
                return r && r.inputKind === 'apk' ? r : null;
            });
            assert.equal(report.appMetadata.bundleId, 'com.example.vulnapk');
            assert.ok(report.findings.some(f => f.ruleId === 'API-016'));
        }],
    ['settings are honoured (supplementary checks off)', async () => {
            const config = vscode.workspace.getConfiguration('isentinel');
            await config.update('includeSupplementaryChecks', false, vscode.ConfigurationTarget.Global);
            try {
                await vscode.commands.executeCommand('isentinel.scanSample');
                const report = await waitFor('report without supplementary checks', () => {
                    const r = lastReport();
                    return r && r.inputKind === 'ipa' && !r.includeSupplementary ? r : null;
                });
                // BIN-DBG (debug build in a Release scan) runs regardless of the supplementary toggle by design.
                assert.ok(report.findings.every(f => models_1.CORE_CATEGORIES.includes(f.category) || f.ruleId === 'BIN-DBG'));
            }
            finally {
                await config.update('includeSupplementaryChecks', undefined, vscode.ConfigurationTarget.Global);
            }
        }]
];
async function run() {
    let failed = 0;
    for (const [name, fn] of tests) {
        try {
            await fn();
            console.log(`  ✔ ${name}`);
        }
        catch (err) {
            failed++;
            console.error(`  ✖ ${name}\n    ${err.stack || err}`);
        }
    }
    console.log(`\n${tests.length - failed} passed, ${failed} failed`);
    if (failed > 0) {
        throw new Error(`${failed} integration test(s) failed`);
    }
}
//# sourceMappingURL=suite.js.map