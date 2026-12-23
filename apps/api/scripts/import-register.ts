/**
 * Puts Green Award's register (companies, ships, contacts, certificates) and the ship waste register into the database.
 * Reads sea.json, inland.json, ship-waste.json and history.json (surveys, audits, findings, incidents and applications from Access). Safe to repeat: records already imported are left alone.
 *
 *   npm run db:import:register --workspace @gaf/api                       from apps/api/data/register (not in Git)
 *   npm run db:import:register --workspace @gaf/api -- --dir <folder>
 *   npm run db:import:register --workspace @gaf/api -- --s3 import/       on AWS, from FILES_BUCKET
 *   ... -- --dry-run                                                     try it, show the result, change nothing
 */
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { GetObjectCommand, NoSuchKey, S3Client } from '@aws-sdk/client-s3';
import { databaseUrl } from '../src/config/database-url';
import { createPrismaClient } from '../src/database/client';
import { importRegister, type RegisterFiles } from '../src/database/import-register';

const { values } = parseArgs({ options: { dir: { type: 'string' }, s3: { type: 'string' }, 'dry-run': { type: 'boolean', default: false } } });

async function fromS3(prefix: string, name: string): Promise<string | null> {
  const Bucket = process.env.FILES_BUCKET;
  if (!Bucket) throw new Error('FILES_BUCKET is not set.');
  try {
    return await (await new S3Client({}).send(new GetObjectCommand({ Bucket, Key: `${prefix.replace(/\/*$/, '/')}${name}` }))).Body!.transformToString('utf-8');
  } catch (e) { if (e instanceof NoSuchKey) return null; throw e; }
}
async function fromDir(dir: string, name: string): Promise<string | null> {
  try { return await readFile(join(dir, name), 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
}

async function main() {
  const url = databaseUrl();
  if (!url) throw new Error('DATABASE_URL is not set.');
  const dir = values.dir ?? fileURLToPath(new URL('../data/register', import.meta.url));
  const read = async (name: string) => {
    const s = values.s3 ? await fromS3(values.s3, name) : await fromDir(dir, name);
    console.log(`${name}: ${s ? 'found' : 'not found, skipped'}`);
    return s ? JSON.parse(s) : undefined;
  };
  const files: RegisterFiles = { sea: await read('sea.json'), inland: await read('inland.json'), shipWaste: await read('ship-waste.json'), history: await read('history.json') };
  if (!files.sea && !files.inland && !files.shipWaste && !files.history) throw new Error('No register files found.');
  const prisma = createPrismaClient(url, { max: 1 });
  try {
    const r = await importRegister(prisma, files, new Date(), { dryRun: values['dry-run'] });
    if (values['dry-run']) console.log('DRY RUN: nothing was changed. A real run would do this:');
    console.log(`Added: ${JSON.stringify(r.added)}. Already there: ${r.alreadyThere}.`);
    for (const c of r.check) console.log(`To check: ${c.what}: ${c.refs.length}\n  ${c.refs.join(', ')}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
