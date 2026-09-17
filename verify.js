const { scanIPA } = require('./out/analyzer/scanner');
const path = require('path');

async function main() {
  const ipaPath = path.join(__dirname, 'out', 'test-fixtures', 'VulnApp.ipa');
  console.log('Scanning:', ipaPath);
  console.log('---');

  const report = await scanIPA(ipaPath, (p) => {
    console.log(`[${p.percent}%] ${p.stage}`);
  });

  console.log('\n=== REPORT SUMMARY ===');
  console.log('App:', report.appMetadata.appName);
  console.log('Bundle ID:', report.appMetadata.bundleId);
  console.log('Version:', report.appMetadata.version, `(${report.appMetadata.buildVersion})`);
  console.log('Build Mode:', report.appMetadata.buildMode);
  console.log('Risk Score:', report.riskScore, '/ 100');
  console.log('Risk Level:', report.riskLevel);
  console.log('');
  console.log('Severity Breakdown:');
  console.log('  Critical:', report.severitySummary.critical);
  console.log('  High:', report.severitySummary.high);
  console.log('  Medium:', report.severitySummary.medium);
  console.log('  Low:', report.severitySummary.low);
  console.log('  Info:', report.severitySummary.info);
  console.log('');
  console.log('Category Breakdown:');
  console.log('  Binary Protections:', report.categorySummary.binaryAnalysis);
  console.log('  Insecure C APIs:', report.categorySummary.insecureApis);
  console.log('  Weak Cryptography:', report.categorySummary.weakCrypto);
  console.log('  Permissions & Privacy:', report.categorySummary.permissionsPrivacy);
  console.log('  Code & WebViews:', report.categorySummary.codeAnalysis);
  console.log('  Hardcoded Secrets:', report.categorySummary.hardcodedSecrets);
  console.log('  Insecure Storage:', report.categorySummary.insecureStorage);
  console.log('  API Security:', report.categorySummary.apiSecurity);
  console.log('');
  console.log('=== ALL FINDINGS ===');
  for (const f of report.findings) {
    console.log(`\n[${f.severity}] ${f.id} - ${f.title}`);
    console.log(`  Category: ${f.category}`);
    console.log(`  Evidence: ${f.evidence.slice(0, 80)}`);
    console.log(`  Location: ${f.location}`);
    if (f.cwe) console.log(`  CWE: ${f.cwe}`);
    if (f.owasp) console.log(`  OWASP: ${f.owasp}`);
  }
  console.log('\nTotal findings:', report.findings.length);
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
