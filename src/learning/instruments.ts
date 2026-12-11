/**
 * Evaluation instruments (revised paper, Methodology): a knowledge test used unchanged as pre-test
 * and post-test, and a 5-point Likert questionnaire on the learning features.
 *
 * Research integrity: each instrument is recorded once. The first pre-test, post-test and
 * questionnaire are kept and a retake throws, so results cannot be overwritten after practice.
 * Points are awarded for completing an instrument, never for its score.
 */
import { SECURITY_TOPICS, SecurityTopic } from '../analyzer/models';
import { AwardOutcome, InstrumentResult, LearnerState, QuizQuestion } from './types';
import { applyAwards, EVENT_POINTS } from './gamification';

type TestQuestion = QuizQuestion & { topic: SecurityTopic };

const q = (topic: SecurityTopic, prompt: string, options: string[], answer: number, explanation: string): TestQuestion =>
  ({ topic, prompt, options, answer, explanation });

export const KNOWLEDGE_TEST: { version: string; questions: TestQuestion[] } = {
  version: 'KT-2026.11-1',
  questions: [
    q('AUTH_SESSION', 'Where should a mobile app decide whether a user\'s password is correct?',
      ['On the device, by comparing it with a value stored in the app', 'On the backend server', 'In the login screen layout', 'In SharedPreferences'], 1,
      'Anything on the device can be read or patched; only the server can make the decision.'),
    q('AUTH_SESSION', 'Where should an Android app keep a session token?',
      ['In plain SharedPreferences', 'In a file on external storage', 'In EncryptedSharedPreferences backed by the Android Keystore', 'In the URL of every request'], 2,
      'Keystore-backed storage encrypts the token with a key that cannot be exported.'),
    q('AUTH_SESSION', 'What makes a BiometricPrompt login resistant to hooking tools?',
      ['Passing a CryptoObject bound to a Keystore key', 'Showing a confirmation dialog afterwards', 'Calling authenticate() twice', 'Using a custom fingerprint icon'], 0,
      'With a CryptoObject the unlock needs a key that only the biometric can release.'),
    q('NETWORK', 'Since Android 9, what happens to plain HTTP requests by default?',
      ['They are allowed', 'They are upgraded to HTTPS automatically', 'They are allowed only on Wi-Fi', 'They are blocked unless the app explicitly permits cleartext traffic'], 3,
      'Cleartext is blocked by default; apps opt back in with usesCleartextTraffic or the network security config.'),
    q('NETWORK', 'What does an X509TrustManager with an empty checkServerTrusted() do?',
      ['It accepts any certificate, so HTTPS traffic can be intercepted', 'It speeds up validation', 'It pins the server certificate', 'It trusts only system CAs'], 0,
      'An empty check never rejects anything, which removes the protection of TLS.'),
    q('NETWORK', 'If developers need to trust user-installed CAs for debugging, where should that be configured?',
      ['In <base-config> of network_security_config.xml', 'In <debug-overrides> of network_security_config.xml', 'In AndroidManifest.xml permissions', 'It cannot be configured'], 1,
      '<debug-overrides> applies only to debuggable builds, so release builds keep trusting system CAs only.'),
    q('SENSITIVE_DATA', 'Can R8/ProGuard keep an API key inside the APK secret?',
      ['Yes, it encrypts all strings', 'Only on Android 12 and newer', 'No, string constants stay readable after decompilation', 'Only if the key is in BuildConfig'], 2,
      'R8 shrinks and renames code but does not hide string values.'),
    q('SENSITIVE_DATA', 'Which of these must never be written to the log?',
      ['The name of the current screen', 'Session tokens and passwords', 'The app version', 'How many times a button was tapped'], 1,
      'Logs are collected by debugging tools and bug reports.'),
    q('SENSITIVE_DATA', 'Where should a payment gateway secret key be kept?',
      ['On the backend server', 'In a Kotlin const val', 'In res/values/strings.xml', 'In a BuildConfig field'], 0,
      'Everything shipped in the app is public; secrets that move money belong on the server.'),
    q('ACCESS_CONTROL', 'What does android:exported="false" on an activity mean?',
      ['The activity is hidden from the launcher but other apps can start it', 'The activity is disabled', 'Only the app itself can start the activity', 'The user must log in to open it'], 2,
      'Non-exported components cannot be started by other apps.'),
    q('ACCESS_CONTROL', 'What is the safe way to let another app open one of your files?',
      ['Create it with MODE_WORLD_READABLE', 'Copy it to shared external storage', 'Export a content provider without permissions', 'Share a FileProvider URI with a temporary read permission'], 3,
      'A URI grant gives one app access to one file, and only temporarily.'),
    q('ACCESS_CONTROL', 'A signed-in user requests GET /invoices/1043. What must the server check?',
      ['That invoice 1043 belongs to this user', 'That the id is a number', 'That the request came from the official app', 'Nothing, the user is signed in'], 0,
      'Without an ownership check any user can read any invoice by changing the id (IDOR).'),
    q('WEBVIEW', 'Why is addJavascriptInterface() dangerous when the WebView may load untrusted pages?',
      ['It slows down rendering', 'JavaScript on the page can call the exposed Kotlin methods', 'It disables cookies', 'It only works on emulators'], 1,
      'Every page loaded in that WebView gets access to the bridge.'),
    q('WEBVIEW', 'Which mixed content mode should an HTTPS-only app use?',
      ['MIXED_CONTENT_ALWAYS_ALLOW', 'MIXED_CONTENT_COMPATIBILITY_MODE', 'MIXED_CONTENT_NEVER_ALLOW', 'Mixed content cannot be configured'], 2,
      'NEVER_ALLOW stops HTTP scripts and images from being injected into HTTPS pages.'),
    q('WEBVIEW', 'Before loading a URL received in an Intent, a WebView screen should...',
      ['Check that url.contains("myapp.com")', 'Enable universal file access', 'Turn on WebView debugging', 'Parse the URL and require https and an allow-listed host'], 3,
      'contains() is easy to bypass; compare the parsed scheme and host exactly.')
  ]
};

