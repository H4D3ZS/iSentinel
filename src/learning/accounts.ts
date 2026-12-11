/**
 * Local user authentication (use case "Authenticate User", flowchart "Log in to iSentinel").
 * Accounts never leave the machine. Students sign up with a pseudonymous username that doubles as
 * their participant code, so no real names are collected. Passwords are hashed with scrypt and a
 * random 16-byte salt; only the salt and hash are stored.
 */
import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';

export interface AccountRecord {
  username: string;
  salt: string;
  hash: string;
  createdAt: string;
}

// Must start with a letter or digit so names like "..." can never become a folder name.
const USERNAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{2,31}$/;
const MIN_PASSWORD = 6;
// Upper bound keeps scrypt cost predictable for hostile input.
const MAX_PASSWORD = 256;
const KEY_LENGTH = 64;

const hashPassword = (password: string, salt: Buffer) => scryptSync(password, salt, KEY_LENGTH);
const find = (records: AccountRecord[], username: string) =>
  records.find(r => r.username.toLowerCase() === username.toLowerCase());

/** Returns a new list with the account added. Throws an Error with a user-facing message. */
export function createAccount(records: AccountRecord[], username: string, password: string, now: Date = new Date()): AccountRecord[] {
  if (typeof username !== 'string' || !USERNAME.test(username)) {
    throw new Error('Choose a username of 3 to 32 characters that starts with a letter or digit and uses letters, digits, "_", "." or "-" (use your participant code, not your real name).');
  }
  if (find(records, username)) { throw new Error(`The username "${username}" is already taken.`); }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    throw new Error(`The password must be at least ${MIN_PASSWORD} characters long.`);
  }
  if (password.length > MAX_PASSWORD) { throw new Error(`The password must be at most ${MAX_PASSWORD} characters long.`); }
  const salt = randomBytes(16);
  return [...records, { username, salt: salt.toString('hex'), hash: hashPassword(password, salt).toString('hex'), createdAt: now.toISOString() }];
}

/** True when the username (case-insensitive) exists and the password matches. */
export function authenticate(records: AccountRecord[], username: string, password: string): boolean {
  if (typeof username !== 'string' || typeof password !== 'string' || password.length > MAX_PASSWORD) { return false; }
  const record = find(records, username);
  // Hash even for unknown users so the response time does not reveal which usernames exist.
  const salt = record ? Buffer.from(record.salt, 'hex') : Buffer.alloc(16);
  const actual = hashPassword(password, salt);
  if (!record) { return false; }
  const expected = Buffer.from(record.hash, 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
