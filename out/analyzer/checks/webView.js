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
exports.checkWebView = checkWebView;
const path = __importStar(require("path"));
const ipaExtractor_1 = require("../ipaExtractor");
const textScan_1 = require("../textScan");
/**
 * WebView Security Detection Module (source code only):
 *   JavaScript bridge exposed to web content        -> WV-001
 *   File-URL pages may read other files / origins   -> WV-002
 *   File or content provider access enabled         -> WV-003
 *   WebView remote debugging always on              -> WV-004
 *   Mixed content always allowed                    -> WV-005
 *   JavaScript WebView loads a URL from an Intent   -> WV-006
 *   Deprecated iOS UIWebView                        -> WV-007
 * iOS ATS exemption for web content stays API-009 (mapped to the WebView topic).
 */
const MASVS_WEBVIEW = 'MASVS-PLATFORM-2';
const OWASP_MISCONFIG = 'M8: Security Misconfiguration';
function checkWebView(allFilePaths, rootDir, targetMode) {
    const findings = [];
    for (const filePath of allFilePaths) {
        if (!textScan_1.SOURCE_CODE_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
            continue;
        }
        const content = (0, textScan_1.readTextFile)(filePath);
        if (content === null) {
            continue;
        }
        const src = { rel: (0, ipaExtractor_1.relativeTo)(rootDir, filePath), content };
        checkJavascriptInterface(src, findings);
        checkSettings(src, targetMode, findings);
        checkUntrustedUrlLoad(src, findings);
        checkUIWebView(src, findings);
    }
    return findings;
}
function at(src, index) {
    const line = (0, textScan_1.lineAt)(src.content, index);
    return { location: `${src.rel}:${line}`, file: src.rel, line, evidence: (0, textScan_1.lineText)(src.content, line).slice(0, 200) };
}
/** Matches of `re` in the file that are not inside comments. */
function codeMatches(src, re) {
    re.lastIndex = 0;
    return [...src.content.matchAll(re)].filter(m => !(0, textScan_1.isInComment)(src.content, m.index || 0));
}
const confidence = (src) => (0, textScan_1.isTestOrDocPath)(src.rel) ? 'LOW' : 'HIGH';
function checkJavascriptInterface(src, findings) {
    const loadsHttp = /loadUrl\s*\(\s*"http:\/\//.test(src.content);
    for (const m of codeMatches(src, /\baddJavascriptInterface\s*\(/g)) {
        findings.push({
            id: 'WV-001', ruleId: 'WV-001', category: 'WEBVIEW',
            title: 'JavaScript Bridge Exposed to Web Content (addJavascriptInterface)',
            severity: loadsHttp ? 'HIGH' : 'MEDIUM',
            confidence: confidence(src),
            description: `addJavascriptInterface() lets JavaScript in the WebView call the app's Kotlin/Java methods. Any page shown in this WebView, including an injected script or a page reached through a redirect, can call those methods.${loadsHttp ? ' This file also loads a plain http:// page, so a network attacker can inject the script that calls the bridge.' : ''}`,
            ...at(src, m.index || 0),
            recommendation: 'Only load your own HTTPS content in a WebView with a bridge, expose the fewest @JavascriptInterface methods possible, and never expose methods that return tokens or run sensitive actions. Prefer WebViewCompat.addWebMessageListener with an allowed-origin list.',
            cwe: 'CWE-749: Exposed Dangerous Method or Function',
            owasp: 'M4: Insufficient Input/Output Validation', masvs: MASVS_WEBVIEW
        });
    }
}
const SETTING_RULES = [
    {
        id: 'WV-002',
        re: /\bsetAllow(?:Universal|File)AccessFromFileURLs\s*\(\s*true\s*\)|\ballow(?:Universal|File)AccessFromFileURLs\s*=\s*true\b/g,
        title: 'File URLs May Read Other Files or Origins',
        severity: 'HIGH',
        description: 'JavaScript running in a file:// page is allowed to read other local files or any web origin. If an attacker gets an HTML file loaded (for example a downloaded file), its script can read the app\'s private files and send them out.',
        recommendation: 'Leave allowFileAccessFromFileURLs and allowUniversalAccessFromFileURLs at their default (false). Load bundled pages through WebViewAssetLoader (https://appassets.androidplatform.net/...) instead of file:// URLs.',
        cwe: 'CWE-200: Exposure of Sensitive Information to an Unauthorized Actor',
        owasp: OWASP_MISCONFIG, masvs: MASVS_WEBVIEW
    },
    {
        id: 'WV-003',
        re: /\bsetAllow(?:File|Content)Access\s*\(\s*true\s*\)|\ballow(?:File|Content)Access\s*=\s*true\b/g,
        title: 'WebView File or Content Access Enabled',
        severity: 'MEDIUM',
        description: 'The WebView may open file:// or content:// URLs. Combined with untrusted content or a JavaScript bridge, a page can read files from the app\'s storage.',
        recommendation: 'Call setAllowFileAccess(false) and setAllowContentAccess(false) unless the WebView must show local files; serve bundled pages with WebViewAssetLoader instead.',
        cwe: 'CWE-200: Exposure of Sensitive Information to an Unauthorized Actor',
        owasp: OWASP_MISCONFIG, masvs: MASVS_WEBVIEW
    },
    {
        id: 'WV-005',
        re: /\bMIXED_CONTENT_ALWAYS_ALLOW\b/g,
        title: 'WebView Allows Mixed Content',
        severity: 'MEDIUM',
        description: 'MIXED_CONTENT_ALWAYS_ALLOW lets an HTTPS page load scripts and other resources over plain HTTP. A network attacker can replace those resources and run code inside the trusted page.',
        recommendation: 'Use WebSettings.MIXED_CONTENT_NEVER_ALLOW (the default since Android 5) and serve every resource over HTTPS.',
        cwe: 'CWE-319: Cleartext Transmission of Sensitive Information',
        owasp: 'M5: Insecure Communication', masvs: 'MASVS-NETWORK-1'
    }
];
function checkSettings(src, targetMode, findings) {
    for (const rule of SETTING_RULES) {
        for (const m of codeMatches(src, rule.re)) {
            findings.push({
                id: rule.id, ruleId: rule.id, category: 'WEBVIEW',
                title: rule.title, severity: rule.severity, confidence: confidence(src),
                description: rule.description,
                ...at(src, m.index || 0),
                recommendation: rule.recommendation,
                cwe: rule.cwe, owasp: rule.owasp, masvs: rule.masvs
            });
        }
    }
    for (const m of codeMatches(src, /\bsetWebContentsDebuggingEnabled\s*\(\s*true\s*\)/g)) {
        const loc = at(src, m.index || 0);
        const previous = src.content.split('\n').slice(0, loc.line - 1).reverse().find(l => l.trim()) ?? '';
        if (/BuildConfig\.DEBUG/.test(loc.evidence + previous)) {
            continue;
        }
        findings.push({
            id: 'WV-004', ruleId: 'WV-004', category: 'WEBVIEW',
            title: 'WebView Remote Debugging Enabled',
            severity: targetMode === 'Release' ? 'MEDIUM' : 'INFO',
            confidence: confidence(src),
            description: `setWebContentsDebuggingEnabled(true) lets anyone with USB access open Chrome DevTools on every WebView in the app, read its pages, cookies and local storage, and run JavaScript in them.${targetMode === 'Debug' ? ' Reported as informational in Debug Mode; it must not stay on in release builds.' : ''}`,
            ...loc,
            recommendation: 'Enable it only for debug builds: WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG), or wrap the call in if (BuildConfig.DEBUG) { ... }.',
            cwe: 'CWE-489: Active Debug Code',
            owasp: OWASP_MISCONFIG, masvs: MASVS_WEBVIEW
        });
    }
}
const UNTRUSTED_SOURCE = /getStringExtra|getQueryParameter|intent\.data|getData\(\)|intent\.extras|getIntent\(\)/;
function checkUntrustedUrlLoad(src, findings) {
    if (!/setJavaScriptEnabled\s*\(\s*true\s*\)|javaScriptEnabled\s*=\s*true/.test(src.content)) {
        return;
    }
    for (const m of codeMatches(src, /\bloadUrl\s*\(/g)) {
        const arg = (0, textScan_1.callArgs)(src.content, (m.index || 0) + m[0].length - 1).trim();
        // One step back for `val url = intent.getStringExtra("url"); loadUrl(url)`.
        const name = /^([A-Za-z_]\w*)[!?]*$/.exec(arg)?.[1];
        const assigned = name ? new RegExp(`\\b${name}\\s*(?::[^=\\n]+)?=([^\\n]*)`).exec(src.content)?.[1] ?? '' : '';
        if (!UNTRUSTED_SOURCE.test(arg) && !UNTRUSTED_SOURCE.test(assigned)) {
            continue;
        }
        findings.push({
            id: 'WV-006', ruleId: 'WV-006', category: 'WEBVIEW',
            title: 'JavaScript WebView Loads a URL From an Intent',
            severity: 'HIGH',
            confidence: (0, textScan_1.isTestOrDocPath)(src.rel) ? 'LOW' : 'MEDIUM',
            description: 'A WebView with JavaScript enabled loads a URL that comes from an Intent or deep link. Another app, or a crafted link, can make it open an attacker\'s page (or a javascript:/file: URL) inside your app, where it can phish the user or call any JavaScript bridge.',
            ...at(src, m.index || 0),
            recommendation: 'Parse the incoming URL with Uri.parse and only load it when the scheme is https and the host is on an allow-list you control; otherwise open it in the external browser. Disable JavaScript if the page does not need it.',
            cwe: 'CWE-749: Exposed Dangerous Method or Function (CWE-79 when it leads to script injection)',
            owasp: 'M4: Insufficient Input/Output Validation', masvs: MASVS_WEBVIEW
        });
    }
}
function checkUIWebView(src, findings) {
    if (!/\.(swift|m|mm|h)$/i.test(src.rel)) {
        return;
    }
    const first = codeMatches(src, /\bUIWebView\b/g)[0];
    if (!first) {
        return;
    }
    findings.push({
        id: 'WV-007', ruleId: 'WV-007', category: 'WEBVIEW',
        title: 'Deprecated UIWebView Used',
        severity: 'MEDIUM',
        confidence: confidence(src),
        description: 'UIWebView is deprecated and no longer accepted by the App Store. It cannot turn JavaScript off, has no way to separate web content from the app, and does not get WebKit\'s newer security fixes.',
        ...at(src, first.index || 0),
        recommendation: 'Replace UIWebView with WKWebView; disable JavaScript where it is not needed (WKWebpagePreferences.allowsContentJavaScript = false) and keep App Transport Security on.',
        cwe: 'CWE-477: Use of Obsolete Function',
        owasp: OWASP_MISCONFIG, masvs: MASVS_WEBVIEW
    });
}
//# sourceMappingURL=webView.js.map