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
exports.DashboardPanel = void 0;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const scanner_1 = require("../analyzer/scanner");
const reportTemplate_1 = require("./reportTemplate");
const dashboardTemplate_1 = require("./dashboardTemplate");
class DashboardPanel {
    static async createOrShow(extensionUri, initialIpaPath, targetMode = 'Release') {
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
        const panel = vscode.window.createWebviewPanel('isentinelDashboard', 'iSentinel Security Scanner', column, {
            enableScripts: true,
            retainContextWhenHidden: true,
            localResourceRoots: [extensionUri]
        });
        DashboardPanel.currentPanel = new DashboardPanel(panel, extensionUri);
        if (initialIpaPath) {
            await DashboardPanel.currentPanel.startScan(initialIpaPath, targetMode);
        }
        return DashboardPanel.currentPanel;
    }
    constructor(panel, extensionUri) {
        this.disposables = [];
        this.lastReport = null;
        this.lastIpaPath = null;
        this.currentMode = 'Release';
        this.panel = panel;
        this.extensionUri = extensionUri;
        this.initHtml();
        this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
        this.panel.webview.onDidReceiveMessage(async (message) => {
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
        }, null, this.disposables);
    }
    async initHtml() {
        const sampleIpaPath = this.resolveSampleIpaPath();
        const workspaceIpas = await this.findWorkspaceIpas();
        this.panel.webview.html = (0, dashboardTemplate_1.generateDashboardHtml)(sampleIpaPath, workspaceIpas);
    }
    resolveSampleIpaPath() {
        const candidatePath = path.join(this.extensionUri.fsPath, 'out', 'test-fixtures', 'VulnApp.ipa');
        if (fs.existsSync(candidatePath)) {
            return candidatePath;
        }
        return undefined;
    }
    async findWorkspaceIpas() {
        const results = [];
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
                }
                catch {
                    // ignore stat errors
                }
            }
        }
        catch {
            // ignore workspace search errors
        }
        return results;
    }
    async handleBrowseFile(mode) {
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
    async handleScanSample(mode) {
        const samplePath = this.resolveSampleIpaPath();
        if (!samplePath) {
            vscode.window.showErrorMessage('iSentinel: Sample VulnApp.ipa fixture not found in out/test-fixtures.');
            return;
        }
        await this.startScan(samplePath, mode);
    }
    async startScan(ipaPath, mode) {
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
            const report = await (0, scanner_1.scanIPA)(ipaPath, ({ stage, percent }) => {
                this.panel.webview.postMessage({
                    type: 'progress',
                    stage,
                    percent
                });
            }, { targetMode: mode });
            this.lastReport = report;
            // Generate report markup
            const reportHtml = (0, reportTemplate_1.generateReportBody)(report);
            this.panel.webview.postMessage({
                type: 'reportReady',
                reportHtml,
                report
            });
            const crit = report.severitySummary.critical;
            const high = report.severitySummary.high;
            if (crit > 0) {
                vscode.window.showWarningMessage(`iSentinel: ${report.findings.length} findings (${crit} critical, ${high} high). Risk: ${report.riskLevel}`);
            }
            else {
                vscode.window.showInformationMessage(`iSentinel: Scan complete for ${report.appMetadata.appName}. Risk Score: ${report.riskScore}/100`);
            }
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : 'Unknown analysis error';
            vscode.window.showErrorMessage(`iSentinel analysis failed: ${msg}`);
            this.panel.webview.postMessage({
                type: 'progress',
                stage: `Analysis Error: ${msg}`,
                percent: 100
            });
        }
    }
    async exportHtmlReport() {
        if (!this.lastReport) {
            vscode.window.showWarningMessage('No report available to export.');
            return;
        }
        const uri = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.file(path.join(path.dirname(this.lastReport.ipaPath), `isentinel-report-${this.lastReport.appMetadata.appName}-${Date.now()}.html`)),
            filters: { 'HTML Files': ['html'] }
        });
        if (uri) {
            const html = (0, reportTemplate_1.generateReportHtml)(this.lastReport);
            fs.writeFileSync(uri.fsPath, html, 'utf-8');
            vscode.window.showInformationMessage(`Report exported to ${path.basename(uri.fsPath)}`);
        }
    }
    async exportJsonReport() {
        if (!this.lastReport) {
            vscode.window.showWarningMessage('No report available to export.');
            return;
        }
        const uri = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.file(path.join(path.dirname(this.lastReport.ipaPath), `isentinel-report-${this.lastReport.appMetadata.appName}-${Date.now()}.json`)),
            filters: { 'JSON Files': ['json'] }
        });
        if (uri) {
            fs.writeFileSync(uri.fsPath, JSON.stringify(this.lastReport, null, 2), 'utf-8');
            vscode.window.showInformationMessage(`JSON data exported to ${path.basename(uri.fsPath)}`);
        }
    }
    async exportCsvReport() {
        if (!this.lastReport) {
            vscode.window.showWarningMessage('No report available to export.');
            return;
        }
        const uri = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.file(path.join(path.dirname(this.lastReport.ipaPath), `isentinel-findings-${this.lastReport.appMetadata.appName}-${Date.now()}.csv`)),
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
    dispose() {
        DashboardPanel.currentPanel = undefined;
        this.panel.dispose();
        while (this.disposables.length) {
            const d = this.disposables.pop();
            if (d) {
                d.dispose();
            }
        }
    }
}
exports.DashboardPanel = DashboardPanel;
//# sourceMappingURL=dashboardPanel.js.map