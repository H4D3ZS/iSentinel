"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isLocked = isLocked;
exports.toChallengeView = toChallengeView;
exports.buildHubState = buildHubState;
exports.compareScans = compareScans;
/**
 * Pure read models for the Learning Hub webview and the rescan comparison. No vscode import.
 * The webview never receives quiz answer indexes, explanations or solutions before a pass.
 */
const models_1 = require("../analyzer/models");
const learning_1 = require("../learning");
const passedIds = (state) => new Set(state.events.filter(e => e.type === 'challenge_passed').map(e => e.key.slice('challenge_passed:'.length)));
function isLocked(ch, passed) {
    return ch.difficulty > 1 && !learning_1.CHALLENGES.some(c => c.topic === ch.topic && c.difficulty === 1 && passed.has(c.id));
}
function toChallengeView(ch, state) {
    const passed = passedIds(state);
    const completed = passed.has(ch.id);
    return {
        id: ch.id,
        topic: ch.topic,
        kind: ch.kind,
        difficulty: ch.difficulty,
        title: ch.title,
        objective: ch.objective,
        brief: ch.brief,
        points: ch.points,
        hints: ch.hints,
        reference: ch.reference,
        entryFile: ch.entryFile,
        questions: ch.questions?.map(q => ({ prompt: q.prompt, code: q.code, options: q.options })),
        completed,
        attempts: state.attempts.filter(a => a.challengeId === ch.id).length,
        locked: isLocked(ch, passed),
        debrief: completed ? ch.debrief : undefined,
        solution: completed ? ch.solution : undefined
    };
}
function buildHubState(state, aiConfigured) {
    return {
        summary: (0, learning_1.summarize)(state),
        challenges: learning_1.CHALLENGES.map(ch => toChallengeView(ch, state)),
        topicLabels: models_1.TOPIC_LABELS,
        levels: learning_1.LEVELS,
        knowledgeTest: {
            version: learning_1.KNOWLEDGE_TEST.version,
            questions: learning_1.KNOWLEDGE_TEST.questions.map(q => ({ topic: q.topic, prompt: q.prompt, options: q.options }))
        },
        questionnaire: { version: learning_1.QUESTIONNAIRE.version, items: learning_1.QUESTIONNAIRE.items },
        aiConfigured
    };
}
/** Core findings (same rule as recordScan: a topic and not INFO) keyed "<ruleId>:<file>". */
function coreKeys(report) {
    return new Set(report.findings.filter(f => (0, models_1.topicOf)(f) && f.severity !== 'INFO').map(f => `${(0, learning_1.ruleIdOf)(f)}:${f.file ?? ''}`));
}
/** Compares two scans of the same input: which core findings disappeared, stayed or appeared. */
function compareScans(previous, next) {
    const before = coreKeys(previous);
    const after = coreKeys(next);
    return {
        resolved: [...before].filter(k => !after.has(k)),
        stillPresent: [...after].filter(k => before.has(k)).length,
        added: [...after].filter(k => !before.has(k)).length
    };
}
//# sourceMappingURL=views.js.map