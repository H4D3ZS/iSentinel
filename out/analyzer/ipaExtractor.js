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
exports.extractIPA = extractIPA;
exports.parseSimplePlist = parseSimplePlist;
exports.readPlistAsText = readPlistAsText;
exports.extractStringsFromBinary = extractStringsFromBinary;
exports.readAppMetadata = readAppMetadata;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const os = __importStar(require("os"));
const adm_zip_1 = __importDefault(require("adm-zip"));
async function extractIPA(ipaPath) {
    const extractDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-'));
    const zip = new adm_zip_1.default(ipaPath);
    zip.extractAllTo(extractDir, true);
    const payloadDir = path.join(extractDir, 'Payload');
    if (!fs.existsSync(payloadDir)) {
        throw new Error('Invalid IPA: no Payload directory found.');
    }
    const appDirs = fs.readdirSync(payloadDir).filter(name => name.endsWith('.app'));
    if (appDirs.length === 0) {
        throw new Error('Invalid IPA: no .app bundle found inside Payload/');
    }
    const appDir = path.join(payloadDir, appDirs[0]);
    const appName = appDirs[0].replace('.app', '');
    const infoPlistPath = path.join(appDir, 'Info.plist');
    let binaryPath = null;
    if (fs.existsSync(infoPlistPath)) {
        const plistText = readPlistAsText(infoPlistPath);
        const execMatch = plistText.match(/<key>CFBundleExecutable<\/key>\s*<string>([\s\S]*?)<\/string>/);
        if (execMatch && execMatch[1]) {
            const execName = execMatch[1].trim();
            const candidate = path.join(appDir, execName);
            if (fs.existsSync(candidate)) {
                binaryPath = candidate;
            }
        }
    }
    if (!binaryPath) {
        const fallback = path.join(appDir, appName);
        if (fs.existsSync(fallback)) {
            binaryPath = fallback;
        }
    }
    const allFilePaths = [];
    collectFiles(extractDir, allFilePaths);
    const allPlistPaths = allFilePaths.filter(f => f.endsWith('.plist'));
    const cleanup = () => {
        try {
            fs.rmSync(extractDir, { recursive: true, force: true });
        }
        catch { }
    };
    return { extractDir, appDir, binaryPath, infoPlistPath: fs.existsSync(infoPlistPath) ? infoPlistPath : null, allPlistPaths, allFilePaths, cleanup };
}
function collectFiles(dir, results) {
    if (!fs.existsSync(dir)) {
        return;
    }
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            collectFiles(full, results);
        }
        else {
            results.push(full);
        }
    }
}
function parseSimplePlist(content) {
    const result = {};
    try {
        const valueMatches = [...content.matchAll(/<key>([^<]+)<\/key>\s*<(string|integer|real)>([^<]*)<\/\2>/g)];
        for (const m of valueMatches) {
            const key = m[1].trim();
            const type = m[2];
            const val = m[3].trim();
            if (type === 'string') {
                result[key] = val;
            }
            else if (type === 'integer') {
                result[key] = parseInt(val, 10);
            }
            else if (type === 'real') {
                result[key] = parseFloat(val);
            }
        }
        const boolMatches = [...content.matchAll(/<key>([^<]+)<\/key>\s*<(true|false)\s*\/>/g)];
        for (const m of boolMatches) {
            result[m[1].trim()] = m[2] === 'true';
        }
    }
    catch { }
    return result;
}
function readPlistAsText(plistPath) {
    try {
        return fs.readFileSync(plistPath, 'utf-8');
    }
    catch {
        return '';
    }
}
function extractStringsFromBinary(binaryPath) {
    try {
        const buf = fs.readFileSync(binaryPath);
        const strings = [];
        let current = '';
        for (let i = 0; i < buf.length; i++) {
            const byte = buf[i];
            if (byte >= 0x20 && byte <= 0x7e) {
                current += String.fromCharCode(byte);
            }
            else {
                if (current.length >= 6) {
                    strings.push(current);
                }
                current = '';
            }
        }
        if (current.length >= 6) {
            strings.push(current);
        }
        return strings;
    }
    catch {
        return [];
    }
}
function readAppMetadata(infoPlistPath, appDir) {
    if (!infoPlistPath) {
        return {
            appName: path.basename(appDir, '.app'),
            bundleId: 'Unknown',
            version: 'Unknown',
            buildVersion: 'Unknown',
            minimumOSVersion: 'Unknown',
            buildMode: 'Unknown',
            entitlements: {}
        };
    }
    const content = readPlistAsText(infoPlistPath);
    const plist = parseSimplePlist(content);
    const appName = plist['CFBundleDisplayName'] || plist['CFBundleName'] || path.basename(appDir, '.app');
    const bundleId = plist['CFBundleIdentifier'] || 'Unknown';
    const version = plist['CFBundleShortVersionString'] || 'Unknown';
    const buildVersion = plist['CFBundleVersion'] || 'Unknown';
    const minimumOSVersion = plist['MinimumOSVersion'] || 'Unknown';
    let buildMode = 'Unknown';
    if (content.includes('get-task-allow') && content.includes('<true/>')) {
        buildMode = 'Debug';
    }
    else if (content.includes('get-task-allow') && content.includes('<false/>')) {
        buildMode = 'Release';
    }
    const entitlements = {};
    const entitlementsPath = path.join(appDir, '..', '..', 'Entitlements.plist');
    if (fs.existsSync(entitlementsPath)) {
        Object.assign(entitlements, parseSimplePlist(readPlistAsText(entitlementsPath)));
    }
    return { appName, bundleId, version, buildVersion, minimumOSVersion, buildMode, entitlements };
}
//# sourceMappingURL=ipaExtractor.js.map