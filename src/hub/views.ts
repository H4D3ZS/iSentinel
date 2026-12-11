/**
 * Pure read models for the Learning Hub webview and the rescan comparison. No vscode import.
 * The webview never receives quiz answer indexes, explanations or solutions before a pass.
 */
import { Report, TOPIC_LABELS, topicOf } from '../analyzer/models';
import {
  CHALLENGES, Challenge, KNOWLEDGE_TEST, LEVELS, LearnerState, QUESTIONNAIRE, ruleIdOf, summarize
} from '../learning';
import { ChallengeView, HubState } from './protocol';

const passedIds = (state: LearnerState) =>
  new Set(state.events.filter(e => e.type === 'challenge_passed').map(e => e.key.slice('challenge_passed:'.length)));

export function isLocked(ch: Challenge, passed: Set<string>): boolean {
  return ch.difficulty > 1 && !CHALLENGES.some(c => c.topic === ch.topic && c.difficulty === 1 && passed.has(c.id));
}

export function toChallengeView(ch: Challenge, state: LearnerState): ChallengeView {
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

export function buildHubState(state: LearnerState, aiConfigured: boolean): HubState {
  return {
    summary: summarize(state),
    challenges: CHALLENGES.map(ch => toChallengeView(ch, state)),
    topicLabels: TOPIC_LABELS,
    levels: LEVELS,
    knowledgeTest: {
      version: KNOWLEDGE_TEST.version,
      questions: KNOWLEDGE_TEST.questions.map(q => ({ topic: q.topic, prompt: q.prompt, options: q.options }))
    },
    questionnaire: { version: QUESTIONNAIRE.version, items: QUESTIONNAIRE.items },
    aiConfigured
  };
}

/** Core findings (same rule as recordScan: a topic and not INFO) keyed "<ruleId>:<file>". */
function coreKeys(report: Report): Set<string> {
  return new Set(report.findings.filter(f => topicOf(f) && f.severity !== 'INFO').map(f => `${ruleIdOf(f)}:${f.file ?? ''}`));
}

/** Compares two scans of the same input: which core findings disappeared, stayed or appeared. */
export function compareScans(previous: Report, next: Report): { resolved: string[]; stillPresent: number; added: number } {
  const before = coreKeys(previous);
  const after = coreKeys(next);
  return {
    resolved: [...before].filter(k => !after.has(k)),
    stillPresent: [...after].filter(k => before.has(k)).length,
    added: [...after].filter(k => !before.has(k)).length
  };
}
