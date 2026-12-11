/**
 * Message protocol between the Learning Hub webview (media/hub/*.js, the Three.js game and the
 * student dashboard) and the extension host (src/hub/hubPanel.ts). The webview never sees answer
 * keys or solutions before a challenge is passed; all assessment and scoring runs in the host.
 */
import { SecurityTopic } from '../analyzer/models';
import {
  AssessmentResult, LearnerSummary, Achievement, LevelInfo, ChallengeFile
} from '../learning/types';

/** A challenge as the webview may see it (no answer indexes, no solution until passed). */
export interface ChallengeView {
  id: string;
  topic: SecurityTopic;
  kind: 'fix' | 'quiz';
  difficulty: 1 | 2 | 3;
  title: string;
  objective: string;
  brief: string;
  points: number;
  hints: string[];
  reference: string;
  entryFile?: string;
  questions?: { prompt: string; code?: string; options: string[] }[];
  completed: boolean;
  attempts: number;
  /** Difficulty 2/3 challenges unlock after any difficulty-1 challenge of the same topic is passed. */
  locked: boolean;
  /** Present only once passed. */
  debrief?: string;
  solution?: ChallengeFile[];
}

export interface InstrumentView {
  version: string;
  questions: { topic: SecurityTopic; prompt: string; options: string[] }[];
}

export interface QuestionnaireView {
  version: string;
  items: { id: string; text: string; construct: string }[];
}

export interface HubState {
  summary: LearnerSummary;
  challenges: ChallengeView[];
  topicLabels: Record<SecurityTopic, string>;
  levels: LevelInfo[];
  knowledgeTest: InstrumentView;
  questionnaire: QuestionnaireView;
  aiConfigured: boolean;
}

export interface AwardView {
  pointsEarned: number;
  newAchievements: Achievement[];
  levelUp?: LevelInfo;
}

/** Website multiplayer: where a player's robot stands in the shared 3D world. */
export interface Pose { x: number; y: number; z: number; yaw: number; anim: 'Idle' | 'Walking' | 'Running' | 'Jump' | 'Wave' | 'ThumbsUp' }
export interface PeerView extends Pose { name: string }
export interface LeaderRow { name: string; points: number; level: number; levelName: string; sealed: number; badges: number; online: boolean; you: boolean }

/** Webview -> extension. */
export type HubRequest =
  | { command: 'ready' }
  | { command: 'login'; username: string; password: string }
  | { command: 'register'; username: string; password: string }
  | { command: 'logout' }
  /** Website only: enter a demo account (no password; its progress is rebuilt on entry). */
  | { command: 'demoLogin'; profile: string }
  | { command: 'openChallenge'; id: string }
  | { command: 'resetChallenge'; id: string }
  /** files: the student's edited files (website); absent in VS Code, where they are saved on disk. */
  | { command: 'submitFix'; id: string; files?: ChallengeFile[] }
  | { command: 'submitQuiz'; id: string; answers: number[] }
  /** upload: website only, the chosen APK/IPA/ZIP as base64. */
  | { command: 'assessProject'; source: 'folder' | 'file' | 'sample'; upload?: { name: string; data: string } }
  | { command: 'openSecurityDashboard' }
  | { command: 'submitTest'; phase: 'pre' | 'post'; answers: number[] }
  | { command: 'submitQuestionnaire'; ratings: Record<string, number>; comment: string }
  | { command: 'exportLearning'; format: 'html' | 'json' | 'csv' }
  | { command: 'openSettings' }
  /** Website only: heartbeat; pose is absent in the Classic view (online but not drawn). */
  | { command: 'presence'; pose?: Pose }
  | { command: 'leaderboard' };

/** Extension -> webview. */
export type HubMessage =
  | { type: 'session'; loggedIn: false; hasAccounts: boolean; error?: string }
  | { type: 'session'; loggedIn: true; username: string }
  | { type: 'state'; state: HubState }
  /** files: website only, the starting files for the in-page editor (reset: replace any draft). */
  | { type: 'challengeOpened'; id: string; file?: string; files?: ChallengeFile[]; reset?: boolean }
  | { type: 'challengeResult'; id: string; result: AssessmentResult; award: AwardView; challenge: ChallengeView }
  /** Awards earned outside a challenge (project scan, verified fix, AI review, instruments). */
  | { type: 'award'; reason: string; award: AwardView }
  | { type: 'busy'; message: string }
  /** Website only: a file for the browser to save, and a scan's standalone security report. */
  | { type: 'download'; filename: string; mime: string; content: string }
  | { type: 'report'; app: string; coreFindings: number; html: string }
  | { type: 'players'; online: number; players: PeerView[] }
  | { type: 'leaderboard'; rows: LeaderRow[] }
  | { type: 'error'; message: string };
