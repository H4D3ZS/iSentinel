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
exports.FindingDiagnostics = void 0;
const vscode = __importStar(require("vscode"));
const path = __importStar(require("path"));
const models_1 = require("./analyzer/models");
const scanner_1 = require("./analyzer/scanner");
/**
 * Shows folder-scan findings as inline squiggles and in the Problems panel, so results appear
 * inside the developer's normal workflow (thesis research gap; Tamala et al., 2026).
 * Only folder scans have files on disk to point at; IPA and ZIP scans stay in the dashboard.
 */
class FindingDiagnostics {
    constructor() {
        this.collection = vscode.languages.createDiagnosticCollection('isentinel');
        this.lastFolder = null;
        this.lastOptions = {};
        this.saveListener = vscode.workspace.onDidSaveTextDocument(doc => this.onSave(doc));
    }
    publish(report, options) {
        this.collection.clear();
        if (!report.sourceRoot) {
            return;
        }
        this.lastFolder = report.sourceRoot;
        this.lastOptions = options;
        const byFile = new Map();
        for (const f of report.findings) {
            if (!f.file || !f.line) {
                continue;
            }
            const absolute = path.join(report.sourceRoot, ...f.file.split('/'));
            const list = byFile.get(absolute) ?? [];
            list.push(toDiagnostic(f));
            byFile.set(absolute, list);
        }
        for (const [file, diags] of byFile) {
            this.collection.set(vscode.Uri.file(file), diags);
        }
    }
    clear() {
        this.collection.clear();
        this.lastFolder = null;
    }
    /** Optional rescan of the last scanned folder when a file inside it is saved (isentinel.scanOnSave). */
    onSave(doc) {
        const enabled = vscode.workspace.getConfiguration('isentinel').get('scanOnSave', false);
        const folder = this.lastFolder;
        if (!enabled || !folder) {
            return;
        }
        const rel = path.relative(folder, doc.uri.fsPath);
        if (rel.startsWith('..') || path.isAbsolute(rel)) {
            return;
        }
        clearTimeout(this.rescanTimer);
        this.rescanTimer = setTimeout(async () => {
            try {
                const report = await (0, scanner_1.scanIPA)(folder, undefined, this.lastOptions);
                this.publish(report, this.lastOptions);
            }
            catch {
                // Keep the previous diagnostics if the rescan fails.
            }
        }, 800);
    }
    dispose() {
        clearTimeout(this.rescanTimer);
        this.saveListener.dispose();
        this.collection.dispose();
    }
}
exports.FindingDiagnostics = FindingDiagnostics;
const SEVERITY_MAP = {
    CRITICAL: vscode.DiagnosticSeverity.Error,
    HIGH: vscode.DiagnosticSeverity.Error,
    MEDIUM: vscode.DiagnosticSeverity.Warning,
    LOW: vscode.DiagnosticSeverity.Information,
    INFO: vscode.DiagnosticSeverity.Hint
};
function toDiagnostic(f) {
    const line = Math.max(0, (f.line ?? 1) - 1);
    const range = new vscode.Range(line, 0, line, Number.MAX_SAFE_INTEGER);
    const diag = new vscode.Diagnostic(range, `${f.title} [${models_1.CATEGORY_LABELS[f.category]}, ${f.severity}]\n${f.recommendation}`, SEVERITY_MAP[f.severity]);
    diag.source = 'iSentinel';
    diag.code = f.ruleId ?? f.id;
    return diag;
}
//# sourceMappingURL=diagnostics.js.map