import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { Report } from '../analyzer/models';
import { generateReportHtml } from './reportTemplate';

export class ReportPanel {
  private static currentPanel: ReportPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private report: Report;
  private disposables: vscode.Disposable[] = [];

  public static show(extensionUri: vscode.Uri, report: Report): ReportPanel {
    const column = vscode.ViewColumn.Beside;

    if (ReportPanel.currentPanel) {
      ReportPanel.currentPanel.report = report;
      ReportPanel.currentPanel.update();
      ReportPanel.currentPanel.panel.reveal(column);
      return ReportPanel.currentPanel;
    }

    const panel = vscode.window.createWebviewPanel(
      'isentinelReport',
      `iSentinel: ${report.appMetadata.appName}`,
      column,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [extensionUri]
      }
    );

    ReportPanel.currentPanel = new ReportPanel(panel, report);
    return ReportPanel.currentPanel;
  }

  private constructor(panel: vscode.WebviewPanel, report: Report) {
    this.panel = panel;
    this.report = report;

    this.update();

    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);

    this.panel.webview.onDidReceiveMessage(
      async (message) => {
        if (message.command === 'export') {
          await this.exportReport();
        }
      },
      null,
      this.disposables
    );
  }

  private update(): void {
    this.panel.title = `iSentinel: ${this.report.appMetadata.appName}`;
    this.panel.webview.html = generateReportHtml(this.report);
  }

  private async exportReport(): Promise<void> {
    const uri = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(
        path.join(
          path.dirname(this.report.ipaPath),
          `isentinel-report-${this.report.appMetadata.appName}-${Date.now()}.html`
        )
      ),
      filters: { 'HTML Files': ['html'] }
    });

    if (uri) {
      const html = generateReportHtml(this.report);
      fs.writeFileSync(uri.fsPath, html, 'utf-8');
      vscode.window.showInformationMessage(`Report exported to ${path.basename(uri.fsPath)}`);
    }
  }

  private dispose(): void {
    ReportPanel.currentPanel = undefined;
    this.panel.dispose();
    while (this.disposables.length) {
      const d = this.disposables.pop();
      if (d) { d.dispose(); }
    }
  }
}
