/**
 * `npm run db:seed --workspace @gaf/api` (also run by `prisma db seed`).
 * Reads GAF's checklist data from the web app's public data file and fills an empty database.
 * Set SEED_SAMPLE=0 to leave out the sample companies and vessels.
 */
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import type { ChecklistData } from '@gaf/checklist-schema';
import { databaseUrl } from '../src/config/database-url';
import { createPrismaClient } from '../src/database/client';
import { seedDatabase } from '../src/database/seed';
import { CHECKLIST_FILE } from './checklist-file';

async function main() {
  const url = databaseUrl();
  if (!url) throw new Error('DATABASE_URL is not set. Copy apps/api/.env.example to apps/api/.env.');
  const data = JSON.parse(await readFile(CHECKLIST_FILE, 'utf8')) as ChecklistData;
  const prisma = createPrismaClient(url, { max: Number(process.env.DATABASE_POOL_MAX) || undefined });
  try {
    const res = await seedDatabase(prisma, data, { sample: process.env.SEED_SAMPLE !== '0' });
    console.log(res.seeded ? `Seeded: ${JSON.stringify(res.counts)}` : 'Database already has checklists; nothing added.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
