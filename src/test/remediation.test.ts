import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Finding } from '../analyzer/models';
import {
  AiConfig, Proposal, StaleSourceError, applyProposal, buildRemediationRequest, isEditableSource,
  parseProposalText, proposedText, requestProposal, restoreBackup
} from '../remediation/aiRemediation';

const AWS = 'AKIAQ7R3Z5K2M8N4P6W1';
const PASSWORD = 'Adm1n!2024secure';

function finding(line?: number): Finding {
  return {
    id: 'HS-001', ruleId: 'HS-001', category: 'HARDCODED_SECRET', title: 'AWS Access Key ID Detected',
    severity: 'CRITICAL', description: 'desc', evidence: 'ev', location: 'App.kt:1', recommendation: 'rec',
    cwe: 'CWE-798', owasp: 'M1', masvs: 'MASVS-STORAGE-1', file: 'App.kt', line
  };
}

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-rem-'));
}

/** 100-line Kotlin file with secrets on lines 50 and 51. */
function bigSource(): string {
  const lines = Array.from({ length: 100 }, (_, i) => `    val v${i + 1} = ${i + 1}`);
  lines[49] = `    val awsKey = "${AWS}"`;
  lines[50] = `    val password = "${PASSWORD}"`;
  return lines.join('\n') + '\n';
}

test('isEditableSource accepts source files only', () => {
  assert.ok(isEditableSource('a/Main.kt'));
  assert.ok(isEditableSource('Info.PLIST'));
  assert.ok(!isEditableSource('classes.dex'));
  assert.ok(!isEditableSource('App.ipa'));
});

test('request region is clamped around the finding line', () => {
  const src = bigSource();
  assert.deepEqual(
    [buildRemediationRequest(finding(50), src).region.startLine, buildRemediationRequest(finding(50), src).region.endLine], [38, 62]);
  const top = buildRemediationRequest(finding(3), src).region;
  assert.deepEqual([top.startLine, top.endLine], [1, 15]);
  const bottom = buildRemediationRequest(finding(99), src).region;
  assert.deepEqual([bottom.startLine, bottom.endLine], [87, 100]);
  const noLine = buildRemediationRequest(finding(), src).region;
  assert.deepEqual([noLine.startLine, noLine.endLine], [1, 100]);
  const small = buildRemediationRequest(finding(5), 'a\nb\nc\n').region;
  assert.deepEqual([small.startLine, small.endLine, small.original], [1, 3, 'a\nb\nc']);
});

test('secrets are redacted from the prompt and recorded', () => {
  const req = buildRemediationRequest(finding(50), bigSource());
  assert.ok(!req.user.includes(AWS), 'AWS key leaked');
  assert.ok(!req.user.includes(PASSWORD), 'password leaked');
  assert.ok(!req.system.includes(AWS));
  const originals = Object.values(req.redactions);
  assert.ok(originals.includes(AWS));
  assert.ok(originals.includes(PASSWORD));
  for (const p of Object.keys(req.redactions)) { assert.match(p, /^__ISENTINEL_REDACTED_\d+__$/); assert.ok(req.user.includes(p)); }
  assert.ok(req.region.original.includes(AWS), 'region original keeps the real text');
  assert.match(req.user, /50 \|/);
  assert.match(req.user, /CWE-798/);
  // Ordinary code is not redacted.
  assert.ok(req.user.includes('val v45 = 45'));
});

test('parser tolerates fences and prose, rejects invalid output', () => {
  const json = '{"explanation": "Use the keystore.", "replacement": "val x = 1"}';
  assert.deepEqual(parseProposalText(json), { explanation: 'Use the keystore.', replacement: 'val x = 1' });
  assert.equal(parseProposalText('```json\n' + json + '\n```').replacement, 'val x = 1');
  assert.equal(parseProposalText('Here is the fix:\n' + json + '\nHope it helps {really}.').replacement, 'val x = 1');
  assert.throws(() => parseProposalText('no json here'), /not valid JSON/);
  assert.throws(() => parseProposalText('{"explanation": "x", "replacement": "  "}'), /replacement/);
});

function writeSource(dir: string, text: string, name = 'App.kt'): string {
  const file = path.join(dir, name);
  fs.writeFileSync(file, text);
  return file;
}

