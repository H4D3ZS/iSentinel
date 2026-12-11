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
exports.checkPermissionsAndPrivacy = checkPermissionsAndPrivacy;
const fs = __importStar(require("fs"));
const ipaExtractor_1 = require("../ipaExtractor");
function checkPermissionsAndPrivacy(infoPlistPath) {
    const findings = [];
    if (!infoPlistPath || !fs.existsSync(infoPlistPath)) {
        return findings;
    }
    const content = (0, ipaExtractor_1.readPlistAsText)(infoPlistPath);
    let counter = 1;
    const nextId = () => `PRIV-${String(counter++).padStart(3, '0')}`;
    // 1. Privacy Permission Usage Descriptions Audit
    const privacyKeys = [
        { key: 'NSCameraUsageDescription', name: 'Camera' },
        { key: 'NSMicrophoneUsageDescription', name: 'Microphone' },
        { key: 'NSPhotoLibraryUsageDescription', name: 'Photo Library' },
        { key: 'NSPhotoLibraryAddUsageDescription', name: 'Photo Library Additions' },
        { key: 'NSLocationWhenInUseUsageDescription', name: 'Location (When In Use)' },
        { key: 'NSLocationAlwaysUsageDescription', name: 'Location (Always - Legacy)' },
        { key: 'NSLocationAlwaysAndWhenInUseUsageDescription', name: 'Location (Always & When In Use)' },
        { key: 'NSContactsUsageDescription', name: 'Contacts' },
        { key: 'NSCalendarsUsageDescription', name: 'Calendars' },
        { key: 'NSRemindersUsageDescription', name: 'Reminders' },
        { key: 'NSFaceIDUsageDescription', name: 'Face ID / Biometrics' },
        { key: 'NSSpeechRecognitionUsageDescription', name: 'Speech Recognition' },
        { key: 'NSBluetoothAlwaysUsageDescription', name: 'Bluetooth (Always)' },
        { key: 'NSBluetoothPeripheralUsageDescription', name: 'Bluetooth Peripheral' },
        { key: 'NSMotionUsageDescription', name: 'Motion / Accelerometer' },
        { key: 'NSHealthShareUsageDescription', name: 'HealthKit' },
        { key: 'NSUserTrackingUsageDescription', name: 'App Tracking Transparency (IDFA)' }
    ];
    const emptyDescriptions = [];
    const genericDescriptions = [];
    const declaredPermissions = [];
    for (const item of privacyKeys) {
        const keyTag = `<key>${item.key}</key>`;
        const keyIdx = content.indexOf(keyTag);
        if (keyIdx !== -1) {
            // Find following string tag
            const afterKey = content.slice(keyIdx + keyTag.length, keyIdx + keyTag.length + 300);
            const strMatch = afterKey.match(/<string>([\s\S]*?)<\/string>/);
            const desc = strMatch ? strMatch[1].trim() : '';
            declaredPermissions.push(`${item.name} (${item.key})`);
            if (!desc || desc.length === 0) {
                emptyDescriptions.push(`${item.name} (${item.key})`);
            }
            else if (desc.length < 10 || /^(need|required|access|permission|app needs)/i.test(desc)) {
                genericDescriptions.push(`${item.name}: "${desc}"`);
            }
        }
    }
    // Report empty descriptions (Critical/Medium: causes immediate crash on iOS when requested)
    if (emptyDescriptions.length > 0) {
        findings.push({
            id: nextId(),
            category: 'PERMISSIONS_PRIVACY',
            title: 'Empty Privacy Permission Description in Info.plist',
            severity: 'MEDIUM',
            description: 'One or more iOS privacy permission keys are declared with an empty description string. In modern iOS versions, requesting a hardware permission with an empty string causes an immediate SIGABRT crash and leads to App Store review rejection.',
            evidence: `Empty permission descriptions found in Info.plist:\n• ${emptyDescriptions.join('\n• ')}`,
            location: 'Payload/*.app/Info.plist',
            recommendation: 'Provide clear, user-centric explanations in Info.plist explaining specifically why your application requires access to each hardware resource.',
            cwe: 'CWE-276: Incorrect Default Permissions',
            owasp: 'M6: Inadequate Privacy Controls'
        });
    }
    // Report generic descriptions
    if (genericDescriptions.length > 0) {
        findings.push({
            id: nextId(),
            category: 'PERMISSIONS_PRIVACY',
            title: 'Generic or Vague Privacy Permission Descriptions Detected',
            severity: 'LOW',
            description: 'The application declares privacy usage descriptions that appear generic, vague, or placeholder text. Apple requires detailed justification for user data access.',
            evidence: `Vague descriptions detected:\n• ${genericDescriptions.join('\n• ')}`,
            location: 'Payload/*.app/Info.plist',
            recommendation: 'Write informative, contextual descriptions explaining exactly how the requested user data will be utilized.',
            cwe: 'CWE-276: Incorrect Default Permissions',
            owasp: 'M6: Inadequate Privacy Controls'
        });
    }
    // 2. Background Execution Modes Audit
    const bgMatch = content.match(/<key>UIBackgroundModes<\/key>\s*<array>([\s\S]*?)<\/array>/);
    if (bgMatch) {
        const modes = [...bgMatch[1].matchAll(/<string>(.*?)<\/string>/g)].map(m => m[1].trim());
        if (modes.length > 0) {
            findings.push({
                id: nextId(),
                category: 'PERMISSIONS_PRIVACY',
                title: 'Background Execution Modes Enabled (UIBackgroundModes)',
                severity: 'INFO',
                description: `The application requests background execution capabilities (${modes.join(', ')}). Applications executing in the background consume system resources and can monitor user activities or maintain persistent network connections.`,
                evidence: `UIBackgroundModes declared:\n• ${modes.join('\n• ')}`,
                location: 'Payload/*.app/Info.plist',
                recommendation: 'Ensure background modes are strictly necessary for core functionality and comply with Apple App Store Review Guidelines.',
                cwe: 'CWE-272: Least Privilege Violation',
                owasp: 'M6: Inadequate Privacy Controls'
            });
        }
    }
    // 3. Custom URL Schemes Declared
    const urlTypesMatch = content.match(/<key>CFBundleURLTypes<\/key>\s*<array>([\s\S]*?)<\/array>/);
    if (urlTypesMatch) {
        const schemes = [...urlTypesMatch[1].matchAll(/<string>(.*?)<\/string>/g)]
            .map(m => m[1].trim())
            .filter(s => !s.includes('.') && s.length > 2);
        if (schemes.length > 0) {
            findings.push({
                id: nextId(),
                category: 'PERMISSIONS_PRIVACY',
                title: 'Custom URL Schemes Registered (Potential Scheme Hijacking)',
                severity: 'INFO',
                description: `The application registers custom URL schemes (${schemes.join(', ')}). Unlike Universal Links, custom URL schemes can be registered by any third-party application on the device, enabling URL scheme hijacking and unauthorized parameter spoofing.`,
                evidence: `Registered custom schemes:\n• ${schemes.join('\n• ')}`,
                location: 'Payload/*.app/Info.plist (CFBundleURLTypes)',
                recommendation: 'Adopt Apple Universal Links (associated domains with apple-app-site-association) instead of custom URL schemes for secure inter-app communication.',
                cwe: 'CWE-601: URL Redirection to Untrusted Site',
                owasp: 'M6: Inadequate Privacy Controls'
            });
        }
    }
    return findings;
}
//# sourceMappingURL=permissionsPrivacy.js.map