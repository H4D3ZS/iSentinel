/**
 * Launches a real VS Code instance with iSentinel loaded and runs ./suite.ts inside it.
 * Run with "npm run test:integration" (downloads VS Code into .vscode-test on first run).
 */
import * as path from 'path';
import { runTests } from '@vscode/test-electron';

async function main(): Promise<void> {
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  try {
    await runTests({
      extensionDevelopmentPath: repoRoot,
      extensionTestsPath: path.resolve(__dirname, 'suite'),
      launchArgs: [path.join(repoRoot, 'fixtures', 'VulnSource'), '--disable-extensions', '--skip-welcome', '--skip-release-notes']
    });
  } catch (err) {
    console.error('Integration tests failed:', err);
    process.exit(1);
  }
}

main();
