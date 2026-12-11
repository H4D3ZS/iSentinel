import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { scanIPA, ScanOptions } from '../analyzer/scanner';
import { DEFAULT_EXCLUDED_DIRS } from '../analyzer/ipaExtractor';
import { FindingDiagnostics } from '../diagnostics';
import { Report, topicOf } from '../analyzer/models';
import { generateReportHtml, generateReportBody } from './reportTemplate';
import { learningReportHtml, learningReportJson, ruleIdOf } from '../learning';
import { currentLearnerSummary, recordLearnerEvent, recordLearnerScan } from '../hub/hubPanel';
import { compareScans } from '../hub/views';
import { readAiConfig, runAiRemediation } from '../remediation/reviewFlow';
import { generateDashboardHtml, WorkspaceIPA } from './dashboardTemplate';

export class DashboardPanel {
  public static currentPanel: DashboardPanel | undefined;
  /** Set by activate(); folder-scan findings are mirrored to the Problems panel. */
  public static diagnostics: FindingDiagnostics | undefined;
  /** Set by activate(); needed for AI remediation (secret storage, global storage). */
  public static context: vscode.ExtensionContext | undefined;
  /** Last report per input path in this session, for "resolved since last scan". */
  private static previousReports = new Map<string, Report>();
  private readonly panel: vscode.WebviewPanel;
  private readonly extensionUri: vscode.Uri;
  private disposables: vscode.Disposable[] = [];
  private lastReport: Report | null = null;
  private lastIpaPath: string | null = null;
  private currentMode: 'Release' | 'Debug' = 'Release';

  public static async createOrShow(
    extensionUri: vscode.Uri,
    initialIpaPath?: string,
    targetMode: 'Release' | 'Debug' = 'Release'
  ): Promise<DashboardPanel> {
    const column = vscode.window.activeTextEditor
      ? vscode.window.activeTextEditor.viewColumn || vscode.ViewColumn.One
      : vscode.ViewColumn.One;

    if (DashboardPanel.currentPanel) {
      DashboardPanel.currentPanel.panel.reveal(column);
      if (initialIpaPath) {
        await DashboardPanel.currentPanel.startScan(initialIpaPath, targetMode);
      }
      return DashboardPanel.currentPanel;
    }

    const panel = vscode.window.createWebviewPanel(
      'isentinelDashboard',
      'iSentinel Security Scanner',
      column,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [extensionUri]
      }
    );

    DashboardPanel.currentPanel = new DashboardPanel(panel, extensionUri);

    if (initialIpaPath) {
      await DashboardPanel.currentPanel.startScan(initialIpaPath, targetMode);
    }

