/**
 * Puts Green Award's list of incentive providers (from greenaward.org) into the database. Safe to repeat.
 *
 *   npm run db:import:incentives --workspace @gaf/api                       from apps/api/data/incentive-providers/providers.json (not in Git)
 *   npm run db:import:incentives --workspace @gaf/api -- --file <file>
 *   ... -- --dry-run                                                       show the result, change nothing
 */
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { databaseUrl } from '../src/config/database-url';
import { createPrismaClient } from '../src/database/client';
import { importIncentiveProviders, type SourceProvider } from '../src/database/import-incentive-providers';

const { values } = parseArgs({ options: { file: { type: 'string' }, 'dry-run': { type: 'boolean', default: false } } });

async function main() {
  const url = databaseUrl();
  if (!url) throw new Error('DATABASE_URL is not set.');
  const list = JSON.parse(await readFile(values.file ?? fileURLToPath(new URL('../data/incentive-providers/providers.json', import.meta.url)), 'utf8')) as SourceProvider[];
  const prisma = createPrismaClient(url, { max: 1 });
  try {
    const r = await importIncentiveProviders(prisma, list, new Date(), { dryRun: values['dry-run'] });
    console.log(`${values['dry-run'] ? 'DRY RUN, nothing was changed. Would add' : 'Added'}: ${r.added}. Already there: ${r.alreadyThere}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
