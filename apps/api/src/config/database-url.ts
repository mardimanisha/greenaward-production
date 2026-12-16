/**
 * The PostgreSQL address. Locally it is DATABASE_URL. On AWS the host comes from the stack and the name and password
 * from Secrets Manager, as separate settings (DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD); they are put together
 * here. The connection is always encrypted then.
 */
export function databaseUrl(env: Record<string, unknown> = process.env): string | undefined {
  const get = (k: string) => String(env[k] ?? '').trim();
  if (get('DATABASE_URL')) return get('DATABASE_URL');
  if (!get('DB_HOST')) return undefined;
  if (!get('DB_USER') || !get('DB_PASSWORD')) throw new Error('DB_HOST is set, so DB_USER and DB_PASSWORD are needed too.');
  const auth = `${encodeURIComponent(get('DB_USER'))}:${encodeURIComponent(get('DB_PASSWORD'))}`;
  return `postgresql://${auth}@${get('DB_HOST')}:${get('DB_PORT') || '5432'}/${get('DB_NAME') || 'gaf'}?sslmode=require`;
}
