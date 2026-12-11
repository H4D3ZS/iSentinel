/**
 * iSentinel thesis evaluation (Objective 7).
 *
 *   node scripts/run_thesis_evaluation.js
 *       Controlled evaluation: scans every fixture in fixtures/ground_truth.json and reports
 *       TP / FP / FN, precision, recall and F1 per fixture, per rule and overall.
 *
 *   node scripts/run_thesis_evaluation.js --label-sheet <dir-with-apps> [--mode Release|Debug]
 *       Real-world evaluation, step 1: scans every .ipa / .zip / folder in <dir> (open-source apps
 *       only) and writes a CSV labelling sheet. Two researchers fill "rater1" and "rater2" with TP
 *       or FP independently, then agree on "final".
 *
 *   node scripts/run_thesis_evaluation.js --score-labels <labelled.csv>
 *       Real-world evaluation, step 2: precision per category from "final", and Cohen's kappa
 *       between the two raters. Recall is not computed for real apps, because the full set of
 *       real issues in them is unknown.
 *
 * Only the six core categories are evaluated. Run "npm run compile" first.
 */
const path = require('path');
const fs = require('fs');
const { scanIPA } = require('../out/analyzer/scanner');
const { matchFindings, computeMetrics, cohensKappa } = require('../out/analyzer/evaluation');
const { isCoreFinding, CATEGORY_LABELS } = require('../out/analyzer/models');

const repoRoot = path.join(__dirname, '..');
const fixturesDir = path.join(repoRoot, 'out', 'test-fixtures');
const resultsDir = path.join(repoRoot, 'out', 'evaluation');

const pct = v => (v === null ? 'n/a' : `${(v * 100).toFixed(1)}%`);
const csvCell = v => `"${String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;

async function controlledEvaluation() {
  const groundTruth = JSON.parse(fs.readFileSync(path.join(repoRoot, 'fixtures', 'ground_truth.json'), 'utf-8'));
  const perRule = new Map();
  const perFixture = [];
  const details = [];
  const bump = (ruleId, key) => {
    if (!perRule.has(ruleId)) { perRule.set(ruleId, { tp: 0, fp: 0, fn: 0 }); }
    perRule.get(ruleId)[key]++;
  };

  for (const [name, spec] of Object.entries(groundTruth.fixtures)) {
    const fixturePath = path.join(fixturesDir, name);
    if (!fs.existsSync(fixturePath)) {
      throw new Error(`Missing fixture ${name}. Run "npm run fixtures" first.`);
    }
    const t0 = process.hrtime.bigint();
    const report = await scanIPA(fixturePath, undefined, { targetMode: spec.mode, includeSupplementary: false });
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;

    const result = matchFindings(report.findings, spec.expected);
    result.truePositives.forEach(m => bump(m.expected.ruleId, 'tp'));
    result.falsePositives.forEach(f => bump(f.ruleId, 'fp'));
    result.falseNegatives.forEach(e => bump(e.ruleId, 'fn'));

    const m = computeMetrics(result.truePositives.length, result.falsePositives.length, result.falseNegatives.length);
    perFixture.push({ name, mode: spec.mode, ms, ...m });

    result.falsePositives.forEach(f => details.push(`- **FP** \`${name}\` ${f.ruleId} at ${f.location}: ${f.title}`));
    result.falseNegatives.forEach(e => details.push(`- **FN** \`${name}\` ${e.ruleId} at ${e.file ?? '(app-wide)'}${e.line ? `:${e.line}` : ''}${e.note ? ` (${e.note})` : ''}`));
  }

  const total = perFixture.reduce((a, f) => ({ tp: a.tp + f.tp, fp: a.fp + f.fp, fn: a.fn + f.fn }), { tp: 0, fp: 0, fn: 0 });
  const overall = computeMetrics(total.tp, total.fp, total.fn);

  console.log('\nControlled evaluation (core categories only)\n');
  console.log('Fixture'.padEnd(18), 'Mode'.padEnd(8), 'TP'.padStart(3), 'FP'.padStart(3), 'FN'.padStart(3), 'Precision'.padStart(10), 'Recall'.padStart(8), 'F1'.padStart(7), 'Time'.padStart(9));
  for (const f of perFixture) {
    console.log(f.name.padEnd(18), f.mode.padEnd(8), String(f.tp).padStart(3), String(f.fp).padStart(3), String(f.fn).padStart(3),
      pct(f.precision).padStart(10), pct(f.recall).padStart(8), (f.f1 === null ? 'n/a' : f.f1.toFixed(3)).padStart(7), `${f.ms.toFixed(0)} ms`.padStart(9));
  }
  console.log('OVERALL'.padEnd(27), String(total.tp).padStart(3), String(total.fp).padStart(3), String(total.fn).padStart(3),
    pct(overall.precision).padStart(10), pct(overall.recall).padStart(8), (overall.f1 === null ? 'n/a' : overall.f1.toFixed(3)).padStart(7));
  if (details.length) { console.log('\n' + details.join('\n')); }

  const rules = [...perRule.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
  const md = `# iSentinel controlled evaluation

Generated ${new Date().toISOString()} by \`scripts/run_thesis_evaluation.js\`.

Ground truth: \`fixtures/ground_truth.json\` (written by hand from the fixture files).
Only the six core categories are counted. A finding is a true positive when its rule and
file (and line, when given) match a ground-truth entry; all other findings are false positives.

## Per fixture

| Fixture | Mode | TP | FP | FN | Precision | Recall | F1 | Scan time |
|---|---|---|---|---|---|---|---|---|
${perFixture.map(f => `| ${f.name} | ${f.mode} | ${f.tp} | ${f.fp} | ${f.fn} | ${pct(f.precision)} | ${pct(f.recall)} | ${f.f1 === null ? 'n/a' : f.f1.toFixed(3)} | ${f.ms.toFixed(0)} ms |`).join('\n')}
| **Overall** | | **${total.tp}** | **${total.fp}** | **${total.fn}** | **${pct(overall.precision)}** | **${pct(overall.recall)}** | **${overall.f1 === null ? 'n/a' : overall.f1.toFixed(3)}** | |

## Per rule

| Rule | TP | FP | FN | Precision | Recall |
|---|---|---|---|---|---|
${rules.map(([id, r]) => { const m = computeMetrics(r.tp, r.fp, r.fn); return `| ${id} | ${r.tp} | ${r.fp} | ${r.fn} | ${pct(m.precision)} | ${pct(m.recall)} |`; }).join('\n')}

## Errors

${details.length ? details.join('\n') : 'None.'}

> These fixtures are small and were written by the same team that wrote the rules, so perfect
> scores here show the rules work as designed, not that they generalise. Report them together with
> the intentionally vulnerable apps and the real-world precision study.
`;
  fs.mkdirSync(resultsDir, { recursive: true });
  fs.writeFileSync(path.join(resultsDir, 'controlled_results.md'), md, 'utf-8');
  fs.writeFileSync(path.join(resultsDir, 'controlled_per_rule.csv'),
    ['rule,tp,fp,fn', ...rules.map(([id, r]) => `${id},${r.tp},${r.fp},${r.fn}`)].join('\r\n'), 'utf-8');
  console.log(`\nWrote ${path.relative(repoRoot, path.join(resultsDir, 'controlled_results.md'))}`);
}

