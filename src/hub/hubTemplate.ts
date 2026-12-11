/**
 * Learning Hub webview HTML (Student Dashboard + Three.js game). Pure: the controller
 * (hubPanel.ts) passes webview URIs; everything else lives in media/hub/*.
 * Nothing is loaded from the internet: three.js comes from node_modules through an import map.
 */
export interface HubAssets {
  cspSource: string;
  nonce: string;
  /** webview URI of node_modules/three/build/three.module.min.js */
  threeUri: string;
  /** webview URI of node_modules/three/examples/jsm/ (with or without trailing slash) */
  addonsBaseUri: string;
  /** webview URI of media/hub/hub.js */
  scriptUri: string;
  /** webview URI of media/hub/hub.css */
  styleUri: string;
}

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function generateHubHtml(a: HubAssets): string {
  const addons = a.addonsBaseUri.endsWith('/') ? a.addonsBaseUri : a.addonsBaseUri + '/';
  const csp = [
    `default-src 'none'`,
    `img-src ${a.cspSource} data:`,
    `style-src ${a.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${a.nonce}' ${a.cspSource}`,
    `font-src ${a.cspSource}`
  ].join('; ');
  const importMap = JSON.stringify({ imports: { three: a.threeUri, 'three/addons/': addons } }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${attr(csp)}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>iSentinel Learning Hub</title>
<link rel="stylesheet" href="${attr(a.styleUri)}">
<script type="importmap" nonce="${attr(a.nonce)}">${importMap}</script>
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
<noscript><p class="noscript">The Learning Hub needs JavaScript enabled in the webview.</p></noscript>
<script type="module" nonce="${attr(a.nonce)}" src="${attr(a.scriptUri)}"></script>
</body>
</html>`;
}
