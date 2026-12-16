/**
 * Built-in development database: PostgreSQL compiled to WebAssembly (PGlite), served on a local port.
 * No Docker or PostgreSQL install needed. For development and tests only, never for real data.
 *
 *   npm run db:local --workspace @gaf/api      keeps data in apps/api/.data/pglite, port 5433
 */
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

export interface LocalDatabase {
  db: PGlite;
  url: string;
  stop(): Promise<void>;
}

/** Starts PGlite and serves it over the PostgreSQL protocol. Queries run one at a time; keep client pools small. */
export async function startLocalDatabase(opts: { dataDir?: string; port?: number } = {}): Promise<LocalDatabase> {
  if (opts.dataDir) await mkdir(opts.dataDir, { recursive: true });
  const db = await PGlite.create(opts.dataDir);
  const port = opts.port ?? 0;
  const server = new PGLiteSocketServer({ db, host: '127.0.0.1', port, maxConnections: 10 });
  await server.start();
  const actual = port || Number(server.getServerConn().split(':').pop());
  return {
    db,
    url: `postgresql://postgres:postgres@127.0.0.1:${actual}/postgres?sslmode=disable`,
    async stop() { await server.stop(); await db.close(); },
  };
}

const MIGRATIONS = fileURLToPath(new URL('../prisma/migrations', import.meta.url));

/** Runs every migration file in order, straight into PGlite (tests only; development uses `prisma migrate deploy`). */
export async function applyMigrations(db: PGlite): Promise<string[]> {
  const dirs = (await readdir(MIGRATIONS, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  for (const d of dirs) await db.exec(await readFile(`${MIGRATIONS}/${d}/migration.sql`, 'utf8'));
  return dirs;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dataDir = fileURLToPath(new URL('../.data/pglite', import.meta.url));
  const port = Number(process.env.LOCAL_DB_PORT || 5433);
  const local = await startLocalDatabase({ dataDir, port });
  console.log(`Development database ready: ${local.url}`);
  console.log('Leave this running. Stop with Ctrl+C.');
  const stop = async () => { await local.stop(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
