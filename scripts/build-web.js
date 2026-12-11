/**
 * Builds the iSentinel website into web/site/ (deployed to Vercel from that folder):
 *   index.html, hub/* (the Learning Hub page), three/* (three.js), api/hub.js (bundled server).
 * Run: npm run build:web    Deploy: cd web/site && vercel deploy --prod
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const site = path.join(root, 'web', 'site');
const rel = (...p) => path.join(root, ...p);

// Keep web/site/.vercel (the project link); replace everything else.
fs.mkdirSync(site, { recursive: true });
for (const entry of fs.readdirSync(site)) {
  if (entry !== '.vercel') { fs.rmSync(path.join(site, entry), { recursive: true, force: true }); }
}

const copy = (from, to) => fs.cpSync(rel(from), path.join(site, to), { recursive: true });
copy('media/hub/hub.js', 'hub/hub.js');
copy('media/hub/game.js', 'hub/game.js');
copy('media/hub/hub.css', 'hub/hub.css');
copy('media/hub/assets/robot.glb.js', 'hub/assets/robot.glb.js');
copy('media/hub/assets/CREDITS.md', 'hub/assets/CREDITS.md');
copy('web/host.js', 'hub/host.js');
copy('node_modules/three/build/three.module.min.js', 'three/three.module.min.js');
copy('node_modules/three/build/three.core.min.js', 'three/three.core.min.js');
copy('node_modules/three/LICENSE', 'three/LICENSE');
for (const dir of ['environments', 'math', 'postprocessing', 'shaders', 'utils']) {
  copy(`node_modules/three/examples/jsm/${dir}`, `three/addons/${dir}`);
}
copy('node_modules/three/examples/jsm/loaders/GLTFLoader.js', 'three/addons/loaders/GLTFLoader.js');
copy('node_modules/three/examples/jsm/renderers/CSS2DRenderer.js', 'three/addons/renderers/CSS2DRenderer.js');

const importMap = JSON.stringify({ imports: { three: '/three/three.module.min.js', 'three/addons/': '/three/addons/' } });
const mapHash = crypto.createHash('sha256').update(importMap).digest('base64');

fs.writeFileSync(path.join(site, 'index.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="description" content="iSentinel: a gamified platform for learning secure mobile app development, with automated vulnerability detection and remediation feedback.">
<meta name="color-scheme" content="dark">
<title>iSentinel</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cpolygon points='50,3 91,26.5 91,73.5 50,97 9,73.5 9,26.5' fill='%23ffb547'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/hub/hub.css">
<script type="importmap">${importMap}</script>
<script src="/hub/host.js"></script>
</head>
<body>
<div id="world" class="world">
  <canvas id="scene" tabindex="0" aria-label="iSentinel citadel. Move with W A S D or the arrow keys, Space to jump, Shift to sprint, drag to turn the camera, E to engage a breach node."></canvas>
  <div id="labels" class="labels" aria-hidden="true"></div>
</div>
<div id="vignette" class="vignette" aria-hidden="true"></div>
<main id="app" class="app"></main>
<div id="fx" class="fx" aria-hidden="true"></div>
<div id="toasts" class="toasts" role="status" aria-live="polite"></div>
<noscript><p class="noscript">iSentinel needs JavaScript enabled.</p></noscript>
<script type="module" src="/hub/hub.js"></script>
</body>
</html>
`);

// blob: lets the browser open the security report produced by a scan.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'sha256-${mapHash}'`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ');
fs.writeFileSync(path.join(site, 'vercel.json'), JSON.stringify({
  regions: ['sin1'],
  functions: { 'api/hub.js': { maxDuration: 60, memory: 1024 } },
  headers: [{
    source: '/(.*)',
    headers: [
      { key: 'Content-Security-Policy', value: csp },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' }
    ]
  }]
}, null, 2));
// The CLI writes .env.local (OIDC token) into the linked folder; never upload it.
fs.writeFileSync(path.join(site, '.vercelignore'), '.env*\n');
fs.writeFileSync(path.join(site, 'package.json'), JSON.stringify({ private: true, name: 'isentinel-site', engines: { node: '22.x' } }, null, 2));

esbuild.buildSync({
  entryPoints: [rel('src/web/api.ts')],
  outfile: path.join(site, 'api', 'hub.js'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  minify: false,
  legalComments: 'inline',
  define: { __SAMPLE_APK_B64__: JSON.stringify(fs.readFileSync(rel('out/test-fixtures/VulnApp.apk')).toString('base64')) }
});
console.log(`Built ${path.relative(root, site)}`);
