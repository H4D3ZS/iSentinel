/**
 * Learning Hub controller (UI module -> Secure Coding Challenge, Remediation Feedback,
 * Gamification & Progress Monitoring -> Data Storage). All assessment and scoring runs here;
 * the webview (media/hub/*) only renders HubState and sends HubRequests.
 */
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { randomBytes } from 'crypto';
import { Report } from '../analyzer/models';
import {
  AwardOutcome, LearnerEventType, LearnerState, LearnerSummary, assessFixChallenge, assessQuiz, authenticate,
  createAccount, getChallenge, learningHtmlDocument, learningReportCsv, learningReportHtml, learningReportJson,
  materializeChallenge, recordChallengeAttempt, recordEvent, recordKnowledgeTest, recordQuestionnaire, recordScan,
  scoreKnowledgeTest, summarize
} from '../learning';
import { readAiConfig } from '../remediation/reviewFlow';
import { generateHubHtml } from './hubTemplate';
import { AwardView, HubMessage, HubRequest } from './protocol';
import { HubStore } from './store';
import { buildHubState, toChallengeView } from './views';

const SESSION_KEY = 'isentinel.session';

let ctx: vscode.ExtensionContext | undefined;
let store: HubStore | undefined;
let session: string | undefined;

/** Called once from activate(): restores the session if its account still exists. */
export function initLearning(context: vscode.ExtensionContext): void {
  ctx = context;
  store = new HubStore(context.globalStorageUri.fsPath);
  const saved = context.globalState.get<string>(SESSION_KEY);
  session = saved && store.loadAccounts().some(a => a.username === saved) ? saved : undefined;
}

export function currentLearner(): string | undefined {
  return session;
}

/** Summary of the logged-in learner, for report exports; undefined when nobody is logged in. */
export function currentLearnerSummary(): LearnerSummary | undefined {
  return session && store ? summarize(store.loadLearner(session)) : undefined;
}

async function setSession(username: string | undefined): Promise<void> {
  session = username;
  await ctx?.globalState.update(SESSION_KEY, username);
}

export async function logout(): Promise<void> {
  await setSession(undefined);
  LearningHubPanel.current?.postSession();
}

const toAward = (o: AwardOutcome): AwardView => ({ pointsEarned: o.pointsEarned, newAchievements: o.newAchievements, levelUp: o.levelUp });

