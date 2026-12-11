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
exports.DEFAULT_EXCLUDED_DIRS = void 0;
exports.relativeTo = relativeTo;
exports.loadTarget = loadTarget;
exports.extractIPA = extractIPA;
exports.extractAPK = extractAPK;
exports.parseSimplePlist = parseSimplePlist;
exports.readPlistAsText = readPlistAsText;
exports.extractStringsFromBinary = extractStringsFromBinary;
exports.extractStringsFromBuffer = extractStringsFromBuffer;
exports.readAndroidMetadata = readAndroidMetadata;
exports.readAppMetadata = readAppMetadata;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const os = __importStar(require("os"));
const adm_zip_1 = __importDefault(require("adm-zip"));
const plist_1 = require("./plist");
const machoParser_1 = require("./machoParser");
const android_1 = require("./android");
const textScan_1 = require("./textScan");
/** Folders that hold dependencies, build output or VCS data rather than the app's own code. */
exports.DEFAULT_EXCLUDED_DIRS = [
    'node_modules', '.git', 'Pods', 'Carthage', 'DerivedData', 'build', '.build', '.gradle',
    '.dart_tool', '.idea', '.vscode', '__MACOSX', 'vendor', '.swiftpm', 'dist', '.isentinel', '.isentinel-backups'
];
function relativeTo(rootDir, filePath) {
    const rel = path.relative(rootDir, filePath);
    return (rel && !rel.startsWith('..') ? rel : path.basename(filePath)).split(path.sep).join('/');
}
/**
 * Accepts an .ipa, a source-code .zip or a source folder (thesis Objective 2).
 * Android .apk processing is being developed separately and is rejected here.
 */
