/**
 * Quick console scan of one or more inputs (.ipa, source .zip or folder).
 * Usage: node scripts/scan_real_apps.js <path> [<path> ...] [--debug]
 * For the thesis evaluation use scripts/run_thesis_evaluation.js instead.
 */
const { scanIPA } = require('../out/analyzer/scanner');
const path = require('path');

async function main() {
  const args = process.argv.slice(2);
  const mode = args.includes('--debug') ? 'Debug' : 'Release';
  const inputs = args.filter(a => !a.startsWith('--'));
  if (inputs.length === 0) {
    console.log('Usage: node scripts/scan_real_apps.js <app.ipa | project.zip | folder> [...] [--debug]');
    process.exit(1);
  }
  for (const input of inputs) {
    const t0 = Date.now();
    const report = await scanIPA(path.resolve(input), undefined, { targetMode: mode });
    console.log(`\n${path.basename(input)} [${report.inputKind}, ${mode}] ${report.findings.length} findings in ${Date.now() - t0} ms, risk ${report.riskScore}/100 (${report.riskLevel})`);
    for (const f of report.findings) {
      console.log(`  ${f.id.padEnd(10)} ${f.severity.padEnd(8)} ${f.title} @ ${f.location}`);
    }
  }
}

main().catch(err => {
  console.error(err.message || err);
  process.exit(1);
});
