"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = handler;
const postgres_1 = __importDefault(require("postgres"));
const server_1 = require("./server");
let sql;
let ready;
function db() {
    if (!sql) {
        const url = process.env.DATABASE_URL;
        if (!url) {
            throw new Error('The server has no database configured.');
        }
        // prepare:false because the pooled Neon URL goes through PgBouncer in transaction mode.
        sql = (0, postgres_1.default)(url, { max: 1, prepare: false, idle_timeout: 20 });
        ready = sql `create table if not exists isentinel_learners (
      username_key text primary key,
      account jsonb not null,
      state jsonb not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now())`.then(() => sql `create table if not exists isentinel_presence (
      username_key text primary key,
      username text not null,
      pose jsonb,
      seen_at timestamptz not null default now())`);
    }
    return sql;
}
const pgStore = {
    async hasUsers() {
        const s = db();
        await ready;
        return (await s `select 1 from isentinel_learners limit 1`).length > 0;
    },
    async get(username) {
        const s = db();
        await ready;
        const rows = await s `select account, state from isentinel_learners where username_key = ${username.toLowerCase()}`;
        return rows[0] ? { account: rows[0].account, state: rows[0].state } : undefined;
    },
    async create(user) {
        const s = db();
        await ready;
        const rows = await s `insert into isentinel_learners (username_key, account, state)
      values (${user.account.username.toLowerCase()}, ${s.json(user.account)}, ${s.json(user.state)})
      on conflict (username_key) do nothing returning 1`;
        return rows.length > 0;
    },
    async saveState(username, state) {
        const s = db();
        await ready;
        await s `update isentinel_learners set state = ${s.json(state)}, updated_at = now() where username_key = ${username.toLowerCase()}`;
    },
    async touchPresence(username, pose) {
        const s = db();
        await ready;
        await s `insert into isentinel_presence (username_key, username, pose, seen_at)
      values (${username.toLowerCase()}, ${username}, ${pose ? s.json(pose) : null}, now())
      on conflict (username_key) do update set pose = excluded.pose, seen_at = now(), username = excluded.username`;
    },
    async listPresence(withinMs) {
        const s = db();
        await ready;
        const rows = await s `select username, pose from isentinel_presence where seen_at > now() - make_interval(secs => ${withinMs / 1000}::double precision)`;
        return rows.map(r => ({ name: r.username, pose: r.pose ?? null }));
    },
    async listLearners() {
        const s = db();
        await ready;
        // shortcut: summarizes the 500 most recently active learners per request; add a points column past that.
        const rows = await s `select account->>'username' as name, state from isentinel_learners order by updated_at desc limit 500`;
        return rows.map(r => ({ name: r.name, state: r.state }));
    }
};
const sampleApk = typeof __SAMPLE_APK_B64__ === 'string' ? Buffer.from(__SAMPLE_APK_B64__, 'base64') : undefined;
async function readBody(req) {
    if (req.body && typeof req.body === 'object') {
        return req.body;
    }
    const chunks = [];
    for await (const c of req) {
        chunks.push(c);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}
async function handler(req, res) {
    const send = (status, body) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST') {
        send(405, { messages: [{ type: 'error', message: 'Use POST.' }] });
        return;
    }
    const secret = process.env.SESSION_SECRET;
    if (!secret || secret.length < 32) {
        send(500, { messages: [{ type: 'error', message: 'The server is missing its session secret.' }] });
        return;
    }
    let body;
    try {
        body = await readBody(req);
    }
    catch {
        send(400, { messages: [{ type: 'error', message: 'Malformed request.' }] });
        return;
    }
    send(200, await (0, server_1.handleWeb)(body, { store: pgStore, secret, sampleApk }));
}
//# sourceMappingURL=api.js.map