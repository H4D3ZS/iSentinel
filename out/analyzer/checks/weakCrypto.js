"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkWeakCrypto = checkWeakCrypto;
const textScan_1 = require("../textScan");
function checkWeakCrypto(binaryStrings, allFilePaths) {
    const findings = [];
    const text = binaryStrings.join('\n');
    let counter = 1;
    const nextId = () => `CRYPTO-${String(counter++).padStart(3, '0')}`;
    // 1. Broken / Deprecated Hash Functions (MD2, MD4, MD5, SHA1)
    const weakHashes = [
        { pattern: /CC_MD2|MD2_Init/, name: 'MD2', cwe: 'CWE-328' },
        { pattern: /CC_MD4|MD4_Init/, name: 'MD4', cwe: 'CWE-328' },
        { pattern: /CC_MD5|MD5_Init/, name: 'MD5', cwe: 'CWE-328' },
        { pattern: /CC_SHA1|SHA1_Init/, name: 'SHA1', cwe: 'CWE-328' }
    ];
    const detectedHashes = [];
    for (const h of weakHashes) {
        if (h.pattern.test(text)) {
            detectedHashes.push(h.name);
        }
    }
    if (detectedHashes.length > 0) {
        findings.push({
            id: nextId(),
            category: 'WEAK_CRYPTO',
            title: 'Broken / Cryptographically Weak Hash Algorithm Detected',
            severity: 'HIGH',
            description: `The application references known weak hash algorithms (${detectedHashes.join(', ')}). MD5 and SHA-1 suffer from collision and preimage attacks and must not be used for cryptographic integrity, signatures, or password verification.`,
            evidence: `Weak hash references detected in binary symbols:\n• ${detectedHashes.join('\n• ')}`,
            location: 'Application Mach-O Binary Symbols',
            recommendation: 'Migrate to modern secure hash algorithms: SHA-256 (CC_SHA256), SHA-384, SHA-512, or SHA-3.',
            cwe: 'CWE-328: Use of Weak Hash',
            owasp: 'M10: Insufficient Cryptography'
        });
    }
    // 2. Deprecated / Weak Symmetric Ciphers (DES, 3DES, RC2, RC4, Blowfish)
    const weakCiphers = [
        { pattern: /kCCAlgorithmDES\b/, name: 'DES (Data Encryption Standard)' },
        { pattern: /kCCAlgorithm3DES\b/, name: '3DES (Triple DES)' },
        { pattern: /kCCAlgorithmRC2\b/, name: 'RC2' },
        { pattern: /kCCAlgorithmRC4\b/, name: 'RC4 (Rivest Cipher 4)' },
        { pattern: /kCCAlgorithmBlowfish\b/, name: 'Blowfish' }
    ];
    const detectedCiphers = [];
    for (const c of weakCiphers) {
        if (c.pattern.test(text)) {
            detectedCiphers.push(c.name);
        }
    }
    if (detectedCiphers.length > 0) {
        findings.push({
            id: nextId(),
            category: 'WEAK_CRYPTO',
            title: 'Insecure / Deprecated Symmetric Cipher Detected',
            severity: 'HIGH',
            description: `The binary contains references to deprecated symmetric encryption algorithms (${detectedCiphers.join(', ')}). These ciphers have short key lengths or known structural cryptographic weaknesses (e.g. Sweet32, RC4 biases).`,
            evidence: `Detected cipher references in binary:\n• ${detectedCiphers.join('\n• ')}`,
            location: 'Application Mach-O Binary Symbols',
            recommendation: 'Use AES-GCM (kCCAlgorithmAES with 256-bit keys and authenticated encryption) or modern Apple CryptoKit APIs.',
            cwe: 'CWE-327: Use of a Broken or Risky Cryptographic Algorithm',
            owasp: 'M10: Insufficient Cryptography'
        });
    }
    // 3. Electronic Codebook (ECB) Mode
    if (/kCCOptionECBMode\b/.test(text)) {
        findings.push({
            id: nextId(),
            category: 'WEAK_CRYPTO',
            title: 'Electronic Codebook (ECB) Cipher Mode Detected',
            severity: 'HIGH',
            description: 'The binary references kCCOptionECBMode. ECB mode encrypts identical plaintext blocks into identical ciphertext blocks, leaking structural patterns of sensitive data.',
            evidence: 'Symbol kCCOptionECBMode detected in binary encryption configuration.',
            location: 'Application Mach-O Binary Symbols',
            recommendation: 'Never use ECB mode for symmetric encryption. Use authenticated encryption modes such as GCM (Galois/Counter Mode) or CBC with HMAC integrity protection.',
            cwe: 'CWE-327: Use of a Broken or Risky Cryptographic Algorithm',
            owasp: 'M10: Insufficient Cryptography'
        });
    }
    // 4. Insecure / Predictable PRNG (rand, srand, random, srandom)
    const weakPrng = [
        { sym: '_rand', name: 'rand()' },
        { sym: '_srand', name: 'srand()' },
        { sym: '_random', name: 'random()' },
        { sym: '_srandom', name: 'srandom()' }
    ];
    const detectedPrng = weakPrng.filter(p => (0, textScan_1.hasSymbol)(text, p.sym)).map(p => p.name);
    if (detectedPrng.length > 0) {
        findings.push({
            id: nextId(),
            category: 'WEAK_CRYPTO',
            title: 'Insecure / Predictable Pseudo-Random Number Generator',
            severity: 'MEDIUM',
            description: `The application imports legacy C random number functions (${detectedPrng.join(', ')}). These generators produce statistically predictable sequences and must never be used for security-critical operations like session tokens, IV generation, salts, or encryption keys.`,
            evidence: `Predictable random symbols found:\n• ${detectedPrng.join('\n• ')}`,
            location: 'Application Mach-O Binary Import Symbols',
            recommendation: 'Use cryptographically secure random number generators: SecRandomCopyBytes() or arc4random_buf() on iOS.',
            cwe: 'CWE-338: Use of Cryptographically Weak Pseudo-Random Number Generator',
            owasp: 'M10: Insufficient Cryptography'
        });
    }
    return findings;
}
//# sourceMappingURL=weakCrypto.js.map