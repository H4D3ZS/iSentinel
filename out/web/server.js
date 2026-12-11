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
exports.MAX_UPLOAD_BYTES = exports.PRESENCE_WINDOW_MS = void 0;
exports.cleanPose = cleanPose;
exports.issueToken = issueToken;
exports.verifyToken = verifyToken;
exports.handleWeb = handleWeb;
/**
 * Website back end of the Learning Hub: the same HubRequest -> HubMessage protocol the hub page
 * speaks, served over HTTP instead of a VS Code webview. Storage is injected (Postgres in
 * production, memory in tests). Sessions are stateless HMAC-signed tokens.
 */
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const crypto_1 = require("crypto");
const scanner_1 = require("../analyzer/scanner");
const reportTemplate_1 = require("../report/reportTemplate");
const learning_1 = require("../learning");
const views_1 = require("../hub/views");
const demo_1 = require("./demo");
/** A player counts as online for this long after their last heartbeat. */
exports.PRESENCE_WINDOW_MS = 8000;
const ANIMS = ['Idle', 'Walking', 'Running', 'Jump', 'Wave', 'ThumbsUp'];
const isDemoName = (n) => /^demo-/i.test(n);
/** Client-sent pose (untrusted): finite, inside the world, known animation; else null. */
function cleanPose(p) {
    const v = p;
    if (!v || typeof v !== 'object') {
        return null;
    }
    const n = (x, lim) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= lim;
    if (!n(v.x, 500) || !n(v.y, 500) || !n(v.z, 500) || !n(v.yaw, 1000)) {
        return null;
    }
    return { x: v.x, y: v.y, z: v.z, yaw: v.yaw, anim: ANIMS.includes(v.anim) ? v.anim : 'Idle' };
}
const SESSION_DAYS = 14;
/** Request bodies are capped by the platform at ~4.5 MB; base64 makes uploads 4/3 larger. */
exports.MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const MAX_FILE_CHARS = 200000;
const UPLOAD_TYPES = ['.apk', '.ipa', '.zip'];
const b64url = (s) => Buffer.from(s, 'utf8').toString('base64url');
const sign = (secret, payload) => (0, crypto_1.createHmac)('sha256', secret).update(payload).digest('base64url');
function issueToken(secret, username, now = new Date()) {
    const payload = `${b64url(username)}.${now.getTime() + SESSION_DAYS * 864e5}`;
    return `${payload}.${sign(secret, payload)}`;
}
/** Username from a valid, unexpired token, else undefined. */
function verifyToken(secret, token, now = new Date()) {
    if (typeof token !== 'string') {
        return undefined;
    }
    const parts = token.split('.');
    if (parts.length !== 3) {
        return undefined;
    }
    const payload = `${parts[0]}.${parts[1]}`;
    const expected = Buffer.from(sign(secret, payload));
    const actual = Buffer.from(parts[2]);
    if (expected.length !== actual.length || !(0, crypto_1.timingSafeEqual)(expected, actual)) {
        return undefined;
    }
    if (!(Number(parts[1]) > now.getTime())) {
        return undefined;
    }
    return Buffer.from(parts[0], 'base64url').toString('utf8');
}
const toAward = (o) => ({ pointsEarned: o.pointsEarned, newAchievements: o.newAchievements, levelUp: o.levelUp });
async function withTempDir(fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isentinel-'));
    try {
        return await fn(dir);
    }
    finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}
