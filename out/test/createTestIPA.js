"use strict";
const AdmZip = require('adm-zip');
const path = require('path');
const fs = require('fs');
const zip = new AdmZip();
const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDisplayName</key>
  <string>VulnApp</string>
  <key>CFBundleIdentifier</key>
  <string>com.testorg.vulnapp</string>
  <key>CFBundleName</key>
  <string>VulnApp</string>
  <key>CFBundleExecutable</key>
  <string>VulnApp</string>
  <key>CFBundleShortVersionString</key>
  <string>1.2.0</string>
  <key>CFBundleVersion</key>
  <string>42</string>
  <key>MinimumOSVersion</key>
  <string>15.0</string>
  <key>get-task-allow</key>
  <true/>
  <key>UIFileSharingEnabled</key>
  <true/>
  <key>NSCameraUsageDescription</key>
  <string></string>
  <key>NSLocationWhenInUseUsageDescription</key>
  <string>Need location</string>
  <key>UIBackgroundModes</key>
  <array>
    <string>audio</string>
  </array>
  <key>CFBundleURLTypes</key>
  <array>
    <dict>
      <key>CFBundleURLSchemes</key>
      <array>
        <string>vulnapp</string>
      </array>
    </dict>
  </array>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsArbitraryLoads</key>
    <true/>
    <key>NSAllowsArbitraryLoadsInWebContent</key>
    <true/>
    <key>NSExceptionDomains</key>
    <dict>
      <key>legacy-api.example.com</key>
      <dict>
        <key>NSExceptionAllowsInsecureHTTPLoads</key>
        <true/>
        <key>NSExceptionMinimumTLSVersion</key>
        <string>TLSv1.0</string>
        <key>NSExceptionRequiresForwardSecrecy</key>
        <false/>
      </dict>
    </dict>
  </dict>
</dict>
</plist>`;
const configPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>api_token</key>
  <string>eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test</string>
  <key>password</key>
  <string>SuperS3cretP@ssword!</string>
  <key>serverUrl</key>
  <string>http://api.example.com/v2</string>
</dict>
</plist>`;
const swiftSource = `import Foundation
import WebKit

class NetworkManager {
    static let shared = NetworkManager()

    let apiKey = "AKIAIOSFODNN7EXAMPLE1"
    let firebaseKey = "AIzaSyB1234567890abcdefghijklmnopqrstuv"
    let stripeKey = "sk_test_4eC39HqLyjWDarjtT1zdp7dc_extended"
    let slackToken = "xoxb-mock-sample-token-isentinel-audit-test"

    let baseURL = "http://production-api.vulnerable-corp.com/api/v1"
    let debugURL = "http://192.168.1.100:3000/debug"
    let stagingURL = "https://staging.vulnerable-corp.com/api"

    let tokenEndpoint = "https://auth.example.com/token?api_key=AbCdEfGhIjKlMnOpQrStUvWxYz1234567890"

    func storeCredentials() {
        UserDefaults.standard.set("admin_password_123", forKey: "password")
        UserDefaults.standard.set("secret_auth_token_xyz", forKey: "auth_token")
        NSLog("Diagnostic user token: %@", "secret_auth_token_xyz")
    }

    func setupWeb() {
        let web = UIWebView()
        let prefs = WKPreferences()
    }
}

let privateKeyPEM = """
-----BEGIN RSA PRIVATE KEY-----
MIIBogIBAAJBALRiMLAH...truncated...
-----END RSA PRIVATE KEY-----
"""
`;
const dbContent = Buffer.from('SQLite format 3\x00test database content for vulnerability detection');
// Build 64-bit Mach-O Header (MH_PIE not set, unencrypted cryptid 0)
const machoHeader = Buffer.alloc(32);
machoHeader.writeUInt32LE(0xfeedfacf, 0); // magic MH_MAGIC_64
machoHeader.writeUInt32LE(0x0100000c, 4); // cputype ARM64
machoHeader.writeUInt32LE(0x00000000, 8); // cpusubtype
machoHeader.writeUInt32LE(0x00000002, 12); // filetype MH_EXECUTE
machoHeader.writeUInt32LE(0x00000002, 16); // ncmds 2
machoHeader.writeUInt32LE(0x00000030, 20); // sizeofcmds 48
machoHeader.writeUInt32LE(0x00000085, 24); // flags: PIE NOT set!
machoHeader.writeUInt32LE(0x00000000, 28); // reserved
// Load command: LC_ENCRYPTION_INFO_64 (0x2C, size 24, cryptid 0)
const encCmd = Buffer.alloc(24);
encCmd.writeUInt32LE(0x2c, 0);
encCmd.writeUInt32LE(24, 4);
encCmd.writeUInt32LE(0, 16); // cryptid: 0
// Load command: LC_SYMTAB (0x02, size 24, nsyms 12)
const symCmd = Buffer.alloc(24);
symCmd.writeUInt32LE(0x02, 0);
symCmd.writeUInt32LE(24, 4);
symCmd.writeUInt32LE(12, 12); // nsyms: 12
const binaryPayload = Buffer.from('kSecAttrAccessibleAlways\x00kSecAttrAccessibleAlwaysThisDeviceOnly\x00' +
    'NSUserDefaults\x00standardUserDefaults\x00password\x00' +
    'http://metrics.internal-corp.com/track\x00' +
    'myapp://callback?token=abc123\x00' +
    'customscheme://deeplink/action\x00' +
    'ghp_1234567890abcdefghijklmnopqrstuvwxyz\x00' +
    'secret = "c2VjcmV0X3ZhbHVlXzEyMzQ1Njc4OTA"\x00' +
    // MobSF Banned C functions:
    '_strcpy\x00_sprintf\x00_system\x00_strcat\x00_gets\x00' +
    // MobSF Weak Crypto & PRNG:
    'CC_MD5\x00kCCAlgorithmDES\x00kCCOptionECBMode\x00_rand\x00_srand\x00' +
    // MobSF Code Analysis:
    'UIWebView\x00generalPasteboard\x00UIPasteboard\x00', 'utf-8');
const fullBinary = Buffer.concat([machoHeader, encCmd, symCmd, binaryPayload]);
zip.addFile('Payload/VulnApp.app/Info.plist', Buffer.from(infoPlist, 'utf-8'));
zip.addFile('Payload/VulnApp.app/Config.plist', Buffer.from(configPlist, 'utf-8'));
zip.addFile('Payload/VulnApp.app/NetworkManager.swift', Buffer.from(swiftSource, 'utf-8'));
zip.addFile('Payload/VulnApp.app/userData.sqlite', dbContent);
zip.addFile('Payload/VulnApp.app/VulnApp', fullBinary);
const outPath = path.join(__dirname, '..', '..', 'out', 'test-fixtures', 'VulnApp.ipa');
const fixtureDir = path.dirname(outPath);
if (!fs.existsSync(fixtureDir)) {
    fs.mkdirSync(fixtureDir, { recursive: true });
}
zip.writeZip(outPath);
console.log('Test IPA created:', outPath);
console.log('Size:', fs.statSync(outPath).size, 'bytes');
//# sourceMappingURL=createTestIPA.js.map