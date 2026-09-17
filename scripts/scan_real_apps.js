const { scanIPA } = require('../out/analyzer/scanner');
const path = require('path');
const fs = require('fs');

async function testApp(filename) {
  const ipaPath = path.join(__dirname, '..', 'out', 'test-fixtures', filename);
  if (!fs.existsSync(ipaPath)) {
    console.log(`File not found: ${ipaPath}`);
    return;
  }
  const stat = fs.statSync(ipaPath);
  console.log(`\n======================================================`);
  console.log(`SCANNING: ${filename} (${(stat.size / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`======================================================`);

  const t0 = Date.now();
  const report = await scanIPA(ipaPath, (p) => {
    // only log every 20%
    if (p.percent % 20 === 0 || p.percent === 100) {
      console.log(`  [${p.percent}%] ${p.stage}`);
    }
  });
  const duration = ((Date.now() - t0) / 1000).toFixed(2);

  console.log(`Scan completed in ${duration}s!`);
  console.log(`App Name:      ${report.appMetadata.appName}`);
  console.log(`Bundle ID:     ${report.appMetadata.bundleId}`);
  console.log(`Version:       ${report.appMetadata.version} (${report.appMetadata.buildVersion})`);
  console.log(`Target Mode:   ${report.targetMode}`);
  console.log(`Risk Score:    ${report.riskScore}/100 [${report.riskLevel.toUpperCase()}]`);
  console.log(`Total Findings:${report.findings.length}`);
  console.log(`Severity:      Critical: ${report.severitySummary.critical} | High: ${report.severitySummary.high} | Med: ${report.severitySummary.medium} | Low: ${report.severitySummary.low} | Info: ${report.severitySummary.info}`);
  console.log(`Categories:    Binary: ${report.categorySummary.binaryAnalysis} | Insecure APIs: ${report.categorySummary.insecureApis} | Crypto: ${report.categorySummary.weakCrypto} | Privacy: ${report.categorySummary.permissionsPrivacy} | Code: ${report.categorySummary.codeAnalysis} | Secrets: ${report.categorySummary.hardcodedSecrets} | Storage: ${report.categorySummary.insecureStorage} | API: ${report.categorySummary.apiSecurity}`);
  
  if (report.findings.length > 0) {
    console.log(`\nSample Findings:`);
    report.findings.slice(0, 5).forEach((f, idx) => {
      console.log(`  ${idx + 1}. [${f.severity}] ${f.id}: ${f.title}`);
      console.log(`     Evidence: ${f.evidence.replace(/\n/g, ' ').slice(0, 90)}...`);
    });
  }
}

async function main() {
  const apps = ['Runner.ipa', 'Relaxin.ipa', 'Temu.ipa'];
  for (const app of apps) {
    try {
      await testApp(app);
    } catch (err) {
      console.error(`Failed to scan ${app}:`, err);
    }
  }
}

main();
