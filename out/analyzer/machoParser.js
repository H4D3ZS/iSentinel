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
exports.parseMachoBinary = parseMachoBinary;
exports.extractEntitlementsXml = extractEntitlementsXml;
const fs = __importStar(require("fs"));
function parseMachoBinary(binaryPath) {
    const result = {
        isMacho: false,
        arch: 'Unknown',
        isPie: false,
        hasStackCanary: false,
        hasArc: false,
        isEncrypted: false,
        cryptid: 0,
        isStripped: false,
        symbolCount: 0,
        hasRestrictedSegment: false,
        hasRpath: false,
        rpaths: [],
        loadedDylibs: []
    };
    try {
        if (!fs.existsSync(binaryPath)) {
            return result;
        }
        const buf = fs.readFileSync(binaryPath);
        if (buf.length < 32) {
            return result;
        }
        let sliceOffset = 0;
        let magic = buf.readUInt32LE(0);
        // Check Fat / Universal binary (Big Endian)
        if (magic === 0xcafebabe || magic === 0xbebafeca) {
            const isBe = magic === 0xcafebabe;
            const nfatArch = isBe ? buf.readUInt32BE(4) : buf.readUInt32LE(4);
            let selectedOffset = 0;
            let selectedArch = 'Universal';
            for (let i = 0; i < nfatArch && (8 + i * 20 + 20) <= buf.length; i++) {
                const entryOffset = 8 + i * 20;
                const cputype = isBe ? buf.readUInt32BE(entryOffset) : buf.readUInt32LE(entryOffset);
                const offset = isBe ? buf.readUInt32BE(entryOffset + 8) : buf.readUInt32LE(entryOffset + 8);
                // CPU_TYPE_ARM64 = 0x0100000C (16777228)
                if (cputype === 0x0100000c || cputype === 16777228) {
                    selectedOffset = offset;
                    selectedArch = 'arm64';
                    break;
                }
                else if (selectedOffset === 0) {
                    selectedOffset = offset;
                    selectedArch = `cpu_${cputype}`;
                }
            }
            if (selectedOffset > 0 && selectedOffset + 32 <= buf.length) {
                sliceOffset = selectedOffset;
                magic = buf.readUInt32LE(sliceOffset);
                result.arch = selectedArch;
            }
        }
        // 64-bit Mach-O Little Endian (Standard iOS arm64 / arm64e)
        if (magic === 0xfeedfacf) {
            result.isMacho = true;
            result.arch = result.arch === 'Unknown' ? 'arm64' : result.arch;
            const ncmds = buf.readUInt32LE(sliceOffset + 16);
            const flags = buf.readUInt32LE(sliceOffset + 24);
            // MH_PIE = 0x200000
            result.isPie = (flags & 0x00200000) !== 0;
            let cmdOffset = sliceOffset + 32;
            for (let i = 0; i < ncmds && cmdOffset + 8 <= buf.length; i++) {
                const cmd = buf.readUInt32LE(cmdOffset);
                const cmdsize = buf.readUInt32LE(cmdOffset + 4);
                if (cmdsize <= 0 || cmdOffset + cmdsize > buf.length) {
                    break;
                }
                // LC_ENCRYPTION_INFO (0x21) or LC_ENCRYPTION_INFO_64 (0x2C)
                if ((cmd === 0x21 || cmd === 0x2c) && cmdOffset + 20 <= buf.length) {
                    const cryptid = buf.readUInt32LE(cmdOffset + 16);
                    result.cryptid = cryptid;
                    result.isEncrypted = cryptid !== 0;
                }
                // LC_SYMTAB (0x02)
                if (cmd === 0x02 && cmdOffset + 16 <= buf.length) {
                    const nsyms = buf.readUInt32LE(cmdOffset + 12);
                    result.symbolCount = nsyms;
                    result.isStripped = nsyms === 0;
                }
                // LC_SEGMENT_64 (0x19)
                if (cmd === 0x19 && cmdOffset + 24 <= buf.length) {
                    const segname = buf.toString('ascii', cmdOffset + 8, cmdOffset + 24).replace(/\0/g, '').trim();
                    if (segname === '__RESTRICT') {
                        result.hasRestrictedSegment = true;
                    }
                    // Inspect section headers within segment
                    const nsects = buf.readUInt32LE(cmdOffset + 64);
                    let sectOffset = cmdOffset + 72;
                    for (let s = 0; s < nsects && sectOffset + 32 <= cmdOffset + cmdsize; s++) {
                        const sectname = buf.toString('ascii', sectOffset, sectOffset + 16).replace(/\0/g, '').trim();
                        if (sectname === '__restrict') {
                            result.hasRestrictedSegment = true;
                        }
                        sectOffset += 80; // sizeof(struct section_64) = 80
                    }
                }
                // LC_LOAD_DYLIB (0x0C) or LC_LOAD_WEAK_DYLIB (0x18 | 0x80000018)
                if ((cmd === 0x0c || cmd === 0x18 || cmd === 0x80000018) && cmdOffset + 24 <= buf.length) {
                    const strOffset = buf.readUInt32LE(cmdOffset + 8);
                    if (strOffset < cmdsize) {
                        const dylibPath = buf.toString('ascii', cmdOffset + strOffset, cmdOffset + cmdsize).replace(/\0/g, '').trim();
                        if (dylibPath) {
                            result.loadedDylibs.push(dylibPath);
                        }
                    }
                }
                // LC_RPATH (0x1C | 0x8000001C)
                if ((cmd === 0x1c || cmd === 0x8000001c) && cmdOffset + 12 <= buf.length) {
                    result.hasRpath = true;
                    const strOffset = buf.readUInt32LE(cmdOffset + 8);
                    if (strOffset < cmdsize) {
                        const rpath = buf.toString('ascii', cmdOffset + strOffset, cmdOffset + cmdsize).replace(/\0/g, '').trim();
                        if (rpath) {
                            result.rpaths.push(rpath);
                        }
                    }
                }
                cmdOffset += cmdsize;
            }
        }
        else if (magic === 0xfeedface) {
            // 32-bit Mach-O
            result.isMacho = true;
            result.arch = 'armv7';
            const ncmds = buf.readUInt32LE(sliceOffset + 16);
            const flags = buf.readUInt32LE(sliceOffset + 24);
            result.isPie = (flags & 0x00200000) !== 0;
        }
        // Binary symbols inspection for Stack Canary and ARC
        const binStr = buf.toString('latin1');
        result.hasStackCanary = binStr.includes('__stack_chk_fail') || binStr.includes('__stack_chk_guard');
        result.hasArc = binStr.includes('_objc_release') || binStr.includes('objc_autoreleaseReturnValue') || binStr.includes('_objc_retain');
    }
    catch (err) {
        // Graceful fallback
    }
    return result;
}
/**
 * Returns the XML entitlements embedded in the code signature (CSMAGIC_EMBEDDED_ENTITLEMENTS,
 * 0xfade7171), or '' when the binary is unsigned. Searching for the blob magic works for
 * thin and fat binaries alike.
 */
function extractEntitlementsXml(binaryPath) {
    try {
        const buf = fs.readFileSync(binaryPath);
        const magic = Buffer.from([0xfa, 0xde, 0x71, 0x71]);
        let idx = buf.indexOf(magic);
        while (idx !== -1 && idx + 8 <= buf.length) {
            const length = buf.readUInt32BE(idx + 4);
            if (length > 8 && idx + length <= buf.length) {
                const xml = buf.toString('utf-8', idx + 8, idx + length);
                if (xml.trimStart().startsWith('<?xml') && xml.includes('</plist>')) {
                    return xml;
                }
            }
            idx = buf.indexOf(magic, idx + 4);
        }
    }
    catch { }
    return '';
}
//# sourceMappingURL=machoParser.js.map