function fakeFetch(status: number, body: unknown, calls: { url: string; init: any }[]): typeof fetch {
  return (async (url: string, init: any) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
}

/** Echoes back the first placeholder the prompt contains, as a well-behaved model would. */
function replacementFromPrompt(prompt: string): string {
  const p = prompt.match(/__ISENTINEL_REDACTED_\d+__/)![0];
  return `    val awsKey = BuildConfig.AWS_KEY // was ${p}`;
}

test('requestProposal calls Anthropic with key headers and restores placeholders', async () => {
  const dir = tmpDir();
  const file = writeSource(dir, bigSource());
  const calls: { url: string; init: any }[] = [];
  let captured = '';
  const fetchImpl = (async (url: string, init: any) => {
    calls.push({ url, init });
    captured = JSON.parse(init.body).messages[0].content;
    const text = JSON.stringify({ explanation: 'Moved the key out.', replacement: replacementFromPrompt(captured) });
    return new Response(JSON.stringify({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }], stop_reason: 'end_turn' }));
  }) as unknown as typeof fetch;

  const config: AiConfig = { provider: 'anthropic', endpoint: 'https://api.anthropic.com/', model: 'claude-sonnet-5-5', apiKey: 'test-key' };
  const p = await requestProposal(config, finding(50), file, { fetchImpl });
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

test('requestProposal calls an OpenAI-compatible endpoint without a key', async () => {
  const dir = tmpDir();
  const file = writeSource(dir, 'val a = 1\n');
  const calls: { url: string; init: any }[] = [];
  const content = JSON.stringify({ explanation: 'ok', replacement: 'val a = 2' });
  const config: AiConfig = { provider: 'openai-compatible', endpoint: 'http://localhost:11434/v1', model: 'llama3.1' };
  const p = await requestProposal(config, finding(1), file, { fetchImpl: fakeFetch(200, { choices: [{ message: { content } }] }, calls) });
  assert.equal(calls[0].url, 'http://localhost:11434/v1/chat/completions');
  assert.equal(calls[0].init.headers.authorization, undefined);
  assert.equal(JSON.parse(calls[0].init.body).model, 'llama3.1');
  assert.equal(p.replacement, 'val a = 2');

  const withKey = { ...config, apiKey: 'k' };
  await requestProposal(withKey, finding(1), file, { fetchImpl: fakeFetch(200, { choices: [{ message: { content } }] }, calls) });
  assert.equal(calls[1].init.headers.authorization, 'Bearer k');
});

test('requestProposal maps HTTP errors and refuses unsupported files', async () => {
  const dir = tmpDir();
  const file = writeSource(dir, 'val a = 1\n');
  const config: AiConfig = { provider: 'anthropic', endpoint: 'https://api.anthropic.com', model: 'm', apiKey: 'k' };
  await assert.rejects(requestProposal(config, finding(1), file, { fetchImpl: fakeFetch(401, {}, []) }), /API key/);
  await assert.rejects(requestProposal(config, finding(1), file, { fetchImpl: fakeFetch(429, {}, []) }), /rate limit/);
  await assert.rejects(requestProposal(config, finding(1), file, { fetchImpl: fakeFetch(404, {}, []) }), /not found/);
  const failing = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
  await assert.rejects(requestProposal(config, finding(1), file, { fetchImpl: failing }), /Could not reach/);
  const bin = writeSource(dir, 'x', 'classes.dex');
  await assert.rejects(requestProposal(config, finding(1), bin, { fetchImpl: fakeFetch(200, {}, []) }), /not a supported editable source/);
});

function proposal(file: string, text: string, startLine: number, endLine: number, replacement: string): Proposal {
  const original = text.split(/\r?\n/).slice(startLine - 1, endLine).join('\n');
  return {
    file, explanation: '', region: { startLine, endLine, original }, replacement,
    sourceHash: crypto.createHash('sha256').update(Buffer.from(text)).digest('hex'),
    provider: 'anthropic', model: 'm', createdAt: ''
  };
}

test('proposedText preserves LF and CRLF line endings', () => {
  const lf = 'a\nb\nc\n';
  assert.equal(proposedText(lf, proposal('', lf, 2, 2, 'B1\nB2')), 'a\nB1\nB2\nc\n');
  const crlf = 'a\r\nb\r\nc';
  assert.equal(proposedText(crlf, proposal('', crlf, 2, 3, 'X\nY')), 'a\r\nX\r\nY');
});

test('applyProposal backs up, then writes the change; restoreBackup undoes it', () => {
  const dir = tmpDir();
  const text = 'line1\nline2\nline3\n';
  const file = writeSource(dir, text);
  const p = proposal(file, text, 2, 2, 'fixed2');
  const { backupPath } = applyProposal(file, p, path.join(dir, 'backups', 'nested'), new Date('2026-01-02T03:04:05Z'));
  assert.equal(fs.readFileSync(backupPath, 'utf8'), text);
  assert.match(path.basename(backupPath), /^App\.kt\.2026-01-02T03-04-05-000Z\.bak$/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'line1\nfixed2\nline3\n');
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith('.tmp')), []);
  restoreBackup(file, backupPath);
  assert.equal(fs.readFileSync(file, 'utf8'), text);
});

test('applyProposal rejects a changed file and a mismatched region', () => {
  const dir = tmpDir();
  const text = 'line1\nline2\nline3\n';
  const file = writeSource(dir, text);
  const p = proposal(file, text, 2, 2, 'fixed2');
  fs.writeFileSync(file, text + 'edited\n');
  assert.throws(() => applyProposal(file, p, path.join(dir, 'b')), StaleSourceError);
  assert.equal(fs.existsSync(path.join(dir, 'b')), false, 'no backup when nothing is applied');

  fs.writeFileSync(file, text);
  const wrongRegion = { ...p, region: { ...p.region, original: 'something else' } };
  assert.throws(() => applyProposal(file, wrongRegion, path.join(dir, 'b')), /no longer matches/);
  assert.equal(fs.readFileSync(file, 'utf8'), text);
});
