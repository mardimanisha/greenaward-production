import { readFile } from 'node:fs/promises';
import type { ChecklistData } from '@gaf/checklist-schema';
import { applyMigrations, startLocalDatabase, type LocalDatabase } from '../../scripts/local-db';
import { CHECKLIST_FILE } from '../../prisma/checklist-file';
import { createPrismaClient } from '../../src/database/client';
import type { PrismaClient } from '../../src/generated/prisma/client';

export interface TestDatabase extends LocalDatabase {
  prisma: PrismaClient;
  close(): Promise<void>;
}

/** A fresh in-memory PostgreSQL with every migration applied. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const local = await startLocalDatabase();
  await applyMigrations(local.db);
  const prisma = createPrismaClient(local.url, { max: 1 });
  return { ...local, prisma, async close() { await prisma.$disconnect(); await local.stop(); } };
}

export const loadChecklistData = async (): Promise<ChecklistData> => JSON.parse(await readFile(CHECKLIST_FILE, 'utf8')) as ChecklistData;