/** Scores the knowledge test. Throws with a clear message on a wrong number of answers or an invalid choice. */
export function scoreKnowledgeTest(answers: number[], now: Date = new Date()): InstrumentResult {
  const qs = KNOWLEDGE_TEST.questions;
  if (!Array.isArray(answers) || answers.length !== qs.length) {
    throw new Error(`The knowledge test has ${qs.length} questions; received ${Array.isArray(answers) ? answers.length : 0} answers.`);
  }
  answers.forEach((a, i) => {
    if (!Number.isInteger(a) || a < 0 || a >= qs[i].options.length) {
      throw new Error(`Answer ${i + 1} must be one of the ${qs[i].options.length} options.`);
    }
  });
  const byTopic = Object.fromEntries(SECURITY_TOPICS.map(t => [t, { correct: 0, total: 0 }])) as InstrumentResult['byTopic'];
  let score = 0;
  qs.forEach((question, i) => {
    byTopic[question.topic].total++;
    if (answers[i] === question.answer) { byTopic[question.topic].correct++; score++; }
  });
  return { version: KNOWLEDGE_TEST.version, at: now.toISOString(), score, total: qs.length, answers: [...answers], byTopic };
}

/** Records the pre-test or post-test once. The post-test requires a pre-test; retakes throw. */
export function recordKnowledgeTest(state: LearnerState, phase: 'pre' | 'post', result: InstrumentResult): AwardOutcome {
  if (phase === 'pre' && state.pretest) { throw new Error('The pre-test was already completed; it can only be taken once.'); }
  if (phase === 'post' && !state.pretest) { throw new Error('Complete the pre-test before taking the post-test.'); }
  if (phase === 'post' && state.posttest) { throw new Error('The post-test was already completed; it can only be taken once.'); }
  const next: LearnerState = phase === 'pre' ? { ...state, pretest: result } : { ...state, posttest: result };
  const type = phase === 'pre' ? 'pretest_completed' : 'posttest_completed';
  return applyAwards(state, next, [{ key: type, type, points: EVENT_POINTS[type], detail: `${result.score}/${result.total}` }], new Date(result.at));
}

export type QuestionnaireConstruct = 'clarity' | 'usefulness' | 'ease' | 'engagement' | 'usability';

export const QUESTIONNAIRE: { version: string; items: { id: string; text: string; construct: QuestionnaireConstruct }[] } = {
  version: 'EQ-2026.11-1',
  items: [
    { id: 'clarity-1', construct: 'clarity', text: 'The vulnerability explanations were easy to understand.' },
    { id: 'clarity-2', construct: 'clarity', text: 'The explanations made clear why each vulnerability matters.' },
    { id: 'usefulness-1', construct: 'usefulness', text: 'The remediation guidance helped me fix the vulnerabilities.' },
    { id: 'usefulness-2', construct: 'usefulness', text: 'The secure code examples were useful for my own projects.' },
    { id: 'ease-1', construct: 'ease', text: 'The secure coding challenges were easy to start and complete.' },
    { id: 'ease-2', construct: 'ease', text: 'The feedback after each attempt told me clearly what to change.' },
    { id: 'engagement-1', construct: 'engagement', text: 'Points, levels and achievements motivated me to keep practising.' },
    { id: 'engagement-2', construct: 'engagement', text: 'Seeing my progress per topic encouraged me to finish more challenges.' },
    { id: 'usability-1', construct: 'usability', text: 'iSentinel was easy to use inside Visual Studio Code.' },
    { id: 'usability-2', construct: 'usability', text: 'I would use iSentinel again when developing mobile apps.' }
  ]
};

export const MAX_COMMENT_LENGTH = 2000;

/** Records the questionnaire once. Every item needs an integer rating 1..5; the comment is optional. */
export function recordQuestionnaire(state: LearnerState, ratings: Record<string, number>, comment: string, now: Date = new Date()): AwardOutcome {
  if (state.questionnaire) { throw new Error('The questionnaire was already submitted; it can only be answered once.'); }
  const ids = QUESTIONNAIRE.items.map(i => i.id);
  const unknown = Object.keys(ratings ?? {}).filter(k => !ids.includes(k));
  if (unknown.length > 0) { throw new Error(`Unknown questionnaire item(s): ${unknown.join(', ')}.`); }
  for (const id of ids) {
    const r = ratings[id];
    if (!Number.isInteger(r) || r < 1 || r > 5) { throw new Error(`Rate item "${id}" with a whole number from 1 to 5.`); }
  }
  const text = (comment ?? '').trim();
  if (text.length > MAX_COMMENT_LENGTH) { throw new Error(`The comment is too long (${text.length} characters; maximum ${MAX_COMMENT_LENGTH}).`); }
  const next: LearnerState = { ...state, questionnaire: { version: QUESTIONNAIRE.version, at: now.toISOString(), ratings: { ...ratings }, comment: text } };
  return applyAwards(state, next, [{ key: 'questionnaire_completed', type: 'questionnaire_completed', points: EVENT_POINTS.questionnaire_completed }], now);
}
