import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { DashboardPanel } from './report/dashboardPanel';
import { FindingDiagnostics } from './diagnostics';
import { LearningHubPanel, currentLearner, exportLearningReport, initLearning, logout } from './hub/hubPanel';
import { setApiKeyCommand } from './remediation/reviewFlow';

function currentMode(): 'Release' | 'Debug' {
  return vscode.workspace.getConfiguration('isentinel').get<'Release' | 'Debug'>('defaultMode', 'Release');
}

export function activate(context: vscode.ExtensionContext) {
  const diagnostics = new FindingDiagnostics();
  DashboardPanel.diagnostics = diagnostics;
  DashboardPanel.context = context;
  initLearning(context);

  // Command: Open iSentinel Security Dashboard (Main Entry Point)
  const openDashboardCommand = vscode.commands.registerCommand('isentinel.openDashboard', async () => {
    await DashboardPanel.createOrShow(context.extensionUri);
  });

  // Command: Analyze an .apk, .ipa or source-code .zip (Explorer context menu or Command Palette)
  const analyzeCommand = vscode.commands.registerCommand('isentinel.analyze', async (fileUri?: vscode.Uri) => {
    if (fileUri && /\.(apk|ipa|zip)$/i.test(fileUri.fsPath)) {
      await DashboardPanel.createOrShow(context.extensionUri, fileUri.fsPath, currentMode());
      return;
    }
    const result = await vscode.window.showOpenDialog({
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: false,
      filters: { 'Android / iOS app or source ZIP': ['apk', 'ipa', 'zip'] },
      title: 'iSentinel: Select an .apk, .ipa or source .zip to Analyze'
    });

    if (result && result.length > 0) {
      await DashboardPanel.createOrShow(context.extensionUri, result[0].fsPath, currentMode());
    } else {
      // If user didn't pick a file, still show the dashboard upload UI
      await DashboardPanel.createOrShow(context.extensionUri);
    }
  });

  // Command: Analyze a source folder; findings with a file and line also go to the Problems panel
  const analyzeFolderCommand = vscode.commands.registerCommand('isentinel.analyzeFolder', async (folderUri?: vscode.Uri) => {
    let folder = folderUri?.fsPath;
    if (!folder) {
      const folders = vscode.workspace.workspaceFolders ?? [];
      if (folders.length === 1) {
        folder = folders[0].uri.fsPath;
      } else if (folders.length > 1) {
        const picked = await vscode.window.showWorkspaceFolderPick({ placeHolder: 'Select a workspace folder to scan' });
        folder = picked?.uri.fsPath;
      } else {
        const result = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, title: 'iSentinel: Select a Source Folder' });
        folder = result?.[0]?.fsPath;
      }
    }
    if (folder && fs.existsSync(folder) && fs.statSync(folder).isDirectory()) {
      await DashboardPanel.createOrShow(context.extensionUri, folder, currentMode());
    }
  });

  // Command: Scan an app package found in the workspace
  const analyzeWorkspaceCommand = vscode.commands.registerCommand('isentinel.analyzeWorkspace', async () => {
    const ipaFiles = await vscode.workspace.findFiles('**/*.{ipa,apk}', '**/node_modules/**', 20);

    if (ipaFiles.length === 0) {
      vscode.window.showInformationMessage('No .apk or .ipa files found in the workspace. Opening iSentinel Dashboard...');
      await DashboardPanel.createOrShow(context.extensionUri);
      return;
    }

    if (ipaFiles.length === 1) {
      await DashboardPanel.createOrShow(context.extensionUri, ipaFiles[0].fsPath, currentMode());
      return;
    }

    const items = ipaFiles.map(uri => ({
      label: vscode.workspace.asRelativePath(uri),
      uri
    }));

    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: 'Select an app package to analyze',
      title: 'iSentinel: Choose an .apk or .ipa from the Workspace'
    });

    if (selected) {
      await DashboardPanel.createOrShow(context.extensionUri, selected.uri.fsPath, currentMode());
    }
  });

  // Command: Quick Scan Sample VulnApp.apk
  const scanSampleApkCommand = vscode.commands.registerCommand('isentinel.scanSampleApk', async () => {
    const samplePath = path.join(context.extensionUri.fsPath, 'out', 'test-fixtures', 'VulnApp.apk');
    if (fs.existsSync(samplePath)) {
      await DashboardPanel.createOrShow(context.extensionUri, samplePath, 'Release');
    } else {
      vscode.window.showErrorMessage('Sample VulnApp.apk fixture not found. Run "npm run fixtures".');
    }
  });

  // Command: Quick Scan Sample VulnApp.ipa
  const scanSampleCommand = vscode.commands.registerCommand('isentinel.scanSample', async () => {
    const samplePath = path.join(context.extensionUri.fsPath, 'out', 'test-fixtures', 'VulnApp.ipa');
    if (fs.existsSync(samplePath)) {
      await DashboardPanel.createOrShow(context.extensionUri, samplePath, 'Release');
    } else {
      vscode.window.showErrorMessage('Sample VulnApp.ipa fixture not found. Run "npm run fixtures".');
    }
  });

  const clearDiagnosticsCommand = vscode.commands.registerCommand('isentinel.clearDiagnostics', () => {
    diagnostics.clear();
  });

  const openHubCommand = vscode.commands.registerCommand('isentinel.openLearningHub', () => {
    LearningHubPanel.createOrShow(context);
  });

  const setAiKeyCommand = vscode.commands.registerCommand('isentinel.setAiApiKey', () => setApiKeyCommand(context));

  const exportLearningCommand = vscode.commands.registerCommand('isentinel.exportLearningReport', async () => {
    if (!currentLearner()) {
      LearningHubPanel.createOrShow(context);
      vscode.window.showInformationMessage('iSentinel: log in to the Learning Hub first, then export your learning report.');
      return;
    }
    const format = await vscode.window.showQuickPick(['html', 'json', 'csv'], { placeHolder: 'Learning report format' });
    if (format) { await exportLearningReport(format as 'html' | 'json' | 'csv'); }
  });

  const logoutCommand = vscode.commands.registerCommand('isentinel.logout', async () => {
    await logout();
    vscode.window.showInformationMessage('iSentinel: logged out of the Learning Hub.');
  });

  const academyItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99);
  academyItem.command = 'isentinel.openLearningHub';
  academyItem.text = '$(mortar-board) Academy';
  academyItem.tooltip = 'Open the iSentinel Learning Hub';
  academyItem.show();

  // Persistent Status Bar Item: Always 1-click away at the bottom left
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBarItem.command = 'isentinel.openDashboard';
  statusBarItem.text = '$(shield) iSentinel';
  statusBarItem.tooltip = 'Open the iSentinel security dashboard';
  statusBarItem.show();

  context.subscriptions.push(
    diagnostics,
    openDashboardCommand,
    analyzeCommand,
    analyzeFolderCommand,
    analyzeWorkspaceCommand,
    scanSampleCommand,
    scanSampleApkCommand,
    clearDiagnosticsCommand,
    statusBarItem,
    openHubCommand,
    setAiKeyCommand,
    exportLearningCommand,
    logoutCommand,
    academyItem
  );
}

export function deactivate() {}
