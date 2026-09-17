"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkInsecureApis = checkInsecureApis;
function checkInsecureApis(binaryStrings) {
    const findings = [];
    const text = binaryStrings.join('\n');
    let counter = 1;
    const nextId = () => `API-C-${String(counter++).padStart(3, '0')}`;
    // 1. Banned & Dangerous C Functions (Buffer Overflow risks)
    const bannedFunctions = [
        { name: '_strcpy', func: 'strcpy', desc: 'Does not check destination buffer boundary, vulnerable to classic buffer overflow.', cwe: 'CWE-120' },
        { name: '_strcat', func: 'strcat', desc: 'Does not enforce bounds checking on concatenated strings.', cwe: 'CWE-120' },
        { name: '_sprintf', func: 'sprintf', desc: 'Writes formatted string without verifying output buffer size.', cwe: 'CWE-134' },
        { name: '_vsprintf', func: 'vsprintf', desc: 'Variable argument formatting without bounds enforcement.', cwe: 'CWE-134' },
        { name: '_gets', func: 'gets', desc: 'Standard input without boundary limits; extremely vulnerable.', cwe: 'CWE-242' },
        { name: '_strtok', func: 'strtok', desc: 'Modifies source string in-place and is not thread-safe.', cwe: 'CWE-676' },
        { name: '_scanf', func: 'scanf', desc: 'Unbounded string format specifiers (%s) can overflow target buffers.', cwe: 'CWE-120' },
        { name: '_sscanf', func: 'sscanf', desc: 'Buffer parsing without explicit field width limitations.', cwe: 'CWE-120' },
        { name: '_malloc', func: 'malloc', desc: 'Allocates uninitialized memory; use calloc to zero-initialize buffers.', cwe: 'CWE-789' }
    ];
    const detectedBanned = [];
    for (const item of bannedFunctions) {
        // Check symbol names with leading underscore and standalone call patterns
        if (text.includes(item.name) || binaryStrings.some(s => s === item.func || s === item.name)) {
            detectedBanned.push(`${item.func} (${item.cwe})`);
        }
    }
    if (detectedBanned.length > 0) {
        findings.push({
            id: nextId(),
            category: 'INSECURE_APIS',
            title: 'Banned / Dangerous C Memory Functions Detected',
            severity: 'HIGH',
            description: 'The application imports or references legacy C standard library functions known to be vulnerable to buffer overflows and memory corruption vulnerabilities.',
            evidence: `Functions detected in binary symbols:\n• ${detectedBanned.join('\n• ')}`,
            location: 'Application Mach-O Binary Import Symbols',
            recommendation: 'Replace legacy C functions with safe, bounded alternatives: use strlcpy/strncpy_s instead of strcpy, snprintf instead of sprintf, and fgets instead of gets.',
            cwe: 'CWE-676: Use of Potentially Dangerous Function',
            owasp: 'M7: Client Code Quality'
        });
    }
    // 2. Command Execution & Process Invocation
    const commandFunctions = ['_system', '_popen', '_execl', '_execve', '_execvp'];
    const detectedCommand = [];
    for (const cmd of commandFunctions) {
        if (text.includes(cmd) || binaryStrings.some(s => s === cmd || s === cmd.substring(1))) {
            detectedCommand.push(cmd.substring(1));
        }
    }
    if (detectedCommand.length > 0) {
        findings.push({
            id: nextId(),
            category: 'INSECURE_APIS',
            title: 'Operating System Command Execution API Detected',
            severity: 'HIGH',
            description: 'The binary contains references to command execution or shell invocation APIs (system, popen, exec). Invoking shell commands in iOS applications bypasses sandbox isolation and exposes the app to command injection attacks if arguments include untrusted input.',
            evidence: `Detected command invocation functions:\n• ${detectedCommand.join('\n• ')}`,
            location: 'Application Mach-O Binary Import Symbols',
            recommendation: 'Avoid spawning subshells or executing system binaries. Use native iOS Objective-C / Swift APIs or secure IPC protocols instead of system() or popen().',
            cwe: 'CWE-78: Improper Neutralization of Special Elements used in an OS Command',
            owasp: 'M7: Client Code Quality'
        });
    }
    return findings;
}
//# sourceMappingURL=insecureApis.js.map