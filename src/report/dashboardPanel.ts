import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { scanIPA } from '../analyzer/scanner';
import { Report } from '../analyzer/models';
import { generateReportHtml, generateReportBody } from './reportTemplate';
import { generateDashboardHtml, WorkspaceIPA } from './dashboardTemplate';

export class DashboardPanel {
  public static currentPanel: DashboardPanel | undefined;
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
          case 'scanSample':
            await this.handleScanSample(message.mode || 'Release');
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
        }
      },
      null,
      this.disposables
    );
  }

  private async initHtml(): Promise<void> {
    const sampleIpaPath = this.resolveSampleIpaPath();
    const workspaceIpas = await this.findWorkspaceIpas();
    this.panel.webview.html = generateDashboardHtml(sampleIpaPath, workspaceIpas);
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
      const uris = await vscode.workspace.findFiles('**/*.ipa', '**/node_modules/**', 5);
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
      filters: { 'iOS Application': ['ipa'] },
      title: `iSentinel: Select IPA to Analyze (${mode} Mode)`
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
        { targetMode: mode }
      );

      this.lastReport = report;

      // Generate report markup
      const reportHtml = generateReportBody(report);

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
      const html = generateReportHtml(this.lastReport);
      fs.writeFileSync(uri.fsPath, html, 'utf-8');
      vscode.window.showInformationMessage(`Report exported to ${path.basename(uri.fsPath)}`);
    }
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
      fs.writeFileSync(uri.fsPath, JSON.stringify(this.lastReport, null, 2), 'utf-8');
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
      const headers = ['ID', 'Severity', 'Category', 'Title', 'CWE', 'OWASP', 'Location', 'Description', 'Evidence', 'Recommendation'];
      const rows = this.lastReport.findings.map(f => [
        `"${f.id}"`,
        `"${f.severity}"`,
        `"${f.category}"`,
        `"${f.title.replace(/"/g, '""')}"`,
        `"${(f.cwe || '').replace(/"/g, '""')}"`,
        `"${(f.owasp || '').replace(/"/g, '""')}"`,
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
