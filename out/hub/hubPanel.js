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
exports.LearningHubPanel = void 0;
exports.initLearning = initLearning;
exports.currentLearner = currentLearner;
exports.currentLearnerSummary = currentLearnerSummary;
exports.logout = logout;
exports.recordLearnerEvent = recordLearnerEvent;
exports.recordLearnerScan = recordLearnerScan;
exports.exportLearningReport = exportLearningReport;
/**
 * Learning Hub controller (UI module -> Secure Coding Challenge, Remediation Feedback,
 * Gamification & Progress Monitoring -> Data Storage). All assessment and scoring runs here;
 * the webview (media/hub/*) only renders HubState and sends HubRequests.
 */
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const crypto_1 = require("crypto");
const learning_1 = require("../learning");
const reviewFlow_1 = require("../remediation/reviewFlow");
const hubTemplate_1 = require("./hubTemplate");
const store_1 = require("./store");
const views_1 = require("./views");
const SESSION_KEY = 'isentinel.session';
let ctx;
let store;
let session;
/** Called once from activate(): restores the session if its account still exists. */
function initLearning(context) {
    ctx = context;
    store = new store_1.HubStore(context.globalStorageUri.fsPath);
    const saved = context.globalState.get(SESSION_KEY);
    session = saved && store.loadAccounts().some(a => a.username === saved) ? saved : undefined;
}
function currentLearner() {
    return session;
}
/** Summary of the logged-in learner, for report exports; undefined when nobody is logged in. */
function currentLearnerSummary() {
    return session && store ? (0, learning_1.summarize)(store.loadLearner(session)) : undefined;
}
async function setSession(username) {
    session = username;
    await ctx?.globalState.update(SESSION_KEY, username);
}
async function logout() {
    await setSession(undefined);
    LearningHubPanel.current?.postSession();
}
const toAward = (o) => ({ pointsEarned: o.pointsEarned, newAchievements: o.newAchievements, levelUp: o.levelUp });
/** Loads, updates and saves the learner; tells the hub when it is open (award only when `reason` is given). */
function update(reason, fn) {
    if (!session || !store) {
        return undefined;
    }
    const outcome = fn(store.loadLearner(session));
    store.saveLearner(session, outcome.state);
    const hub = LearningHubPanel.current;
    if (hub) {
        if (reason && (outcome.pointsEarned > 0 || outcome.newAchievements.length > 0)) {
            hub.post({ type: 'award', reason, award: toAward(outcome) });
        }
        void hub.postState(outcome.state);
    }
    return outcome;
}
/** Awards a learning event from elsewhere (dashboard). No-op without a session. */
function recordLearnerEvent(type, key, detail) {
    return update(detail ?? type, s => (0, learning_1.recordEvent)(s, type, key, undefined, detail));
}
/** Records a project scan for the logged-in learner. No-op without a session. */
function recordLearnerScan(report) {
    return update(`Scanned ${report.appMetadata.appName}`, s => (0, learning_1.recordScan)(s, report));
}
/** Learning Performance Summary export (HTML is a standalone, print-friendly document). */
async function exportLearningReport(format) {
    const summary = currentLearnerSummary();
    if (!summary) {
        vscode.window.showWarningMessage('iSentinel: log in to the Learning Hub to export a learning report.');
        return;
    }
    const date = new Date().toISOString().slice(0, 10);
    const base = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? os.homedir();
    const uri = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.file(path.join(base, `isentinel-learning-${summary.learnerId}-${date}.${format}`)),
        filters: { [format.toUpperCase()]: [format] }
    });
    if (!uri) {
        return;
    }
    const content = format === 'json'
        ? JSON.stringify({ generatedAt: new Date().toISOString(), ...(0, learning_1.learningReportJson)(summary) }, null, 2)
        : format === 'csv' ? (0, learning_1.learningReportCsv)(summary) : (0, learning_1.learningHtmlDocument)(summary);
    fs.writeFileSync(uri.fsPath, content, 'utf8');
    vscode.window.showInformationMessage(`iSentinel: learning report saved to ${path.basename(uri.fsPath)}.`);
}
class LearningHubPanel {
    static createOrShow(context) {
        if (!store) {
            initLearning(context);
        }
        if (LearningHubPanel.current) {
            LearningHubPanel.current.panel.reveal();
            return LearningHubPanel.current;
        }
        const panel = vscode.window.createWebviewPanel('isentinelHub', 'iSentinel Academy', vscode.ViewColumn.One, {
            enableScripts: true,
            retainContextWhenHidden: true,
            localResourceRoots: [
                vscode.Uri.joinPath(context.extensionUri, 'media'),
                vscode.Uri.joinPath(context.extensionUri, 'node_modules', 'three')
            ]
        });
        LearningHubPanel.current = new LearningHubPanel(panel, context);
        return LearningHubPanel.current;
    }
    constructor(panel, context) {
        this.panel = panel;
        this.context = context;
        this.disposables = [];
        const w = panel.webview;
        const uri = (...p) => w.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, ...p)).toString();
        w.html = (0, hubTemplate_1.generateHubHtml)({
            cspSource: w.cspSource,
            nonce: (0, crypto_1.randomBytes)(16).toString('base64'),
            threeUri: uri('node_modules', 'three', 'build', 'three.module.min.js'),
            addonsBaseUri: uri('node_modules', 'three', 'examples', 'jsm') + '/',
            scriptUri: uri('media', 'hub', 'hub.js'), // entry module; it imports game.js
            styleUri: uri('media', 'hub', 'hub.css')
        });
        panel.onDidDispose(() => this.dispose(), null, this.disposables);
        w.onDidReceiveMessage((m) => this.handle(m).catch(err => this.post({ type: 'error', message: err instanceof Error ? err.message : String(err) })), null, this.disposables);
    }
    post(msg) {
        void this.panel.webview.postMessage(msg);
    }
    postSession(error) {
        if (session) {
            this.post({ type: 'session', loggedIn: true, username: session });
        }
        else {
            this.post({ type: 'session', loggedIn: false, hasAccounts: (store?.loadAccounts().length ?? 0) > 0, error });
        }
    }
    async postState(state) {
        if (!session || !store) {
            return;
        }
        const aiConfigured = (await (0, reviewFlow_1.readAiConfig)(this.context)).provider !== 'none';
        this.post({ type: 'state', state: (0, views_1.buildHubState)(state ?? store.loadLearner(session), aiConfigured) });
    }
    async login(username) {
        await setSession(username);
        this.postSession();
        await this.postState();
    }
    async handle(m) {
        const s = store;
        switch (m.command) {
            case 'ready':
                this.postSession();
                await this.postState();
                return;
            case 'login': {
                const accounts = s.loadAccounts();
                const account = accounts.find(a => a.username.toLowerCase() === String(m.username).toLowerCase());
                if (!account || !(0, learning_1.authenticate)(accounts, m.username, m.password)) {
                    this.postSession('Wrong username or password.');
                    return;
                }
                await this.login(account.username);
                return;
            }
            case 'register':
                try {
                    s.saveAccounts((0, learning_1.createAccount)(s.loadAccounts(), m.username, m.password));
                }
                catch (e) {
                    this.postSession(e.message);
                    return;
                }
                await this.login(m.username);
                return;
            case 'logout':
                await logout();
                return;
            case 'openSecurityDashboard':
                await vscode.commands.executeCommand('isentinel.openDashboard');
                return;
            case 'openSettings':
                await vscode.commands.executeCommand('workbench.action.openSettings', 'isentinel');
                return;
        }
        // Everything below is a learning action and needs an authenticated user.
        const user = session;
        if (!user) {
            this.post({ type: 'error', message: 'Log in to continue.' });
            this.postSession();
            return;
        }
        switch (m.command) {
            case 'openChallenge':
            case 'resetChallenge':
            case 'submitFix':
            case 'submitQuiz':
                return this.challengeAction(user, m);
            case 'assessProject': {
                const cmd = { folder: 'isentinel.analyzeFolder', file: 'isentinel.analyze', sample: 'isentinel.scanSampleApk' }[m.source];
                if (cmd) {
                    await vscode.commands.executeCommand(cmd);
                }
                return;
            }
            case 'submitTest':
            case 'submitQuestionnaire': {
                try {
                    m.command === 'submitTest'
                        ? update(m.phase === 'pre' ? 'Pre-test completed' : 'Post-test completed', st => (0, learning_1.recordKnowledgeTest)(st, m.phase, (0, learning_1.scoreKnowledgeTest)(m.answers)))
                        : update('Questionnaire completed', st => (0, learning_1.recordQuestionnaire)(st, m.ratings, m.comment));
                }
                catch (e) {
                    this.post({ type: 'error', message: e.message });
                }
                return;
            }
            case 'exportLearning':
                await exportLearningReport(m.format);
                return;
        }
    }
    async challengeAction(user, m) {
        const s = store;
        const ch = (0, learning_1.getChallenge)(m.id);
        if (!ch) {
            this.post({ type: 'error', message: `Unknown challenge ${m.id}.` });
            return;
        }
        const state = s.loadLearner(user);
        if ((0, views_1.toChallengeView)(ch, state).locked) {
            this.post({ type: 'error', message: 'Pass an introductory challenge of this topic first to unlock this one.' });
            return;
        }
        const dir = s.challengeDir(user, ch.id);
        if (m.command === 'openChallenge') {
            if (ch.kind === 'fix') {
                if (!fs.existsSync(dir)) {
                    (0, learning_1.materializeChallenge)(ch, dir);
                }
                if (ch.entryFile) {
                    await vscode.window.showTextDocument(vscode.Uri.file(path.join(dir, ch.entryFile)), { viewColumn: vscode.ViewColumn.Beside, preview: false });
                }
            }
            this.post({ type: 'challengeOpened', id: ch.id, file: ch.kind === 'fix' ? ch.entryFile : undefined });
            return;
        }
        if (m.command === 'resetChallenge') {
            if (ch.kind !== 'fix') {
                return;
            }
            const ok = await vscode.window.showWarningMessage(`Reset "${ch.title}"? Your edits in this challenge will be replaced with the starting files.`, { modal: true }, 'Reset');
            if (ok !== 'Reset') {
                return;
            }
            await saveDirtyIn(dir); // so the editors reload the reset files instead of keeping stale edits
            (0, learning_1.materializeChallenge)(ch, dir);
            this.post({ type: 'challengeOpened', id: ch.id, file: ch.entryFile });
            return;
        }
        let result;
        if (m.command === 'submitFix') {
            if (!fs.existsSync(dir)) {
                this.post({ type: 'error', message: 'Open the challenge first to create its files.' });
                return;
            }
            this.post({ type: 'busy', message: 'Scanning your fix...' });
            await saveDirtyIn(dir);
            result = await (0, learning_1.assessFixChallenge)(ch, dir);
        }
        else {
            result = (0, learning_1.assessQuiz)(ch, m.answers);
        }
        // challengeResult carries the award, so no separate award message.
        const outcome = update(undefined, st => (0, learning_1.recordChallengeAttempt)(st, ch, result));
        this.post({ type: 'challengeResult', id: ch.id, result, award: toAward(outcome), challenge: (0, views_1.toChallengeView)(ch, outcome.state) });
        if (result.passed) {
            vscode.window.showInformationMessage(`iSentinel: "${ch.title}" passed${outcome.pointsEarned ? ` (+${outcome.pointsEarned} points)` : ''}.`);
        }
    }
    dispose() {
        LearningHubPanel.current = undefined;
        while (this.disposables.length) {
            this.disposables.pop()?.dispose();
        }
    }
}
exports.LearningHubPanel = LearningHubPanel;
async function saveDirtyIn(dir) {
    const root = path.resolve(dir) + path.sep;
    const dirty = vscode.workspace.textDocuments.filter(d => d.isDirty && path.resolve(d.uri.fsPath).toLowerCase().startsWith(root.toLowerCase()));
    await Promise.all(dirty.map(d => d.save()));
}
//# sourceMappingURL=hubPanel.js.map