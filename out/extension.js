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
function activate(context) {
    // Command: Open iSentinel Security Dashboard (Main Entry Point)
    const openDashboardCommand = vscode.commands.registerCommand('isentinel.openDashboard', async () => {
        await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri);
    });
    // Command: Analyze IPA (via Explorer context menu or Command Palette)
    const analyzeCommand = vscode.commands.registerCommand('isentinel.analyze', async (fileUri) => {
        if (fileUri && fileUri.fsPath.endsWith('.ipa')) {
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri, fileUri.fsPath);
        }
        else {
            const result = await vscode.window.showOpenDialog({
                canSelectFiles: true,
                canSelectFolders: false,
                canSelectMany: false,
                filters: { 'iOS Application': ['ipa'] },
                title: 'iSentinel: Select iOS IPA to Analyze'
            });
            if (result && result.length > 0) {
                await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri, result[0].fsPath);
            }
            else {
                // If user didn't pick a file, still show the dashboard upload UI
                await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri);
            }
        }
    });
    // Command: Scan Workspace IPAs
    const analyzeWorkspaceCommand = vscode.commands.registerCommand('isentinel.analyzeWorkspace', async () => {
        const ipaFiles = await vscode.workspace.findFiles('**/*.ipa', '**/node_modules/**', 10);
        if (ipaFiles.length === 0) {
            vscode.window.showInformationMessage('No .ipa files found in the workspace. Opening iSentinel Dashboard...');
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri);
            return;
        }
        if (ipaFiles.length === 1) {
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri, ipaFiles[0].fsPath);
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
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri, selected.uri.fsPath);
        }
    });
    // Command: Quick Scan Sample VulnApp.ipa
    const scanSampleCommand = vscode.commands.registerCommand('isentinel.scanSample', async () => {
        const samplePath = path.join(context.extensionUri.fsPath, 'out', 'test-fixtures', 'VulnApp.ipa');
        if (fs.existsSync(samplePath)) {
            await dashboardPanel_1.DashboardPanel.createOrShow(context.extensionUri, samplePath, 'Release');
        }
        else {
            vscode.window.showErrorMessage('Sample VulnApp.ipa fixture not found.');
        }
    });
    // Persistent Status Bar Item: Always 1-click away at the bottom left
    const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    statusBarItem.command = 'isentinel.openDashboard';
    statusBarItem.text = '$(shield) iSentinel: Scan IPA';
    statusBarItem.tooltip = 'Click to open iSentinel iOS Security Scanner';
    statusBarItem.show();
    context.subscriptions.push(openDashboardCommand, analyzeCommand, analyzeWorkspaceCommand, scanSampleCommand, statusBarItem);
}
function deactivate() { }
//# sourceMappingURL=extension.js.map