/** Loads, updates and saves the learner; tells the hub when it is open (award only when `reason` is given). */
function update(reason: string | undefined, fn: (s: LearnerState) => AwardOutcome): AwardOutcome | undefined {
  if (!session || !store) { return undefined; }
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
export function recordLearnerEvent(type: LearnerEventType, key: string, detail?: string): AwardOutcome | undefined {
  return update(detail ?? type, s => recordEvent(s, type, key, undefined, detail));
}

/** Records a project scan for the logged-in learner. No-op without a session. */
export function recordLearnerScan(report: Report): AwardOutcome | undefined {
  return update(`Scanned ${report.appMetadata.appName}`, s => recordScan(s, report));
}

/** Learning Performance Summary export (HTML is a standalone, print-friendly document). */
export async function exportLearningReport(format: 'html' | 'json' | 'csv'): Promise<void> {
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
  if (!uri) { return; }
  const content = format === 'json'
    ? JSON.stringify({ generatedAt: new Date().toISOString(), ...learningReportJson(summary) }, null, 2)
    : format === 'csv' ? learningReportCsv(summary) : learningHtmlDocument(summary);
  fs.writeFileSync(uri.fsPath, content, 'utf8');
  vscode.window.showInformationMessage(`iSentinel: learning report saved to ${path.basename(uri.fsPath)}.`);
}

export class LearningHubPanel {
  static current: LearningHubPanel | undefined;
  private readonly disposables: vscode.Disposable[] = [];

  static createOrShow(context: vscode.ExtensionContext): LearningHubPanel {
    if (!store) { initLearning(context); }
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

  private constructor(private readonly panel: vscode.WebviewPanel, private readonly context: vscode.ExtensionContext) {
    const w = panel.webview;
    const uri = (...p: string[]) => w.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, ...p)).toString();
    w.html = generateHubHtml({
      cspSource: w.cspSource,
      nonce: randomBytes(16).toString('base64'),
      threeUri: uri('node_modules', 'three', 'build', 'three.module.min.js'),
      addonsBaseUri: uri('node_modules', 'three', 'examples', 'jsm') + '/',
      scriptUri: uri('media', 'hub', 'hub.js'), // entry module; it imports game.js
      styleUri: uri('media', 'hub', 'hub.css')
    });
    panel.onDidDispose(() => this.dispose(), null, this.disposables);
    w.onDidReceiveMessage((m: HubRequest) => this.handle(m).catch(err =>
      this.post({ type: 'error', message: err instanceof Error ? err.message : String(err) })), null, this.disposables);
  }

  post(msg: HubMessage): void {
    void this.panel.webview.postMessage(msg);
  }

  postSession(error?: string): void {
    if (session) {
      this.post({ type: 'session', loggedIn: true, username: session });
    } else {
      this.post({ type: 'session', loggedIn: false, hasAccounts: (store?.loadAccounts().length ?? 0) > 0, error });
    }
  }

  async postState(state?: LearnerState): Promise<void> {
    if (!session || !store) { return; }
    const aiConfigured = (await readAiConfig(this.context)).provider !== 'none';
    this.post({ type: 'state', state: buildHubState(state ?? store.loadLearner(session), aiConfigured) });
  }

  private async login(username: string): Promise<void> {
    await setSession(username);
    this.postSession();
    await this.postState();
  }

  private async handle(m: HubRequest): Promise<void> {
    const s = store!;
    switch (m.command) {
      case 'ready':
        this.postSession();
        await this.postState();
        return;
      case 'login': {
        const accounts = s.loadAccounts();
        const account = accounts.find(a => a.username.toLowerCase() === String(m.username).toLowerCase());
        if (!account || !authenticate(accounts, m.username, m.password)) {
          this.postSession('Wrong username or password.');
          return;
        }
        await this.login(account.username);
        return;
      }
      case 'register':
        try {
          s.saveAccounts(createAccount(s.loadAccounts(), m.username, m.password));
        } catch (e) {
          this.postSession((e as Error).message);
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
        if (cmd) { await vscode.commands.executeCommand(cmd); }
        return;
      }
      case 'submitTest':
      case 'submitQuestionnaire': {
        try {
          m.command === 'submitTest'
            ? update(m.phase === 'pre' ? 'Pre-test completed' : 'Post-test completed', st => recordKnowledgeTest(st, m.phase, scoreKnowledgeTest(m.answers)))
            : update('Questionnaire completed', st => recordQuestionnaire(st, m.ratings, m.comment));
        } catch (e) {
          this.post({ type: 'error', message: (e as Error).message });
        }
        return;
      }
      case 'exportLearning':
        await exportLearningReport(m.format);
        return;
    }
  }

  private async challengeAction(user: string, m: Extract<HubRequest, { id: string }>): Promise<void> {
    const s = store!;
    const ch = getChallenge(m.id);
    if (!ch) {
      this.post({ type: 'error', message: `Unknown challenge ${m.id}.` });
      return;
    }
    const state = s.loadLearner(user);
    if (toChallengeView(ch, state).locked) {
      this.post({ type: 'error', message: 'Pass an introductory challenge of this topic first to unlock this one.' });
      return;
    }
    const dir = s.challengeDir(user, ch.id);

    if (m.command === 'openChallenge') {
      if (ch.kind === 'fix') {
        if (!fs.existsSync(dir)) { materializeChallenge(ch, dir); }
        if (ch.entryFile) {
          await vscode.window.showTextDocument(vscode.Uri.file(path.join(dir, ch.entryFile)), { viewColumn: vscode.ViewColumn.Beside, preview: false });
        }
      }
      this.post({ type: 'challengeOpened', id: ch.id, file: ch.kind === 'fix' ? ch.entryFile : undefined });
      return;
    }

    if (m.command === 'resetChallenge') {
      if (ch.kind !== 'fix') { return; }
      const ok = await vscode.window.showWarningMessage(`Reset "${ch.title}"? Your edits in this challenge will be replaced with the starting files.`, { modal: true }, 'Reset');
      if (ok !== 'Reset') { return; }
      await saveDirtyIn(dir); // so the editors reload the reset files instead of keeping stale edits
      materializeChallenge(ch, dir);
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
      result = await assessFixChallenge(ch, dir);
    } else {
      result = assessQuiz(ch, m.answers);
    }
    // challengeResult carries the award, so no separate award message.
    const outcome = update(undefined, st => recordChallengeAttempt(st, ch, result))!;
    this.post({ type: 'challengeResult', id: ch.id, result, award: toAward(outcome), challenge: toChallengeView(ch, outcome.state) });
    if (result.passed) {
      vscode.window.showInformationMessage(`iSentinel: "${ch.title}" passed${outcome.pointsEarned ? ` (+${outcome.pointsEarned} points)` : ''}.`);
    }
  }

  private dispose(): void {
    LearningHubPanel.current = undefined;
    while (this.disposables.length) { this.disposables.pop()?.dispose(); }
  }
}

async function saveDirtyIn(dir: string): Promise<void> {
  const root = path.resolve(dir) + path.sep;
  const dirty = vscode.workspace.textDocuments.filter(d => d.isDirty && path.resolve(d.uri.fsPath).toLowerCase().startsWith(root.toLowerCase()));
  await Promise.all(dirty.map(d => d.save()));
}
