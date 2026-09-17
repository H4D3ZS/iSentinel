import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import AdmZip from 'adm-zip';
import { AppMetadata } from './models';

export interface ExtractedIPA {
  extractDir: string;
  appDir: string;
  binaryPath: string | null;
  infoPlistPath: string | null;
  allPlistPaths: string[];
  allFilePaths: string[];
  cleanup: () => void;
}

export async function extractIPA(ipaPath: string): Promise<ExtractedIPA> {
  const extractDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-'));

  const zip = new AdmZip(ipaPath);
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
  let binaryPath: string | null = null;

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

  const allFilePaths: string[] = [];
  collectFiles(extractDir, allFilePaths);

  const allPlistPaths = allFilePaths.filter(f => f.endsWith('.plist'));

  const cleanup = () => {
    try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch {}
  };

  return { extractDir, appDir, binaryPath, infoPlistPath: fs.existsSync(infoPlistPath) ? infoPlistPath : null, allPlistPaths, allFilePaths, cleanup };
}

function collectFiles(dir: string, results: string[]): void {
  if (!fs.existsSync(dir)) { return; }
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, results);
    } else {
      results.push(full);
    }
  }
}

export function parseSimplePlist(content: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  try {
    const valueMatches = [...content.matchAll(/<key>([^<]+)<\/key>\s*<(string|integer|real)>([^<]*)<\/\2>/g)];
    for (const m of valueMatches) {
      const key = m[1].trim();
      const type = m[2];
      const val = m[3].trim();
      if (type === 'string') { result[key] = val; }
      else if (type === 'integer') { result[key] = parseInt(val, 10); }
      else if (type === 'real') { result[key] = parseFloat(val); }
    }
    const boolMatches = [...content.matchAll(/<key>([^<]+)<\/key>\s*<(true|false)\s*\/>/g)];
    for (const m of boolMatches) {
      result[m[1].trim()] = m[2] === 'true';
    }
  } catch {}
  return result;
}

export function readPlistAsText(plistPath: string): string {
  try {
    return fs.readFileSync(plistPath, 'utf-8');
  } catch {
    return '';
  }
}

export function extractStringsFromBinary(binaryPath: string): string[] {
  try {
    const buf = fs.readFileSync(binaryPath);
    const strings: string[] = [];
    let current = '';
    for (let i = 0; i < buf.length; i++) {
      const byte = buf[i];
      if (byte >= 0x20 && byte <= 0x7e) {
        current += String.fromCharCode(byte);
      } else {
        if (current.length >= 6) {
          strings.push(current);
        }
        current = '';
      }
    }
    if (current.length >= 6) { strings.push(current); }
    return strings;
  } catch {
    return [];
  }
}

export function readAppMetadata(infoPlistPath: string | null, appDir: string): AppMetadata {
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

  const appName = (plist['CFBundleDisplayName'] as string) || (plist['CFBundleName'] as string) || path.basename(appDir, '.app');
  const bundleId = (plist['CFBundleIdentifier'] as string) || 'Unknown';
  const version = (plist['CFBundleShortVersionString'] as string) || 'Unknown';
  const buildVersion = (plist['CFBundleVersion'] as string) || 'Unknown';
  const minimumOSVersion = (plist['MinimumOSVersion'] as string) || 'Unknown';

  let buildMode: 'Debug' | 'Release' | 'Unknown' = 'Unknown';
  if (content.includes('get-task-allow') && content.includes('<true/>')) {
    buildMode = 'Debug';
  } else if (content.includes('get-task-allow') && content.includes('<false/>')) {
    buildMode = 'Release';
  }

  const entitlements: Record<string, unknown> = {};
  const entitlementsPath = path.join(appDir, '..', '..', 'Entitlements.plist');
  if (fs.existsSync(entitlementsPath)) {
    Object.assign(entitlements, parseSimplePlist(readPlistAsText(entitlementsPath)));
  }

  return { appName, bundleId, version, buildVersion, minimumOSVersion, buildMode, entitlements };
}
