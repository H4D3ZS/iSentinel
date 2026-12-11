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
/**
 * Run with "npm test" (compiles, rebuilds the fixtures, then runs node --test on out/test).
 */
const node_test_1 = require("node:test");
const assert = __importStar(require("node:assert/strict"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const scanner_1 = require("../analyzer/scanner");
const evaluation_1 = require("../analyzer/evaluation");
const plist_1 = require("../analyzer/plist");
const textScan_1 = require("../analyzer/textScan");
const android_1 = require("../analyzer/android");
const models_1 = require("../analyzer/models");
const apiSecurity_1 = require("../analyzer/checks/apiSecurity");
const repoRoot = path.join(__dirname, '..', '..');
const fixtures = path.join(repoRoot, 'out', 'test-fixtures');
const groundTruth = JSON.parse(fs.readFileSync(path.join(repoRoot, 'fixtures', 'ground_truth.json'), 'utf-8'));
const coreKey = (f) => `${f.ruleId}|${f.file ?? ''}|${f.line ?? ''}`;
for (const [name, spec] of Object.entries(groundTruth.fixtures)) {
    (0, node_test_1.test)(`${name} matches ground truth exactly`, async () => {
        const report = await (0, scanner_1.scanIPA)(path.join(fixtures, name), undefined, { targetMode: spec.mode, includeSupplementary: false });
        const result = (0, evaluation_1.matchFindings)(report.findings, spec.expected);
        assert.deepEqual(result.falsePositives.map(f => f.location), [], 'unexpected findings');
        assert.deepEqual(result.falseNegatives.map(e => `${e.ruleId} ${e.file}:${e.line ?? ''}`), [], 'missed findings');
    });
}
(0, node_test_1.test)('secret values never appear unredacted in a report', async () => {
    const raw = [
        'AKIAQ7R3Z5K2M8N4P6W1', 'sk_test_51Hx9Qa2Lm7Kp4Rt8Wz3Vb6Nc1Df', 'Adm1n!2024secure', '8f3c1d9e7b6a5f4e3d2c1b0a',
        'AKIAZ4X8C2V6B1N3M5L7', 'ghp_R8t2Yw6Kq4Zm1Xv9Lp3Nb7Hd5Fs0Jc2Ga8Ue', '7d1f9b3c5e2a8f6d4b0c',
        'AIzaSyD3m0Fx7Qk2Lp9Rt4Wv8Zb1Nc6Hj5Gs0Ke', 'AKIAV3N7C1X5Z9B2M4Q8', 'R3alS3cret!2024', '4c9e2a7f1b8d3e6a0c5f',
        'ghp_K3m8Qz1Vx6Lr9Tw2Ys5Pb7Nd4Hc0Fg1Ja6Ue', 'AIzaSyC8vT2kQ9mL4xR7pW1nB6hJ3fD0sZ5yE2a'
    ];
    for (const name of ['VulnApp.ipa', 'VulnSource.zip', 'VulnApp.apk']) {
        const json = JSON.stringify(await (0, scanner_1.scanIPA)(path.join(fixtures, name)));
        for (const secret of raw) {
            assert.ok(!json.includes(secret), `${secret} leaked in ${name} report`);
        }
    }
});
(0, node_test_1.test)('binary plists are decoded', () => {
    const value = { CFBundleIdentifier: 'com.example.x', UIFileSharingEnabled: true, Nested: { Level: 3, List: ['a', 'b'] } };
    const buf = (0, plist_1.buildBinaryPlist)(value);
    assert.deepEqual((0, plist_1.parseBinaryPlist)(buf), value);
    assert.match((0, plist_1.plistBufferToXml)(buf), /<key>UIFileSharingEnabled<\/key>\s*<true\/>/);
});
(0, node_test_1.test)('build mode comes from code-signature entitlements', async () => {
    assert.equal((await (0, scanner_1.scanIPA)(path.join(fixtures, 'VulnApp.ipa'))).appMetadata.buildMode, 'Debug');
    assert.equal((await (0, scanner_1.scanIPA)(path.join(fixtures, 'SafeApp.ipa'))).appMetadata.buildMode, 'Release');
});
(0, node_test_1.test)('Release mode raises development endpoints; Debug mode reports them as info', async () => {
    const release = await (0, scanner_1.scanIPA)(path.join(fixtures, 'VulnApp.ipa'), undefined, { targetMode: 'Release' });
    const debug = await (0, scanner_1.scanIPA)(path.join(fixtures, 'VulnApp.ipa'), undefined, { targetMode: 'Debug' });
    assert.equal(release.findings.find(f => f.ruleId === 'API-006')?.severity, 'MEDIUM');
    assert.equal(debug.findings.find(f => f.ruleId === 'API-006')?.severity, 'INFO');
    assert.ok(release.findings.some(f => f.id === 'BIN-DBG'));
    assert.ok(!debug.findings.some(f => f.id === 'BIN-DBG'));
});
(0, node_test_1.test)('source folder and source ZIP give the same core findings', async () => {
    const folder = await (0, scanner_1.scanIPA)(path.join(repoRoot, 'fixtures', 'VulnSource'), undefined, { includeSupplementary: false });
    const zip = await (0, scanner_1.scanIPA)(path.join(fixtures, 'VulnSource.zip'), undefined, { includeSupplementary: false });
    assert.equal(folder.inputKind, 'source-folder');
    assert.equal(zip.inputKind, 'source-zip');
    assert.deepEqual(folder.findings.map(coreKey).sort(), zip.findings.map(coreKey).sort());
    assert.ok(folder.sourceRoot && fs.existsSync(folder.sourceRoot));
});
(0, node_test_1.test)('supplementary checks can be turned off', async () => {
    const report = await (0, scanner_1.scanIPA)(path.join(fixtures, 'VulnApp.ipa'), undefined, { includeSupplementary: false });
    // The Release-mode debug-build check is part of the core release profile, not a supplementary check.
    assert.ok(report.findings.every(f => (0, models_1.isCoreFinding)(f) || f.id === 'BIN-DBG'));
    const full = await (0, scanner_1.scanIPA)(path.join(fixtures, 'VulnApp.ipa'));
    assert.ok(full.findings.some(f => !(0, models_1.isCoreFinding)(f)));
});
(0, node_test_1.test)('a debuggable build is flagged in Release mode even with supplementary checks off', async () => {
    for (const app of ['VulnApp.apk', 'VulnApp.ipa']) {
        const report = await (0, scanner_1.scanIPA)(path.join(fixtures, app), undefined, { targetMode: 'Release', includeSupplementary: false });
        assert.ok(report.findings.some(f => f.id === 'BIN-DBG'), app);
    }
});
(0, node_test_1.test)('license credits and commented config links are not cleartext endpoints', async () => {
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'isentinel-api001-'));
    try {
        fs.mkdirSync(path.join(dir, 'assets'));
        fs.writeFileSync(path.join(dir, 'assets', 'aboutlibraries.json'), '{"website": "http://commons.apache.org/cli/"}');
        fs.writeFileSync(path.join(dir, 'gradle.properties'), '# http://www.gradle.org/docs/current/userguide/build_environment.html\norg.gradle.jvmargs=-Xmx2g\n');
        fs.writeFileSync(path.join(dir, 'Api.kt'), 'val base = "http://api.shop-example.com/v1"\n');
        const report = await (0, scanner_1.scanIPA)(dir, undefined, { includeSupplementary: false });
        const hits = report.findings.filter(f => f.ruleId === 'API-001').map(f => f.location ?? '');
        assert.deepEqual(hits.map(l => l.split(':')[0]), ['Api.kt']);
    }
    finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
(0, node_test_1.test)('finding IDs are stable between scans', async () => {
    const a = await (0, scanner_1.scanIPA)(path.join(fixtures, 'VulnSource.zip'));
    const b = await (0, scanner_1.scanIPA)(path.join(fixtures, 'VulnSource.zip'));
    assert.deepEqual(a.findings.map(f => f.id), b.findings.map(f => f.id));
});
(0, node_test_1.test)('APK metadata comes from the binary manifest', async () => {
    const report = await (0, scanner_1.scanIPA)(path.join(fixtures, 'VulnApp.apk'));
    assert.equal(report.inputKind, 'apk');
    assert.equal(report.appMetadata.bundleId, 'com.example.vulnapk');
    assert.equal(report.appMetadata.version, '1.3.0');
    assert.equal(report.appMetadata.buildMode, 'Debug');
    assert.ok(report.findings.some(f => f.id === 'BIN-DBG' && f.title.includes('android:debuggable')));
    assert.equal((await (0, scanner_1.scanIPA)(path.join(fixtures, 'SafeApp.apk'))).appMetadata.buildMode, 'Release');
});
(0, node_test_1.test)('Android binary XML round-trips through the decoder', () => {
    const xml = (0, android_1.decodeAxml)((0, android_1.buildAxml)({
        name: 'manifest',
        attrs: { package: 'a.b' },
        children: [{ name: 'application', attrs: { 'android:allowBackup': true, 'android:label': 'X', 'android:versionCode': 7 } }]
    }));
    assert.match(xml, /<manifest xmlns:android="http:\/\/schemas.android.com\/apk\/res\/android" package="a.b">/);
    assert.match(xml, /<application android:allowBackup="true" android:label="X" android:versionCode="7">/);
    assert.deepEqual((0, android_1.readDexStrings)((0, android_1.buildDexWithStrings)(['b', 'a'])), ['a', 'b']);
    assert.deepEqual((0, android_1.readArscStrings)((0, android_1.buildArscWithStrings)(['x', 'yz'])), ['x', 'yz']);
});
(0, node_test_1.test)('unsupported input is rejected with a clear message', async () => {
    const other = path.join(fixtures, 'placeholder.txt');
    fs.writeFileSync(other, 'not an app');
    try {
        await assert.rejects((0, scanner_1.scanIPA)(other), /Unsupported input/);
    }
    finally {
        fs.rmSync(other, { force: true });
    }
});
(0, node_test_1.test)('comment detection skips URLs in comments but not in strings', () => {
    const cases = [
        ['let u = "http://a.com"', false],
        ['// see http://a.com', true],
        ['  // "https://localhost:8443/x"', true],
        ['/* license\n  see http://a.com\n*/', true],
        ['let a = "x" // http://b.com', true],
        ['x = "/*"; y = "http://a.com"', false],
        ['# http://a.com', true],
        ['s = "a // b http://c.com"', false],
        ['/* a */ let u = "http://a.com"', false]
    ];
    for (const [text, expected] of cases) {
        assert.equal((0, textScan_1.isInComment)(text, text.indexOf('http')), expected, text);
    }
});
(0, node_test_1.test)('evaluation counts false positives and false negatives', () => {
    const finding = (ruleId, file, line) => ({
        id: ruleId, ruleId, category: 'HARDCODED_SECRET', title: '', severity: 'HIGH', description: '', evidence: '', location: file, recommendation: '', file, line
    });
    const expected = [
        { ruleId: 'HS-001', file: 'a.swift', line: 3 },
        { ruleId: 'HS-002', file: 'b.pem' }
    ];
    const result = (0, evaluation_1.matchFindings)([finding('HS-001', 'a.swift', 3), finding('HS-001', 'a.swift', 9)], expected);
    assert.equal(result.truePositives.length, 1);
    assert.equal(result.falsePositives.length, 1);
    assert.equal(result.falseNegatives.length, 1);
    assert.deepEqual((0, evaluation_1.computeMetrics)(1, 1, 1), { tp: 1, fp: 1, fn: 1, precision: 0.5, recall: 0.5, f1: 0.5 });
    assert.equal((0, evaluation_1.cohensKappa)(['TP', 'TP', 'FP', 'FP'], ['TP', 'TP', 'FP', 'FP']), 1);
});
(0, node_test_1.test)('symbol matching does not match longer names', () => {
    assert.ok((0, textScan_1.hasSymbol)('_gets\n_strcpy', '_gets'));
    assert.ok(!(0, textScan_1.hasSymbol)('_getsockopt\n_systemVersion', '_gets'));
    assert.ok(!(0, textScan_1.hasSymbol)('_systemVersion', '_system'));
});
(0, node_test_1.test)('development host detection ignores lookalikes', () => {
    assert.ok((0, apiSecurity_1.isDevelopmentHost)('staging-api.example.com'));
    assert.ok((0, apiSecurity_1.isDevelopmentHost)('api.dev.example.com'));
    assert.ok((0, apiSecurity_1.isDevelopmentHost)('192.168.1.10'));
    assert.ok(!(0, apiSecurity_1.isDevelopmentHost)('developer.apple.com'));
    assert.ok(!(0, apiSecurity_1.isDevelopmentHost)('api.example.com'));
    assert.ok(!(0, apiSecurity_1.isDevelopmentHost)('latest.example.com'));
});
(0, node_test_1.test)('test-path detection does not treat Android "com/example" packages as samples', () => {
    assert.ok(!(0, textScan_1.isTestOrDocPath)('android/app/src/main/java/com/example/app/Auth.kt'));
    assert.ok((0, textScan_1.isTestOrDocPath)('app/src/test/java/com/example/AuthTest.kt'));
    assert.ok((0, textScan_1.isTestOrDocPath)('examples/demo/main.swift'));
});
/** Scans a throwaway source folder holding one file and returns its core findings. */
async function rulesIn(fileName, content, mode = 'Release') {
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'isentinel-rule-'));
    try {
        fs.writeFileSync(path.join(dir, fileName), content);
        const report = await (0, scanner_1.scanIPA)(dir, undefined, { targetMode: mode, includeSupplementary: false });
        return report.findings.filter(f => f.ruleId !== 'API-003');
    }
    finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}
