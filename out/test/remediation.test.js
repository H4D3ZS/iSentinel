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
const node_test_1 = require("node:test");
const assert = __importStar(require("node:assert/strict"));
const crypto = __importStar(require("crypto"));
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const aiRemediation_1 = require("../remediation/aiRemediation");
const AWS = 'AKIAQ7R3Z5K2M8N4P6W1';
const PASSWORD = 'Adm1n!2024secure';
function finding(line) {
    return {
        id: 'HS-001', ruleId: 'HS-001', category: 'HARDCODED_SECRET', title: 'AWS Access Key ID Detected',
        severity: 'CRITICAL', description: 'desc', evidence: 'ev', location: 'App.kt:1', recommendation: 'rec',
        cwe: 'CWE-798', owasp: 'M1', masvs: 'MASVS-STORAGE-1', file: 'App.kt', line
    };
}
function tmpDir() {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-rem-'));
}
/** 100-line Kotlin file with secrets on lines 50 and 51. */
function bigSource() {
    const lines = Array.from({ length: 100 }, (_, i) => `    val v${i + 1} = ${i + 1}`);
    lines[49] = `    val awsKey = "${AWS}"`;
    lines[50] = `    val password = "${PASSWORD}"`;
    return lines.join('\n') + '\n';
}
(0, node_test_1.test)('isEditableSource accepts source files only', () => {
    assert.ok((0, aiRemediation_1.isEditableSource)('a/Main.kt'));
    assert.ok((0, aiRemediation_1.isEditableSource)('Info.PLIST'));
    assert.ok(!(0, aiRemediation_1.isEditableSource)('classes.dex'));
    assert.ok(!(0, aiRemediation_1.isEditableSource)('App.ipa'));
});
(0, node_test_1.test)('request region is clamped around the finding line', () => {
    const src = bigSource();
    assert.deepEqual([(0, aiRemediation_1.buildRemediationRequest)(finding(50), src).region.startLine, (0, aiRemediation_1.buildRemediationRequest)(finding(50), src).region.endLine], [38, 62]);
    const top = (0, aiRemediation_1.buildRemediationRequest)(finding(3), src).region;
    assert.deepEqual([top.startLine, top.endLine], [1, 15]);
    const bottom = (0, aiRemediation_1.buildRemediationRequest)(finding(99), src).region;
    assert.deepEqual([bottom.startLine, bottom.endLine], [87, 100]);
    const noLine = (0, aiRemediation_1.buildRemediationRequest)(finding(), src).region;
    assert.deepEqual([noLine.startLine, noLine.endLine], [1, 100]);
    const small = (0, aiRemediation_1.buildRemediationRequest)(finding(5), 'a\nb\nc\n').region;
    assert.deepEqual([small.startLine, small.endLine, small.original], [1, 3, 'a\nb\nc']);
});
(0, node_test_1.test)('secrets are redacted from the prompt and recorded', () => {
    const req = (0, aiRemediation_1.buildRemediationRequest)(finding(50), bigSource());
    assert.ok(!req.user.includes(AWS), 'AWS key leaked');
    assert.ok(!req.user.includes(PASSWORD), 'password leaked');
    assert.ok(!req.system.includes(AWS));
    const originals = Object.values(req.redactions);
    assert.ok(originals.includes(AWS));
    assert.ok(originals.includes(PASSWORD));
    for (const p of Object.keys(req.redactions)) {
        assert.match(p, /^__ISENTINEL_REDACTED_\d+__$/);
        assert.ok(req.user.includes(p));
    }
    assert.ok(req.region.original.includes(AWS), 'region original keeps the real text');
    assert.match(req.user, /50 \|/);
    assert.match(req.user, /CWE-798/);
    // Ordinary code is not redacted.
    assert.ok(req.user.includes('val v45 = 45'));
});
(0, node_test_1.test)('parser tolerates fences and prose, rejects invalid output', () => {
    const json = '{"explanation": "Use the keystore.", "replacement": "val x = 1"}';
    assert.deepEqual((0, aiRemediation_1.parseProposalText)(json), { explanation: 'Use the keystore.', replacement: 'val x = 1' });
    assert.equal((0, aiRemediation_1.parseProposalText)('```json\n' + json + '\n```').replacement, 'val x = 1');
    assert.equal((0, aiRemediation_1.parseProposalText)('Here is the fix:\n' + json + '\nHope it helps {really}.').replacement, 'val x = 1');
    assert.throws(() => (0, aiRemediation_1.parseProposalText)('no json here'), /not valid JSON/);
    assert.throws(() => (0, aiRemediation_1.parseProposalText)('{"explanation": "x", "replacement": "  "}'), /replacement/);
});
function writeSource(dir, text, name = 'App.kt') {
    const file = path.join(dir, name);
    fs.writeFileSync(file, text);
    return file;
}
function fakeFetch(status, body, calls) {
    return (async (url, init) => {
        calls.push({ url, init });
        return new Response(JSON.stringify(body), { status });
    });
}
/** Echoes back the first placeholder the prompt contains, as a well-behaved model would. */
function replacementFromPrompt(prompt) {
    const p = prompt.match(/__ISENTINEL_REDACTED_\d+__/)[0];
    return `    val awsKey = BuildConfig.AWS_KEY // was ${p}`;
}
(0, node_test_1.test)('requestProposal calls Anthropic with key headers and restores placeholders', async () => {
    const dir = tmpDir();
    const file = writeSource(dir, bigSource());
    const calls = [];
    let captured = '';
    const fetchImpl = (async (url, init) => {
        calls.push({ url, init });
        captured = JSON.parse(init.body).messages[0].content;
        const text = JSON.stringify({ explanation: 'Moved the key out.', replacement: replacementFromPrompt(captured) });
        return new Response(JSON.stringify({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }], stop_reason: 'end_turn' }));
    });
    const config = { provider: 'anthropic', endpoint: 'https://api.anthropic.com/', model: 'claude-sonnet-5-5', apiKey: 'test-key' };
    const p = await (0, aiRemediation_1.requestProposal)(config, finding(50), file, { fetchImpl });
    assert.equal(calls[0].url, 'https://api.anthropic.com/v1/messages');
    assert.equal(calls[0].init.headers['x-api-key'], 'test-key');
    assert.equal(calls[0].init.headers['anthropic-version'], '2023-06-01');
    const body = JSON.parse(calls[0].init.body);
    assert.equal(body.model, 'claude-sonnet-5-5');
    assert.ok(typeof body.system === 'string' && body.max_tokens > 0);
    assert.ok(!calls[0].init.body.includes(AWS) && !calls[0].init.body.includes(PASSWORD), 'secret sent to provider');
    assert.ok(p.replacement.includes(AWS), 'placeholder restored to original');
    assert.equal(p.explanation, 'Moved the key out.');
    assert.deepEqual([p.region.startLine, p.region.endLine], [38, 62]);
    assert.match(p.sourceHash, /^[0-9a-f]{64}$/);
});
(0, node_test_1.test)('requestProposal calls an OpenAI-compatible endpoint without a key', async () => {
    const dir = tmpDir();
    const file = writeSource(dir, 'val a = 1\n');
    const calls = [];
    const content = JSON.stringify({ explanation: 'ok', replacement: 'val a = 2' });
    const config = { provider: 'openai-compatible', endpoint: 'http://localhost:11434/v1', model: 'llama3.1' };
    const p = await (0, aiRemediation_1.requestProposal)(config, finding(1), file, { fetchImpl: fakeFetch(200, { choices: [{ message: { content } }] }, calls) });
    assert.equal(calls[0].url, 'http://localhost:11434/v1/chat/completions');
    assert.equal(calls[0].init.headers.authorization, undefined);
    assert.equal(JSON.parse(calls[0].init.body).model, 'llama3.1');
    assert.equal(p.replacement, 'val a = 2');
    const withKey = { ...config, apiKey: 'k' };
    await (0, aiRemediation_1.requestProposal)(withKey, finding(1), file, { fetchImpl: fakeFetch(200, { choices: [{ message: { content } }] }, calls) });
    assert.equal(calls[1].init.headers.authorization, 'Bearer k');
});
(0, node_test_1.test)('requestProposal maps HTTP errors and refuses unsupported files', async () => {
    const dir = tmpDir();
    const file = writeSource(dir, 'val a = 1\n');
    const config = { provider: 'anthropic', endpoint: 'https://api.anthropic.com', model: 'm', apiKey: 'k' };
    await assert.rejects((0, aiRemediation_1.requestProposal)(config, finding(1), file, { fetchImpl: fakeFetch(401, {}, []) }), /API key/);
    await assert.rejects((0, aiRemediation_1.requestProposal)(config, finding(1), file, { fetchImpl: fakeFetch(429, {}, []) }), /rate limit/);
    await assert.rejects((0, aiRemediation_1.requestProposal)(config, finding(1), file, { fetchImpl: fakeFetch(404, {}, []) }), /not found/);
    const failing = (async () => { throw new TypeError('fetch failed'); });
    await assert.rejects((0, aiRemediation_1.requestProposal)(config, finding(1), file, { fetchImpl: failing }), /Could not reach/);
    const bin = writeSource(dir, 'x', 'classes.dex');
    await assert.rejects((0, aiRemediation_1.requestProposal)(config, finding(1), bin, { fetchImpl: fakeFetch(200, {}, []) }), /not a supported editable source/);
});
function proposal(file, text, startLine, endLine, replacement) {
    const original = text.split(/\r?\n/).slice(startLine - 1, endLine).join('\n');
    return {
        file, explanation: '', region: { startLine, endLine, original }, replacement,
        sourceHash: crypto.createHash('sha256').update(Buffer.from(text)).digest('hex'),
        provider: 'anthropic', model: 'm', createdAt: ''
    };
}
(0, node_test_1.test)('proposedText preserves LF and CRLF line endings', () => {
    const lf = 'a\nb\nc\n';
    assert.equal((0, aiRemediation_1.proposedText)(lf, proposal('', lf, 2, 2, 'B1\nB2')), 'a\nB1\nB2\nc\n');
    const crlf = 'a\r\nb\r\nc';
    assert.equal((0, aiRemediation_1.proposedText)(crlf, proposal('', crlf, 2, 3, 'X\nY')), 'a\r\nX\r\nY');
});
(0, node_test_1.test)('applyProposal backs up, then writes the change; restoreBackup undoes it', () => {
    const dir = tmpDir();
    const text = 'line1\nline2\nline3\n';
    const file = writeSource(dir, text);
    const p = proposal(file, text, 2, 2, 'fixed2');
    const { backupPath } = (0, aiRemediation_1.applyProposal)(file, p, path.join(dir, 'backups', 'nested'), new Date('2026-01-02T03:04:05Z'));
    assert.equal(fs.readFileSync(backupPath, 'utf8'), text);
    assert.match(path.basename(backupPath), /^App\.kt\.2026-01-02T03-04-05-000Z\.bak$/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'line1\nfixed2\nline3\n');
    assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith('.tmp')), []);
    (0, aiRemediation_1.restoreBackup)(file, backupPath);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
});
(0, node_test_1.test)('applyProposal rejects a changed file and a mismatched region', () => {
    const dir = tmpDir();
    const text = 'line1\nline2\nline3\n';
    const file = writeSource(dir, text);
    const p = proposal(file, text, 2, 2, 'fixed2');
    fs.writeFileSync(file, text + 'edited\n');
    assert.throws(() => (0, aiRemediation_1.applyProposal)(file, p, path.join(dir, 'b')), aiRemediation_1.StaleSourceError);
    assert.equal(fs.existsSync(path.join(dir, 'b')), false, 'no backup when nothing is applied');
    fs.writeFileSync(file, text);
    const wrongRegion = { ...p, region: { ...p.region, original: 'something else' } };
    assert.throws(() => (0, aiRemediation_1.applyProposal)(file, wrongRegion, path.join(dir, 'b')), /no longer matches/);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
});
//# sourceMappingURL=remediation.test.js.map