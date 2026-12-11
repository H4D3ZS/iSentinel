"use strict";
/**
 * Readers for the binary formats inside an Android APK, with no Java dependency:
 *
 *   - Android binary XML (AXML): AndroidManifest.xml and compiled res/xml files such as
 *     network_security_config.xml are decoded back to XML text, so the same text rules
 *     used for source projects can run on them.
 *   - resources.arsc: the global string pool (values from strings.xml and other resources).
 *   - classes*.dex: the string table (every string literal in the compiled code).
 *
 * Bytecode is not decompiled, so code-pattern checks (e.g. SharedPreferences writes) only run
 * on source projects. This matches the thesis Limitations.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.isAxml = isAxml;
exports.readStringPool = readStringPool;
exports.decodeAxml = decodeAxml;
exports.readArscStrings = readArscStrings;
exports.readDexStrings = readDexStrings;
exports.buildAxml = buildAxml;
exports.buildDexWithStrings = buildDexWithStrings;
exports.buildArscWithStrings = buildArscWithStrings;
const RES_STRING_POOL_TYPE = 0x0001;
const RES_TABLE_TYPE = 0x0002;
const RES_XML_TYPE = 0x0003;
const RES_XML_START_NAMESPACE_TYPE = 0x0100;
const RES_XML_END_NAMESPACE_TYPE = 0x0101;
const RES_XML_START_ELEMENT_TYPE = 0x0102;
const RES_XML_END_ELEMENT_TYPE = 0x0103;
const RES_XML_CDATA_TYPE = 0x0104;
const RES_XML_RESOURCE_MAP_TYPE = 0x0180;
const UTF8_FLAG = 0x100;
const ANDROID_NS = 'http://schemas.android.com/apk/res/android';
/**
 * Framework attribute IDs (android.R.attr) for the attributes the rules read. Release builds and
 * obfuscators often leave attribute names empty in the string pool, so names are recovered from
 * the resource map instead.
 */
