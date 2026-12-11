/**
 * Gamification Module and Learning Progress Monitoring (revised paper). Every function is pure:
 * it returns a new LearnerState and never mutates its input. Awards are events with unique keys,
 * so recording the same thing twice (a retry, or a replay after a restart) never pays twice.
 */
import { Report, SECURITY_TOPICS, SecurityTopic, TOPIC_LABELS, topicOf } from '../analyzer/models';
import {
  Achievement, AssessmentResult, AwardOutcome, Challenge, LearnerEvent, LearnerEventType, LearnerState,
  LearnerSummary, LevelInfo, ScanRecord, TopicProgress, LEARNER_STATE_VERSION
} from './types';
import { CHALLENGES } from './challenges';

/**
 * Versioned gamification configuration. Change GAMIFICATION_VERSION whenever thresholds or point
 * values change, so study results can be tied to the rules that produced them.
 * The 15 challenges are worth 1010 points (+15 per first-try pass), so Sentinel needs most of them.
 */
export const GAMIFICATION_VERSION = '2026.11-1';

const LEVEL_TABLE: [string, number][] = [
  ['Recruit', 0],
  ['Apprentice', 150],
  ['Defender', 400],
  ['Guardian', 750],
  ['Sentinel', 1100]
];

export const LEVELS: LevelInfo[] = LEVEL_TABLE.map(([name, minPoints], i) => ({
  level: i + 1, name, minPoints, nextAt: LEVEL_TABLE[i + 1]?.[1]
}));

/** Default points per event type; challenge_passed uses the challenge's own points. */
export const EVENT_POINTS: Record<LearnerEventType, number> = {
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

export const POINTS_MILESTONE = 500;

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-scan', title: 'First Sweep', description: 'Scan your first project.' },
  { id: 'first-challenge', title: 'First Mission', description: 'Pass your first challenge.' },
  { id: 'first-try', title: 'Clean Shot', description: 'Pass a challenge on the first attempt.' },
  ...SECURITY_TOPICS.map(t => ({ id: `mastery-${t}`, title: `${TOPIC_LABELS[t]} Mastered`, description: `Pass every ${TOPIC_LABELS[t]} challenge.` })),
  { id: 'all-challenges', title: 'Full Clearance', description: 'Pass every challenge.' },
  { id: 'first-fix-verified', title: 'Verified Fix', description: 'Resolve a finding and confirm it with a rescan.' },
  { id: 'ai-reviewer', title: 'Second Opinion', description: 'Review an AI remediation proposal.' },
  { id: 'pretest-done', title: 'Baseline Set', description: 'Complete the pre-test.' },
  { id: 'posttest-done', title: 'Progress Measured', description: 'Complete the post-test.' },
  { id: 'points-500', title: 'Five Hundred', description: `Earn ${POINTS_MILESTONE} points.` }
];

export function levelFor(pts: number): LevelInfo {
  return [...LEVELS].reverse().find(l => pts >= l.minPoints) ?? LEVELS[0];
}

export function newLearnerState(learnerId: string, now: Date = new Date()): LearnerState {
  return { version: LEARNER_STATE_VERSION, learnerId, createdAt: now.toISOString(), events: [], attempts: [], achievements: {}, scans: [] };
}

export function points(state: LearnerState): number {
  return state.events.reduce((sum, e) => sum + e.points, 0);
}

const passedIds = (state: LearnerState) => new Set(state.events.filter(e => e.type === 'challenge_passed').map(e => e.key.slice('challenge_passed:'.length)));
const has = (state: LearnerState, type: LearnerEventType) => state.events.some(e => e.type === type);

/** Achievement id -> condition on the state. */
const ACHIEVEMENT_RULES: Record<string, (s: LearnerState) => boolean> = {
  'first-scan': s => s.scans.length > 0,
  'first-challenge': s => has(s, 'challenge_passed'),
  'first-try': s => has(s, 'challenge_first_try'),
  ...Object.fromEntries(SECURITY_TOPICS.map(t => [`mastery-${t}`, (s: LearnerState) => {
    const done = passedIds(s);
    return CHALLENGES.filter(c => c.topic === t).every(c => done.has(c.id));
  }])),
  'all-challenges': s => { const done = passedIds(s); return CHALLENGES.every(c => done.has(c.id)); },
  'first-fix-verified': s => has(s, 'finding_resolved'),
  'ai-reviewer': s => has(s, 'ai_proposal_reviewed'),
  'pretest-done': s => !!s.pretest,
  'posttest-done': s => !!s.posttest,
  'points-500': s => points(s) >= POINTS_MILESTONE
};

