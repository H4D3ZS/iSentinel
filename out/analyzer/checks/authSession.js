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
exports.checkAuthSession = checkAuthSession;
const path = __importStar(require("path"));
const models_1 = require("../models");
const ipaExtractor_1 = require("../ipaExtractor");
const textScan_1 = require("../textScan");
/**
 * Authentication & Session Security Detection Module (source code only):
 *   Client-side credential check against a literal -> AUTH-001
 *   Biometric prompt not bound to a crypto object  -> AUTH-002
 *   Login / role state kept as a client-side flag  -> AUTH-003
 */
const OWASP_AUTH = 'M3: Insecure Authentication/Authorization';
function checkAuthSession(allFilePaths, rootDir) {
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
        checkHardcodedCredentialCheck(src, findings);
        checkBiometricWithoutCrypto(src, findings);
        checkClientSideLoginFlag(src, findings);
    }
    return findings;
}
function at(src, index) {
    const line = (0, textScan_1.lineAt)(src.content, index);
    return { location: `${src.rel}:${line}`, file: src.rel, line, evidence: (0, textScan_1.lineText)(src.content, line).slice(0, 200) };
}
const CREDENTIAL_NAME = /(^|_)(pass(word)?|pwd|passcode|pin|username|user(name)?)(_|$)/;
const ID = '[A-Za-z_](?:[\\w.]|\\(\\))*';
const LIT = `(["'])([^"'\\n]+)`;
// ident == "lit", "lit" == ident, ident.equals("lit"), "lit".equals(ident)
const CREDENTIAL_COMPARE = new RegExp(`(${ID})\\s*(?:===?|!==?)\\s*@?${LIT}\\2|${LIT}\\4\\s*(?:===?|!==?)\\s*(${ID})|(${ID})\\.equals(?:IgnoreCase)?\\(\\s*${LIT}\\8\\s*\\)|${LIT}\\10\\.equals(?:IgnoreCase)?\\(\\s*(${ID})\\s*\\)`, 'g');
/** True when any dotted segment of `ident` is a credential name ("binding.passwordInput.text" -> yes). */
function isCredentialName(ident) {
    return ident.split('.').some(s => CREDENTIAL_NAME.test(s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()));
}
function checkHardcodedCredentialCheck(src, findings) {
    const seenLines = new Set();
    CREDENTIAL_COMPARE.lastIndex = 0;
    for (const m of src.content.matchAll(CREDENTIAL_COMPARE)) {
        const ident = m[1] ?? m[6] ?? m[7] ?? m[12];
        const literal = m[3] ?? m[5] ?? m[9] ?? m[11];
        if (!isCredentialName(ident) || (0, textScan_1.isInComment)(src.content, m.index || 0)) {
            continue;
        }
        const loc = at(src, m.index || 0);
        if (seenLines.has(loc.line)) {
            continue;
        }
        seenLines.add(loc.line);
        loc.evidence = loc.evidence.split(literal).join((0, models_1.redactSecret)(literal));
        findings.push({
            id: 'AUTH-001', ruleId: 'AUTH-001', category: 'AUTH_SESSION',
            title: 'Credential Checked Against a Hardcoded Value',
            severity: 'HIGH',
            confidence: (0, textScan_1.isTestOrDocPath)(src.rel) ? 'LOW' : 'HIGH',
            description: `The app compares "${ident}" with a fixed string. Anyone can read that string from the app package, and the check runs on the device, so it can also be patched out. The login is only as strong as the secrecy of the app file, which is none.`,
            ...loc,
            recommendation: 'Send the credentials to your server over HTTPS and let the server verify them against a salted password hash (bcrypt, scrypt or Argon2). The app should only receive a session token after a successful server-side check.',
            cwe: 'CWE-798: Use of Hard-coded Credentials',
            owasp: OWASP_AUTH, masvs: 'MASVS-AUTH-1'
        });
    }
}
const ACCESS_CONTROL_REF = /SecAccessControl|kSecAccessControl/;
function checkBiometricWithoutCrypto(src, findings) {
    const push = (index, description, recommendation) => findings.push({
        id: 'AUTH-002', ruleId: 'AUTH-002', category: 'AUTH_SESSION',
        title: 'Biometric Authentication Not Bound to Cryptography',
        severity: 'MEDIUM',
        confidence: (0, textScan_1.isTestOrDocPath)(src.rel) ? 'LOW' : 'MEDIUM',
        description,
        ...at(src, index),
        recommendation,
        cwe: 'CWE-287: Improper Authentication',
        owasp: OWASP_AUTH, masvs: 'MASVS-AUTH-2'
    });
    if (/\.(java|kt)$/i.test(src.rel) && src.content.includes('BiometricPrompt')) {
        for (const m of src.content.matchAll(/\.authenticate\s*\(/g)) {
            if ((0, textScan_1.isInComment)(src.content, m.index || 0)) {
                continue;
            }
            const args = (0, textScan_1.callArgs)(src.content, (m.index || 0) + m[0].length - 1);
            // Drop strings and nested calls so only top-level commas remain.
            let flat = args.replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
            while (/\([^()]*\)/.test(flat)) {
                flat = flat.replace(/\([^()]*\)/g, '');
            }
            if (!flat.trim() || flat.includes(',')) {
                continue;
            }
            push(m.index || 0, 'BiometricPrompt.authenticate() is called without a CryptoObject, so a successful fingerprint or face scan only triggers a callback. On a rooted device or with a hooking tool, that callback can be called directly and the check is skipped.', 'Create a Keystore key with setUserAuthenticationRequired(true), wrap a Cipher that uses it in BiometricPrompt.CryptoObject, call authenticate(promptInfo, cryptoObject), and use the unlocked cipher to decrypt the secret or sign the server challenge.');
        }
    }
    if (/\.(swift|m|mm)$/i.test(src.rel) && !ACCESS_CONTROL_REF.test(src.content)) {
        for (const m of src.content.matchAll(/\bevaluatePolicy\s*[(:]/g)) {
            if ((0, textScan_1.isInComment)(src.content, m.index || 0)) {
                continue;
            }
            push(m.index || 0, 'LAContext.evaluatePolicy() only returns true or false to the app. Nothing secret is unlocked by the biometric scan, so on a jailbroken device the result can be hooked to always succeed.', 'Store the secret in the Keychain with SecAccessControlCreateWithFlags(.biometryCurrentSet or .userPresence) and read it back with SecItemCopyMatching; the system then unlocks the item only after a real biometric match.');
        }
    }
}
const LOGIN_FLAG_KEY = /is_?logged_?in|logged_?in|is_?authenticated|authenticated|is_?admin|is_?premium/i;
const FLAG_WRITES = [
    /\.putBoolean\(\s*"([^"]+)"/g, // Android SharedPreferences
    /\bsetBool\(\s*['"]([^'"]+)['"]/g, // Flutter shared_preferences
    /\.set(?:Bool)?\([^\n]*?forKey:\s*"([^"]+)"/g, // Swift UserDefaults
    /\bsetBool:[^\n]*?forKey:\s*@"([^"]+)"/g, // Objective-C NSUserDefaults
    /@AppStorage\(\s*"([^"]+)"/g, // SwiftUI
    /\b(?:AsyncStorage|localStorage)\.setItem\(\s*['"]([^'"]+)['"]/g // React Native / web
];
function checkClientSideLoginFlag(src, findings) {
    for (const re of FLAG_WRITES) {
        re.lastIndex = 0;
        for (const m of src.content.matchAll(re)) {
            if (!LOGIN_FLAG_KEY.test(m[1]) || (0, textScan_1.isInComment)(src.content, m.index || 0)) {
                continue;
            }
            findings.push({
                id: 'AUTH-003', ruleId: 'AUTH-003', category: 'AUTH_SESSION',
                title: 'Login or Role State Stored as a Client-Side Flag',
                severity: 'MEDIUM',
                confidence: (0, textScan_1.isTestOrDocPath)(src.rel) ? 'LOW' : 'MEDIUM',
                description: `The app saves "${m[1]}" as a local flag. Local preference files can be edited on a rooted or jailbroken device (or through a backup), so a user can mark themselves as logged in, admin or premium without ever proving it to the server.`,
                ...at(src, m.index || 0),
                recommendation: 'Treat the server as the only source of truth: keep a server-issued session token in the Keychain / Android Keystore-backed storage, and have the server check the token and the user\'s role on every request. A local flag may only drive which screen is shown first.',
                cwe: 'CWE-603: Use of Client-Side Authentication',
                owasp: OWASP_AUTH, masvs: 'MASVS-AUTH-1'
            });
        }
    }
}
//# sourceMappingURL=authSession.js.map