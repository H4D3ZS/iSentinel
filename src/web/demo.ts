/**
 * Demo accounts for presentations: three learners at different stages, rebuilt from real
 * assessments (quiz keys, reference solutions run through the scanner, a real sample scan) every
 * time someone enters one, so a demo always starts from the same story. They have no usable
 * password; they are entered only through the "demo accounts" buttons.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { scanIPA } from '../analyzer/scanner';
import {
  AssessmentResult, KNOWLEDGE_TEST, LearnerState, QUESTIONNAIRE, assessFixChallenge, assessQuiz, getChallenge,
  materializeChallenge, newLearnerState, recordChallengeAttempt, recordKnowledgeTest, recordQuestionnaire,
  recordScan, scoreKnowledgeTest
} from '../learning';

export type DemoProfile = 'demo-new' | 'demo-mid' | 'demo-pro';

export const DEMO_PROFILES: { username: DemoProfile; label: string; blurb: string }[] = [
  { username: 'demo-new', label: 'New student', blurb: 'First visit: nothing done yet.' },
  { username: 'demo-mid', label: 'Mid-course student', blurb: 'Pre-test done, 5 challenges passed, some failed attempts.' },
  { username: 'demo-pro', label: 'Advanced student', blurb: 'Nearly every challenge sealed, post-test and questionnaire done.' }
];

export const isDemoProfile = (u: unknown): u is DemoProfile => DEMO_PROFILES.some(p => p.username === u);

/** Steps run in order; `day` is days before now (fractions allowed). */
type Step =
  | { day: number; pass: string }
  | { day: number; fail: string }
  | { day: number; test: 'pre' | 'post'; correct: number }
  | { day: number; scan: true }
  | { day: number; questionnaire: true };

const PLANS: Record<DemoProfile, Step[]> = {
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

async function attempt(id: string, pass: boolean): Promise<AssessmentResult> {
  const ch = getChallenge(id);
  if (!ch) { throw new Error(`Demo plan names an unknown challenge ${id}.`); }
  if (ch.kind === 'quiz') {
    // A failing attempt answers every question wrong (one wrong of four would still pass at 75%).
    return assessQuiz(ch, ch.questions!.map(q => pass ? q.answer : (q.answer + 1) % q.options.length));
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-demo-'));
  try {
    materializeChallenge(ch, dir);
    if (pass) { materializeChallenge({ ...ch, files: ch.solution }, dir); }
    return await assessFixChallenge(ch, dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Learner state for a demo profile, as if the steps happened over the past days. */
export async function buildDemoState(profile: DemoProfile, now: Date, sampleApk?: Buffer): Promise<LearnerState> {
  const plan = PLANS[profile];
  const at = (day: number) => new Date(now.getTime() - day * 864e5);
  let state = newLearnerState(profile, at(plan[0]?.day ?? 0));
  for (const step of plan) {
    const when = at(step.day);
    if ('pass' in step || 'fail' in step) {
      const id = 'pass' in step ? step.pass : step.fail;
      state = recordChallengeAttempt(state, getChallenge(id)!, await attempt(id, 'pass' in step), when).state;
    } else if ('test' in step) {
      const answers = KNOWLEDGE_TEST.questions.map((q, i) => i < step.correct ? q.answer : (q.answer + 1) % q.options.length);
      state = recordKnowledgeTest(state, step.test, scoreKnowledgeTest(answers, when)).state;
    } else if ('scan' in step) {
      if (!sampleApk) { continue; }
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-demo-'));
      try {
        const file = path.join(dir, 'VulnApp.apk');
        fs.writeFileSync(file, sampleApk);
        state = recordScan(state, await scanIPA(file, undefined, { targetMode: 'Release' }), when).state;
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    } else {
      const ratings = Object.fromEntries(QUESTIONNAIRE.items.map((it, i) => [it.id, i % 3 === 0 ? 4 : 5]));
      state = recordQuestionnaire(state, ratings, 'The 3D world made practising feel like a game.', when).state;
    }
  }
  return state;
}