/**
 * Adds events whose keys are new, then evaluates achievements and level changes against `before`.
 * Shared by every record* function (and the instruments module).
 */
export function applyAwards(before: LearnerState, next: LearnerState, events: Omit<LearnerEvent, 'at'>[], now: Date): AwardOutcome {
  const at = now.toISOString();
  const known = new Set(next.events.map(e => e.key));
  const fresh: LearnerEvent[] = [];
  for (const e of events) {
    if (known.has(e.key)) { continue; }
    known.add(e.key);
    fresh.push({ ...e, at });
  }
  let state: LearnerState = { ...next, events: [...next.events, ...fresh] };

  const newAchievements = ACHIEVEMENTS.filter(a => !state.achievements[a.id] && ACHIEVEMENT_RULES[a.id](state));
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

export function recordChallengeAttempt(state: LearnerState, ch: Challenge, result: AssessmentResult, now: Date = new Date()): AwardOutcome {
  const firstAttempt = !state.attempts.some(a => a.challengeId === ch.id);
  const attempt = { challengeId: ch.id, at: now.toISOString(), passed: result.passed, failed: result.checks.filter(c => !c.ok).map(c => c.message) };
  const next: LearnerState = { ...state, attempts: [...state.attempts, attempt] };
  const events: Omit<LearnerEvent, 'at'>[] = [];
  if (result.passed) {
    events.push({ key: `challenge_passed:${ch.id}`, type: 'challenge_passed', points: ch.points, detail: ch.title });
    if (firstAttempt) {
      events.push({ key: `challenge_first_try:${ch.id}`, type: 'challenge_first_try', points: EVENT_POINTS.challenge_first_try, detail: ch.title });
    }
  }
  return applyAwards(state, next, events, now);
}

/** Scan points are awarded once per app per (UTC) day, so re-scanning to farm points does not work. */
export function recordScan(state: LearnerState, report: Report, now: Date = new Date()): AwardOutcome {
  const byTopic = Object.fromEntries(SECURITY_TOPICS.map(t => [t, 0])) as Record<SecurityTopic, number>;
  let coreFindings = 0;
  for (const f of report.findings) {
    const t = topicOf(f);
    // INFO indicators (e.g. no pinning library found) are not counted as vulnerabilities.
    if (!t || f.severity === 'INFO') { continue; }
    byTopic[t]++;
    coreFindings++;
  }
  const app = report.appMetadata.appName;
  const scan: ScanRecord = { at: now.toISOString(), app, inputKind: report.inputKind, coreFindings, byTopic };
  const next: LearnerState = { ...state, scans: [...state.scans, scan] };
  const day = now.toISOString().slice(0, 10);
  return applyAwards(state, next, [{ key: `project_scanned:${app}:${day}`, type: 'project_scanned', points: EVENT_POINTS.project_scanned, detail: app }], now);
}

/**
 * Generic idempotent award, e.g. recordEvent(s, 'finding_resolved', 'MyApp:API-001:ApiClient.kt').
 * The stored key is "<type>:<key>"; points default to EVENT_POINTS[type].
 */
export function recordEvent(state: LearnerState, type: LearnerEventType, key: string, pts?: number, detail?: string, now: Date = new Date()): AwardOutcome {
  return applyAwards(state, state, [{ key: `${type}:${key}`, type, points: pts ?? EVENT_POINTS[type], detail }], now);
}

export function summarize(state: LearnerState): LearnerSummary {
  const done = passedIds(state);
  const topics: TopicProgress[] = SECURITY_TOPICS.map(topic => {
    const ids = new Set(CHALLENGES.filter(c => c.topic === topic).map(c => c.id));
    const challengeKey = (e: LearnerEvent) => e.key.slice(e.key.indexOf(':') + 1);
    return {
      topic,
      label: TOPIC_LABELS[topic],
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
    achievements: ACHIEVEMENTS.map(a => ({ ...a, earnedAt: state.achievements[a.id] })),
    topics,
    completedChallenges: CHALLENGES.filter(c => done.has(c.id)).length,
    totalChallenges: CHALLENGES.length,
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
