/**
 * Shared contract of the learning engine (revised paper: Gamification Module, Secure Coding
 * Challenge and Learning Progress Monitoring Module, Learning Feedback). Pure data: no vscode
 * import, so the engine is testable with node:test. The extension persists LearnerState in
 * context.globalState through a LearnerStore.
 */
import { SecurityTopic } from '../analyzer/models';

export const LEARNER_STATE_VERSION = 1;

/** A file the student edits during a fix challenge, path relative to the challenge folder. */
export interface ChallengeFile {
  path: string;
  content: string;
}

export interface FixAssessment {
  /** Rule IDs (e.g. "WV-002") that must no longer be reported by the real scanner. */
  mustNotFire: string[];
  /** Secure patterns that must be present in the named file (regex source, case-insensitive). */
  mustContain?: { file: string; pattern: string; message: string }[];
  /** Patterns that must be absent from the named file (regex source, case-insensitive). */
  mustNotContain?: { file: string; pattern: string; message: string }[];
}

export interface QuizQuestion {
  prompt: string;
  /** Optional code shown with the question. */
  code?: string;
  options: string[];
  answer: number;
  explanation: string;
}

export interface Challenge {
  id: string;
  topic: SecurityTopic;
  kind: 'fix' | 'quiz';
  /** 1 = introductory, 2 = intermediate, 3 = advanced. */
  difficulty: 1 | 2 | 3;
  title: string;
  /** Learning objective stated to the student. */
  objective: string;
  /** Short scenario text shown before the task. */
  brief: string;
  points: number;
  hints: string[];
  /** Fix challenges: starting (vulnerable) files and the file to open first. */
  files?: ChallengeFile[];
  entryFile?: string;
  assessment?: FixAssessment;
  /** Reference corrected files: used by the tests and shown to the student after passing. */
  solution?: ChallengeFile[];
  /** Quiz challenges. */
  questions?: QuizQuestion[];
  /** Explanation shown once the challenge is passed. */
  debrief: string;
  /** OWASP MASVS / MASTG reference shown with the challenge. */
  reference: string;
}

export interface AssessmentResult {
  passed: boolean;
  /** One line per criterion, in order; ok=false lines explain what still needs work. */
  checks: { ok: boolean; message: string }[];
  /** Core findings still reported in the challenge folder (rule ID + title + line). */
  remaining: { ruleId: string; title: string; file?: string; line?: number }[];
}

export type LearnerEventType =
  | 'challenge_passed'
  | 'challenge_first_try'
  | 'project_scanned'
  | 'finding_explained'
  | 'finding_resolved'
  | 'ai_proposal_reviewed'
  | 'pretest_completed'
  | 'posttest_completed'
  | 'questionnaire_completed';

/** A unique, idempotent award. `key` is unique per learner (e.g. "challenge_passed:WV-FIX-1"). */
export interface LearnerEvent {
  key: string;
  type: LearnerEventType;
  points: number;
  at: string;
  detail?: string;
}

export interface ChallengeAttempt {
  challengeId: string;
  at: string;
  passed: boolean;
  /** Failed criteria messages, kept for the Performance Feedback submodule. */
  failed: string[];
}

export interface ScanRecord {
  at: string;
  app: string;
  inputKind: string;
  coreFindings: number;
  byTopic: Record<SecurityTopic, number>;
}

export interface InstrumentResult {
  version: string;
  at: string;
  score: number;
  total: number;
  answers: number[];
  byTopic: Record<SecurityTopic, { correct: number; total: number }>;
}

export interface QuestionnaireResult {
  version: string;
  at: string;
  /** Likert 1-5 keyed by item id. */
  ratings: Record<string, number>;
  comment: string;
}

export interface LearnerState {
  version: number;
  /** Pseudonymous participant code entered by the student (no real names required). */
  learnerId: string;
  createdAt: string;
  events: LearnerEvent[];
  attempts: ChallengeAttempt[];
  /** Achievement id -> ISO time earned. */
  achievements: Record<string, string>;
  scans: ScanRecord[];
  pretest?: InstrumentResult;
  posttest?: InstrumentResult;
  questionnaire?: QuestionnaireResult;
}

export interface LevelInfo {
  level: number;
  name: string;
  minPoints: number;
  /** Points needed for the next level, undefined at the top level. */
  nextAt?: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
}

export interface TopicProgress {
  topic: SecurityTopic;
  label: string;
  completed: number;
  total: number;
  points: number;
  failedAttempts: number;
}

/** Read model rendered by the dashboard and the learning report. */
export interface LearnerSummary {
  learnerId: string;
  points: number;
  level: LevelInfo;
  achievements: (Achievement & { earnedAt?: string })[];
  topics: TopicProgress[];
  completedChallenges: number;
  totalChallenges: number;
  attempts: number;
  failedAttempts: number;
  /** Topics with the most failed attempts or lowest completion: "areas requiring further practice". */
  practiceAreas: SecurityTopic[];
  recentEvents: LearnerEvent[];
  scans: ScanRecord[];
  pretest?: InstrumentResult;
  posttest?: InstrumentResult;
  questionnaire?: QuestionnaireResult;
}

/** Outcome of recording something: what changed, for the Challenge Completion Feedback submodule. */
export interface AwardOutcome {
  state: LearnerState;
  pointsEarned: number;
  newAchievements: Achievement[];
  levelUp?: LevelInfo;
}

/** Student-friendly explanation of a finding (Vulnerability Explanation + Remediation Guidance). */
export interface FindingExplanation {
  topic: SecurityTopic;
  topicLabel: string;
  whatItMeans: string;
  whyItMatters: string;
  howToFix: string[];
  insecureExample?: string;
  secureExample?: string;
  references: string[];
}
