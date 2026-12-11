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
exports.checkAccessControl = checkAccessControl;
const path = __importStar(require("path"));
const ipaExtractor_1 = require("../ipaExtractor");
const textScan_1 = require("../textScan");
/**
 * Access Control Detection Module:
 *   Exported activity / service / receiver without a permission -> AC-001 (manifest, source and APK)
 *   Exported content provider without a permission              -> AC-002 (manifest, source and APK)
 *   World-readable / world-writable file modes                  -> AC-003 (source code)
 *   IDOR indicator: API paths built from object identifiers     -> AC-004 (source code, informational)
 *
 * APK manifests are decoded from binary XML to a text AndroidManifest.xml by the extractor,
 * so the manifest rules read the same text for source projects and APKs.
 */
const OWASP_MISCONFIG = 'M8: Security Misconfiguration';
const CWE_EXPORTED = 'CWE-926: Improper Export of Android Application Components';
function checkAccessControl(allFilePaths, rootDir) {
    const findings = [];
    for (const filePath of allFilePaths) {
        const isManifest = path.basename(filePath) === 'AndroidManifest.xml';
        if (!isManifest && !textScan_1.SOURCE_CODE_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
            continue;
        }
        const content = (0, textScan_1.readTextFile)(filePath);
        if (content === null) {
            continue;
        }
        const rel = (0, ipaExtractor_1.relativeTo)(rootDir, filePath);
        if (isManifest) {
            checkExportedComponents(rel, content, findings);
        }
        else {
            checkWorldAccessibleModes(rel, content, findings);
            checkIdorIndicators(rel, content, findings);
        }
    }
    return findings;
}
function at(rel, content, index) {
    const line = (0, textScan_1.lineAt)(content, index);
    return { location: `${rel}:${line}`, file: rel, line, evidence: (0, textScan_1.lineText)(content, line).slice(0, 200) };
}
const COMPONENT = /<(activity-alias|activity|service|receiver|provider)\b([^>]*?)(\/>|>([\s\S]*?)<\/\1\s*>)/g;
const hasAttr = (attrs, name) => new RegExp(`(^|\\s)android:${name}\\s*=\\s*"[^"]+"`).test(attrs);
function checkExportedComponents(rel, content, findings) {
    COMPONENT.lastIndex = 0;
    for (const m of content.matchAll(COMPONENT)) {
        const [, kind, attrs, , body = ''] = m;
        if (!/(^|\s)android:exported\s*=\s*"true"/.test(attrs)) {
            continue;
        }
        const name = /(^|\s)android:name\s*=\s*"([^"]+)"/.exec(attrs)?.[2] ?? '(unnamed)';
        const loc = at(rel, content, m.index || 0);
        loc.location = `${rel}:${loc.line} (${kind} ${name})`;
        if (kind === 'provider') {
            if (['permission', 'readPermission', 'writePermission'].some(a => hasAttr(attrs, a))) {
                continue;
            }
            findings.push({
                id: 'AC-002', ruleId: 'AC-002', category: 'ACCESS_CONTROL',
                title: `Exported Content Provider Without Permission (${name})`,
                severity: 'HIGH', confidence: 'CONFIRMED',
                description: `The content provider ${name} is exported and sets no android:permission, readPermission or writePermission. Any app on the device can query it, and, depending on its implementation, read or change the data it serves.`,
                ...loc,
                recommendation: 'Set android:exported="false" if only your app uses the provider (FileProvider never needs to be exported; use grantUriPermissions instead). If other apps need it, protect it with android:readPermission / android:writePermission using a signature-level permission.',
                cwe: CWE_EXPORTED, owasp: OWASP_MISCONFIG, masvs: 'MASVS-PLATFORM-1'
            });
            continue;
        }
        if (hasAttr(attrs, 'permission')) {
            continue;
        }
        // The launcher activity must be exported so the home screen can start it.
        if (/android\.intent\.action\.MAIN/.test(body) && /android\.intent\.category\.LAUNCHER/.test(body)) {
            continue;
        }
        findings.push({
            id: 'AC-001', ruleId: 'AC-001', category: 'ACCESS_CONTROL',
            title: `Exported ${kind} Without Permission (${name})`,
            severity: 'MEDIUM', confidence: 'HIGH',
            description: `The ${kind} ${name} is exported and not protected by android:permission, so any other app on the device can start or send intents to it. If it trusts the data in those intents, or opens a screen that should be behind login, another app can abuse it.`,
            ...loc,
            recommendation: `Set android:exported="false" unless other apps must reach this ${kind}. If they must, add android:permission with a signature-level permission and validate every value read from the incoming Intent.`,
            cwe: CWE_EXPORTED, owasp: OWASP_MISCONFIG, masvs: 'MASVS-PLATFORM-1'
        });
    }
}
const WORLD_MODE = /\bMODE_WORLD_(READABLE|WRITEABLE)\b/g;
function checkWorldAccessibleModes(rel, content, findings) {
    WORLD_MODE.lastIndex = 0;
    for (const m of content.matchAll(WORLD_MODE)) {
        if ((0, textScan_1.isInComment)(content, m.index || 0)) {
            continue;
        }
        findings.push({
            id: 'AC-003', ruleId: 'AC-003', category: 'ACCESS_CONTROL',
            title: `World-${m[1] === 'READABLE' ? 'Readable' : 'Writable'} File Mode (${m[0]})`,
            severity: 'HIGH',
            confidence: (0, textScan_1.isTestOrDocPath)(rel) ? 'LOW' : 'HIGH',
            description: `${m[0]} makes the file or preferences ${m[1] === 'READABLE' ? 'readable' : 'writable'} by every other app on the device, so private data loses the protection of the app sandbox. These modes are deprecated and throw a SecurityException from Android 7 on, but older devices still honour them.`,
            ...at(rel, content, m.index || 0),
            recommendation: 'Use Context.MODE_PRIVATE. To share a file with another app, use a FileProvider and grant a temporary URI permission instead.',
            cwe: 'CWE-732: Incorrect Permission Assignment for Critical Resource',
            owasp: 'M9: Insecure Data Storage', masvs: 'MASVS-STORAGE-2'
        });
    }
}
const RESOURCES = '(?:users|accounts|orders|profiles|invoices|customers|documents|messages)';
const ID_VAR = '[A-Za-z_][\\w.]*(?:id|Id|ID)';
const IDOR_PATTERNS = [
    // Retrofit-style annotation: @GET("users/{id}"), @DELETE("orders/{orderId}")
    /@(?:GET|POST|PUT|PATCH|DELETE|HEAD)\(\s*"[^"]*\{\w*(?:id|Id|ID)\}[^"]*"/g,
    // "/api/users/" + userId, "$baseUrl/accounts/$accountId", `/orders/${orderId}`, "/orders/\(orderId)"
    new RegExp(`\\b${RESOURCES}\\/(?:["']\\s*\\+\\s*|\\$\\{?|\\\\\\()\\s*${ID_VAR}\\b`, 'g')
];
function checkIdorIndicators(rel, content, findings) {
    const seenLines = new Set();
    for (const re of IDOR_PATTERNS) {
        re.lastIndex = 0;
        for (const m of content.matchAll(re)) {
            if ((0, textScan_1.isInComment)(content, m.index || 0)) {
                continue;
            }
            const loc = at(rel, content, m.index || 0);
            if (seenLines.has(loc.line)) {
                continue;
            }
            seenLines.add(loc.line);
            findings.push({
                id: 'AC-004', ruleId: 'AC-004', category: 'ACCESS_CONTROL',
                title: 'IDOR Indicator: API Path Built From an Object ID',
                severity: 'INFO', confidence: 'LOW',
                description: 'The app requests an object by its identifier (for example /users/{id}). This is an indicator only: the app cannot prove an Insecure Direct Object Reference (IDOR), because the protection must live on the server. It must be confirmed with authorized backend testing using predefined test accounts (log in as user A, request user B\'s ID, and check that the server refuses).',
                ...loc,
                recommendation: 'On the server, check on every request that the authenticated user owns, or is allowed to access, the requested object; never trust an ID sent by the client. Prefer endpoints such as /me/orders that take the user from the session, and use random, non-sequential IDs (UUIDs) as defense in depth.',
                cwe: 'CWE-639: Authorization Bypass Through User-Controlled Key',
                owasp: 'M3: Insecure Authentication/Authorization', masvs: 'MASVS-AUTH-1'
            });
        }
    }
}
//# sourceMappingURL=accessControl.js.map