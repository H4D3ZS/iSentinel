"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACHIEVEMENTS = exports.POINTS_MILESTONE = exports.EVENT_POINTS = exports.LEVELS = exports.GAMIFICATION_VERSION = void 0;
exports.levelFor = levelFor;
exports.newLearnerState = newLearnerState;
exports.points = points;
exports.applyAwards = applyAwards;
exports.recordChallengeAttempt = recordChallengeAttempt;
exports.recordScan = recordScan;
exports.recordEvent = recordEvent;
exports.summarize = summarize;
/**
 * Gamification Module and Learning Progress Monitoring (revised paper). Every function is pure:
 * it returns a new LearnerState and never mutates its input. Awards are events with unique keys,
 * so recording the same thing twice (a retry, or a replay after a restart) never pays twice.
 */
const models_1 = require("../analyzer/models");
const types_1 = require("./types");
const challenges_1 = require("./challenges");
/**
 * Versioned gamification configuration. Change GAMIFICATION_VERSION whenever thresholds or point
 * values change, so study results can be tied to the rules that produced them.
 * The 15 challenges are worth 1010 points (+15 per first-try pass), so Sentinel needs most of them.
 */
exports.GAMIFICATION_VERSION = '2026.11-1';
const LEVEL_TABLE = [
    ['Recruit', 0],
    ['Apprentice', 150],
    ['Defender', 400],
    ['Guardian', 750],
    ['Sentinel', 1100]
];
exports.LEVELS = LEVEL_TABLE.map(([name, minPoints], i) => ({
    level: i + 1, name, minPoints, nextAt: LEVEL_TABLE[i + 1]?.[1]
}));
/** Default points per event type; challenge_passed uses the challenge's own points. */
exports.EVENT_POINTS = {
    challenge_passed: 0,
    challenge_first_try: 15,
    project_scanned: 10,
    finding_explained: 5,
    finding_resolved: 20,
    ai_proposal_reviewed: 10,
    pretest_completed: 20,
    posttest_completed: 20,
    questionnaire_completed: 20
};
exports.POINTS_MILESTONE = 500;
exports.ACHIEVEMENTS = [
    { id: 'first-scan', title: 'First Sweep', description: 'Scan your first project.' },
    { id: 'first-challenge', title: 'First Mission', description: 'Pass your first challenge.' },
    { id: 'first-try', title: 'Clean Shot', description: 'Pass a challenge on the first attempt.' },
    ...models_1.SECURITY_TOPICS.map(t => ({ id: `mastery-${t}`, title: `${models_1.TOPIC_LABELS[t]} Mastered`, description: `Pass every ${models_1.TOPIC_LABELS[t]} challenge.` })),
    { id: 'all-challenges', title: 'Full Clearance', description: 'Pass every challenge.' },
    { id: 'first-fix-verified', title: 'Verified Fix', description: 'Resolve a finding and confirm it with a rescan.' },
    { id: 'ai-reviewer', title: 'Second Opinion', description: 'Review an AI remediation proposal.' },
    { id: 'pretest-done', title: 'Baseline Set', description: 'Complete the pre-test.' },
    { id: 'posttest-done', title: 'Progress Measured', description: 'Complete the post-test.' },
    { id: 'points-500', title: 'Five Hundred', description: `Earn ${exports.POINTS_MILESTONE} points.` }
];
function levelFor(pts) {
    return [...exports.LEVELS].reverse().find(l => pts >= l.minPoints) ?? exports.LEVELS[0];
}
function newLearnerState(learnerId, now = new Date()) {
    return { version: types_1.LEARNER_STATE_VERSION, learnerId, createdAt: now.toISOString(), events: [], attempts: [], achievements: {}, scans: [] };
}
function points(state) {
    return state.events.reduce((sum, e) => sum + e.points, 0);
}
const passedIds = (state) => new Set(state.events.filter(e => e.type === 'challenge_passed').map(e => e.key.slice('challenge_passed:'.length)));
const has = (state, type) => state.events.some(e => e.type === type);
/** Achievement id -> condition on the state. */
const ACHIEVEMENT_RULES = {
    'first-scan': s => s.scans.length > 0,
    'first-challenge': s => has(s, 'challenge_passed'),
    'first-try': s => has(s, 'challenge_first_try'),
    ...Object.fromEntries(models_1.SECURITY_TOPICS.map(t => [`mastery-${t}`, (s) => {
            const done = passedIds(s);
            return challenges_1.CHALLENGES.filter(c => c.topic === t).every(c => done.has(c.id));
        }])),
    'all-challenges': s => { const done = passedIds(s); return challenges_1.CHALLENGES.every(c => done.has(c.id)); },
    'first-fix-verified': s => has(s, 'finding_resolved'),
    'ai-reviewer': s => has(s, 'ai_proposal_reviewed'),
    'pretest-done': s => !!s.pretest,
    'posttest-done': s => !!s.posttest,
    'points-500': s => points(s) >= exports.POINTS_MILESTONE
};
/**
 * Adds events whose keys are new, then evaluates achievements and level changes against `before`.
 * Shared by every record* function (and the instruments module).
 */
