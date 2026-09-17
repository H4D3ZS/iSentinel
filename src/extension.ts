import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { DashboardPanel } from './report/dashboardPanel';

export function activate(context: vscode.ExtensionContext) {
  // Command: Open iSentinel Security Dashboard (Main Entry Point)
  const openDashboardCommand = vscode.commands.registerCommand('isentinel.openDashboard', async () => {
    await DashboardPanel.createOrShow(context.extensionUri);
  });

  // Command: Analyze IPA (via Explorer context menu or Command Palette)
  const analyzeCommand = vscode.commands.registerCommand('isentinel.analyze', async (fileUri?: vscode.Uri) => {
    if (fileUri && fileUri.fsPath.endsWith('.ipa')) {
      await DashboardPanel.createOrShow(context.extensionUri, fileUri.fsPath);
    } else {
      const result = await vscode.window.showOpenDialog({
        canSelectFiles: true,
        canSelectFolders: false,
        canSelectMany: false,
        filters: { 'iOS Application': ['ipa'] },
        title: 'iSentinel: Select iOS IPA to Analyze'
      });

      if (result && result.length > 0) {
        await DashboardPanel.createOrShow(context.extensionUri, result[0].fsPath);
      } else {
        // If user didn't pick a file, still show the dashboard upload UI
        await DashboardPanel.createOrShow(context.extensionUri);
      }
    }
  });

  // Command: Scan Workspace IPAs
  const analyzeWorkspaceCommand = vscode.commands.registerCommand('isentinel.analyzeWorkspace', async () => {
    const ipaFiles = await vscode.workspace.findFiles('**/*.ipa', '**/node_modules/**', 10);

    if (ipaFiles.length === 0) {
      vscode.window.showInformationMessage('No .ipa files found in the workspace. Opening iSentinel Dashboard...');
      await DashboardPanel.createOrShow(context.extensionUri);
      return;
    }

    if (ipaFiles.length === 1) {
      await DashboardPanel.createOrShow(context.extensionUri, ipaFiles[0].fsPath);
      return;
    }

    const items = ipaFiles.map(uri => ({
      label: vscode.workspace.asRelativePath(uri),
      uri
    }));

    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: 'Select an IPA file to analyze',
      title: 'iSentinel: Choose IPA from Workspace'
    });

    if (selected) {
      await DashboardPanel.createOrShow(context.extensionUri, selected.uri.fsPath);
    }
  });

  // Command: Quick Scan Sample VulnApp.ipa
  const scanSampleCommand = vscode.commands.registerCommand('isentinel.scanSample', async () => {
    const samplePath = path.join(context.extensionUri.fsPath, 'out', 'test-fixtures', 'VulnApp.ipa');
    if (fs.existsSync(samplePath)) {
      await DashboardPanel.createOrShow(context.extensionUri, samplePath, 'Release');
    } else {
      vscode.window.showErrorMessage('Sample VulnApp.ipa fixture not found.');
    }
  });

  // Persistent Status Bar Item: Always 1-click away at the bottom left
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBarItem.command = 'isentinel.openDashboard';
  statusBarItem.text = '$(shield) iSentinel: Scan IPA';
  statusBarItem.tooltip = 'Click to open iSentinel iOS Security Scanner';
  statusBarItem.show();

  context.subscriptions.push(
    openDashboardCommand,
    analyzeCommand,
    analyzeWorkspaceCommand,
    scanSampleCommand,
    statusBarItem
  );
}

export function deactivate() {}
