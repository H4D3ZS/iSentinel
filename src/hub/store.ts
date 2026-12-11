/**
 * Data Storage Module: accounts, learner progress and challenge workspaces as plain JSON files
 * under the extension's global storage folder. No vscode import, so it is testable with node:test.
 *
 *   <root>/accounts.json              AccountRecord[]
 *   <root>/learners/<username>.json   LearnerState (username lower-cased)
 *   <root>/challenges/<username>/<id>/ files the student edits
 */
import * as fs from 'fs';
import * as path from 'path';
import { AccountRecord, LearnerState, newLearnerState } from '../learning';

// Same character set as accounts.ts; all-dot names are refused because they are not safe folder names.
const SAFE_NAME = /^[A-Za-z0-9_.-]{1,64}$/;

function safeName(name: string): string {
  if (!SAFE_NAME.test(name) || /^\.+$/.test(name)) { throw new Error(`Unsafe storage name: ${name}`); }
  return name.toLowerCase();
}

export class HubStore {
  constructor(readonly root: string) {}

  loadAccounts(): AccountRecord[] {
    return this.read(path.join(this.root, 'accounts.json'), v => Array.isArray(v), () => []);
  }

  saveAccounts(records: AccountRecord[]): void {
    this.write(path.join(this.root, 'accounts.json'), records);
  }

  loadLearner(username: string): LearnerState {
    return this.read(this.learnerFile(username),
      v => !!v && typeof v === 'object' && Array.isArray(v.events) && Array.isArray(v.attempts) && Array.isArray(v.scans),
      () => newLearnerState(username));
  }

  saveLearner(username: string, state: LearnerState): void {
    this.write(this.learnerFile(username), state);
  }

  challengeDir(username: string, challengeId: string): string {
    return path.join(this.root, 'challenges', safeName(username), safeName(challengeId));
  }

  private learnerFile(username: string): string {
    return path.join(this.root, 'learners', `${safeName(username)}.json`);
  }

  /** Missing file -> fallback. Unreadable or invalid file -> kept as .corrupt-<ts>, then fallback. */
  private read<T>(file: string, valid: (v: any) => boolean, fallback: () => T): T {
    if (!fs.existsSync(file)) { return fallback(); }
    try {
      const value = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (valid(value)) { return value as T; }
    } catch {
      // fall through to the backup below
    }
    fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
    return fallback();
  }

  /** Atomic: write a temp file next to the target, then rename over it. */
  private write(file: string, value: unknown): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
      fs.renameSync(tmp, file);
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      throw e;
    }
  }
}