const manifest = (components) => `<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application>\n${components}\n</application></manifest>`;
// [rule, file name, code that must fire, code that must not fire]
const RULE_CASES = [
    ['AUTH-001', 'Login.kt', 'if (password == "letmein") { ok() }', 'if (password == "") { warn() }\nval label = "password"'],
    ['AUTH-001', 'Login.java', 'if (user.username.equals("admin") && pin.equals("1234")) {}', 'if (status.equals("admin")) {}'],
    ['AUTH-001', 'Pin.dart', "if (pin == '0000') { unlock(); }", "if (mode == 'dark') { theme(); }"],
    ['AUTH-001', 'Login.swift', 'if password == "secret" { login() }', '// if password == "secret" { login() }'],
    ['AUTH-002', 'Bio.kt', 'import androidx.biometric.BiometricPrompt\nbiometricPrompt.authenticate(promptInfo)',
        'import androidx.biometric.BiometricPrompt\nbiometricPrompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(cipher))'],
    ['AUTH-002', 'Bio.swift', 'context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: "x") { ok, _ in }',
        'let ac = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, .biometryCurrentSet, nil)\ncontext.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "x") { _, _ in }'],
    ['AUTH-003', 'Session.kt', 'prefs.edit().putBoolean("isLoggedIn", true).apply()', 'prefs.edit().putBoolean("dark_mode", true).apply()'],
    ['AUTH-003', 'Session.swift', 'UserDefaults.standard.set(true, forKey: "isAdmin")', 'UserDefaults.standard.set(true, forKey: "hasSeenOnboarding")'],
    ['AUTH-003', 'Session.dart', "await prefs.setBool('is_premium', true);", "await prefs.setBool('sound_on', true);"],
    ['AC-001', 'AndroidManifest.xml', manifest('<service android:name=".Sync" android:exported="true" />'),
        manifest('<activity android:name=".Main" android:exported="true"><intent-filter><action android:name="android.intent.action.MAIN" /><category android:name="android.intent.category.LAUNCHER" /></intent-filter></activity>\n<receiver android:name=".R" android:exported="true" android:permission="x.P" />\n<activity android:name=".In" android:exported="false" />')],
    ['AC-002', 'AndroidManifest.xml', manifest('<provider android:name=".P" android:authorities="a.b" android:exported="true" />'),
        manifest('<provider android:name=".P" android:authorities="a.b" android:exported="true" android:readPermission="x.R" android:writePermission="x.W" />')],
    ['AC-003', 'Files.java', 'openFileOutput("a", Context.MODE_WORLD_WRITEABLE);', 'openFileOutput("a", Context.MODE_PRIVATE); // not MODE_WORLD_READABLE'],
    ['AC-004', 'Api.kt', '@GET("users/{id}")\nfun user(@Path("id") id: String)', '@GET("me/profile")\nfun me()'],
    ['AC-004', 'Api.js', 'fetch("/api/users/" + userId)', 'fetch("/api/users/" + page)'],
    ['AC-004', 'Api.swift', 'let url = "\\(base)/orders/\\(orderId)"', 'let url = "\\(base)/orders"'],
    ['WV-001', 'Web.kt', 'webView.addJavascriptInterface(Bridge(), "app")', '// webView.addJavascriptInterface(Bridge(), "app")'],
    ['WV-002', 'Web.java', 'settings.setAllowUniversalAccessFromFileURLs(true);', 'settings.setAllowUniversalAccessFromFileURLs(false);'],
    ['WV-002', 'Web.kt', 'settings.allowFileAccessFromFileURLs = true', 'settings.allowFileAccessFromFileURLs = false'],
    ['WV-003', 'Web.java', 'settings.setAllowContentAccess(true);', 'settings.setAllowFileAccessFromFileURLs(true);'],
    ['WV-004', 'Web.kt', 'WebView.setWebContentsDebuggingEnabled(true)', 'if (BuildConfig.DEBUG) {\n\n    WebView.setWebContentsDebuggingEnabled(true)\n}'],
    ['WV-005', 'Web.kt', 'settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW', 'settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW'],
    ['WV-006', 'Web.kt', 'settings.javaScriptEnabled = true\nval link = intent.data.toString()\nwebView.loadUrl(link)',
        'settings.javaScriptEnabled = true\nwebView.loadUrl("https://app.example.com/help")'],
    ['WV-006', 'Web.java', 'settings.setJavaScriptEnabled(true);\nwebView.loadUrl(getIntent().getStringExtra("url"));',
        'webView.loadUrl(getIntent().getStringExtra("url"));'],
    ['WV-007', 'Old.m', 'UIWebView *web = [[UIWebView alloc] init];', 'WKWebView *web = [[WKWebView alloc] init];'],
    ['IS-010', 'Login.kt', 'Log.d(TAG, "token=$authToken")', 'Log.d(TAG, "Enter your password")'],
    ['IS-010', 'Login.swift', 'print("pw: \\(password)")', 'print("Password reset email sent")'],
    ['IS-010', 'Login.java', 'System.out.println("pwd=" + userPassword);', 'System.out.println("Login screen opened");'],
    ['IS-010', 'login.js', 'console.log("session", sessionId)', 'console.log("session started")']
];
for (const [rule, file, positive, negative] of RULE_CASES) {
    (0, node_test_1.test)(`${rule} fires on ${file} and skips its safe counterpart`, async () => {
        assert.ok((await rulesIn(file, positive)).some(f => f.ruleId === rule), `${rule} missed: ${positive}`);
        const fp = (await rulesIn(file, negative)).filter(f => f.ruleId === rule);
        assert.deepEqual(fp.map(f => f.evidence), [], `${rule} false positive`);
    });
}
(0, node_test_1.test)('AUTH-001 evidence does not show the compared credential', async () => {
    const [f] = (await rulesIn('Login.kt', 'if (password == "Sup3rS3cret!") {}')).filter(x => x.ruleId === 'AUTH-001');
    assert.ok(f && !f.evidence.includes('Sup3rS3cret!'), f?.evidence);
});
(0, node_test_1.test)('WV-001 is High when the same file loads an http:// page; WV-004 is Info in Debug mode', async () => {
    const bridge = (await rulesIn('Web.kt', 'webView.loadUrl("http://app.example.org")\nwebView.addJavascriptInterface(B(), "b")')).find(f => f.ruleId === 'WV-001');
    assert.equal(bridge?.severity, 'HIGH');
    const debug = (await rulesIn('Web.kt', 'WebView.setWebContentsDebuggingEnabled(true)', 'Debug')).find(f => f.ruleId === 'WV-004');
    assert.equal(debug?.severity, 'INFO');
});
(0, node_test_1.test)('AC-001 and AC-002 run on the binary manifest of an APK', async () => {
    const report = await (0, scanner_1.scanIPA)(path.join(fixtures, 'VulnApp.apk'), undefined, { includeSupplementary: false });
    assert.deepEqual(report.findings.filter(f => /^AC-00[12]/.test(f.ruleId ?? '')).map(f => f.location), ['AndroidManifest.xml:16 (receiver .ShareReceiver)', 'AndroidManifest.xml:18 (provider .FilesProvider)']);
});
(0, node_test_1.test)('every core rule maps to one of the five paper topics', () => {
    const topic = (ruleId, category) => (0, models_1.topicOf)({ ruleId, id: ruleId, category });
    assert.equal(topic('AUTH-001', 'AUTH_SESSION'), 'AUTH_SESSION');
    assert.equal(topic('API-013', 'API_SECURITY'), 'AUTH_SESSION');
    assert.equal(topic('API-001', 'API_SECURITY'), 'NETWORK');
    assert.equal(topic('IS-010', 'INSECURE_STORAGE'), 'SENSITIVE_DATA');
    assert.equal(topic('HS-005.2', 'HARDCODED_SECRET'), 'SENSITIVE_DATA');
    assert.equal(topic('AC-004', 'ACCESS_CONTROL'), 'ACCESS_CONTROL');
    assert.equal(topic('WV-006', 'WEBVIEW'), 'WEBVIEW');
    assert.equal(topic('API-009', 'API_SECURITY'), 'WEBVIEW');
    assert.equal(topic('BIN-001', 'BINARY_ANALYSIS'), undefined);
});
//# sourceMappingURL=scanner.test.js.map