async function writeLabelSheet(dir, mode) {
  const entries = fs.readdirSync(dir)
    .filter(n => !n.startsWith('.'))
    .map(n => path.join(dir, n))
    .filter(p => fs.statSync(p).isDirectory() || /\.(ipa|zip)$/i.test(p));

  const rows = [['app', 'input', 'finding_id', 'rule_id', 'category', 'severity', 'confidence', 'location', 'title', 'evidence_redacted', 'scan_ms', 'rater1', 'rater2', 'final', 'notes'].join(',')];
  for (const input of entries) {
    const t0 = process.hrtime.bigint();
    const report = await scanIPA(input, undefined, { targetMode: mode, includeSupplementary: false });
    const ms = (Number(process.hrtime.bigint() - t0) / 1e6).toFixed(0);
    const core = report.findings.filter(isCoreFinding);
    console.log(`${path.basename(input)}: ${core.length} core findings (${ms} ms)`);
    for (const f of core) {
      rows.push([report.appMetadata.appName, path.basename(input), f.id, f.ruleId, CATEGORY_LABELS[f.category], f.severity, f.confidence || '',
        f.location, f.title, f.evidence, ms, '', '', '', ''].map(csvCell).join(','));
    }
  }
  fs.mkdirSync(resultsDir, { recursive: true });
  const out = path.join(resultsDir, 'label_sheet.csv');
  fs.writeFileSync(out, rows.join('\r\n'), 'utf-8');
  console.log(`\nWrote ${path.relative(repoRoot, out)}. Fill rater1/rater2 with TP or FP independently, then agree on "final".`);
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') { quoted = false; }
      else { cell += c; }
    } else if (c === '"') { quoted = true; }
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else { cell += c; }
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [header, ...data] = rows;
  return data.filter(r => r.length > 1).map(r => Object.fromEntries(header.map((h, i) => [h, (r[i] || '').trim()])));
}

function scoreLabels(csvPath) {
  const rows = parseCsv(fs.readFileSync(csvPath, 'utf-8'));
  const norm = v => v.toUpperCase();
  const labelled = rows.filter(r => ['TP', 'FP'].includes(norm(r.final)));
  const both = rows.filter(r => ['TP', 'FP'].includes(norm(r.rater1)) && ['TP', 'FP'].includes(norm(r.rater2)));
  const kappa = cohensKappa(both.map(r => norm(r.rater1)), both.map(r => norm(r.rater2)));

  const groups = new Map();
  for (const r of labelled) {
    for (const key of [r.category, 'All core categories']) {
      if (!groups.has(key)) { groups.set(key, { tp: 0, fp: 0 }); }
      groups.get(key)[norm(r.final) === 'TP' ? 'tp' : 'fp']++;
    }
  }
  console.log(`\nLabelled findings: ${labelled.length} of ${rows.length}. Cohen's kappa (rater1 vs rater2, n=${both.length}): ${kappa === null ? 'n/a' : kappa.toFixed(3)}\n`);
  for (const [key, g] of groups) {
    console.log(`${key.padEnd(28)} TP ${String(g.tp).padStart(4)}  FP ${String(g.fp).padStart(4)}  precision ${pct(computeMetrics(g.tp, g.fp, 0).precision)}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const modeIdx = args.indexOf('--mode');
  const mode = modeIdx !== -1 ? args[modeIdx + 1] : 'Release';
  if (args[0] === '--label-sheet' && args[1]) { return writeLabelSheet(path.resolve(args[1]), mode); }
  if (args[0] === '--score-labels' && args[1]) { return scoreLabels(path.resolve(args[1])); }
  return controlledEvaluation();
}

main().catch(err => {
  console.error(err.message || err);
  process.exit(1);
});
