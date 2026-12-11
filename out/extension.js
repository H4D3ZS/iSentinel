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
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const dashboardPanel_1 = require("./report/dashboardPanel");
const diagnostics_1 = require("./diagnostics");
const hubPanel_1 = require("./hub/hubPanel");
const reviewFlow_1 = require("./remediation/reviewFlow");
function currentMode() {
    return vscode.workspace.getConfiguration('isentinel').get('defaultMode', 'Release');
}
function activate(context) {
    const diagnostics = new diagnostics_1.FindingDiagnostics();
    dashboardPanel_1.DashboardPanel.diagnostics = diagnostics;
    dashboardPanel_1.DashboardPanel.context = context;
    (0, hubPanel_1.initLearning)(context);
    // Command: Open iSentinel Security Dashboard (Main Entry Point)
    const openDashboardCommand = vscode.commands.registerCommand('isentinel.openDashboard', async () => {
        await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri);
    });
    // Command: Analyze an .apk, .ipa or source-code .zip (Explorer context menu or Command Palette)
    const analyzeCommand = vscode.commands.registerCommand('isentinel.analyze', async (fileUri) => {
        if (fileUri && /\.(apk|ipa|zip)$/i.test(fileUri.fsPath)) {
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri, fileUri.fsPath, currentMode());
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
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri, result[0].fsPath, currentMode());
        }
        else {
            // If user didn't pick a file, still show the dashboard upload UI
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri);
        }
    });
    // Command: Analyze a source folder; findings with a file and line also go to the Problems panel
    const analyzeFolderCommand = vscode.commands.registerCommand('isentinel.analyzeFolder', async (folderUri) => {
        let folder = folderUri?.fsPath;
        if (!folder) {
            const folders = vscode.workspace.workspaceFolders ?? [];
            if (folders.length === 1) {
                folder = folders[0].uri.fsPath;
            }
            else if (folders.length > 1) {
                const picked = await vscode.window.showWorkspaceFolderPick({ placeHolder: 'Select a workspace folder to scan' });
                folder = picked?.uri.fsPath;
            }
            else {
                const result = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, title: 'iSentinel: Select a Source Folder' });
                folder = result?.[0]?.fsPath;
            }
        }
        if (folder && fs.existsSync(folder) && fs.statSync(folder).isDirectory()) {
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri, folder, currentMode());
        }
    });
    // Command: Scan an app package found in the workspace
    const analyzeWorkspaceCommand = vscode.commands.registerCommand('isentinel.analyzeWorkspace', async () => {
        const ipaFiles = await vscode.workspace.findFiles('**/*.{ipa,apk}', '**/node_modules/**', 20);
        if (ipaFiles.length === 0) {
            vscode.window.showInformationMessage('No .apk or .ipa files found in the workspace. Opening iSentinel Dashboard...');
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri);
            return;
        }
        if (ipaFiles.length === 1) {
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri, ipaFiles[0].fsPath, currentMode());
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
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri, selected.uri.fsPath, currentMode());
        }
    });
    // Command: Quick Scan Sample VulnApp.apk
    const scanSampleApkCommand = vscode.commands.registerCommand('isentinel.scanSampleApk', async () => {
        const samplePath = path.join(context.extensionUri.fsPath, 'out', 'test-fixtures', 'VulnApp.apk');
        if (fs.existsSync(samplePath)) {
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri, samplePath, 'Release');
        }
        else {
            vscode.window.showErrorMessage('Sample VulnApp.apk fixture not found. Run "npm run fixtures".');
        }
    });
    // Command: Quick Scan Sample VulnApp.ipa
    const scanSampleCommand = vscode.commands.registerCommand('isentinel.scanSample', async () => {
        const samplePath = path.join(context.extensionUri.fsPath, 'out', 'test-fixtures', 'VulnApp.ipa');
        if (fs.existsSync(samplePath)) {
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri, samplePath, 'Release');
        }
        else {
            vscode.window.showErrorMessage('Sample VulnApp.ipa fixture not found. Run "npm run fixtures".');
        }
    });
    const clearDiagnosticsCommand = vscode.commands.registerCommand('isentinel.clearDiagnostics', () => {
        diagnostics.clear();
    });
    const openHubCommand = vscode.commands.registerCommand('isentinel.openLearningHub', () => {
        hubPanel_1.LearningHubPanel.createOrShow(context);
    });
    const setAiKeyCommand = vscode.commands.registerCommand('isentinel.setAiApiKey', () => (0, reviewFlow_1.setApiKeyCommand)(context));
    const exportLearningCommand = vscode.commands.registerCommand('isentinel.exportLearningReport', async () => {
        if (!(0, hubPanel_1.currentLearner)()) {
            hubPanel_1.LearningHubPanel.createOrShow(context);
            vscode.window.showInformationMessage('iSentinel: log in to the Learning Hub first, then export your learning report.');
            return;
        }
        const format = await vscode.window.showQuickPick(['html', 'json', 'csv'], { placeHolder: 'Learning report format' });
        if (format) {
            await (0, hubPanel_1.exportLearningReport)(format);
        }
    });
    const logoutCommand = vscode.commands.registerCommand('isentinel.logout', async () => {
        await (0, hubPanel_1.logout)();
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
    context.subscriptions.push(diagnostics, openDashboardCommand, analyzeCommand, analyzeFolderCommand, analyzeWorkspaceCommand, scanSampleCommand, scanSampleApkCommand, clearDiagnosticsCommand, statusBarItem, openHubCommand, setAiKeyCommand, exportLearningCommand, logoutCommand, academyItem);
}
function deactivate() { }
//# sourceMappingURL=extension.js.map