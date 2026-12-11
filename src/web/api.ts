/**
 * Vercel serverless entry (bundled by scripts/build-web.js into web/site/api/hub.js).
 * Env: DATABASE_URL (Postgres, e.g. Neon pooled URL), SESSION_SECRET (>= 32 random chars).
 */
import type { IncomingMessage, ServerResponse } from 'http';
import postgres from 'postgres';
import { LearnerState } from '../learning';
import { WebRequestBody, WebStore, WebUser, handleWeb } from './server';

declare const __SAMPLE_APK_B64__: string;

let sql: postgres.Sql | undefined;
let ready: Promise<unknown> | undefined;

function db(): postgres.Sql {
  if (!sql) {
    const url = process.env.DATABASE_URL;
    if (!url) { throw new Error('The server has no database configured.'); }
    // prepare:false because the pooled Neon URL goes through PgBouncer in transaction mode.
    sql = postgres(url, { max: 1, prepare: false, idle_timeout: 20 });
    ready = sql`create table if not exists isentinel_learners (
      username_key text primary key,
      account jsonb not null,
      state jsonb not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now())`.then(() => sql!`create table if not exists isentinel_presence (
      username_key text primary key,
      username text not null,
      pose jsonb,
      seen_at timestamptz not null default now())`);
  }
  return sql;
}

const pgStore: WebStore = {
  async hasUsers() {
    const s = db(); await ready;
    return (await s`select 1 from isentinel_learners limit 1`).length > 0;
  },
  async get(username) {
    const s = db(); await ready;
    const rows = await s`select account, state from isentinel_learners where username_key = ${username.toLowerCase()}`;
    return rows[0] ? { account: rows[0].account, state: rows[0].state } as WebUser : undefined;
  },
  async create(user) {
    const s = db(); await ready;
    const rows = await s`insert into isentinel_learners (username_key, account, state)
      values (${user.account.username.toLowerCase()}, ${s.json(user.account as any)}, ${s.json(user.state as any)})
      on conflict (username_key) do nothing returning 1`;
    return rows.length > 0;
  },
  async saveState(username, state: LearnerState) {
    const s = db(); await ready;
    await s`update isentinel_learners set state = ${s.json(state as any)}, updated_at = now() where username_key = ${username.toLowerCase()}`;
  },
  async touchPresence(username, pose) {
    const s = db(); await ready;
    await s`insert into isentinel_presence (username_key, username, pose, seen_at)
      values (${username.toLowerCase()}, ${username}, ${pose ? s.json(pose as any) : null}, now())
      on conflict (username_key) do update set pose = excluded.pose, seen_at = now(), username = excluded.username`;
  },
  async listPresence(withinMs) {
    const s = db(); await ready;
    const rows = await s`select username, pose from isentinel_presence where seen_at > now() - make_interval(secs => ${withinMs / 1000}::double precision)`;
    return rows.map(r => ({ name: r.username as string, pose: r.pose ?? null }));
  },
  async listLearners() {
    const s = db(); await ready;
    // shortcut: summarizes the 500 most recently active learners per request; add a points column past that.
    const rows = await s`select account->>'username' as name, state from isentinel_learners order by updated_at desc limit 500`;
    return rows.map(r => ({ name: r.name as string, state: r.state }));
  }
};

const sampleApk = typeof __SAMPLE_APK_B64__ === 'string' ? Buffer.from(__SAMPLE_APK_B64__, 'base64') : undefined;

async function readBody(req: IncomingMessage & { body?: unknown }): Promise<WebRequestBody> {
  if (req.body && typeof req.body === 'object') { return req.body as WebRequestBody; }
  const chunks: Buffer[] = [];
  for await (const c of req) { chunks.push(c as Buffer); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse): Promise<void> {
  const send = (status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'POST') { send(405, { messages: [{ type: 'error', message: 'Use POST.' }] }); return; }
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) { send(500, { messages: [{ type: 'error', message: 'The server is missing its session secret.' }] }); return; }
  let body: WebRequestBody;
  try { body = await readBody(req); } catch { send(400, { messages: [{ type: 'error', message: 'Malformed request.' }] }); return; }
  send(200, await handleWeb(body, { store: pgStore, secret, sampleApk }));
}