    return DashboardPanel.currentPanel;
  }

  private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri) {
    this.panel = panel;
    this.extensionUri = extensionUri;

    this.initHtml();

    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);

    this.panel.webview.onDidReceiveMessage(
      async (message) => {
        switch (message.command) {
          case 'browseFile':
            await this.handleBrowseFile(message.mode || 'Release');
            break;
          case 'browseFolder':
            await this.handleBrowseFolder(message.mode || 'Release');
            break;
          case 'scanSample':
            await this.handleScanSample(message.mode || 'Release');
            break;
          case 'scanSampleApk': {
            const apk = path.join(this.extensionUri.fsPath, 'out', 'test-fixtures', 'VulnApp.apk');
            if (fs.existsSync(apk)) {
              await this.startScan(apk, message.mode || 'Release');
            } else {
              vscode.window.showErrorMessage('iSentinel: Sample VulnApp.apk not found. Run "npm run fixtures".');
            }
            break;
          }
          case 'openInBrowser':
            await this.openReportInBrowser();
            break;
          case 'scanPath':
            if (message.ipaPath) {
              await this.startScan(message.ipaPath, message.mode || 'Release');
            }
            break;
          case 'exportHtml':
            await this.exportHtmlReport();
            break;
          case 'exportJson':
            await this.exportJsonReport();
            break;
          case 'exportCsv':
            await this.exportCsvReport();
            break;
          case 'rescan':
            if (this.lastIpaPath) {
              await this.startScan(this.lastIpaPath, message.mode || this.currentMode);
            }
            break;
          case 'showUpload':
            this.panel.webview.postMessage({ type: 'showUpload' });
            break;
          case 'openLearningHub':
            await vscode.commands.executeCommand('isentinel.openLearningHub');
            break;
          case 'explainFinding': {
            const f = this.lastReport?.findings[message.index];
            if (f) { recordLearnerEvent('finding_explained', ruleIdOf(f), `Explained ${ruleIdOf(f)}`); }
            break;
          }
          case 'aiFix':
            await this.handleAiFix(message.index);
            break;
        }
      },
      null,
      this.disposables
    );
  }

  private async initHtml(): Promise<void> {
    const sampleIpaPath = this.resolveSampleIpaPath();
    const workspaceIpas = await this.findWorkspaceIpas();
    const sampleApk = fs.existsSync(path.join(this.extensionUri.fsPath, 'out', 'test-fixtures', 'VulnApp.apk'));
    this.panel.webview.html = generateDashboardHtml(sampleIpaPath, workspaceIpas, sampleApk);
  }

  private resolveSampleIpaPath(): string | undefined {
    const candidatePath = path.join(this.extensionUri.fsPath, 'out', 'test-fixtures', 'VulnApp.ipa');
    if (fs.existsSync(candidatePath)) {
      return candidatePath;
    }
    return undefined;
  }

  private async findWorkspaceIpas(): Promise<WorkspaceIPA[]> {
    const results: WorkspaceIPA[] = [];
    try {
      const uris = await vscode.workspace.findFiles('**/*.{ipa,apk}', '**/{node_modules,out,build}/**', 8);
      for (const uri of uris) {
        try {
          const stat = fs.statSync(uri.fsPath);
          const sizeKb = (stat.size / 1024).toFixed(1);
          results.push({
            label: vscode.workspace.asRelativePath(uri),
            fsPath: uri.fsPath,
            sizeFormatted: `${sizeKb} KB`
          });
        } catch {
          // ignore stat errors
        }
      }
    } catch {
      // ignore workspace search errors
    }
    return results;
  }

  private async handleBrowseFile(mode: 'Release' | 'Debug'): Promise<void> {
    const result = await vscode.window.showOpenDialog({
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: false,
      filters: { 'Android / iOS app or source ZIP': ['apk', 'ipa', 'zip'] },
      title: `iSentinel: Select an .apk, .ipa or source .zip to Analyze (${mode} Mode)`
    });

    if (result && result.length > 0) {
      await this.startScan(result[0].fsPath, mode);
    }
  }

  private async handleBrowseFolder(mode: 'Release' | 'Debug'): Promise<void> {
    const result = await vscode.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri,
      title: `iSentinel: Select a Source Folder to Analyze (${mode} Mode)`
    });

    if (result && result.length > 0) {
      await this.startScan(result[0].fsPath, mode);
    }
  }

  private async handleScanSample(mode: 'Release' | 'Debug'): Promise<void> {
    const samplePath = this.resolveSampleIpaPath();
    if (!samplePath) {
      vscode.window.showErrorMessage('iSentinel: Sample VulnApp.ipa fixture not found in out/test-fixtures.');
      return;
    }
    await this.startScan(samplePath, mode);
  }

  public async startScan(ipaPath: string, mode: 'Release' | 'Debug'): Promise<void> {
    this.lastIpaPath = ipaPath;
    this.currentMode = mode;
    const ipaName = path.basename(ipaPath);

    // Switch webview to scanning console
    this.panel.webview.postMessage({
      type: 'startScan',
      ipaName,
      mode
    });

    const config = vscode.workspace.getConfiguration('isentinel');
    const scanOptions: ScanOptions = {
      targetMode: mode,
      includeSupplementary: config.get<boolean>('includeSupplementaryChecks', true),
      excludedDirs: [...DEFAULT_EXCLUDED_DIRS, ...config.get<string[]>('excludedFolders', [])]
    };

    try {
      const report = await scanIPA(
        ipaPath,
        ({ stage, percent }) => {
          this.panel.webview.postMessage({
            type: 'progress',
            stage,
            percent
          });
        },
        scanOptions
      );

      this.lastReport = report;
      if (report.sourceRoot) {
        DashboardPanel.diagnostics?.publish(report, scanOptions);
      }

      // Remediation feedback: compare with the previous scan of the same input in this session.
      const previous = DashboardPanel.previousReports.get(ipaPath);
      const delta = previous ? compareScans(previous, report) : undefined;
      for (const key of delta?.resolved ?? []) {
        recordLearnerEvent('finding_resolved', `${ipaPath}:${key}`, `Resolved ${key.split(':')[0]}`);
      }
      DashboardPanel.previousReports.set(ipaPath, report);
      recordLearnerScan(report);

      // Generate report markup
      const reportHtml = generateReportBody(report, {
        interactive: true,
        rescan: delta && { resolved: delta.resolved.length, stillPresent: delta.stillPresent, added: delta.added }
      });

      this.panel.webview.postMessage({
        type: 'reportReady',
        reportHtml,
        report
      });

      const crit = report.severitySummary.critical;
      const high = report.severitySummary.high;
      if (crit > 0) {
        vscode.window.showWarningMessage(
          `iSentinel: ${report.findings.length} findings (${crit} critical, ${high} high). Risk: ${report.riskLevel}`
        );
      } else {
        vscode.window.showInformationMessage(
          `iSentinel: Scan complete for ${report.appMetadata.appName}. Risk Score: ${report.riskScore}/100`
        );
      }

    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown analysis error';
      vscode.window.showErrorMessage(`iSentinel analysis failed: ${msg}`);
      this.panel.webview.postMessage({
        type: 'progress',
        stage: `Analysis Error: ${msg}`,
        percent: 100
      });
    }
  }

  private async handleAiFix(index: number): Promise<void> {
    const report = this.lastReport;
    const f = report?.findings[index];
    const context = DashboardPanel.context;
    if (!report || !f || !report.sourceRoot || !context) { return; }
    const result = await runAiRemediation(context, f, report.sourceRoot);
    if (result.outcome === 'applied' || result.outcome === 'rejected') {
      recordLearnerEvent('ai_proposal_reviewed', `${report.ipaPath}:${ruleIdOf(f)}:${f.file ?? ''}`, `Reviewed AI fix for ${ruleIdOf(f)}`);
    }
    if (result.outcome === 'applied' && this.lastIpaPath) {
      await this.startScan(this.lastIpaPath, this.currentMode);
    } else if (result.outcome === 'error') {
      vscode.window.showErrorMessage(`iSentinel AI fix: ${result.message}`);
    } else if (result.outcome === 'unavailable' && result.message && (await readAiConfig(context)).provider !== 'none') {
      // With provider "none", runAiRemediation already showed how to turn AI fixes on.
      vscode.window.showWarningMessage(`iSentinel: ${result.message}`);
    }
  }

  /** Learning summary fragment for exports when a learner is logged in. */
  private learningHtml(): string | undefined {
    const summary = currentLearnerSummary();
    return summary ? learningReportHtml(summary) : undefined;
  }

  private async exportHtmlReport(): Promise<void> {
    if (!this.lastReport) {
      vscode.window.showWarningMessage('No report available to export.');
      return;
    }

    const uri = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(
        path.join(
          path.dirname(this.lastReport.ipaPath),
          `isentinel-report-${this.lastReport.appMetadata.appName}-${Date.now()}.html`
        )
      ),
      filters: { 'HTML Files': ['html'] }
    });

    if (uri) {
      const html = generateReportHtml(this.lastReport, this.learningHtml());
      fs.writeFileSync(uri.fsPath, html, 'utf-8');
      const choice = await vscode.window.showInformationMessage(
        `Report exported to ${path.basename(uri.fsPath)}`,
        'Open in Browser (Print to PDF)'
      );
      if (choice) {
        await vscode.env.openExternal(uri);
      }
    }
  }

  /** Writes the report to a temp file and opens it in the default browser, where it can be printed to PDF. */
  private async openReportInBrowser(): Promise<void> {
    if (!this.lastReport) {
      vscode.window.showWarningMessage('No report available.');
      return;
    }
    const file = path.join(require('os').tmpdir(), `isentinel-report-${Date.now()}.html`);
    fs.writeFileSync(file, generateReportHtml(this.lastReport, this.learningHtml()), 'utf-8');
    await vscode.env.openExternal(vscode.Uri.file(file));
  }

  private async exportJsonReport(): Promise<void> {
    if (!this.lastReport) {
      vscode.window.showWarningMessage('No report available to export.');
      return;
    }

    const uri = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(
        path.join(
          path.dirname(this.lastReport.ipaPath),
          `isentinel-report-${this.lastReport.appMetadata.appName}-${Date.now()}.json`
        )
      ),
      filters: { 'JSON Files': ['json'] }
    });

    if (uri) {
      const summary = currentLearnerSummary();
      const data = {
        ...this.lastReport,
        findings: this.lastReport.findings.map(f => ({ ...f, topic: topicOf(f) ?? null })),
        ...(summary ? { learning: learningReportJson(summary) } : {})
      };
      fs.writeFileSync(uri.fsPath, JSON.stringify(data, null, 2), 'utf-8');
      vscode.window.showInformationMessage(`JSON data exported to ${path.basename(uri.fsPath)}`);
    }
  }

  private async exportCsvReport(): Promise<void> {
    if (!this.lastReport) {
      vscode.window.showWarningMessage('No report available to export.');
      return;
    }

    const uri = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(
        path.join(
          path.dirname(this.lastReport.ipaPath),
          `isentinel-findings-${this.lastReport.appMetadata.appName}-${Date.now()}.csv`
        )
      ),
      filters: { 'CSV Files': ['csv'] }
    });

    if (uri) {
      const headers = ['ID', 'Rule', 'Severity', 'Confidence', 'Category', 'Topic', 'Title', 'CWE', 'OWASP', 'MASVS', 'File', 'Line', 'Location', 'Description', 'Evidence', 'Recommendation'];
      const rows = this.lastReport.findings.map(f => [
        `"${f.id}"`,
        `"${f.ruleId || ''}"`,
        `"${f.severity}"`,
        `"${f.confidence || ''}"`,
        `"${f.category}"`,
        `"${topicOf(f) ?? ''}"`,
        `"${f.title.replace(/"/g, '""')}"`,
        `"${(f.cwe || '').replace(/"/g, '""')}"`,
        `"${(f.owasp || '').replace(/"/g, '""')}"`,
        `"${(f.masvs || '').replace(/"/g, '""')}"`,
        `"${(f.file || '').replace(/"/g, '""')}"`,
        `"${f.line ?? ''}"`,
        `"${f.location.replace(/"/g, '""')}"`,
        `"${f.description.replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`,
        `"${f.evidence.replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`,
        `"${f.recommendation.replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`
      ].join(','));
      const csvContent = [headers.join(','), ...rows].join('\r\n');
      fs.writeFileSync(uri.fsPath, csvContent, 'utf-8');
      vscode.window.showInformationMessage(`CSV exported to ${path.basename(uri.fsPath)}`);
    }
  }

  private dispose(): void {
    DashboardPanel.currentPanel = undefined;
    this.panel.dispose();
    while (this.disposables.length) {
      const d = this.disposables.pop();
      if (d) { d.dispose(); }
    }
  }
}