const ANDROID_ATTR_NAMES = {
    0x01010003: 'name',
    0x01010001: 'label',
    0x0101000f: 'debuggable',
    0x01010010: 'exported',
    0x0101021b: 'versionCode',
    0x0101021c: 'versionName',
    0x0101020c: 'minSdkVersion',
    0x01010270: 'targetSdkVersion',
    0x01010280: 'allowBackup',
    0x010104ec: 'usesCleartextTraffic',
    0x01010527: 'networkSecurityConfig',
    0x01010000: 'theme',
    0x01010002: 'icon',
    0x01010006: 'permission',
    0x01010007: 'readPermission',
    0x01010008: 'writePermission',
    0x01010024: 'value',
    0x01010025: 'resource',
    0x0101001c: 'host',
    0x01010027: 'scheme'
};
function isAxml(buf) {
    return buf.length >= 8 && buf.readUInt16LE(0) === RES_XML_TYPE && buf.readUInt16LE(2) === 8;
}
/** Reads a ResStringPool chunk starting at `offset`. */
function readStringPool(buf, offset) {
    const headerSize = buf.readUInt16LE(offset + 2);
    const stringCount = buf.readUInt32LE(offset + 8);
    const flags = buf.readUInt32LE(offset + 16);
    const stringsStart = buf.readUInt32LE(offset + 20);
    const isUtf8 = (flags & UTF8_FLAG) !== 0;
    const strings = [];
    for (let i = 0; i < stringCount; i++) {
        const indexPos = offset + headerSize + i * 4;
        if (indexPos + 4 > buf.length) {
            break;
        }
        let pos = offset + stringsStart + buf.readUInt32LE(indexPos);
        if (pos >= buf.length) {
            strings.push('');
            continue;
        }
        if (isUtf8) {
            // utf16 length (1-2 bytes), then utf8 byte length (1-2 bytes), then bytes.
            pos += (buf[pos] & 0x80) ? 2 : 1;
            let len = buf[pos];
            if (len & 0x80) {
                len = ((len & 0x7f) << 8) | buf[pos + 1];
                pos += 2;
            }
            else {
                pos += 1;
            }
            strings.push(buf.toString('utf8', pos, Math.min(pos + len, buf.length)));
        }
        else {
            let len = buf.readUInt16LE(pos);
            if (len & 0x8000) {
                len = ((len & 0x7fff) << 16) | buf.readUInt16LE(pos + 2);
                pos += 4;
            }
            else {
                pos += 2;
            }
            strings.push(buf.toString('utf16le', pos, Math.min(pos + len * 2, buf.length)));
        }
    }
    return strings;
}
function escapeXml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function formatTypedValue(dataType, data, strings, rawIndex) {
    if (rawIndex !== 0xffffffff && strings[rawIndex] !== undefined) {
        return strings[rawIndex];
    }
    switch (dataType) {
        case 0x03: return strings[data] ?? '';
        case 0x12: return data !== 0 ? 'true' : 'false';
        case 0x10: return String(data | 0);
        case 0x11: return `0x${data.toString(16)}`;
        case 0x01: return `@0x${data.toString(16).padStart(8, '0')}`;
        case 0x02: return `?0x${data.toString(16).padStart(8, '0')}`;
        case 0x04: return String(Buffer.from(Uint32Array.of(data).buffer).readFloatLE(0));
        default: return `0x${data.toString(16)}`;
    }
}
/** Decodes Android binary XML into indented XML text (one element per line). */
function decodeAxml(buf) {
    if (!isAxml(buf)) {
        throw new Error('Not an Android binary XML file');
    }
    let strings = [];
    let resourceIds = [];
    const nsPrefixes = new Map();
    const pendingNs = [];
    const lines = ['<?xml version="1.0" encoding="utf-8"?>'];
    let depth = 0;
    const end = Math.min(buf.readUInt32LE(4), buf.length);
    let pos = buf.readUInt16LE(2);
    while (pos + 8 <= end) {
        const type = buf.readUInt16LE(pos);
        const headerSize = buf.readUInt16LE(pos + 2);
        const size = buf.readUInt32LE(pos + 4);
        if (size < 8 || pos + size > end) {
            break;
        }
        if (type === RES_STRING_POOL_TYPE) {
            strings = readStringPool(buf, pos);
        }
        else if (type === RES_XML_RESOURCE_MAP_TYPE) {
            resourceIds = [];
            for (let p = pos + headerSize; p + 4 <= pos + size; p += 4) {
                resourceIds.push(buf.readUInt32LE(p));
            }
        }
        else if (type === RES_XML_START_NAMESPACE_TYPE) {
            const prefix = strings[buf.readUInt32LE(pos + 16)] ?? '';
            const uri = strings[buf.readUInt32LE(pos + 20)] ?? '';
            nsPrefixes.set(uri, prefix || (uri === ANDROID_NS ? 'android' : 'ns'));
            pendingNs.push(` xmlns:${prefix || 'android'}="${escapeXml(uri)}"`);
        }
        else if (type === RES_XML_START_ELEMENT_TYPE) {
            const ext = pos + headerSize;
            const name = strings[buf.readUInt32LE(ext + 4)] ?? 'element';
            const attrStart = buf.readUInt16LE(ext + 8);
            const attrSize = buf.readUInt16LE(ext + 10);
            const attrCount = buf.readUInt16LE(ext + 12);
            const attrs = [];
            for (let i = 0; i < attrCount; i++) {
                const a = ext + attrStart + i * attrSize;
                if (a + 20 > buf.length) {
                    break;
                }
                const nsIndex = buf.readUInt32LE(a);
                const nameIndex = buf.readUInt32LE(a + 4);
                const rawIndex = buf.readUInt32LE(a + 8);
                const dataType = buf.readUInt8(a + 15);
                const data = buf.readUInt32LE(a + 16);
                let attrName = strings[nameIndex] ?? '';
                if (!attrName && resourceIds[nameIndex] !== undefined) {
                    attrName = ANDROID_ATTR_NAMES[resourceIds[nameIndex]] ?? `attr_0x${resourceIds[nameIndex].toString(16)}`;
                }
                const nsUri = nsIndex !== 0xffffffff ? strings[nsIndex] : undefined;
                const prefix = nsUri ? `${nsPrefixes.get(nsUri) ?? 'android'}:` : '';
                attrs.push(`${prefix}${attrName}="${escapeXml(formatTypedValue(dataType, data, strings, rawIndex))}"`);
            }
            const indent = '    '.repeat(depth);
            const nsDecl = pendingNs.splice(0).join('');
            lines.push(`${indent}<${name}${nsDecl}${attrs.length ? ' ' + attrs.join(' ') : ''}>`);
            depth++;
        }
        else if (type === RES_XML_END_ELEMENT_TYPE) {
            depth = Math.max(0, depth - 1);
            const name = strings[buf.readUInt32LE(pos + headerSize + 4)] ?? 'element';
            lines.push(`${'    '.repeat(depth)}</${name}>`);
        }
        else if (type === RES_XML_CDATA_TYPE) {
            const text = strings[buf.readUInt32LE(pos + headerSize)] ?? '';
            if (text.trim()) {
                lines.push(`${'    '.repeat(depth)}${escapeXml(text.trim())}`);
            }
        }
        else if (type === RES_XML_END_NAMESPACE_TYPE) {
            // nothing to emit
        }
        pos += size;
    }
    return lines.join('\n') + '\n';
}
/** Strings from the global string pool of resources.arsc (string resource values, file paths). */
function readArscStrings(buf) {
    if (buf.length < 12 || buf.readUInt16LE(0) !== RES_TABLE_TYPE) {
        return [];
    }
    const headerSize = buf.readUInt16LE(2);
    if (buf.readUInt16LE(headerSize) !== RES_STRING_POOL_TYPE) {
        return [];
    }
    try {
        return readStringPool(buf, headerSize);
    }
    catch {
        return [];
    }
}
/** String table of a DEX file: every string constant, class, method and field name. */
function readDexStrings(buf) {
    if (buf.length < 0x70 || buf.toString('latin1', 0, 4) !== 'dex\n') {
        return [];
    }
    const count = buf.readUInt32LE(0x38);
    const idsOff = buf.readUInt32LE(0x3c);
    const strings = [];
    for (let i = 0; i < count; i++) {
        const idPos = idsOff + i * 4;
        if (idPos + 4 > buf.length) {
            break;
        }
        let pos = buf.readUInt32LE(idPos);
        // uleb128 length in UTF-16 units, then MUTF-8 bytes terminated by 0.
        while (pos < buf.length && (buf[pos] & 0x80)) {
            pos++;
        }
        pos++;
        const endPos = buf.indexOf(0, pos);
        if (endPos === -1) {
            break;
        }
        strings.push(buf.toString('utf8', pos, endPos));
    }
    return strings;
}
// ---------------------------------------------------------------------------------------------
// Encoders, used only to build test fixtures.
function encodeStringPool(strings) {
    const encoded = strings.map(s => {
        const len = Buffer.alloc(2);
        len.writeUInt16LE(s.length);
        return Buffer.concat([len, Buffer.from(s, 'utf16le'), Buffer.alloc(2)]);
    });
    const headerSize = 28;
    const offsets = Buffer.alloc(strings.length * 4);
    let cursor = 0;
    encoded.forEach((e, i) => { offsets.writeUInt32LE(cursor, i * 4); cursor += e.length; });
    let data = Buffer.concat(encoded);
    if (data.length % 4) {
        data = Buffer.concat([data, Buffer.alloc(4 - (data.length % 4))]);
    }
    const header = Buffer.alloc(headerSize);
    header.writeUInt16LE(RES_STRING_POOL_TYPE, 0);
    header.writeUInt16LE(headerSize, 2);
    header.writeUInt32LE(headerSize + offsets.length + data.length, 4);
    header.writeUInt32LE(strings.length, 8);
    header.writeUInt32LE(0, 12);
    header.writeUInt32LE(0, 16);
    header.writeUInt32LE(headerSize + offsets.length, 20);
    return Buffer.concat([header, offsets, data]);
}
/** Encodes an element tree as Android binary XML (UTF-16 string pool, android namespace). */
function buildAxml(root) {
    const strings = [];
    const idx = (s) => { let i = strings.indexOf(s); if (i === -1) {
        i = strings.push(s) - 1;
    } return i; };
    const NONE = 0xffffffff;
    idx('android');
    idx(ANDROID_NS);
    const chunks = [];
    const nodeHeader = (type, size) => {
        const b = Buffer.alloc(16);
        b.writeUInt16LE(type, 0);
        b.writeUInt16LE(16, 2);
        b.writeUInt32LE(size, 4);
        b.writeUInt32LE(1, 8);
        b.writeUInt32LE(NONE, 12);
        return b;
    };
    const ns = Buffer.alloc(8);
    ns.writeUInt32LE(idx('android'), 0);
    ns.writeUInt32LE(idx(ANDROID_NS), 4);
    chunks.push(nodeHeader(RES_XML_START_NAMESPACE_TYPE, 24), ns);
    const walk = (el) => {
        const attrs = Object.entries(el.attrs ?? {});
        const ext = Buffer.alloc(20);
        ext.writeUInt32LE(NONE, 0);
        ext.writeUInt32LE(idx(el.name), 4);
        ext.writeUInt16LE(20, 8);
        ext.writeUInt16LE(20, 10);
        ext.writeUInt16LE(attrs.length, 12);
        const attrBufs = attrs.map(([key, value]) => {
            const a = Buffer.alloc(20);
            const isAndroid = key.startsWith('android:');
            a.writeUInt32LE(isAndroid ? idx(ANDROID_NS) : NONE, 0);
            a.writeUInt32LE(idx(isAndroid ? key.slice(8) : key), 4);
            a.writeUInt16LE(8, 8 + 4);
            if (typeof value === 'string') {
                a.writeUInt32LE(idx(value), 8);
                a.writeUInt8(0x03, 15);
                a.writeUInt32LE(idx(value), 16);
            }
            else if (typeof value === 'boolean') {
                a.writeUInt32LE(NONE, 8);
                a.writeUInt8(0x12, 15);
                a.writeUInt32LE(value ? 0xffffffff : 0, 16);
            }
            else {
                a.writeUInt32LE(NONE, 8);
                a.writeUInt8(0x10, 15);
                a.writeInt32LE(value, 16);
            }
            return a;
        });
        chunks.push(nodeHeader(RES_XML_START_ELEMENT_TYPE, 36 + attrBufs.length * 20), ext, ...attrBufs);
        (el.children ?? []).forEach(walk);
        const endExt = Buffer.alloc(8);
        endExt.writeUInt32LE(NONE, 0);
        endExt.writeUInt32LE(idx(el.name), 4);
        chunks.push(nodeHeader(RES_XML_END_ELEMENT_TYPE, 24), endExt);
    };
    walk(root);
    chunks.push(nodeHeader(RES_XML_END_NAMESPACE_TYPE, 24), ns);
    const pool = encodeStringPool(strings);
    const body = Buffer.concat([pool, ...chunks]);
    const header = Buffer.alloc(8);
    header.writeUInt16LE(RES_XML_TYPE, 0);
    header.writeUInt16LE(8, 2);
    header.writeUInt32LE(8 + body.length, 4);
    return Buffer.concat([header, body]);
}
/** Minimal DEX file holding only a string table (enough for the string-based checks). */
function buildDexWithStrings(values) {
    const sorted = [...values].sort();
    const header = Buffer.alloc(0x70);
    header.write('dex\n035\0', 0, 'latin1');
    header.writeUInt32LE(0x70, 0x24);
    header.writeUInt32LE(0x12345678, 0x28);
    header.writeUInt32LE(sorted.length, 0x38);
    header.writeUInt32LE(0x70, 0x3c);
    const ids = Buffer.alloc(sorted.length * 4);
    const data = [];
    let cursor = 0x70 + ids.length;
    sorted.forEach((s, i) => {
        ids.writeUInt32LE(cursor, i * 4);
        const bytes = Buffer.from(s, 'utf8');
        const uleb = [];
        let n = s.length;
        do {
            let b = n & 0x7f;
            n >>= 7;
            if (n) {
                b |= 0x80;
            }
            uleb.push(b);
        } while (n);
        const item = Buffer.concat([Buffer.from(uleb), bytes, Buffer.alloc(1)]);
        data.push(item);
        cursor += item.length;
    });
    const out = Buffer.concat([header, ids, ...data]);
    out.writeUInt32LE(out.length, 0x20);
    return out;
}
/** Minimal resources.arsc holding only the global string pool. */
function buildArscWithStrings(values) {
    const pool = encodeStringPool(values);
    const header = Buffer.alloc(12);
    header.writeUInt16LE(RES_TABLE_TYPE, 0);
    header.writeUInt16LE(12, 2);
    header.writeUInt32LE(12 + pool.length, 4);
    header.writeUInt32LE(0, 8);
    return Buffer.concat([header, pool]);
}
//# sourceMappingURL=android.js.map