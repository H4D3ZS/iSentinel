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
const ipaExtractor_1 = require("../analyzer/ipaExtractor");
const models_1 = require("../analyzer/models");
const reportTemplate_1 = require("./reportTemplate");
const learning_1 = require("../learning");
const hubPanel_1 = require("../hub/hubPanel");
const views_1 = require("../hub/views");
const reviewFlow_1 = require("../remediation/reviewFlow");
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
                    }
                    else {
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
                    if (f) {
                        (0, hubPanel_1.recordLearnerEvent)('finding_explained', (0, learning_1.ruleIdOf)(f), `Explained ${(0, learning_1.ruleIdOf)(f)}`);
                    }
                    break;
                }
                case 'aiFix':
                    await this.handleAiFix(message.index);
                    break;
            }
        }, null, this.disposables);
    }
    async initHtml() {
        const sampleIpaPath = this.resolveSampleIpaPath();
        const workspaceIpas = await this.findWorkspaceIpas();
        const sampleApk = fs.existsSync(path.join(this.extensionUri.fsPath, 'out', 'test-fixtures', 'VulnApp.apk'));
        this.panel.webview.html = (0, dashboardTemplate_1.generateDashboardHtml)(sampleIpaPath, workspaceIpas, sampleApk);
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
            filters: { 'Android / iOS app or source ZIP': ['apk', 'ipa', 'zip'] },
            title: `iSentinel: Select an .apk, .ipa or source .zip to Analyze (${mode} Mode)`
        });
        if (result && result.length > 0) {
            await this.startScan(result[0].fsPath, mode);
        }
    }
    async handleBrowseFolder(mode) {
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
        const config = vscode.workspace.getConfiguration('isentinel');
        const scanOptions = {
            targetMode: mode,
            includeSupplementary: config.get('includeSupplementaryChecks', true),
            excludedDirs: [...ipaExtractor_1.DEFAULT_EXCLUDED_DIRS, ...config.get('excludedFolders', [])]
        };
        try {
            const report = await (0, scanner_1.scanIPA)(ipaPath, ({ stage, percent }) => {
                this.panel.webview.postMessage({
                    type: 'progress',
                    stage,
                    percent
                });
            }, scanOptions);
            this.lastReport = report;
            if (report.sourceRoot) {
                DashboardPanel.diagnostics?.publish(report, scanOptions);
            }
            // Remediation feedback: compare with the previous scan of the same input in this session.
            const previous = DashboardPanel.previousReports.get(ipaPath);
            const delta = previous ? (0, views_1.compareScans)(previous, report) : undefined;
            for (const key of delta?.resolved ?? []) {
                (0, hubPanel_1.recordLearnerEvent)('finding_resolved', `${ipaPath}:${key}`, `Resolved ${key.split(':')[0]}`);
            }
            DashboardPanel.previousReports.set(ipaPath, report);
            (0, hubPanel_1.recordLearnerScan)(report);
            // Generate report markup
            const reportHtml = (0, reportTemplate_1.generateReportBody)(report, {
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
    async handleAiFix(index) {
        const report = this.lastReport;
        const f = report?.findings[index];
        const context = DashboardPanel.context;
        if (!report || !f || !report.sourceRoot || !context) {
            return;
        }
        const result = await (0, reviewFlow_1.runAiRemediation)(context, f, report.sourceRoot);
        if (result.outcome === 'applied' || result.outcome === 'rejected') {
            (0, hubPanel_1.recordLearnerEvent)('ai_proposal_reviewed', `${report.ipaPath}:${(0, learning_1.ruleIdOf)(f)}:${f.file ?? ''}`, `Reviewed AI fix for ${(0, learning_1.ruleIdOf)(f)}`);
        }
        if (result.outcome === 'applied' && this.lastIpaPath) {
            await this.startScan(this.lastIpaPath, this.currentMode);
        }
        else if (result.outcome === 'error') {
            vscode.window.showErrorMessage(`iSentinel AI fix: ${result.message}`);
        }
        else if (result.outcome === 'unavailable' && result.message && (await (0, reviewFlow_1.readAiConfig)(context)).provider !== 'none') {
            // With provider "none", runAiRemediation already showed how to turn AI fixes on.
            vscode.window.showWarningMessage(`iSentinel: ${result.message}`);
        }
    }
    /** Learning summary fragment for exports when a learner is logged in. */
    learningHtml() {
        const summary = (0, hubPanel_1.currentLearnerSummary)();
        return summary ? (0, learning_1.learningReportHtml)(summary) : undefined;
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
            const html = (0, reportTemplate_1.generateReportHtml)(this.lastReport, this.learningHtml());
            fs.writeFileSync(uri.fsPath, html, 'utf-8');
            const choice = await vscode.window.showInformationMessage(`Report exported to ${path.basename(uri.fsPath)}`, 'Open in Browser (Print to PDF)');
            if (choice) {
                await vscode.env.openExternal(uri);
            }
        }
    }
    /** Writes the report to a temp file and opens it in the default browser, where it can be printed to PDF. */
    async openReportInBrowser() {
        if (!this.lastReport) {
            vscode.window.showWarningMessage('No report available.');
            return;
        }
        const file = path.join(require('os').tmpdir(), `isentinel-report-${Date.now()}.html`);
        fs.writeFileSync(file, (0, reportTemplate_1.generateReportHtml)(this.lastReport, this.learningHtml()), 'utf-8');
        await vscode.env.openExternal(vscode.Uri.file(file));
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
            const summary = (0, hubPanel_1.currentLearnerSummary)();
            const data = {
                ...this.lastReport,
                findings: this.lastReport.findings.map(f => ({ ...f, topic: (0, models_1.topicOf)(f) ?? null })),
                ...(summary ? { learning: (0, learning_1.learningReportJson)(summary) } : {})
            };
            fs.writeFileSync(uri.fsPath, JSON.stringify(data, null, 2), 'utf-8');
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
            const headers = ['ID', 'Rule', 'Severity', 'Confidence', 'Category', 'Topic', 'Title', 'CWE', 'OWASP', 'MASVS', 'File', 'Line', 'Location', 'Description', 'Evidence', 'Recommendation'];
            const rows = this.lastReport.findings.map(f => [
                `"${f.id}"`,
                `"${f.ruleId || ''}"`,
                `"${f.severity}"`,
                `"${f.confidence || ''}"`,
                `"${f.category}"`,
                `"${(0, models_1.topicOf)(f) ?? ''}"`,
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
/** Last report per input path in this session, for "resolved since last scan". */
DashboardPanel.previousReports = new Map();
//# sourceMappingURL=dashboardPanel.js.map