/** Handles one hub request. Never throws: failures become an error message. */
async function handleWeb(body, opts) {
    const out = [];
    const now = opts.now?.() ?? new Date();
    const res = { messages: out };
    const m = body?.request;
    try {
        if (!m || typeof m.command !== 'string') {
            throw new Error('Malformed request.');
        }
        const loggedOut = async (error) => out.push({ type: 'session', loggedIn: false, hasAccounts: await opts.store.hasUsers(), error });
        const signIn = async (user) => {
            res.token = issueToken(opts.secret, user.account.username, now);
            out.push({ type: 'session', loggedIn: true, username: user.account.username });
            out.push({ type: 'state', state: (0, views_1.buildHubState)(user.state, false) });
        };
        if (m.command === 'login') {
            const user = typeof m.username === 'string' ? await opts.store.get(m.username) : undefined;
            // authenticate() hashes even for unknown users, so timing does not reveal which names exist.
            if (!(0, learning_1.authenticate)(user ? [user.account] : [], m.username, m.password) || !user) {
                await loggedOut('Wrong username or password.');
                return res;
            }
            await signIn(user);
            return res;
        }
        if (m.command === 'demoLogin') {
            if (!(0, demo_1.isDemoProfile)(m.profile)) {
                throw new Error('Unknown demo account.');
            }
            const state = await (0, demo_1.buildDemoState)(m.profile, now, opts.sampleApk);
            const existing = await opts.store.get(m.profile);
            // Random throwaway password: demo accounts can only be entered through this command.
            const account = existing?.account ?? (0, learning_1.createAccount)([], m.profile, (0, crypto_1.randomBytes)(24).toString('hex'), now)[0];
            if (existing || !await opts.store.create({ account, state })) {
                await opts.store.saveState(m.profile, state);
            }
            await signIn({ account, state });
            return res;
        }
        if (m.command === 'register') {
            if (typeof m.username === 'string' && /^demo-/i.test(m.username)) {
                await loggedOut('Names starting with "demo-" are reserved for the demo accounts.');
                return res;
            }
            const existing = typeof m.username === 'string' ? await opts.store.get(m.username) : undefined;
            let account;
            try {
                account = (0, learning_1.createAccount)(existing ? [existing.account] : [], m.username, m.password, now).slice(-1)[0];
            }
            catch (e) {
                await loggedOut(e.message);
                return res;
            }
            const user = { account, state: (0, learning_1.newLearnerState)(account.username, now) };
            if (!await opts.store.create(user)) {
                await loggedOut(`The username "${account.username}" is already taken.`);
                return res;
            }
            await signIn(user);
            return res;
        }
        if (m.command === 'logout') {
            res.token = null;
            await loggedOut();
            return res;
        }
        const name = verifyToken(opts.secret, body.token, now);
        // Heartbeats run every second: answered from the token alone, without loading the learner.
        if (m.command === 'presence' && name) {
            await opts.store.touchPresence(name, cleanPose(m.pose));
            const all = await opts.store.listPresence(exports.PRESENCE_WINDOW_MS);
            const players = all.filter(p => p.pose && p.name.toLowerCase() !== name.toLowerCase()).map(p => ({ name: p.name, ...p.pose }));
            out.push({ type: 'players', online: all.length, players });
            return res;
        }
        const user = name ? await opts.store.get(name) : undefined;
        if (!user) {
            if (body.token) {
                res.token = null;
            }
            if (m.command !== 'ready') {
                out.push({ type: 'error', message: 'Your session has ended. Log in to continue.' });
            }
            await loggedOut();
            return res;
        }
        const username = user.account.username;
        const save = async (reason, outcome) => {
            await opts.store.saveState(username, outcome.state);
            if (reason && (outcome.pointsEarned > 0 || outcome.newAchievements.length > 0)) {
                out.push({ type: 'award', reason, award: toAward(outcome) });
            }
            out.push({ type: 'state', state: (0, views_1.buildHubState)(outcome.state, false) });
            return outcome;
        };
        switch (m.command) {
            case 'ready':
                out.push({ type: 'session', loggedIn: true, username });
                out.push({ type: 'state', state: (0, views_1.buildHubState)(user.state, false) });
                return res;
            case 'leaderboard': {
                const online = new Set((await opts.store.listPresence(exports.PRESENCE_WINDOW_MS)).map(p => p.name.toLowerCase()));
                const me = username.toLowerCase();
                // Demo learners would top every real class board; they appear only to someone using a demo account.
                const learners = (await opts.store.listLearners()).filter(l => !isDemoName(l.name) || isDemoName(username) || l.name.toLowerCase() === me);
                const rows = learners.map(l => {
                    const s = (0, learning_1.summarize)(l.state);
                    return { name: l.name, points: s.points, level: s.level.level, levelName: s.level.name, sealed: s.completedChallenges, badges: s.achievements.filter(a => a.earnedAt).length, online: online.has(l.name.toLowerCase()), you: l.name.toLowerCase() === me };
                }).sort((a, b) => b.points - a.points || b.sealed - a.sealed || a.name.localeCompare(b.name));
                out.push({ type: 'leaderboard', rows: rows.slice(0, 50).concat(rows.slice(50).filter(r => r.you)) });
                return res;
            }
            case 'openChallenge':
            case 'resetChallenge':
            case 'submitFix':
            case 'submitQuiz': {
                const ch = (0, learning_1.getChallenge)(m.id);
                if (!ch) {
                    throw new Error(`Unknown challenge ${m.id}.`);
                }
                if ((0, views_1.toChallengeView)(ch, user.state).locked) {
                    throw new Error('Pass an introductory challenge of this topic first to unlock this one.');
                }
                if (m.command === 'openChallenge' || m.command === 'resetChallenge') {
                    out.push({ type: 'challengeOpened', id: ch.id, file: ch.entryFile, files: ch.kind === 'fix' ? ch.files : undefined, reset: m.command === 'resetChallenge' });
                    return res;
                }
                let result;
                if (m.command === 'submitFix') {
                    if (ch.kind !== 'fix') {
                        throw new Error(`${ch.id} is not a code fix challenge.`);
                    }
                    const edits = validateEdits(m.files, ch.files ?? []);
                    result = await withTempDir(async (dir) => {
                        (0, learning_1.materializeChallenge)(ch, dir);
                        (0, learning_1.materializeChallenge)({ ...ch, files: edits }, dir);
                        return (0, learning_1.assessFixChallenge)(ch, dir);
                    });
                }
                else {
                    if (!Array.isArray(m.answers)) {
                        throw new Error('Answers are missing.');
                    }
                    result = (0, learning_1.assessQuiz)(ch, m.answers.map(Number));
                }
                const outcome = (0, learning_1.recordChallengeAttempt)(user.state, ch, result, now);
                await opts.store.saveState(username, outcome.state);
                out.push({ type: 'challengeResult', id: ch.id, result, award: toAward(outcome), challenge: (0, views_1.toChallengeView)(ch, outcome.state) });
                out.push({ type: 'state', state: (0, views_1.buildHubState)(outcome.state, false) });
                return res;
            }
            case 'assessProject': {
                const input = m.source === 'sample' ? { name: 'VulnApp.apk', bytes: opts.sampleApk } : decodeUpload(m.upload);
                if (!input.bytes) {
                    throw new Error('The sample app is not available on this server.');
                }
                const report = await withTempDir(async (dir) => {
                    const file = path.join(dir, path.basename(input.name));
                    fs.writeFileSync(file, input.bytes);
                    return (0, scanner_1.scanIPA)(file, undefined, { targetMode: 'Release' });
                });
                const outcome = await save(`Scanned ${report.appMetadata.appName}`, (0, learning_1.recordScan)(user.state, report, now));
                const scan = outcome.state.scans[outcome.state.scans.length - 1];
                out.push({ type: 'report', app: report.appMetadata.appName, coreFindings: scan?.coreFindings ?? 0, html: (0, reportTemplate_1.generateReportHtml)(report, (0, learning_1.learningReportHtml)((0, learning_1.summarize)(outcome.state))) });
                return res;
            }
            case 'submitTest':
                await save(m.phase === 'pre' ? 'Pre-test completed' : 'Post-test completed', (0, learning_1.recordKnowledgeTest)(user.state, m.phase, (0, learning_1.scoreKnowledgeTest)(m.answers, now)));
                return res;
            case 'submitQuestionnaire':
                await save('Questionnaire completed', (0, learning_1.recordQuestionnaire)(user.state, m.ratings, m.comment, now));
                return res;
            case 'exportLearning': {
                const summary = (0, learning_1.summarize)(user.state);
                const date = now.toISOString().slice(0, 10);
                const content = m.format === 'json'
                    ? JSON.stringify({ generatedAt: now.toISOString(), ...(0, learning_1.learningReportJson)(summary) }, null, 2)
                    : m.format === 'csv' ? (0, learning_1.learningReportCsv)(summary) : (0, learning_1.learningHtmlDocument)(summary, now);
                const mime = { json: 'application/json', csv: 'text/csv', html: 'text/html' }[m.format] ?? 'text/plain';
                out.push({ type: 'download', filename: `isentinel-learning-${summary.learnerId}-${date}.${m.format}`, mime, content });
                return res;
            }
            default:
                throw new Error(`"${m.command}" is not available on the website.`);
        }
    }
    catch (e) {
        out.push({ type: 'error', message: e instanceof Error ? e.message : String(e) });
        return res;
    }
}
/** Only the challenge's own files may be submitted, as strings of sane size (trust boundary). */
function validateEdits(files, allowed) {
    if (!Array.isArray(files) || files.length === 0) {
        throw new Error('Submit the edited challenge files.');
    }
    const paths = new Set(allowed.map(f => f.path));
    return files.map(f => {
        if (!f || typeof f.path !== 'string' || !paths.has(f.path)) {
            throw new Error('A submitted file is not part of this challenge.');
        }
        if (typeof f.content !== 'string' || f.content.length > MAX_FILE_CHARS) {
            throw new Error(`${f.path} is too large.`);
        }
        return { path: f.path, content: f.content };
    });
}
function decodeUpload(upload) {
    const u = upload;
    if (!u || typeof u.name !== 'string' || typeof u.data !== 'string') {
        throw new Error('Choose an APK, IPA or ZIP file to scan.');
    }
    const ext = path.extname(u.name).toLowerCase();
    if (!UPLOAD_TYPES.includes(ext)) {
        throw new Error('Only .apk, .ipa and .zip files can be scanned.');
    }
    const bytes = Buffer.from(u.data, 'base64');
    if (bytes.length === 0) {
        throw new Error('The file is empty.');
    }
    if (bytes.length > exports.MAX_UPLOAD_BYTES) {
        throw new Error('Files up to 3 MB can be scanned on the website.');
    }
    return { name: `upload${ext}`, bytes };
}
//# sourceMappingURL=server.js.map