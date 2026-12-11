import * as vscode from 'vscode';
import * as path from 'path';
import { Report, Finding, SeverityLevel, CATEGORY_LABELS } from './analyzer/models';
import { scanIPA, ScanOptions } from './analyzer/scanner';

/**
 * Shows folder-scan findings as inline squiggles and in the Problems panel, so results appear
 * inside the developer's normal workflow (thesis research gap; Tamala et al., 2026).
 * Only folder scans have files on disk to point at; IPA and ZIP scans stay in the dashboard.
 */
export class FindingDiagnostics implements vscode.Disposable {
  private readonly collection = vscode.languages.createDiagnosticCollection('isentinel');
  private lastFolder: string | null = null;
  private lastOptions: ScanOptions = {};
  private rescanTimer: NodeJS.Timeout | undefined;
  private readonly saveListener: vscode.Disposable;

  constructor() {
    this.saveListener = vscode.workspace.onDidSaveTextDocument(doc => this.onSave(doc));
  }

  publish(report: Report, options: ScanOptions): void {
    this.collection.clear();
    if (!report.sourceRoot) { return; }
    this.lastFolder = report.sourceRoot;
    this.lastOptions = options;

    const byFile = new Map<string, vscode.Diagnostic[]>();
    for (const f of report.findings) {
      if (!f.file || !f.line) { continue; }
      const absolute = path.join(report.sourceRoot, ...f.file.split('/'));
      const list = byFile.get(absolute) ?? [];
      list.push(toDiagnostic(f));
      byFile.set(absolute, list);
    }
    for (const [file, diags] of byFile) {
      this.collection.set(vscode.Uri.file(file), diags);
    }
  }

  clear(): void {
    this.collection.clear();
    this.lastFolder = null;
  }

  /** Optional rescan of the last scanned folder when a file inside it is saved (isentinel.scanOnSave). */
  private onSave(doc: vscode.TextDocument): void {
    const enabled = vscode.workspace.getConfiguration('isentinel').get<boolean>('scanOnSave', false);
    const folder = this.lastFolder;
    if (!enabled || !folder) { return; }
    const rel = path.relative(folder, doc.uri.fsPath);
    if (rel.startsWith('..') || path.isAbsolute(rel)) { return; }

    clearTimeout(this.rescanTimer);
    this.rescanTimer = setTimeout(async () => {
      try {
        const report = await scanIPA(folder, undefined, this.lastOptions);
        this.publish(report, this.lastOptions);
      } catch {
        // Keep the previous diagnostics if the rescan fails.
      }
    }, 800);
  }

  dispose(): void {
    clearTimeout(this.rescanTimer);
    this.saveListener.dispose();
    this.collection.dispose();
  }
}

const SEVERITY_MAP: Record<SeverityLevel, vscode.DiagnosticSeverity> = {
  CRITICAL: vscode.DiagnosticSeverity.Error,
  HIGH: vscode.DiagnosticSeverity.Error,
  MEDIUM: vscode.DiagnosticSeverity.Warning,
  LOW: vscode.DiagnosticSeverity.Information,
  INFO: vscode.DiagnosticSeverity.Hint
};

function toDiagnostic(f: Finding): vscode.Diagnostic {
  const line = Math.max(0, (f.line ?? 1) - 1);
  const range = new vscode.Range(line, 0, line, Number.MAX_SAFE_INTEGER);
  const diag = new vscode.Diagnostic(
    range,
    `${f.title} [${CATEGORY_LABELS[f.category]}, ${f.severity}]\n${f.recommendation}`,
    SEVERITY_MAP[f.severity]
  );
  diag.source = 'iSentinel';
  diag.code = f.ruleId ?? f.id;
  return diag;
}
