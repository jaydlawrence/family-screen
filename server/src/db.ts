import { PrismaClient } from '../prisma/generated/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { databaseFile } from './databaseUrl';

const adapter = new PrismaBetterSqlite3({ url: databaseFile });
export const prisma = new PrismaClient({ adapter });
