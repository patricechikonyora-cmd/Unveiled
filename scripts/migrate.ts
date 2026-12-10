// Applies db/migrations/*.sql in order, each in its own transaction, recording applied files.
// Usage: DATABASE_URL=postgres://... node scripts/migrate.ts
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'db', 'migrations');

export function psql(databaseUrl: string, sql: string): string {
  return execFileSync('psql', [databaseUrl, '-v', 'ON_ERROR_STOP=1', '-qAt', '-X'], {
    input: sql,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

export function migrate(databaseUrl: string): string[] {
  psql(databaseUrl, `CREATE TABLE IF NOT EXISTS schema_migrations (
    filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());`);
  const applied = new Set(psql(databaseUrl, 'SELECT filename FROM schema_migrations;').split('\n').filter(Boolean));
  const files = readdirSync(migrationsDir).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  const newlyApplied: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const body = readFileSync(join(migrationsDir, file), 'utf8');
    const safeName = file.replace(/'/g, "''");
    psql(databaseUrl, `BEGIN;\n${body}\nINSERT INTO schema_migrations (filename) VALUES ('${safeName}');\nCOMMIT;`);
    newlyApplied.push(file);
  }
  return newlyApplied;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env['DATABASE_URL'];
  if (!url) {
    console.error('DATABASE_URL is not set');
    process.exit(1);
  }
  const done = migrate(url);
  console.log(done.length ? `Applied: ${done.join(', ')}` : 'Database is up to date.');
}
