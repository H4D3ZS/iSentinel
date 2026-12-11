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
exports.SOURCE_CODE_EXTENSIONS = exports.TEXT_EXTENSIONS = void 0;
exports.isTextFile = isTextFile;
exports.readTextFile = readTextFile;
exports.lineAt = lineAt;
exports.lineText = lineText;
exports.shannonEntropy = shannonEntropy;
exports.isPlaceholder = isPlaceholder;
exports.isTestOrDocPath = isTestOrDocPath;
exports.fingerprint = fingerprint;
exports.hasSymbol = hasSymbol;
exports.isInComment = isInComment;
exports.callArgs = callArgs;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const crypto = __importStar(require("crypto"));
/** Source and configuration files read as text, for iOS, Android and cross-platform projects. */
exports.TEXT_EXTENSIONS = new Set([
    // iOS
    '.swift', '.m', '.mm', '.h', '.plist', '.strings', '.entitlements', '.xcconfig', '.pbxproj',
    // Android
    '.java', '.kt', '.kts', '.gradle', '.xml', '.properties',
    // Cross-platform (Flutter, React Native) and general config
    '.dart', '.js', '.jsx', '.ts', '.tsx', '.json', '.yaml', '.yml', '.env', '.txt', '.cfg', '.ini', '.pem', '.key'
]);
exports.SOURCE_CODE_EXTENSIONS = new Set(['.swift', '.m', '.mm', '.h', '.java', '.kt', '.dart', '.js', '.jsx', '.ts', '.tsx']);
const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
function isTextFile(filePath) {
    const base = path.basename(filePath).toLowerCase();
    return exports.TEXT_EXTENSIONS.has(path.extname(base)) || base === '.env' || base.startsWith('.env.');
}
/** Reads a text file, skipping oversized files and files that are actually binary (e.g. binary plists). */
function readTextFile(filePath) {
    try {
        const stat = fs.statSync(filePath);
        if (stat.size > MAX_TEXT_FILE_BYTES) {
            return null;
        }
        const buf = fs.readFileSync(filePath);
        if (buf.subarray(0, 8000).includes(0)) {
            return null;
        }
        return buf.toString('utf-8');
    }
    catch {
        return null;
    }
}
let lineCache = null;
/** 1-based line number of a character offset. Newline positions are cached for the last text seen. */
function lineAt(text, index) {
    if (!lineCache || lineCache.text !== text) {
        const starts = [0];
        for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) {
            starts.push(i + 1);
        }
        lineCache = { text, starts };
    }
    const { starts } = lineCache;
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= index) {
            lo = mid;
        }
        else {
            hi = mid - 1;
        }
    }
    return lo + 1;
}
function lineText(text, line) {
    lineAt(text, 0); // builds the newline cache for this text
    const starts = lineCache.starts;
    if (line < 1 || line > starts.length) {
        return '';
    }
    const end = line < starts.length ? starts[line] - 1 : text.length;
    return text.slice(starts[line - 1], end).trim();
}
/** Shannon entropy in bits per character. Random keys score high; words and placeholders score low. */
function shannonEntropy(value) {
    if (!value) {
        return 0;
    }
    const counts = new Map();
    for (const ch of value) {
        counts.set(ch, (counts.get(ch) || 0) + 1);
    }
    let entropy = 0;
    for (const n of counts.values()) {
        const p = n / value.length;
        entropy -= p * Math.log2(p);
    }
    return entropy;
}
const PLACEHOLDER_PATTERNS = [
    /your[_\- ]?(api[_\- ]?)?(key|token|secret|password)/i,
    /(^|[_\-])(example|sample|dummy|placeholder|changeme|change_me|redacted|replace_?me|todo|fixme)([_\-]|$)/i,
    /^x{4,}$/i,
    /^\*+$/,
    /^<.*>$/,
    /^\$\{.*\}$/,
    /^\$\(.*\)$/,
    /^%[@ds]$/,
    /^(test|password|secret|token|null|nil|none|undefined|true|false)$/i
];
function isPlaceholder(value) {
    return PLACEHOLDER_PATTERNS.some(p => p.test(value.trim()));
}
/** Paths that usually hold tests, samples or docs; findings there are downgraded, not dropped. */
function isTestOrDocPath(relPath) {
    // Plural "examples"/"samples" only: "com/example/" is the default Android package path, not a sample folder.
    return /(^|\/)(tests?|__tests__|spec|specs|androidTest|test-fixtures|fixtures|examples|samples|docs?)(\/|$)|Tests?\.(swift|kt|java)$|\.md$/i.test(relPath);
}
/** Short, non-reversible identifier of a secret value, for de-duplicating across modules. */
function fingerprint(value) {
    return crypto.createHash('sha256').update(value).digest('hex').slice(0, 16);
}
/**
 * True when a C symbol appears as a whole token in the binary strings (with or without the
 * leading underscore). Plain substring checks made "_gets" match "_getsockopt".
 */
function hasSymbol(text, symbol) {
    const name = symbol.replace(/^_/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![A-Za-z0-9_$])_?${name}(?![A-Za-z0-9_$])`).test(text);
}
/**
 * True when the match at `index` sits inside a comment: a // or # line comment, or a
 * slash-star block comment. URLs in license headers and doc comments are not endpoints the app uses.
 * Heuristic: string literals are tracked only by counting double quotes on the current line.
 */
function isInComment(text, index) {
    // Inside an unterminated slash-star block comment?
    const open = text.lastIndexOf('/*', index);
    if (open !== -1 && text.lastIndexOf('*/', index) < open) {
        const openLineStart = text.lastIndexOf('\n', open - 1) + 1;
        const beforeOpen = text.slice(openLineStart, open);
        if ((beforeOpen.match(/"/g) || []).length % 2 === 0) {
            return true;
        }
    }
    const lineStart = text.lastIndexOf('\n', index - 1) + 1;
    const before = text.slice(lineStart, index);
    if (before.trimStart().startsWith('<!--')) {
        return true;
    }
    // A // that is outside a string literal and is not the "//" of a URL scheme.
    for (let i = before.indexOf('//'); i !== -1; i = before.indexOf('//', i + 1)) {
        const quotesBefore = (before.slice(0, i).match(/"/g) || []).length;
        if (quotesBefore % 2 === 0 && before[i - 1] !== ':') {
            return true;
        }
    }
    return /^\s*#(?![!{(])/.test(before) && (before.match(/"/g) || []).length % 2 === 0;
}
/** Text between the parenthesis at `open` and its matching close; parentheses inside string literals are ignored. */
function callArgs(text, open) {
    let depth = 0;
    let quote = '';
    for (let i = open; i < text.length; i++) {
        const c = text[i];
        if (quote) {
            if (c === '\\') {
                i++;
            }
            else if (c === quote || c === '\n') {
                quote = '';
            }
            continue;
        }
        if (c === '"' || c === '`') {
            quote = c;
        }
        else if (c === '(') {
            depth++;
        }
        else if (c === ')' && --depth === 0) {
            return text.slice(open + 1, i);
        }
    }
    return text.slice(open + 1, open + 500);
}
//# sourceMappingURL=textScan.js.map