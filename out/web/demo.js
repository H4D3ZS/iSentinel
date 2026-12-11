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
exports.isDemoProfile = exports.DEMO_PROFILES = void 0;
exports.buildDemoState = buildDemoState;
/**
 * Demo accounts for presentations: three learners at different stages, rebuilt from real
 * assessments (quiz keys, reference solutions run through the scanner, a real sample scan) every
 * time someone enters one, so a demo always starts from the same story. They have no usable
 * password; they are entered only through the "demo accounts" buttons.
 */
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const scanner_1 = require("../analyzer/scanner");
const learning_1 = require("../learning");
exports.DEMO_PROFILES = [
    { username: 'demo-new', label: 'New student', blurb: 'First visit: nothing done yet.' },
    { username: 'demo-mid', label: 'Mid-course student', blurb: 'Pre-test done, 5 challenges passed, some failed attempts.' },
    { username: 'demo-pro', label: 'Advanced student', blurb: 'Nearly every challenge sealed, post-test and questionnaire done.' }
];
const isDemoProfile = (u) => exports.DEMO_PROFILES.some(p => p.username === u);
exports.isDemoProfile = isDemoProfile;
const PLANS = {
    'demo-new': [],
    'demo-mid': [
        { day: 6, test: 'pre', correct: 6 },
        { day: 5.9, pass: 'AUTH-QUIZ-1' },
        { day: 5.8, fail: 'NET-QUIZ-1' },
        { day: 5.7, pass: 'NET-QUIZ-1' },
        { day: 4.5, pass: 'AUTH-FIX-1' },
        { day: 3.4, fail: 'NET-FIX-1' },
        { day: 3.3, fail: 'NET-FIX-1' },
        { day: 2.2, scan: true },
        { day: 1.6, pass: 'DATA-QUIZ-1' },
        { day: 0.8, fail: 'ACCESS-QUIZ-1' },
        { day: 0.7, pass: 'WV-QUIZ-1' }
    ],
    'demo-pro': [
        { day: 13, test: 'pre', correct: 5 },
        { day: 12.9, pass: 'AUTH-QUIZ-1' },
        { day: 12.5, pass: 'AUTH-FIX-1' },
        { day: 11.8, fail: 'AUTH-FIX-2' },
        { day: 11.7, pass: 'AUTH-FIX-2' },
        { day: 10.9, pass: 'NET-QUIZ-1' },
        { day: 10.4, pass: 'NET-FIX-1' },
        { day: 9.6, fail: 'NET-FIX-2' },
        { day: 9.5, fail: 'NET-FIX-2' },
        { day: 9.4, pass: 'NET-FIX-2' },
        { day: 8.7, scan: true },
        { day: 7.9, pass: 'DATA-QUIZ-1' },
        { day: 7.5, pass: 'DATA-FIX-1' },
        { day: 6.9, pass: 'DATA-FIX-2' },
        { day: 5.8, fail: 'ACCESS-QUIZ-1' },
        { day: 5.7, pass: 'ACCESS-QUIZ-1' },
        { day: 5.2, pass: 'ACCESS-FIX-1' },
        { day: 4.4, pass: 'ACCESS-FIX-2' },
        { day: 3.6, pass: 'WV-QUIZ-1' },
        { day: 2.9, pass: 'WV-FIX-1' },
        { day: 2.1, fail: 'WV-FIX-2' },
        { day: 1.2, scan: true },
        { day: 1.0, test: 'post', correct: 13 },
        { day: 0.9, questionnaire: true }
    ]
};
async function attempt(id, pass) {
    const ch = (0, learning_1.getChallenge)(id);
    if (!ch) {
        throw new Error(`Demo plan names an unknown challenge ${id}.`);
    }
    if (ch.kind === 'quiz') {
        // A failing attempt answers every question wrong (one wrong of four would still pass at 75%).
        return (0, learning_1.assessQuiz)(ch, ch.questions.map(q => pass ? q.answer : (q.answer + 1) % q.options.length));
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-demo-'));
    try {
        (0, learning_1.materializeChallenge)(ch, dir);
        if (pass) {
            (0, learning_1.materializeChallenge)({ ...ch, files: ch.solution }, dir);
        }
        return await (0, learning_1.assessFixChallenge)(ch, dir);
    }
    finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}
/** Learner state for a demo profile, as if the steps happened over the past days. */
async function buildDemoState(profile, now, sampleApk) {
    const plan = PLANS[profile];
    const at = (day) => new Date(now.getTime() - day * 864e5);
    let state = (0, learning_1.newLearnerState)(profile, at(plan[0]?.day ?? 0));
    for (const step of plan) {
        const when = at(step.day);
        if ('pass' in step || 'fail' in step) {
            const id = 'pass' in step ? step.pass : step.fail;
            state = (0, learning_1.recordChallengeAttempt)(state, (0, learning_1.getChallenge)(id), await attempt(id, 'pass' in step), when).state;
        }
        else if ('test' in step) {
            const answers = learning_1.KNOWLEDGE_TEST.questions.map((q, i) => i < step.correct ? q.answer : (q.answer + 1) % q.options.length);
            state = (0, learning_1.recordKnowledgeTest)(state, step.test, (0, learning_1.scoreKnowledgeTest)(answers, when)).state;
        }
        else if ('scan' in step) {
            if (!sampleApk) {
                continue;
            }
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-demo-'));
            try {
                const file = path.join(dir, 'VulnApp.apk');
                fs.writeFileSync(file, sampleApk);
                state = (0, learning_1.recordScan)(state, await (0, scanner_1.scanIPA)(file, undefined, { targetMode: 'Release' }), when).state;
            }
            finally {
                fs.rmSync(dir, { recursive: true, force: true });
            }
        }
        else {
            const ratings = Object.fromEntries(learning_1.QUESTIONNAIRE.items.map((it, i) => [it.id, i % 3 === 0 ? 4 : 5]));
            state = (0, learning_1.recordQuestionnaire)(state, ratings, 'The 3D world made practising feel like a game.', when).state;
        }
    }
    return state;
}
//# sourceMappingURL=demo.js.map