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
exports.checkCodeAnalysis = checkCodeAnalysis;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
function checkCodeAnalysis(allFilePaths, binaryStrings, targetMode) {
    const findings = [];
    const text = binaryStrings.join('\n');
    let counter = 1;
    const nextId = () => `CODE-${String(counter++).padStart(3, '0')}`;
    // 1. Deprecated UIWebView Class Usage
    // UIWebView is deprecated, vulnerable to XSS and file exfiltration, lacks WebKit out-of-process sandboxing
    let hasUiWebView = false;
    if (text.includes('UIWebView') || binaryStrings.some(s => s === 'UIWebView')) {
        hasUiWebView = true;
    }
    // Also inspect source code files (.swift, .m, .h, .js)
    const sourceExts = ['.swift', '.m', '.h', '.js'];
    for (const f of allFilePaths) {
        if (sourceExts.includes(path.extname(f).toLowerCase())) {
            try {
                const content = fs.readFileSync(f, 'utf-8');
                if (content.includes('UIWebView')) {
                    hasUiWebView = true;
                    break;
                }
            }
            catch { }
        }
    }
    if (hasUiWebView) {
        findings.push({
            id: nextId(),
            category: 'CODE_ANALYSIS',
            title: 'Deprecated UIWebView Class Detected',
            severity: 'HIGH',
            description: 'The application references the legacy UIWebView component. Apple deprecated UIWebView in iOS 12 and actively rejects apps containing UIWebView references from the App Store. UIWebView runs in-process, increasing vulnerability to Cross-Site Scripting (XSS), memory corruption, and local file access via file:// URLs.',
            evidence: 'Reference to UIWebView class detected in application binary / source files.',
            location: 'Application Binary / Frameworks',
            recommendation: 'Migrate immediately to modern WKWebView (WebKit framework), which executes web content in a separate, isolated sandboxed process.',
            cwe: 'CWE-79: Improper Neutralization of Input During Web Page Generation',
            owasp: 'M8: Security Misconfiguration'
        });
    }
    // 2. Insecure WKWebView Local File Access
    let hasWkFileAccess = false;
    for (const f of allFilePaths) {
        if (sourceExts.includes(path.extname(f).toLowerCase())) {
            try {
                const content = fs.readFileSync(f, 'utf-8');
                if (/allowFileAccessFromFileURLs\s*=\s*(true|YES)/i.test(content)) {
                    hasWkFileAccess = true;
                    break;
                }
            }
            catch { }
        }
    }
    if (hasWkFileAccess) {
        findings.push({
            id: nextId(),
            category: 'CODE_ANALYSIS',
            title: 'WKWebView Insecure Local File Access Enabled',
            severity: 'MEDIUM',
            description: 'WKWebView is configured with allowFileAccessFromFileURLs enabled. When enabled, JavaScript running inside local HTML files can read any other files within the iOS application sandbox.',
            evidence: 'Configuration allowFileAccessFromFileURLs = true detected in source code.',
            location: 'Source files / WebKit Configuration',
            recommendation: 'Ensure allowFileAccessFromFileURLs and allowUniversalAccessFromFileURLs are set to false (the secure default) in WKPreferences.',
            cwe: 'CWE-200: Exposure of Sensitive Information to an Unauthorized Actor',
            owasp: 'M8: Security Misconfiguration'
        });
    }
    // 3. Pasteboard Leakage (UIPasteboard)
    let hasPasteboard = false;
    if (text.includes('generalPasteboard') || text.includes('UIPasteboard')) {
        hasPasteboard = true;
    }
    if (hasPasteboard) {
        findings.push({
            id: nextId(),
            category: 'CODE_ANALYSIS',
            title: 'Unrestricted System Pasteboard (Clipboard) Access',
            severity: 'MEDIUM',
            description: 'The application references UIPasteboard.generalPasteboard. Data copied to the shared system pasteboard is globally accessible to all apps running on the iOS device, as well as Universal Clipboard devices across iCloud.',
            evidence: 'References to UIPasteboard / generalPasteboard detected in binary strings.',
            location: 'Application Mach-O Binary Symbols',
            recommendation: 'When copying sensitive data (tokens, passwords, PII), set an expiration date via UIPasteboardOptionExpirationDate, or configure UIPasteboardOptionLocalOnly to prevent cross-device Universal Clipboard syncing.',
            cwe: 'CWE-200: Exposure of Sensitive Information to an Unauthorized Actor',
            owasp: 'M9: Insecure Data Storage'
        });
    }
    // 4. Sensitive Diagnostic Logging in Release Mode
    const logKeywords = ['NSLog', 'os_log', 'print('];
    const sensitiveInLogs = ['password', 'token', 'apiKey', 'bearer', 'secret', 'auth'];
    let detectedLogPatterns = [];
    for (const f of allFilePaths) {
        if (sourceExts.includes(path.extname(f).toLowerCase())) {
            try {
                const content = fs.readFileSync(f, 'utf-8');
                for (const kw of logKeywords) {
                    for (const sens of sensitiveInLogs) {
                        const regex = new RegExp(`${kw.replace('(', '\\(')}[^;\\n]*${sens}`, 'i');
                        const match = content.match(regex);
                        if (match) {
                            detectedLogPatterns.push(match[0].slice(0, 80));
                        }
                    }
                }
            }
            catch { }
        }
    }
    if (detectedLogPatterns.length > 0) {
        findings.push({
            id: nextId(),
            category: 'CODE_ANALYSIS',
            title: 'Potential Sensitive Data Exposed in Diagnostic Logs',
            severity: 'LOW',
            description: 'Source files contain logging statements (NSLog, os_log, or print) that reference sensitive keywords (passwords, tokens, keys). Diagnostic logs on iOS are visible via the system unified log (Console.app) and syslog on jailbroken devices.',
            evidence: `Suspicious log statements:\n• ${detectedLogPatterns.slice(0, 3).join('\n• ')}`,
            location: 'Application Source Files',
            recommendation: 'Strip or disable all diagnostic logging statements in Release configurations using #if DEBUG preprocessor directives.',
            cwe: 'CWE-532: Insertion of Sensitive Information into Log File',
            owasp: 'M8: Security Misconfiguration'
        });
    }
    // 5. Jailbreak & Anti-Tampering Detection Heuristics
    const jbIndicators = [
        '/Applications/Cydia.app',
        '/Library/MobileSubstrate/',
        '/bin/bash',
        '/usr/sbin/sshd',
        '/etc/apt',
        'cydia://',
        'frida-server',
        'org.coolstar.sileo'
    ];
    const foundJb = jbIndicators.filter(ind => text.includes(ind));
    if (foundJb.length === 0) {
        findings.push({
            id: nextId(),
            category: 'CODE_ANALYSIS',
            title: 'No Jailbreak or Tamper Detection Heuristics Detected',
            severity: 'INFO',
            description: 'The binary does not contain common jailbreak detection string heuristics (such as checks for Cydia, MobileSubstrate, sshd, or APT). Apps operating without integrity checks can be hooked and debugged on compromised devices.',
            evidence: 'No common jailbreak filesystem paths or scheme indicators detected in binary strings.',
            location: 'Application Mach-O Binary Strings',
            recommendation: 'Implement defense-in-depth jailbreak and integrity checks (file existence, sandbox integrity, ptrace/sysctl debugging checks) for high-security applications.',
            cwe: 'CWE-693: Protection Mechanism Failure',
            owasp: 'M7: Insufficient Binary Protections'
        });
    }
    return findings;
}
//# sourceMappingURL=codeAnalysis.js.map