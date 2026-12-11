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
exports.HubStore = void 0;
/**
 * Data Storage Module: accounts, learner progress and challenge workspaces as plain JSON files
 * under the extension's global storage folder. No vscode import, so it is testable with node:test.
 *
 *   <root>/accounts.json              AccountRecord[]
 *   <root>/learners/<username>.json   LearnerState (username lower-cased)
 *   <root>/challenges/<username>/<id>/ files the student edits
 */
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const learning_1 = require("../learning");
// Same character set as accounts.ts; all-dot names are refused because they are not safe folder names.
const SAFE_NAME = /^[A-Za-z0-9_.-]{1,64}$/;
function safeName(name) {
    if (!SAFE_NAME.test(name) || /^\.+$/.test(name)) {
        throw new Error(`Unsafe storage name: ${name}`);
    }
    return name.toLowerCase();
}
class HubStore {
    constructor(root) {
        this.root = root;
    }
    loadAccounts() {
        return this.read(path.join(this.root, 'accounts.json'), v => Array.isArray(v), () => []);
    }
    saveAccounts(records) {
        this.write(path.join(this.root, 'accounts.json'), records);
    }
    loadLearner(username) {
        return this.read(this.learnerFile(username), v => !!v && typeof v === 'object' && Array.isArray(v.events) && Array.isArray(v.attempts) && Array.isArray(v.scans), () => (0, learning_1.newLearnerState)(username));
    }
    saveLearner(username, state) {
        this.write(this.learnerFile(username), state);
    }
    challengeDir(username, challengeId) {
        return path.join(this.root, 'challenges', safeName(username), safeName(challengeId));
    }
    learnerFile(username) {
        return path.join(this.root, 'learners', `${safeName(username)}.json`);
    }
    /** Missing file -> fallback. Unreadable or invalid file -> kept as .corrupt-<ts>, then fallback. */
    read(file, valid, fallback) {
        if (!fs.existsSync(file)) {
            return fallback();
        }
        try {
            const value = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (valid(value)) {
                return value;
            }
        }
        catch {
            // fall through to the backup below
        }
        fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
        return fallback();
    }
    /** Atomic: write a temp file next to the target, then rename over it. */
    write(file, value) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
        try {
            fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
            fs.renameSync(tmp, file);
        }
        catch (e) {
            fs.rmSync(tmp, { force: true });
            throw e;
        }
    }
}
exports.HubStore = HubStore;
//# sourceMappingURL=store.js.map