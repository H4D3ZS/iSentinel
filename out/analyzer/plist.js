"use strict";
/**
 * Minimal Apple property-list support with no native dependencies.
 *
 * Info.plist files inside real device builds are usually stored in the binary
 * "bplist00" format, so the regex checks that read XML would silently find
 * nothing. Binary plists are decoded here and re-serialised as XML so every
 * existing check works on both formats.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.isBinaryPlist = isBinaryPlist;
exports.parseBinaryPlist = parseBinaryPlist;
exports.plistToXml = plistToXml;
exports.plistBufferToXml = plistBufferToXml;
exports.buildBinaryPlist = buildBinaryPlist;
function isBinaryPlist(buf) {
    return buf.length >= 40 && buf.toString('ascii', 0, 8) === 'bplist00';
}
function parseBinaryPlist(buf) {
    if (!isBinaryPlist(buf)) {
        throw new Error('Not a binary plist');
    }
    const trailer = buf.length - 32;
    const offsetSize = buf.readUInt8(trailer + 6);
    const refSize = buf.readUInt8(trailer + 7);
    const numObjects = Number(buf.readBigUInt64BE(trailer + 8));
    const topObject = Number(buf.readBigUInt64BE(trailer + 16));
    const offsetTable = Number(buf.readBigUInt64BE(trailer + 24));
    const readUInt = (pos, size) => {
        let v = 0;
        for (let i = 0; i < size; i++) {
            v = v * 256 + buf[pos + i];
        }
        return v;
    };
    const objectOffset = (ref) => readUInt(offsetTable + ref * offsetSize, offsetSize);
    // Guards against malformed or malicious files with reference cycles.
    const visiting = new Set();
    const readObject = (ref) => {
        if (ref >= numObjects || visiting.has(ref)) {
            return null;
        }
        visiting.add(ref);
        try {
            const pos = objectOffset(ref);
            const marker = buf[pos];
            const type = marker >> 4;
            const info = marker & 0x0f;
            // Lengths >= 15 are stored as a following int object.
            const readLength = () => {
                if (info !== 0x0f) {
                    return { length: info, start: pos + 1 };
                }
                const intSize = 1 << (buf[pos + 1] & 0x0f);
                return { length: readUInt(pos + 2, intSize), start: pos + 2 + intSize };
            };
            switch (type) {
                case 0x0:
                    if (marker === 0x08) {
                        return false;
                    }
                    if (marker === 0x09) {
                        return true;
                    }
                    return null;
                case 0x1: {
                    const size = 1 << info;
                    if (size === 8) {
                        return Number(buf.readBigInt64BE(pos + 1));
                    }
                    return readUInt(pos + 1, size);
                }
                case 0x2:
                    return info === 2 ? buf.readFloatBE(pos + 1) : buf.readDoubleBE(pos + 1);
                case 0x3:
                    // Seconds since 2001-01-01 (Core Data epoch).
                    return new Date((978307200 + buf.readDoubleBE(pos + 1)) * 1000);
                case 0x4: {
                    const { length, start } = readLength();
                    return buf.subarray(start, start + length);
                }
                case 0x5: {
                    const { length, start } = readLength();
                    return buf.toString('latin1', start, start + length);
                }
                case 0x6: {
                    const { length, start } = readLength();
                    const bytes = Buffer.from(buf.subarray(start, start + length * 2));
                    bytes.swap16();
                    return bytes.toString('utf16le');
                }
                case 0x8:
                    return readUInt(pos + 1, info + 1);
                case 0xa: {
                    const { length, start } = readLength();
                    const arr = [];
                    for (let i = 0; i < length; i++) {
                        arr.push(readObject(readUInt(start + i * refSize, refSize)));
                    }
                    return arr;
                }
                case 0xd: {
                    const { length, start } = readLength();
                    const dict = {};
                    for (let i = 0; i < length; i++) {
                        const key = readObject(readUInt(start + i * refSize, refSize));
                        const value = readObject(readUInt(start + (length + i) * refSize, refSize));
                        dict[String(key)] = value;
                    }
                    return dict;
                }
                default:
                    return null;
            }
        }
        finally {
            visiting.delete(ref);
        }
    };
    return readObject(topObject);
}
function escapeXml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function valueToXml(value, indent) {
    if (value === null) {
        return `${indent}<string></string>`;
    }
    if (typeof value === 'boolean') {
        return `${indent}<${value}/>`;
    }
    if (typeof value === 'number') {
        return Number.isInteger(value) ? `${indent}<integer>${value}</integer>` : `${indent}<real>${value}</real>`;
    }
    if (typeof value === 'string') {
        return `${indent}<string>${escapeXml(value)}</string>`;
    }
    if (value instanceof Date) {
        return `${indent}<date>${value.toISOString()}</date>`;
    }
    if (Buffer.isBuffer(value)) {
        return `${indent}<data>${value.toString('base64')}</data>`;
    }
    if (Array.isArray(value)) {
        const items = value.map(v => valueToXml(v, indent + '  ')).join('\n');
        return `${indent}<array>\n${items}\n${indent}</array>`;
    }
    const entries = Object.entries(value)
        .map(([k, v]) => `${indent}  <key>${escapeXml(k)}</key>\n${valueToXml(v, indent + '  ')}`)
        .join('\n');
    return `${indent}<dict>\n${entries}\n${indent}</dict>`;
}
function plistToXml(value) {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n${valueToXml(value, '')}\n</plist>\n`;
}
/** Returns the plist as XML text, decoding the binary format when needed. */
function plistBufferToXml(buf) {
    if (isBinaryPlist(buf)) {
        try {
            return plistToXml(parseBinaryPlist(buf));
        }
        catch {
            return '';
        }
    }
    return buf.toString('utf-8');
}
/** Builds a binary plist (used only to generate test fixtures). */
function buildBinaryPlist(root) {
    const objects = [];
    const intBytes = (n) => {
        if (n < 0x100) {
            return Buffer.from([0x10, n]);
        }
        if (n < 0x10000) {
            const b = Buffer.alloc(3);
            b[0] = 0x11;
            b.writeUInt16BE(n, 1);
            return b;
        }
        const b = Buffer.alloc(5);
        b[0] = 0x12;
        b.writeUInt32BE(n, 1);
        return b;
    };
    const header = (type, length) => length < 15 ? Buffer.from([(type << 4) | length]) : Buffer.concat([Buffer.from([(type << 4) | 0x0f]), intBytes(length)]);
    // Single-byte object references keep this simple; fixtures stay well under 256 objects.
    const add = (value) => {
        const index = objects.length;
        objects.push(Buffer.alloc(0));
        let encoded;
        if (typeof value === 'boolean') {
            encoded = Buffer.from([value ? 0x09 : 0x08]);
        }
        else if (typeof value === 'number') {
            encoded = intBytes(value);
        }
        else if (typeof value === 'string') {
            encoded = Buffer.concat([header(0x5, value.length), Buffer.from(value, 'latin1')]);
        }
        else if (Array.isArray(value)) {
            const refs = value.map(add);
            encoded = Buffer.concat([header(0xa, refs.length), Buffer.from(refs)]);
        }
        else if (value && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value)) {
            const entries = Object.entries(value);
            const keyRefs = entries.map(([k]) => add(k));
            const valRefs = entries.map(([, v]) => add(v));
            encoded = Buffer.concat([header(0xd, entries.length), Buffer.from(keyRefs), Buffer.from(valRefs)]);
        }
        else {
            encoded = Buffer.from([0x00]);
        }
        objects[index] = encoded;
        return index;
    };
    add(root);
    if (objects.length > 255) {
        throw new Error('Fixture plist too large for 1-byte refs');
    }
    const magic = Buffer.from('bplist00', 'ascii');
    const offsets = [];
    let cursor = magic.length;
    for (const o of objects) {
        offsets.push(cursor);
        cursor += o.length;
    }
    const offsetTableOffset = cursor;
    const offsetTable = Buffer.alloc(offsets.length * 2);
    offsets.forEach((o, i) => offsetTable.writeUInt16BE(o, i * 2));
    const trailer = Buffer.alloc(32);
    trailer.writeUInt8(2, 6);
    trailer.writeUInt8(1, 7);
    trailer.writeBigUInt64BE(BigInt(objects.length), 8);
    trailer.writeBigUInt64BE(0n, 16);
    trailer.writeBigUInt64BE(BigInt(offsetTableOffset), 24);
    return Buffer.concat([magic, ...objects, offsetTable, trailer]);
}
//# sourceMappingURL=plist.js.map