async function loadTarget(inputPath, excludedDirs = exports.DEFAULT_EXCLUDED_DIRS) {
    const stat = fs.statSync(inputPath);
    if (stat.isDirectory()) {
        return loadSourceFolder(inputPath, 'source-folder', () => { }, excludedDirs);
    }
    const ext = path.extname(inputPath).toLowerCase();
    if (ext === '.apk') {
        return extractAPK(inputPath);
    }
    if (ext !== '.ipa' && ext !== '.zip') {
        throw new Error(`Unsupported input "${path.basename(inputPath)}". Use an .apk, an .ipa, a source .zip or a folder.`);
    }
    const zip = new adm_zip_1.default(inputPath);
    const hasPayload = zip.getEntries().some(e => /^Payload\/[^/]+\.app\//.test(e.entryName));
    if (ext === '.ipa' || hasPayload) {
        return extractIPA(inputPath);
    }
    const extractDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-src-'));
    zip.extractAllTo(extractDir, true);
    const cleanup = () => {
        try {
            fs.rmSync(extractDir, { recursive: true, force: true });
        }
        catch { }
    };
    // Archives usually wrap the project in a single top-level folder.
    const top = fs.readdirSync(extractDir).filter(n => n !== '__MACOSX');
    const root = top.length === 1 && fs.statSync(path.join(extractDir, top[0])).isDirectory()
        ? path.join(extractDir, top[0])
        : extractDir;
    return loadSourceFolder(root, 'source-zip', cleanup, excludedDirs, extractDir);
}
function loadSourceFolder(rootDir, kind, cleanup, excludedDirs, extractDir = rootDir) {
    const allFilePaths = [];
    collectFiles(rootDir, allFilePaths, new Set(excludedDirs));
    // Prefer the app target's Info.plist over those of tests or extensions.
    const infoPlists = allFilePaths
        .filter(f => path.basename(f) === 'Info.plist')
        .sort((a, b) => scorePlistPath(a) - scorePlistPath(b));
    const entitlementsFile = allFilePaths.find(f => f.endsWith('.entitlements'));
    const entitlementsXml = entitlementsFile ? readPlistAsText(entitlementsFile) : '';
    // Prefer the app module's main manifest over library or test manifests.
    const manifests = allFilePaths
        .filter(f => path.basename(f) === 'AndroidManifest.xml')
        .sort((a, b) => scoreManifestPath(a) - scoreManifestPath(b));
    return {
        kind,
        rootDir,
        extractDir,
        appDir: rootDir,
        binaryPath: null,
        infoPlistPath: infoPlists[0] || null,
        entitlementsXml,
        androidManifestPath: manifests[0] || null,
        binarySources: [],
        allPlistPaths: allFilePaths.filter(f => f.endsWith('.plist')),
        allFilePaths,
        cleanup
    };
}
function scoreManifestPath(p) {
    const n = p.split(path.sep).join('/');
    return (/\/src\/main\//.test(n) ? 0 : 500) + (/test|debug|library|lib\//i.test(n) ? 1000 : 0) + n.length;
}
function scorePlistPath(p) {
    return /test|extension|widget|pods/i.test(p) ? 1000 + p.length : p.length;
}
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
    collectFiles(extractDir, allFilePaths, new Set());
    const allPlistPaths = allFilePaths.filter(f => f.endsWith('.plist'));
    // Entitlements live in the code signature, not Info.plist.
    let entitlementsXml = binaryPath ? (0, machoParser_1.extractEntitlementsXml)(binaryPath) : '';
    if (!entitlementsXml) {
        entitlementsXml = readProvisioningPlist(path.join(appDir, 'embedded.mobileprovision'));
    }
    const cleanup = () => {
        try {
            fs.rmSync(extractDir, { recursive: true, force: true });
        }
        catch { }
    };
    return {
        kind: 'ipa',
        rootDir: payloadDir,
        extractDir,
        appDir,
        binaryPath,
        infoPlistPath: fs.existsSync(infoPlistPath) ? infoPlistPath : null,
        entitlementsXml,
        androidManifestPath: null,
        binarySources: [],
        allPlistPaths,
        allFilePaths,
        cleanup
    };
}
const MAX_APK_TEXT_ENTRY = 20 * 1024 * 1024;
const DB_EXTENSIONS = /\.(sqlite|sqlite3|db|realm)$/i;
/**
 * Reads an APK without unpacking it wholesale. Shrunk release APKs can contain names that differ
 * only in case (res/a.png, res/A.png), which overwrite each other on macOS and Windows file systems,
 * so entries are read in memory and only the files the rules need are written out:
 *   - AndroidManifest.xml and network-security-config XML, decoded from binary XML to text
 *   - assets/ and res/raw/ text files (e.g. config JSON, React Native bundles) and database files
 *   - strings from classes*.dex, resources.arsc and one ABI of native libraries
 */
async function extractAPK(apkPath) {
    const extractDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-apk-'));
    const cleanup = () => {
        try {
            fs.rmSync(extractDir, { recursive: true, force: true });
        }
        catch { }
    };
    try {
        const zip = new adm_zip_1.default(apkPath);
        const entries = zip.getEntries().filter(e => !e.isDirectory);
        if (!entries.some(e => e.entryName === 'AndroidManifest.xml')) {
            throw new Error('Invalid APK: no AndroidManifest.xml found.');
        }
        const written = new Set();
        const allFilePaths = [];
        const binarySources = [];
        let androidManifestPath = null;
        const writeEntry = (entryName, data) => {
            const safe = path.normalize(entryName).replace(/^([/\\])+/, '');
            if (safe.startsWith('..') || path.isAbsolute(safe)) {
                return null;
            }
            let target = path.join(extractDir, safe);
            // Case-insensitive collision: keep both files.
            while (written.has(target.toLowerCase())) {
                target = target.replace(/(\.[^.\/\\]*)?$/, m => `~${written.size}${m}`);
            }
            written.add(target.toLowerCase());
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.writeFileSync(target, data);
            allFilePaths.push(target);
            return target;
        };
        const abis = new Set(entries.map(e => e.entryName.match(/^lib\/([^/]+)\//)?.[1]).filter((a) => !!a));
        const abi = ['arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86'].find(a => abis.has(a)) ?? [...abis][0];
        for (const entry of entries) {
            const name = entry.entryName;
            if (name.startsWith('META-INF/')) {
                continue;
            }
            if (name === 'AndroidManifest.xml' || (name.startsWith('res/') && name.endsWith('.xml'))) {
                const data = entry.getData();
                if (!(0, android_1.isAxml)(data)) {
                    continue;
                }
                let text;
                try {
                    text = (0, android_1.decodeAxml)(data);
                }
                catch {
                    continue;
                }
                if (name === 'AndroidManifest.xml') {
                    androidManifestPath = writeEntry(name, text);
                }
                else if (name.startsWith('res/xml/') || text.includes('<network-security-config')) {
                    writeEntry(name, text);
                }
            }
            else if (/^classes\d*\.dex$/.test(name)) {
                binarySources.push({ rel: `${name} (strings)`, strings: (0, android_1.readDexStrings)(entry.getData()) });
            }
            else if (name === 'resources.arsc') {
                binarySources.push({ rel: 'resources.arsc (strings)', strings: (0, android_1.readArscStrings)(entry.getData()) });
            }
            else if (abi && name.startsWith(`lib/${abi}/`) && name.endsWith('.so')) {
                binarySources.push({ rel: `${name} (strings)`, strings: extractStringsFromBuffer(entry.getData()) });
            }
            else if ((name.startsWith('assets/') || name.startsWith('res/raw/')) && entry.header.size <= MAX_APK_TEXT_ENTRY) {
                if ((0, textScan_1.isTextFile)(name) || name.endsWith('.bundle') || DB_EXTENSIONS.test(name)) {
                    writeEntry(name, entry.getData());
                }
            }
        }
        return {
            kind: 'apk',
            rootDir: extractDir,
            extractDir,
            appDir: extractDir,
            binaryPath: null,
            infoPlistPath: null,
            entitlementsXml: '',
            androidManifestPath,
            binarySources,
            allPlistPaths: [],
            allFilePaths,
            cleanup
        };
    }
    catch (err) {
        cleanup();
        throw err;
    }
}
/** embedded.mobileprovision is a CMS envelope around an XML plist; the plist is stored in clear. */
function readProvisioningPlist(provisionPath) {
    try {
        const text = fs.readFileSync(provisionPath).toString('latin1');
        const start = text.indexOf('<?xml');
        const end = text.indexOf('</plist>', start);
        if (start === -1 || end === -1) {
            return '';
        }
        const full = text.slice(start, end + '</plist>'.length);
        const ent = full.match(/<key>Entitlements<\/key>\s*(<dict>[\s\S]*?<\/dict>)/);
        return ent ? `<plist version="1.0">${ent[1]}</plist>` : '';
    }
    catch {
        return '';
    }
}
function collectFiles(dir, results, excluded) {
    if (!fs.existsSync(dir)) {
        return;
    }
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) {
            continue;
        }
        if (entry.isDirectory()) {
            if (excluded.has(entry.name)) {
                continue;
            }
            collectFiles(full, results, excluded);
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
        return (0, plist_1.plistBufferToXml)(fs.readFileSync(plistPath));
    }
    catch {
        return '';
    }
}
function extractStringsFromBinary(binaryPath) {
    try {
        return extractStringsFromBuffer(fs.readFileSync(binaryPath));
    }
    catch {
        return [];
    }
}
/** Printable ASCII runs of 6+ characters, like the Unix strings tool. */
function extractStringsFromBuffer(buf) {
    const strings = [];
    let start = -1;
    for (let i = 0; i <= buf.length; i++) {
        const printable = i < buf.length && buf[i] >= 0x20 && buf[i] <= 0x7e;
        if (printable) {
            if (start === -1) {
                start = i;
            }
        }
        else if (start !== -1) {
            if (i - start >= 6) {
                strings.push(buf.toString('latin1', start, i));
            }
            start = -1;
        }
    }
    return strings;
}
/** App metadata from a (decoded) AndroidManifest.xml. android:debuggable="true" means a debug build. */
function readAndroidMetadata(manifestPath, fallbackName, isPackage) {
    let text = '';
    try {
        text = fs.readFileSync(manifestPath, 'utf-8');
    }
    catch { }
    const attr = (name) => text.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`))?.[1];
    const pkg = attr('(?<![:\\w])package') || 'Unknown';
    const debuggable = attr('android:debuggable');
    return {
        appName: pkg !== 'Unknown' ? pkg : fallbackName,
        bundleId: pkg,
        version: attr('android:versionName') || 'Unknown',
        buildVersion: attr('android:versionCode') || 'Unknown',
        minimumOSVersion: attr('android:minSdkVersion') ? `Android API ${attr('android:minSdkVersion')}` : 'Unknown',
        // Source manifests rarely set debuggable (Gradle does), so only a packaged APK can be called Release.
        buildMode: debuggable === 'true' ? 'Debug' : (isPackage && text.includes('<application') ? 'Release' : 'Unknown'),
        entitlements: {}
    };
}
function readAppMetadata(infoPlistPath, appDir, entitlementsXml = '') {
    const entitlements = entitlementsXml ? parseSimplePlist(entitlementsXml) : {};
    let buildMode = 'Unknown';
    if (entitlements['get-task-allow'] === true) {
        buildMode = 'Debug';
    }
    else if (entitlements['get-task-allow'] === false) {
        buildMode = 'Release';
    }
    if (!infoPlistPath) {
        return {
            appName: path.basename(appDir, '.app'),
            bundleId: 'Unknown',
            version: 'Unknown',
            buildVersion: 'Unknown',
            minimumOSVersion: 'Unknown',
            buildMode,
            entitlements
        };
    }
    const content = readPlistAsText(infoPlistPath);
    const plist = parseSimplePlist(content);
    const appName = plist['CFBundleDisplayName'] || plist['CFBundleName'] || path.basename(appDir, '.app');
    const bundleId = plist['CFBundleIdentifier'] || 'Unknown';
    const version = plist['CFBundleShortVersionString'] || 'Unknown';
    const buildVersion = plist['CFBundleVersion'] || 'Unknown';
    const minimumOSVersion = plist['MinimumOSVersion'] || 'Unknown';
    return { appName, bundleId, version, buildVersion, minimumOSVersion, buildMode, entitlements };
}
//# sourceMappingURL=ipaExtractor.js.map