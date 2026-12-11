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
exports.QUIZ_PASS_RATIO = void 0;
exports.materializeChallenge = materializeChallenge;
exports.assessFixChallenge = assessFixChallenge;
exports.assessQuiz = assessQuiz;
/**
 * Challenge Assessment submodule. Fix challenges are assessed with the real scanner (Release
 * mode, core checks only) plus explicit source checks; quizzes are scored against the key.
 */
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const scanner_1 = require("../analyzer/scanner");
const models_1 = require("../analyzer/models");
const content_1 = require("./content");
/** A quiz passes at >= 75% correct: all of 3 questions, or 3 of 4. */
exports.QUIZ_PASS_RATIO = 0.75;
/** Writes the starter files into workDir, overwriting earlier edits (this is also "reset"). */
function materializeChallenge(ch, workDir) {
    for (const f of ch.files ?? []) {
        const target = safeJoin(workDir, f.path);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, f.content, 'utf-8');
    }
}
/** Resolves a challenge-relative path, refusing paths that escape workDir. */
function safeJoin(workDir, rel) {
    const root = path.resolve(workDir);
    const target = path.resolve(root, rel);
    if (target !== root && !target.startsWith(root + path.sep)) {
        throw new Error(`Challenge file path escapes the challenge folder: ${rel}`);
    }
    return target;
}
async function assessFixChallenge(ch, workDir) {
    const checks = [];
    const fail = (message) => ({ passed: false, checks: [...checks, { ok: false, message }], remaining: [] });
    if (ch.kind !== 'fix' || !ch.assessment) {
        return fail(`${ch.id} is not a fix challenge.`);
    }
    if (!fs.existsSync(workDir) || !fs.statSync(workDir).isDirectory()) {
        return fail(`The challenge folder ${workDir} does not exist. Start or reset the challenge to create it.`);
    }
    // Every starter file and every file a check refers to must still exist: deleting code is not a fix.
    const { mustNotFire, mustContain = [], mustNotContain = [] } = ch.assessment;
    const needed = [...new Set([...(ch.files ?? []).map(f => f.path), ...mustContain.map(c => c.file), ...mustNotContain.map(c => c.file)])];
    const contents = new Map();
    for (const rel of needed) {
        try {
            contents.set(rel, fs.readFileSync(safeJoin(workDir, rel), 'utf-8'));
        }
        catch {
            checks.push({ ok: false, message: `${rel} is missing. Restore it (reset the challenge) and fix the code instead of deleting the file.` });
        }
    }
    let remaining = [];
    try {
        const report = await (0, scanner_1.scanIPA)(workDir, undefined, { targetMode: 'Release', includeSupplementary: false });
        // INFO findings (e.g. "no certificate pinning found") are indicators, not vulnerabilities to fix.
        remaining = report.findings
            .filter(f => (0, models_1.topicOf)(f) && f.severity !== 'INFO')
            .map(f => ({ ruleId: (0, content_1.ruleIdOf)(f), title: f.title, file: f.file, line: f.line }));
    }
    catch (e) {
        return fail(`The scanner could not analyse the challenge folder: ${e instanceof Error ? e.message : String(e)}`);
    }
    for (const rule of mustNotFire) {
        const hits = remaining.filter(r => r.ruleId === rule);
        const what = content_1.RULE_GUIDE[rule]?.stillWrong ?? 'the issue is still present';
        if (hits.length === 0) {
            checks.push({ ok: true, message: `${rule} is no longer reported.` });
        }
        else {
            const at = hits.map(h => h.file ? `${h.file}${h.line ? `:${h.line}` : ''}` : 'the project').join(', ');
            checks.push({ ok: false, message: `${rule} is still reported at ${at} — ${what}.` });
        }
    }
    for (const c of mustContain) {
        const text = contents.get(c.file);
        if (text === undefined) {
            continue;
        }
        const ok = new RegExp(c.pattern, 'i').test(text);
        checks.push({ ok, message: ok ? `${c.file}: done — ${c.message}` : `${c.file}: ${c.message}` });
    }
    for (const c of mustNotContain) {
        const text = contents.get(c.file);
        if (text === undefined) {
            continue;
        }
        const m = new RegExp(c.pattern, 'i').exec(text);
        const line = m ? text.slice(0, m.index).split('\n').length : 0;
        checks.push(m
            ? { ok: false, message: `${c.file}:${line}: ${c.message}` }
            : { ok: true, message: `${c.file}: this insecure pattern is gone.` });
    }
    return { passed: checks.every(c => c.ok), checks, remaining };
}
/** Scores a quiz. Invalid input returns passed=false with an explanation; it never throws. */
function assessQuiz(ch, answers) {
    const questions = ch.questions ?? [];
    const invalid = (message) => ({ passed: false, checks: [{ ok: false, message }], remaining: [] });
    if (ch.kind !== 'quiz' || questions.length === 0) {
        return invalid(`${ch.id} is not a quiz.`);
    }
    if (!Array.isArray(answers) || answers.length !== questions.length) {
        return invalid(`Answer all ${questions.length} questions (received ${Array.isArray(answers) ? answers.length : 0}).`);
    }
    const bad = answers.findIndex((a, i) => !Number.isInteger(a) || a < 0 || a >= questions[i].options.length);
    if (bad !== -1) {
        return invalid(`Question ${bad + 1} has no valid answer selected.`);
    }
    const checks = questions.map((q, i) => answers[i] === q.answer
        ? { ok: true, message: `Question ${i + 1}: correct. ${q.explanation}` }
        : { ok: false, message: `Question ${i + 1}: not quite. ${q.explanation}` });
    const correct = checks.filter(c => c.ok).length;
    return { passed: correct / questions.length >= exports.QUIZ_PASS_RATIO, checks, remaining: [] };
}
//# sourceMappingURL=assess.js.map