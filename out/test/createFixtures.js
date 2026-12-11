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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Builds the controlled test fixtures used by "Scan Sample", the tests and the evaluation:
 *
 *   out/test-fixtures/VulnApp.ipa     seeded issues placed where a real build has them
 *   out/test-fixtures/SafeApp.ipa     clean app with traps; any core finding is a false positive
 *   out/test-fixtures/VulnSource.zip  zipped copy of fixtures/VulnSource (source-project input)
 *   out/test-fixtures/VulnApp.apk     seeded Android package (binary manifest/XML, DEX, resources.arsc, .so)
 *   out/test-fixtures/SafeApp.apk     clean Android package with traps
 *
 * The IPAs contain no Swift source, as real builds do not. Info.plist is in Apple's binary
 * format and the entitlements are embedded in the code signature, like a device build.
 * All secrets are synthetic. Expected results are written by hand in fixtures/ground_truth.json.
 */
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const adm_zip_1 = __importDefault(require("adm-zip"));
const plist_1 = require("../analyzer/plist");
const android_1 = require("../analyzer/android");
const repoRoot = path.join(__dirname, '..', '..');
const outDir = path.join(repoRoot, 'out', 'test-fixtures');
function entitlementsXml(entries) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${entries}
</dict>
</plist>
`;
}
/** Minimal arm64 Mach-O: header, LC_ENCRYPTION_INFO_64 (cryptid 0), LC_SYMTAB, strings and an entitlements blob. */
function buildMacho(strings, entitlements, pie) {
    const header = Buffer.alloc(32);
    header.writeUInt32LE(0xfeedfacf, 0);
    header.writeUInt32LE(0x0100000c, 4);
    header.writeUInt32LE(0x2, 12);
    header.writeUInt32LE(2, 16);
    header.writeUInt32LE(48, 20);
    header.writeUInt32LE(pie ? 0x00200085 : 0x00000085, 24);
    const enc = Buffer.alloc(24);
    enc.writeUInt32LE(0x2c, 0);
    enc.writeUInt32LE(24, 4);
    const sym = Buffer.alloc(24);
    sym.writeUInt32LE(0x02, 0);
    sym.writeUInt32LE(24, 4);
    sym.writeUInt32LE(12, 12);
    const strtab = Buffer.from(strings.map(s => s + '\0').join(''), 'utf-8');
    // CSMAGIC_EMBEDDED_ENTITLEMENTS blob, as found inside the code signature.
    const xml = Buffer.from(entitlements, 'utf-8');
    const blob = Buffer.alloc(8 + xml.length);
    blob.writeUInt32BE(0xfade7171, 0);
    blob.writeUInt32BE(8 + xml.length, 4);
    xml.copy(blob, 8);
    return Buffer.concat([header, enc, sym, strtab, Buffer.alloc(16), blob]);
}
function fakePem() {
    // Deterministic pseudo-random body so the fixture is reproducible.
    let seed = 1337;
    const bytes = Buffer.alloc(300);
    for (let i = 0; i < bytes.length; i++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        bytes[i] = seed & 0xff;
    }
    const b64 = bytes.toString('base64').match(/.{1,64}/g).join('\n');
    return `-----BEGIN RSA PRIVATE KEY-----\n${b64}\n-----END RSA PRIVATE KEY-----\n`;
}
function buildVulnApp() {
    const zip = new adm_zip_1.default();
    const app = 'Payload/VulnApp.app/';
    zip.addFile(app + 'Info.plist', (0, plist_1.buildBinaryPlist)({
        CFBundleDisplayName: 'VulnApp',
        CFBundleIdentifier: 'com.example.vulnapp',
        CFBundleName: 'VulnApp',
        CFBundleExecutable: 'VulnApp',
        CFBundleShortVersionString: '1.2.0',
        CFBundleVersion: '42',
        MinimumOSVersion: '15.0',
        UIFileSharingEnabled: true,
        NSCameraUsageDescription: '',
        CFBundleURLTypes: [{ CFBundleURLSchemes: ['vulnapp'] }],
        NSAppTransportSecurity: { NSAllowsArbitraryLoads: true }
    }));
    zip.addFile(app + 'Config.plist', Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>api_token</key>
  <string>eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ2dWxuYXBwLXRlc3QifQ.Qm9ndXNTaWduYXR1cmVGb3JUZXN0aW5n</string>
  <key>password</key>
  <string>S3cr3t!Pass2024</string>
  <key>themeColor</key>
  <string>blue</string>
</dict>
</plist>
`, 'utf-8'));
    zip.addFile(app + 'GoogleService-Info.plist', Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>API_KEY</key>
  <string>AIzaSyD3m0Fx7Qk2Lp9Rt4Wv8Zb1Nc6Hj5Gs0Ke</string>
  <key>BUNDLE_ID</key>
  <string>com.example.vulnapp</string>
</dict>
</plist>
`, 'utf-8'));
    zip.addFile(app + 'server.pem', Buffer.from(fakePem(), 'utf-8'));
    const sqlite = Buffer.alloc(512);
    Buffer.from('SQLite format 3\0', 'latin1').copy(sqlite);
    zip.addFile(app + 'userData.sqlite', sqlite);
    zip.addFile(app + 'VulnApp', buildMacho([
        'AKIAZ4X8C2V6B1N3M5L7',
        'ghp_R8t2Yw6Kq4Zm1Xv9Lp3Nb7Hd5Fs0Jc2Ga8Ue',
        'http://metrics.vulnerable-corp.com/track',
        'https://staging-api.vulnerable-corp.com/v1',
        'https://api.vulnerable-corp.com/v2/users?access_token=7d1f9b3c5e2a8f6d4b0c',
        'https://api.vulnerable-corp.com/v2',
        'kSecAttrAccessibleAlways',
        'NSUserDefaults',
        // Supplementary checks (binary protections, C APIs, crypto, code analysis)
        '_strcpy', '_sprintf', '_system', 'CC_MD5', 'kCCAlgorithmDES', 'kCCOptionECBMode',
        'UIWebView', 'generalPasteboard'
    ], entitlementsXml('  <key>get-task-allow</key>\n  <true/>'), false));
    return zip;
}
function buildSafeApp() {
    const zip = new adm_zip_1.default();
    const app = 'Payload/SafeApp.app/';
    zip.addFile(app + 'Info.plist', (0, plist_1.buildBinaryPlist)({
        CFBundleDisplayName: 'SafeApp',
        CFBundleIdentifier: 'com.example.safeapp',
        CFBundleName: 'SafeApp',
        CFBundleExecutable: 'SafeApp',
        CFBundleShortVersionString: '2.0.0',
        CFBundleVersion: '7',
        MinimumOSVersion: '16.0',
        NSAppTransportSecurity: {
            NSPinnedDomains: { 'api.safe-corp.com': { NSIncludesSubdomains: true } }
        }
    }));
    // Traps: placeholder values, public URLs, and a non-sensitive settings plist.
    zip.addFile(app + 'Settings.plist', Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>apiKey</key>
  <string>YOUR_API_KEY_HERE</string>
  <key>passwordMinLength</key>
  <integer>12</integer>
  <key>supportURL</key>
  <string>https://support.safe-corp.com/help</string>
</dict>
</plist>
`, 'utf-8'));
    zip.addFile(app + 'SafeApp', buildMacho([
        'https://api.safe-corp.com/v1',
        'https://developer.apple.com/documentation',
        'http://www.apple.com/DTDs/PropertyList-1.0.dtd',
        'kSecAttrAccessibleWhenUnlockedThisDeviceOnly',
        'Authorization',
        'Bearer ',
        'password_reset_requested',
        'tokenRefreshInterval'
    ], entitlementsXml('  <key>get-task-allow</key>\n  <false/>\n  <key>com.apple.developer.default-data-protection</key>\n  <string>NSFileProtectionComplete</string>'), true));
    return zip;
}
/** Exported launcher activity: must be exported, so AC-001 must skip it. */
function launcherActivity() {
    return {
        name: 'activity',
        attrs: { 'android:name': '.MainActivity', 'android:exported': true },
        children: [{ name: 'intent-filter', children: [
                    { name: 'action', attrs: { 'android:name': 'android.intent.action.MAIN' } },
                    { name: 'category', attrs: { 'android:name': 'android.intent.category.LAUNCHER' } }
                ] }]
    };
}
function buildVulnApk() {
    const zip = new adm_zip_1.default();
    zip.addFile('AndroidManifest.xml', (0, android_1.buildAxml)({
        name: 'manifest',
        attrs: { package: 'com.example.vulnapk', 'android:versionCode': 3, 'android:versionName': '1.3.0' },
        children: [
            { name: 'uses-sdk', attrs: { 'android:minSdkVersion': 24, 'android:targetSdkVersion': 34 } },
            { name: 'uses-permission', attrs: { 'android:name': 'android.permission.INTERNET' } },
            {
                name: 'application',
                attrs: {
                    'android:label': 'VulnApk',
                    'android:debuggable': true,
                    'android:allowBackup': true,
                    'android:usesCleartextTraffic': true,
                    'android:networkSecurityConfig': '@xml/network_security_config'
                },
                children: [
                    launcherActivity(),
                    // Seeded: exported receiver and provider without permissions; trap: service protected by a permission
                    { name: 'receiver', attrs: { 'android:name': '.ShareReceiver', 'android:exported': true } },
                    { name: 'provider', attrs: { 'android:name': '.FilesProvider', 'android:authorities': 'com.example.vulnapk.files', 'android:exported': true } },
                    { name: 'service', attrs: { 'android:name': '.SyncService', 'android:exported': true, 'android:permission': 'com.example.vulnapk.permission.SYNC' } }
                ]
            }
        ]
    }));
    zip.addFile('res/xml/network_security_config.xml', (0, android_1.buildAxml)({
        name: 'network-security-config',
        children: [{
                name: 'base-config',
                attrs: { cleartextTrafficPermitted: true },
                children: [{ name: 'trust-anchors', children: [
                            { name: 'certificates', attrs: { src: 'system' } },
                            { name: 'certificates', attrs: { src: 'user' } }
                        ] }]
            }]
    }));
    zip.addFile('classes.dex', (0, android_1.buildDexWithStrings)([
        'AKIAV3N7C1X5Z9B2M4Q8',
        'http://tracking.vulnerable-corp.com/collect',
        'https://dev-api.vulnerable-corp.com/v1',
        'https://api.vulnerable-corp.com/v1/items?api_key=4c9e2a7f1b8d3e6a0c5f',
        'https://api.vulnerable-corp.com/v1',
        'Landroid/content/SharedPreferences;',
        'Lokhttp3/CertificatePinner;',
        'auth_token',
        'YOUR_API_KEY',
        'http://schemas.android.com/apk/res/android'
    ]));
    zip.addFile('resources.arsc', (0, android_1.buildArscWithStrings)([
        'res/layout/activity_main.xml',
        'AIzaSyC8vT2kQ9mL4xR7pW1nB6hJ3fD0sZ5yE2a',
        'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ2dWxuYXBrLXRlc3QifQ.U3ludGhldGljU2lnbmF0dXJlRm9yVGVzdA',
        'Welcome back!'
    ]));
    zip.addFile('assets/config.json', Buffer.from(`{
  "db_password": "R3alS3cret!2024",
  "api_base": "https://api.vulnerable-corp.com/v1",
  "feature_flags": { "beta": true }
}
`, 'utf-8'));
    const sqlite = Buffer.alloc(512);
    Buffer.from('SQLite format 3\0', 'latin1').copy(sqlite);
    zip.addFile('assets/userdata.db', sqlite);
    const so = Buffer.concat([
        Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0]), Buffer.alloc(56),
        Buffer.from('JNI_OnLoad\0ghp_K3m8Qz1Vx6Lr9Tw2Ys5Pb7Nd4Hc0Fg1Ja6Ue\0', 'latin1')
    ]);
    zip.addFile('lib/arm64-v8a/libnative.so', so);
    zip.addFile('lib/x86_64/libnative.so', so); // same strings in another ABI: must not be reported twice
    zip.addFile('META-INF/MANIFEST.MF', Buffer.from('Manifest-Version: 1.0\n'));
    return zip;
}
function buildSafeApk() {
    const zip = new adm_zip_1.default();
    zip.addFile('AndroidManifest.xml', (0, android_1.buildAxml)({
        name: 'manifest',
        attrs: { package: 'com.example.safeapk', 'android:versionCode': 9, 'android:versionName': '2.1.0' },
        children: [
            { name: 'uses-sdk', attrs: { 'android:minSdkVersion': 26, 'android:targetSdkVersion': 34 } },
            {
                name: 'application',
                attrs: { 'android:label': 'SafeApk', 'android:allowBackup': false, 'android:networkSecurityConfig': '@xml/network_security_config' },
                // Traps: exported launcher, provider guarded by read/write permissions, internal service
                children: [
                    launcherActivity(),
                    { name: 'provider', attrs: {
                            'android:name': '.ReportsProvider', 'android:authorities': 'com.example.safeapk.reports', 'android:exported': true,
                            'android:readPermission': 'com.example.safeapk.permission.READ', 'android:writePermission': 'com.example.safeapk.permission.WRITE'
                        } },
                    { name: 'service', attrs: { 'android:name': '.UploadService', 'android:exported': false } }
                ]
            }
        ]
    }));
    // Traps: pinning configured, user CAs only in debug-overrides.
    zip.addFile('res/xml/network_security_config.xml', (0, android_1.buildAxml)({
        name: 'network-security-config',
        children: [
            { name: 'domain-config', children: [
                    { name: 'domain', attrs: { includeSubdomains: true } },
                    { name: 'pin-set', children: [{ name: 'pin', attrs: { digest: 'SHA-256' } }] }
                ] },
            { name: 'debug-overrides', children: [{ name: 'trust-anchors', children: [{ name: 'certificates', attrs: { src: 'user' } }] }] }
        ]
    }));
    zip.addFile('classes.dex', (0, android_1.buildDexWithStrings)([
        'https://api.safe-corp.com/v1',
        'http://schemas.android.com/apk/res/android',
        'YOUR_API_KEY_HERE',
        'password_reset_requested',
        'Lokhttp3/CertificatePinner;',
        'sha256/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
    ]));
    zip.addFile('resources.arsc', (0, android_1.buildArscWithStrings)(['Sign in', 'Forgot password?', 'https://support.safe-corp.com/help']));
    zip.addFile('assets/config.json', Buffer.from('{\n  "api_base": "https://api.safe-corp.com/v1",\n  "api_key": "<your-api-key>"\n}\n', 'utf-8'));
    return zip;
}
function buildSourceZip() {
    const zip = new adm_zip_1.default();
    zip.addLocalFolder(path.join(repoRoot, 'fixtures', 'VulnSource'), 'VulnSource');
    return zip;
}
fs.mkdirSync(outDir, { recursive: true });
const outputs = [
    ['VulnApp.ipa', buildVulnApp()],
    ['SafeApp.ipa', buildSafeApp()],
    ['VulnSource.zip', buildSourceZip()],
    ['VulnApp.apk', buildVulnApk()],
    ['SafeApp.apk', buildSafeApk()]
];
for (const [name, zip] of outputs) {
    const target = path.join(outDir, name);
    zip.writeZip(target);
    console.log(`Created ${path.relative(repoRoot, target)} (${fs.statSync(target).size} bytes)`);
}
//# sourceMappingURL=createFixtures.js.map