function applyAwards(before, next, events, now) {
    const at = now.toISOString();
    const known = new Set(next.events.map(e => e.key));
    const fresh = [];
    for (const e of events) {
        if (known.has(e.key)) {
            continue;
        }
        known.add(e.key);
        fresh.push({ ...e, at });
    }
    let state = { ...next, events: [...next.events, ...fresh] };
    const newAchievements = exports.ACHIEVEMENTS.filter(a => !state.achievements[a.id] && ACHIEVEMENT_RULES[a.id](state));
    if (newAchievements.length > 0) {
        state = { ...state, achievements: { ...state.achievements, ...Object.fromEntries(newAchievements.map(a => [a.id, at])) } };
    }
    const oldLevel = levelFor(points(before));
    const newLevel = levelFor(points(state));
    return {
        state,
        pointsEarned: fresh.reduce((sum, e) => sum + e.points, 0),
        newAchievements,
        levelUp: newLevel.level > oldLevel.level ? newLevel : undefined
    };
}
function recordChallengeAttempt(state, ch, result, now = new Date()) {
    const firstAttempt = !state.attempts.some(a => a.challengeId === ch.id);
    const attempt = { challengeId: ch.id, at: now.toISOString(), passed: result.passed, failed: result.checks.filter(c => !c.ok).map(c => c.message) };
    const next = { ...state, attempts: [...state.attempts, attempt] };
    const events = [];
    if (result.passed) {
        events.push({ key: `challenge_passed:${ch.id}`, type: 'challenge_passed', points: ch.points, detail: ch.title });
        if (firstAttempt) {
            events.push({ key: `challenge_first_try:${ch.id}`, type: 'challenge_first_try', points: exports.EVENT_POINTS.challenge_first_try, detail: ch.title });
        }
    }
    return applyAwards(state, next, events, now);
}
/** Scan points are awarded once per app per (UTC) day, so re-scanning to farm points does not work. */
function recordScan(state, report, now = new Date()) {
    const byTopic = Object.fromEntries(models_1.SECURITY_TOPICS.map(t => [t, 0]));
    let coreFindings = 0;
    for (const f of report.findings) {
        const t = (0, models_1.topicOf)(f);
        // INFO indicators (e.g. no pinning library found) are not counted as vulnerabilities.
        if (!t || f.severity === 'INFO') {
            continue;
        }
        byTopic[t]++;
        coreFindings++;
    }
    const app = report.appMetadata.appName;
    const scan = { at: now.toISOString(), app, inputKind: report.inputKind, coreFindings, byTopic };
    const next = { ...state, scans: [...state.scans, scan] };
    const day = now.toISOString().slice(0, 10);
    return applyAwards(state, next, [{ key: `project_scanned:${app}:${day}`, type: 'project_scanned', points: exports.EVENT_POINTS.project_scanned, detail: app }], now);
}
/**
 * Generic idempotent award, e.g. recordEvent(s, 'finding_resolved', 'MyApp:API-001:ApiClient.kt').
 * The stored key is "<type>:<key>"; points default to EVENT_POINTS[type].
 */
function recordEvent(state, type, key, pts, detail, now = new Date()) {
    return applyAwards(state, state, [{ key: `${type}:${key}`, type, points: pts ?? exports.EVENT_POINTS[type], detail }], now);
}
function summarize(state) {
    const done = passedIds(state);
    const topics = models_1.SECURITY_TOPICS.map(topic => {
        const ids = new Set(challenges_1.CHALLENGES.filter(c => c.topic === topic).map(c => c.id));
        const challengeKey = (e) => e.key.slice(e.key.indexOf(':') + 1);
        return {
            topic,
            label: models_1.TOPIC_LABELS[topic],
            completed: [...ids].filter(id => done.has(id)).length,
            total: ids.size,
            points: state.events.filter(e => (e.type === 'challenge_passed' || e.type === 'challenge_first_try') && ids.has(challengeKey(e))).reduce((s, e) => s + e.points, 0),
            failedAttempts: state.attempts.filter(a => !a.passed && ids.has(a.challengeId)).length
        };
    });
    // Areas requiring further practice: unfinished topics, most failed attempts first, then lowest completion.
    const practiceAreas = topics
        .filter(t => t.completed < t.total)
        .sort((a, b) => b.failedAttempts - a.failedAttempts || a.completed / a.total - b.completed / b.total)
        .slice(0, 3)
        .map(t => t.topic);
    const pts = points(state);
    return {
        learnerId: state.learnerId,
        points: pts,
        level: levelFor(pts),
        achievements: exports.ACHIEVEMENTS.map(a => ({ ...a, earnedAt: state.achievements[a.id] })),
        topics,
        completedChallenges: challenges_1.CHALLENGES.filter(c => done.has(c.id)).length,
        totalChallenges: challenges_1.CHALLENGES.length,
        attempts: state.attempts.length,
        failedAttempts: state.attempts.filter(a => !a.passed).length,
        practiceAreas,
        recentEvents: state.events.slice(-10).reverse(),
        scans: state.scans,
        pretest: state.pretest,
        posttest: state.posttest,
        questionnaire: state.questionnaire
    };
}
//# sourceMappingURL=gamification.js.map