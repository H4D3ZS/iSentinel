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
exports.StaleSourceError = exports.MAX_SOURCE_BYTES = exports.EDITABLE_EXTENSIONS = void 0;
exports.isEditableSource = isEditableSource;
exports.redactSecrets = redactSecrets;
exports.restoreSecrets = restoreSecrets;
exports.buildRemediationRequest = buildRemediationRequest;
exports.parseProposalText = parseProposalText;
exports.requestProposal = requestProposal;
exports.proposedText = proposedText;
exports.applyProposal = applyProposal;
exports.restoreBackup = restoreBackup;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const crypto = __importStar(require("crypto"));
const textScan_1 = require("../analyzer/textScan");
exports.EDITABLE_EXTENSIONS = [
    '.kt', '.java', '.swift', '.m', '.mm', '.dart', '.js', '.ts', '.tsx', '.jsx',
    '.xml', '.plist', '.gradle', '.kts', '.json', '.properties'
];
function isEditableSource(file) {
    return exports.EDITABLE_EXTENSIONS.includes(path.extname(file).toLowerCase());
}
exports.MAX_SOURCE_BYTES = 512 * 1024;
const CONTEXT_LINES = 12;
const WHOLE_FILE_LINES = 60;
const PLACEHOLDER_RE = /__ISENTINEL_REDACTED_\d+__/g;
class StaleSourceError extends Error {
    constructor(message = 'The file changed after the AI proposal was made. Re-scan and request a new proposal.') {
        super(message);
        this.name = 'StaleSourceError';
    }
}
exports.StaleSourceError = StaleSourceError;
function splitText(text) {
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    const trailingEol = lines.length > 1 && lines[lines.length - 1] === '';
    if (trailingEol) {
        lines.pop();
    }
    return { lines, eol, trailingEol };
}
function regionFor(lines, line) {
    if (!line || lines.length <= WHOLE_FILE_LINES) {
        return { startLine: 1, endLine: lines.length };
    }
    const at = Math.min(Math.max(line, 1), lines.length);
    return { startLine: Math.max(1, at - CONTEXT_LINES), endLine: Math.min(lines.length, at + CONTEXT_LINES) };
}
function regionText(lines, startLine, endLine) {
    return lines.slice(startLine - 1, endLine).join('\n');
}
// ---------------------------------------------------------------------------
// Secret redaction (ACM 1.6/1.7: secrets never leave the machine)
/** Provider-specific secrets, mirroring the Hardcoded Secrets module (HS-001..HS-009). */
const PROVIDER_PATTERNS = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
    /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    /\bAIza[0-9A-Za-z\-_]{35}(?![0-9A-Za-z\-_])/g,
    /\b(?:sk|rk)_(?:live|test)_[0-9a-zA-Z]{24,}\b/g,
    /\b(?:(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,})\b/g,
    /\bxox[baprs]-[A-Za-z0-9\-]{10,}\b/g,
    /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g
];
/** Long base64 runs (key material outside quotes, e.g. XML or plist values); paths and identifiers fail the digit/entropy test. */
const BASE64_RUN = /[A-Za-z0-9+/]{40,}={0,2}/g;
const URL_SECRET_PARAM = /([?&](?:api[_-]?key|key|token|access[_-]?token|secret|password|sig|signature)=)([^&"'\s#]{6,})/gi;
const STRING_LITERAL = /(["'`])((?:\\.|(?!\1)[^\\\r\n])*)\1/g;
const SECRET_NAME_BEFORE = /(pass(word|wd|phrase)?|pwd|secret|token|api[_-]?key|apikey|[_-]key|key|credential)["']?\s*(?:[:=]|=>|:=|forKey:)\s*@?$/i;
function looksRandom(value) {
    if (value.length < 16 || /\s/.test(value)) {
        return false;
    }
    if (/^https?:|^[a-z]+(\.[a-z_]+)+$/i.test(value)) {
        return false;
    }
    return (0, textScan_1.shannonEntropy)(value) >= 3.5;
}
function redactSecrets(text) {
    const byValue = new Map();
    const redactions = {};
    const placeholder = (value) => {
        let p = byValue.get(value);
        if (!p) {
            p = `__ISENTINEL_REDACTED_${byValue.size}__`;
            byValue.set(value, p);
            redactions[p] = value;
        }
        return p;
    };
    let out = text;
    for (const re of PROVIDER_PATTERNS) {
        out = out.replace(re, m => placeholder(m));
    }
    out = out.replace(BASE64_RUN, m => /\d/.test(m) && (0, textScan_1.shannonEntropy)(m) >= 4 ? placeholder(m) : m);
    out = out.replace(URL_SECRET_PARAM, (_m, name, value) => name + placeholder(value));
    out = out.replace(STRING_LITERAL, (m, quote, value, offset, whole) => {
        if (!value || value.includes('__ISENTINEL_REDACTED_')) {
            return m;
        }
        const before = whole.slice(whole.lastIndexOf('\n', offset) + 1, offset);
        const namedSecret = SECRET_NAME_BEFORE.test(before) && value.length >= 4 && !(0, textScan_1.isPlaceholder)(value);
        return namedSecret || looksRandom(value) ? quote + placeholder(value) + quote : m;
    });
    return { text: out, redactions };
}
/** Puts the original secrets back. A placeholder the model invented (no original) is an error. */
function restoreSecrets(text, redactions) {
    return text.replace(PLACEHOLDER_RE, p => {
        if (!(p in redactions)) {
            throw new Error(`The AI response contains an unknown placeholder ${p}; the proposal was discarded.`);
        }
        return redactions[p];
    });
}
// ---------------------------------------------------------------------------
// Prompt
const SYSTEM_PROMPT = [
    'You are a secure mobile development tutor inside iSentinel, a static analysis tool used by students.',
    'You receive one security finding and the exact source lines it refers to. Propose the minimal secure change to those lines.',
    'Rules:',
    '- Keep the existing behaviour, style and indentation; change only what the fix needs.',
    '- Tokens like __ISENTINEL_REDACTED_0__ stand for redacted secret values. Keep them untouched or remove them; never guess their values.',
    '- Never invent credentials, keys, passwords or URLs. If a secret must move out of the code, read it from a secure runtime source and say so in the explanation.',
    '- Reply with STRICT JSON only, no markdown fences and no text before or after it:',
    '  {"explanation": "2-5 sentences for a student: what was wrong and what the change does", "replacement": "the full corrected text for exactly the given line range, same indentation, no line numbers, no markdown fences"}'
].join('\n');
function buildRemediationRequest(finding, fileText, explanation) {
    const { lines } = splitText(fileText);
    const { startLine, endLine } = regionFor(lines, finding.line);
    const original = regionText(lines, startLine, endLine);
    const { text: redacted, redactions } = redactSecrets(original);
    const width = String(endLine).length;
    const numbered = redacted.split('\n').map((l, i) => `${String(startLine + i).padStart(width)} | ${l}`).join('\n');
    const user = [
        `Rule: ${finding.ruleId ?? finding.id}`,
        `Title: ${finding.title}`,
        finding.cwe ? `CWE: ${finding.cwe}` : '',
        finding.owasp ? `OWASP Mobile: ${finding.owasp}` : '',
        finding.masvs ? `MASVS: ${finding.masvs}` : '',
        `Description: ${finding.description}`,
        `Recommendation: ${finding.recommendation}`,
        explanation ? `Learning notes: ${explanation.whatItMeans}\nHow to fix:\n${explanation.howToFix.map(s => `- ${s}`).join('\n')}` : '',
        `File: ${finding.file ?? '(unknown)'}${finding.line ? `, reported at line ${finding.line}` : ''}`,
        '',
        `Lines ${startLine}-${endLine} (the "replacement" must replace exactly these lines; line numbers are not part of the code):`,
        numbered
    ].filter(s => s !== '').join('\n');
    return { system: SYSTEM_PROMPT, user, region: { startLine, endLine, original }, redactions };
}
// ---------------------------------------------------------------------------
// Response parsing
function parseProposalText(text) {
    const unfenced = text.replace(/```(?:json)?\s*([\s\S]*?)```/i, '$1');
    const start = unfenced.indexOf('{');
    let parsed;
    if (start >= 0) {
        // Try each closing brace from the end so prose after the object does not break parsing.
        for (let end = unfenced.lastIndexOf('}'); end > start && parsed === undefined; end = unfenced.lastIndexOf('}', end - 1)) {
            try {
                parsed = JSON.parse(unfenced.slice(start, end + 1));
            }
            catch { /* try a shorter span */ }
        }
    }
    if (!parsed || typeof parsed !== 'object') {
        throw new Error('The AI response was not valid JSON. Try again or use a different model.');
    }
    const { explanation, replacement } = parsed;
    if (typeof replacement !== 'string' || replacement.trim() === '') {
        throw new Error('The AI response did not contain a proposed replacement.');
    }
    return { explanation: typeof explanation === 'string' ? explanation.trim() : '', replacement: replacement.replace(/\r\n/g, '\n') };
}
// ---------------------------------------------------------------------------
// Provider calls
function trimSlash(s) { return s.replace(/\/+$/, ''); }
function describeHttpError(status, provider, model, body) {
    if (status === 401 || status === 403) {
        return `The AI provider rejected the API key (HTTP ${status}). Run "iSentinel: Set AI API Key" to update it.`;
    }
    if (status === 404) {
        return `The AI endpoint or model "${model}" was not found (HTTP 404). Check isentinel.ai.endpoint and isentinel.ai.model.`;
    }
    if (status === 429) {
        return 'The AI provider is rate limiting requests (HTTP 429). Wait a moment and try again.';
    }
    const detail = body.slice(0, 200).replace(/\s+/g, ' ').trim();
    return `The AI provider (${provider}) returned HTTP ${status}${detail ? `: ${detail}` : ''}.`;
}
async function callModel(config, req, fetchImpl, timeoutMs) {
    const base = trimSlash(config.endpoint);
    let url;
    let headers = { 'content-type': 'application/json' };
    let body;
    if (config.provider === 'anthropic') {
        if (!config.apiKey) {
            throw new Error('No API key is set for Anthropic. Run "iSentinel: Set AI API Key".');
        }
        url = /\/v1$/.test(base) ? `${base}/messages` : `${base}/v1/messages`;
        headers = { ...headers, 'x-api-key': config.apiKey, 'anthropic-version': '2023-06-01' };
        body = { model: config.model, max_tokens: 16000, system: req.system, messages: [{ role: 'user', content: req.user }] };
    }
    else if (config.provider === 'openai-compatible') {
        url = `${base}/chat/completions`;
        if (config.apiKey) {
            headers.authorization = `Bearer ${config.apiKey}`;
        }
        body = { model: config.model, messages: [{ role: 'system', content: req.system }, { role: 'user', content: req.user }] };
    }
    else {
        throw new Error('AI remediation is turned off (isentinel.ai.provider is "none").');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    // @types/node 18 declares fetch but not the Response members, so type only what is used.
    let res;
    try {
        res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
    }
    catch (err) {
        if (controller.signal.aborted) {
            throw new Error(`The AI provider did not answer within ${Math.round(timeoutMs / 1000)} seconds.`);
        }
        throw new Error(`Could not reach the AI provider at ${base} (${err.message}). Check the endpoint and your network.`);
    }
    finally {
        clearTimeout(timer);
    }
    const raw = await res.text();
    if (!res.ok) {
        throw new Error(describeHttpError(res.status, config.provider, config.model, raw));
    }
    let data;
    try {
        data = JSON.parse(raw);
    }
    catch {
        throw new Error('The AI provider returned a response that is not JSON.');
    }
    if (config.provider === 'anthropic') {
        if (data?.stop_reason === 'refusal') {
            throw new Error('The model declined to answer this request.');
        }
        // Newer models may return thinking blocks before the text block.
        const text = (data?.content ?? []).find((b) => b?.type === 'text')?.text;
        if (typeof text !== 'string') {
            throw new Error('The AI response had no text content.');
        }
        return text;
    }
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== 'string') {
        throw new Error('The AI response had no message content.');
    }
    return text;
}
async function requestProposal(config, finding, filePath, opts = {}) {
    if (!isEditableSource(filePath)) {
        throw new Error(`${path.basename(filePath)} is not a supported editable source file (${exports.EDITABLE_EXTENSIONS.join(' ')}).`);
    }
    const size = fs.statSync(filePath).size;
    if (size > exports.MAX_SOURCE_BYTES) {
        throw new Error(`${path.basename(filePath)} is larger than 512 KB; AI fixes are limited to smaller source files.`);
    }
    const buf = fs.readFileSync(filePath);
    const req = buildRemediationRequest(finding, buf.toString('utf8'), opts.explanation);
    const text = await callModel(config, req, opts.fetchImpl ?? fetch, opts.timeoutMs ?? 60000);
    const parsed = parseProposalText(text);
    return {
        file: filePath,
        explanation: parsed.explanation,
        region: req.region,
        replacement: restoreSecrets(parsed.replacement, req.redactions),
        sourceHash: sha256(buf),
        provider: config.provider,
        model: config.model,
        createdAt: new Date().toISOString()
    };
}
// ---------------------------------------------------------------------------
// Applying
function sha256(data) {
    return crypto.createHash('sha256').update(data).digest('hex');
}
function proposedText(fileText, p) {
    const { lines, eol, trailingEol } = splitText(fileText);
    const replacement = p.replacement.split(/\r?\n/);
    const next = [...lines.slice(0, p.region.startLine - 1), ...replacement, ...lines.slice(p.region.endLine)];
    return next.join(eol) + (trailingEol ? eol : '');
}
function applyProposal(filePath, p, backupDir, now = new Date()) {
    const buf = fs.readFileSync(filePath);
    if (sha256(buf) !== p.sourceHash) {
        throw new StaleSourceError();
    }
    const text = buf.toString('utf8');
    const { lines } = splitText(text);
    if (regionText(lines, p.region.startLine, p.region.endLine) !== p.region.original) {
        throw new StaleSourceError('The proposed region no longer matches the file. Re-scan and request a new proposal.');
    }
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = now.toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(backupDir, `${path.basename(filePath)}.${stamp}.bak`);
    fs.writeFileSync(backupPath, buf);
    writeAtomic(filePath, proposedText(text, p));
    return { backupPath };
}
function restoreBackup(filePath, backupPath) {
    writeAtomic(filePath, fs.readFileSync(backupPath));
}
function writeAtomic(filePath, data) {
    const tmp = `${filePath}.isentinel-${process.pid}-${Date.now()}.tmp`;
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, filePath);
}
//# sourceMappingURL=aiRemediation.js.map