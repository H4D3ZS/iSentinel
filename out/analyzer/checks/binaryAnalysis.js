"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkBinaryProtections = checkBinaryProtections;
function checkBinaryProtections(analysis, binaryPath, targetMode) {
    const findings = [];
    if (!analysis.isMacho || !binaryPath) {
        return findings;
    }
    let counter = 1;
    const nextId = () => `BIN-${String(counter++).padStart(3, '0')}`;
    // 1. Position Independent Executable (PIE / ASLR)
    if (!analysis.isPie) {
        findings.push({
            id: nextId(),
            category: 'BINARY_ANALYSIS',
            title: 'Position Independent Executable (PIE / ASLR) Disabled',
            severity: 'HIGH',
            description: 'The binary was compiled without the MH_PIE flag. ASLR (Address Space Layout Randomization) cannot randomize the application code segment, making buffer overflow and return-oriented programming (ROP) exploits significantly easier.',
            evidence: `Mach-O Header Flags: MH_PIE (0x200000) not present in binary architecture ${analysis.arch}`,
            location: 'Application Mach-O Binary Header',
            recommendation: 'In Xcode Build Settings, set "Generate Position-Dependent Code" to NO (or add -fPIE to compiler flags and -pie to linker flags).',
            cwe: 'CWE-119: Improper Restriction of Operations within the Bounds of a Memory Buffer',
            owasp: 'M7: Insufficient Binary Protections'
        });
    }
    // 2. Stack Smashing Protection (Stack Canary)
    if (!analysis.hasStackCanary) {
        findings.push({
            id: nextId(),
            category: 'BINARY_ANALYSIS',
            title: 'Stack Smashing Protection (Canary) Not Detected',
            severity: 'HIGH',
            description: 'The application binary does not contain references to stack canary verification symbols (__stack_chk_fail, __stack_chk_guard). Stack canaries detect stack buffer overflows before malicious return addresses can be executed.',
            evidence: 'Stack canary symbols (__stack_chk_fail, __stack_chk_guard) missing from binary symbol table.',
            location: 'Application Mach-O Binary Symbols',
            recommendation: 'Compile the application with the -fstack-protector-all or -fstack-protector-strong compiler flag in Xcode.',
            cwe: 'CWE-121: Stack-based Buffer Overflow',
            owasp: 'M7: Insufficient Binary Protections'
        });
    }
    // 3. Automatic Reference Counting (ARC)
    if (!analysis.hasArc) {
        findings.push({
            id: nextId(),
            category: 'BINARY_ANALYSIS',
            title: 'Automatic Reference Counting (ARC) Disabled',
            severity: 'MEDIUM',
            description: 'The binary does not appear to utilize Automatic Reference Counting (ARC). Manual memory management in Objective-C increases the likelihood of memory corruption vulnerabilities such as use-after-free and double-free.',
            evidence: 'Objective-C ARC symbols (_objc_release, objc_autoreleaseReturnValue) not detected.',
            location: 'Application Mach-O Binary Symbols',
            recommendation: 'Enable Automatic Reference Counting in Xcode Build Settings by setting "Objective-C Automatic Reference Counting" (CLANG_ENABLE_OBJC_ARC) to YES.',
            cwe: 'CWE-416: Use After Free',
            owasp: 'M7: Insufficient Binary Protections'
        });
    }
    // 4. Binary Encryption (FairPlay DRM)
    if (!analysis.isEncrypted) {
        findings.push({
            id: nextId(),
            category: 'BINARY_ANALYSIS',
            title: 'Unencrypted Application Binary (FairPlay DRM Inactive)',
            severity: 'INFO',
            description: 'The Mach-O binary encryption metadata (LC_ENCRYPTION_INFO) reports cryptid: 0. This indicates the application binary is decrypted or not protected by Apple FairPlay DRM, facilitating static disassembly and reverse engineering.',
            evidence: `LC_ENCRYPTION_INFO cryptid: ${analysis.cryptid} (0 = decrypted/unencrypted)`,
            location: 'Application Mach-O Binary Header (LC_ENCRYPTION_INFO)',
            recommendation: 'Applications distributed via the App Store are automatically FairPlay encrypted. Ensure proprietary logic and keys are not hardcoded in the binary.',
            cwe: 'CWE-311: Missing Encryption of Sensitive Data',
            owasp: 'M8: Security Misconfiguration'
        });
    }
    // 5. Stripped Symbols
    if (!analysis.isStripped && targetMode === 'Release') {
        findings.push({
            id: nextId(),
            category: 'BINARY_ANALYSIS',
            title: 'Application Binary Contains Non-Stripped Symbol Table',
            severity: 'LOW',
            description: `The application binary contains ${analysis.symbolCount} symbols in its symbol table (LC_SYMTAB). Non-stripped binaries expose internal class names, methods, and cryptographic routines to reverse engineering tools like IDA Pro and Ghidra.`,
            evidence: `LC_SYMTAB reports nsyms: ${analysis.symbolCount} symbols present in release binary`,
            location: 'Application Mach-O Binary Symbol Table',
            recommendation: 'In Xcode Build Settings, set "Strip Debug Symbols During Copy" (COPY_PHASE_STRIP) to YES and "Deployment Postprocessing" to YES for Release builds.',
            cwe: 'CWE-215: Insertion of Information into Debug Code',
            owasp: 'M7: Insufficient Binary Protections'
        });
    }
    // 6. Restricted Segment
    if (!analysis.hasRestrictedSegment) {
        findings.push({
            id: nextId(),
            category: 'BINARY_ANALYSIS',
            title: 'Missing Restricted dyld Segment (__RESTRICT)',
            severity: 'INFO',
            description: 'The binary does not define a __RESTRICT segment or __restrict section. On older iOS versions and jailbroken devices, this segment prevents dynamic library injection via DYLD_INSERT_LIBRARIES.',
            evidence: 'No __RESTRICT segment or __restrict section found in Mach-O segment load commands.',
            location: 'Application Mach-O Binary Load Commands',
            recommendation: 'Add the linker flag -Wl,-sectcreate,__RESTRICT,__restrict,/dev/null in Xcode Other Linker Flags.',
            cwe: 'CWE-426: Untrusted Search Path',
            owasp: 'M8: Security Misconfiguration'
        });
    }
    // 7. Runpath Search Path (@rpath)
    if (analysis.hasRpath) {
        findings.push({
            id: nextId(),
            category: 'BINARY_ANALYSIS',
            title: 'Runpath Search Path (@rpath) Configured in Binary',
            severity: 'LOW',
            description: 'The binary contains one or more Runpath Search Paths (LC_RPATH). While standard for loading embedded frameworks, insecure or relative rpath entries can be exploited by an attacker on jailbroken or compromised environments to hijack dynamic library loading.',
            evidence: `LC_RPATH entries detected:\n• ${analysis.rpaths.slice(0, 4).join('\n• ')}`,
            location: 'Application Mach-O Binary Load Commands (LC_RPATH)',
            recommendation: 'Ensure @rpath configurations only point to trusted, internal bundle locations (@executable_path/Frameworks). Avoid relative paths that resolve outside the application sandbox.',
            cwe: 'CWE-426: Untrusted Search Path',
            owasp: 'M8: Security Misconfiguration'
        });
    }
    return findings;
}
//# sourceMappingURL=binaryAnalysis.js.map