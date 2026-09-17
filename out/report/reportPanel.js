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
exports.ReportPanel = void 0;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const reportTemplate_1 = require("./reportTemplate");
class ReportPanel {
    static show(extensionUri, report) {
        const column = vscode.ViewColumn.Beside;
        if (ReportPanel.currentPanel) {
            ReportPanel.currentPanel.report = report;
            ReportPanel.currentPanel.update();
            ReportPanel.currentPanel.panel.reveal(column);
            return ReportPanel.currentPanel;
        }
        const panel = vscode.window.createWebviewPanel('isentinelReport', `iSentinel: ${report.appMetadata.appName}`, column, {
            enableScripts: true,
            retainContextWhenHidden: true,
            localResourceRoots: [extensionUri]
        });
        ReportPanel.currentPanel = new ReportPanel(panel, report);
        return ReportPanel.currentPanel;
    }
    constructor(panel, report) {
        this.disposables = [];
        this.panel = panel;
        this.report = report;
        this.update();
        this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
        this.panel.webview.onDidReceiveMessage(async (message) => {
            if (message.command === 'export') {
                await this.exportReport();
            }
        }, null, this.disposables);
    }
    update() {
        this.panel.title = `iSentinel: ${this.report.appMetadata.appName}`;
        this.panel.webview.html = (0, reportTemplate_1.generateReportHtml)(this.report);
    }
    async exportReport() {
        const uri = await vscode.window.showSaveDialog({
            defaultUri: vscode.Uri.file(path.join(path.dirname(this.report.ipaPath), `isentinel-report-${this.report.appMetadata.appName}-${Date.now()}.html`)),
            filters: { 'HTML Files': ['html'] }
        });
        if (uri) {
            const html = (0, reportTemplate_1.generateReportHtml)(this.report);
            fs.writeFileSync(uri.fsPath, html, 'utf-8');
            vscode.window.showInformationMessage(`Report exported to ${path.basename(uri.fsPath)}`);
        }
    }
    dispose() {
        ReportPanel.currentPanel = undefined;
        this.panel.dispose();
        while (this.disposables.length) {
            const d = this.disposables.pop();
            if (d) {
                d.dispose();
            }
        }
    }
}
exports.ReportPanel = ReportPanel;
//# sourceMappingURL=reportPanel.js.map