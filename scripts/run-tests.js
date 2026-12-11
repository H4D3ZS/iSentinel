/**
 * Cross-platform test runner: finds out/test/*.test.js and passes them to "node --test".
 * (cmd.exe on Windows does not expand globs, and Node before v21 does not either.)
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'out', 'test');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.test.js')).map(f => path.join(dir, f));
const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(result.status ?? 1);
