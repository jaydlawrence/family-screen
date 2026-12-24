import { resolve } from 'node:path';
import { config } from 'dotenv';

const serverDirectory = resolve(__dirname, '..');
const fileEnvironment: Record<string, string> = {};
config({ path: resolve(serverDirectory, '.env'), processEnv: fileEnvironment, quiet: true });

const configuredUrl = (process.env.DATABASE_URL ?? fileEnvironment.DATABASE_URL) || 'file:./dev.db';
const queryStart = configuredUrl.indexOf('?');
const fileUrl = queryStart === -1 ? configuredUrl : configuredUrl.slice(0, queryStart);
if (!fileUrl.startsWith('file:') || fileUrl.length === 'file:'.length) {
  throw new Error('DATABASE_URL must be a SQLite file: URL');
}

export const databaseFile = resolve(serverDirectory, fileUrl.slice('file:'.length));
if (databaseFile !== databaseFile.trimEnd()) {
  throw new Error('The SQLite database filename must not end with whitespace');
}

export const databaseUrl = 'file:' + databaseFile + (queryStart === -1 ? '' : configuredUrl.slice(queryStart));
