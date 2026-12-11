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
exports.AI_KEY_SECRET = void 0;
exports.readAiConfig = readAiConfig;
exports.setApiKeyCommand = setApiKeyCommand;
exports.runAiRemediation = runAiRemediation;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const aiRemediation_1 = require("./aiRemediation");
/**
 * Developer Review (thesis Scope): the student sees the AI proposal as a diff and must approve
 * it before anything is written. Applied changes are backed up and can be undone.
 */
exports.AI_KEY_SECRET = 'isentinel.ai.apiKey';
const DEFAULT_ENDPOINTS = {
    'anthropic': 'https://api.anthropic.com',
    'openai-compatible': 'http://localhost:11434/v1'
};
const DEFAULT_MODELS = {
    'anthropic': 'claude-sonnet-5-5',
    'openai-compatible': 'llama3.1'
};
async function readAiConfig(context) {
    const cfg = vscode.workspace.getConfiguration('isentinel.ai');
    const provider = cfg.get('provider', 'none');
    if (provider !== 'anthropic' && provider !== 'openai-compatible') {
        return { provider: 'none', endpoint: '', model: '' };
    }
    return {
        provider,
        endpoint: cfg.get('endpoint', '').trim() || DEFAULT_ENDPOINTS[provider],
        model: cfg.get('model', '').trim() || DEFAULT_MODELS[provider],
        apiKey: (await context.secrets.get(exports.AI_KEY_SECRET)) || undefined
    };
}
async function setApiKeyCommand(context) {
    const value = await vscode.window.showInputBox({
        title: 'iSentinel: Set AI API Key',
        prompt: 'Stored in the VS Code secret store, never in settings or reports. Leave empty to remove the key.',
        password: true,
        ignoreFocusOut: true
    });
    if (value === undefined) {
        return;
    }
    if (value.trim() === '') {
        await context.secrets.delete(exports.AI_KEY_SECRET);
        vscode.window.showInformationMessage('iSentinel: AI API key removed.');
    }
    else {
        await context.secrets.store(exports.AI_KEY_SECRET, value.trim());
        vscode.window.showInformationMessage('iSentinel: AI API key saved.');
    }
}
const PROVIDER_LABELS = {
    'none': 'none',
    'anthropic': 'Anthropic (hosted)',
    'openai-compatible': 'OpenAI-compatible endpoint'
};
async function askConsent(context, config, finding) {
    const key = `isentinel.ai.consent:${config.provider}|${config.endpoint}`;
    if (context.globalState.get(key)) {
        return true;
    }
    const choice = await vscode.window.showWarningMessage('Send source code to an AI provider?', {
        modal: true,
        detail: [
            `iSentinel will send about 25 lines of ${finding.file} around line ${finding.line ?? '?'} (the whole file if it is 60 lines or shorter), plus the finding details, to:`,
            `${PROVIDER_LABELS[config.provider]} at ${config.endpoint}, model ${config.model}.`,
            'Detected secrets (keys, tokens, passwords, high-entropy strings) are replaced with placeholders before sending and are never shared.',
            'AI output may be wrong. You review every change as a diff before it is applied, and you should re-scan afterwards to confirm the fix.',
            'This choice is remembered for this provider and endpoint.'
        ].join('\n\n')
    }, 'Send and continue');
    if (choice !== 'Send and continue') {
        return false;
    }
    await context.globalState.update(key, true);
    return true;
}
async function runAiRemediation(context, finding, sourceRoot) {
    try {
        const config = await readAiConfig(context);
        if (config.provider === 'none') {
            const message = 'AI fixes are off. Set "isentinel.ai.provider" in Settings (anthropic or openai-compatible), then run "iSentinel: Set AI API Key" if your provider needs one.';
            vscode.window.showInformationMessage(message, 'Open Settings').then(choice => {
                if (choice) {
                    vscode.commands.executeCommand('workbench.action.openSettings', 'isentinel.ai');
                }
            });
            return { outcome: 'unavailable', message };
        }
        const filePath = sourceRoot && finding.file ? path.join(sourceRoot, finding.file) : '';
        if (!filePath || !fs.existsSync(filePath)) {
            return { outcome: 'unavailable', message: 'AI fixes need a source folder scan: this finding does not point to an editable source file.' };
        }
        if (!(0, aiRemediation_1.isEditableSource)(filePath)) {
            return { outcome: 'unavailable', message: `AI fixes are limited to editable source files; ${path.basename(filePath)} is not one.` };
        }
        const fileUri = vscode.Uri.file(filePath);
        const openDoc = vscode.workspace.textDocuments.find(d => d.uri.fsPath === fileUri.fsPath);
        if (openDoc?.isDirty) {
            return { outcome: 'error', message: `Save ${path.basename(filePath)} before requesting an AI fix.` };
        }
        if (!(await askConsent(context, config, finding))) {
            return { outcome: 'cancelled' };
        }
        const proposal = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `iSentinel: asking ${config.model} for a fix...` }, () => (0, aiRemediation_1.requestProposal)(config, finding, filePath));
        const storage = context.globalStorageUri.fsPath;
        const proposalsDir = path.join(storage, 'proposals');
        fs.mkdirSync(proposalsDir, { recursive: true });
        const ext = path.extname(filePath);
        const proposedPath = path.join(proposalsDir, `${path.basename(filePath, ext)}.proposed${ext}`);
        fs.writeFileSync(proposedPath, (0, aiRemediation_1.proposedText)(fs.readFileSync(filePath, 'utf8'), proposal));
        const rule = finding.ruleId ?? finding.id;
        await vscode.commands.executeCommand('vscode.diff', fileUri, vscode.Uri.file(proposedPath), `iSentinel AI proposal: ${rule} ${finding.file} (review)`);
        const decision = await vscode.window.showInformationMessage(`AI proposal for ${rule} in ${finding.file}`, {
            modal: true,
            detail: `${proposal.explanation || 'No explanation was given.'}\n\nGenerated by ${proposal.model}. AI output may be inaccurate: check the diff, and re-scan after applying to confirm the issue is fixed.`
        }, 'Approve and apply', 'Reject');
        if (decision !== 'Approve and apply') {
            return { outcome: 'rejected', message: 'The AI proposal was rejected; no changes were made.' };
        }
        const { backupPath } = (0, aiRemediation_1.applyProposal)(filePath, proposal, path.join(storage, 'backups'));
        vscode.window.showInformationMessage(`iSentinel applied the AI fix to ${finding.file}. Re-scan to confirm it resolves ${rule}.`, 'Undo').then(choice => {
            if (choice !== 'Undo') {
                return;
            }
            try {
                (0, aiRemediation_1.restoreBackup)(filePath, backupPath);
                vscode.window.showInformationMessage(`iSentinel restored ${finding.file} from the backup.`);
            }
            catch (err) {
                vscode.window.showErrorMessage(`iSentinel could not restore the backup: ${err.message}`);
            }
        });
        return { outcome: 'applied', backupPath, proposal };
    }
    catch (err) {
        // StaleSourceError messages already tell the student to re-scan.
        return { outcome: 'error', message: err.message || String(err) };
    }
}
//# sourceMappingURL=reviewFlow.js.map