// Pooled database connection for hosted environments. It sends exactly the statements PsqlDb sends (same quoting, same
// JSON results), so the behaviour the tests prove is the behaviour in production, without a new process per query.
import pg from 'pg';
import { bind, DbError, type Db, type SqlValue, type Statement } from './db.ts';

export class PgDb implements Db {
  readonly #pool: pg.Pool;
  constructor(url: string, max = 10) {
    this.#pool = new pg.Pool({ connectionString: url, max, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000, options: '-c standard_conforming_strings=on' });
    // An idle connection may be dropped by the host; the pool replaces it. Never log connection details.
    this.#pool.on('error', () => console.error('A database connection was dropped.'));
  }

  async query<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    try {
      const r = await this.#pool.query<{ rows: string }>(`WITH q AS (${bind(sql, params)}) SELECT coalesce(json_agg(q), '[]'::json)::text AS rows FROM q`);
      return JSON.parse(r.rows[0]?.rows ?? '[]') as T[];
    } catch (e) {
      throw asDbError(e);
    }
  }

  async transaction(statements: readonly Statement[]): Promise<void> {
    const client = await this.#pool.connect().catch((e: unknown) => { throw asDbError(e); });
    let broken = false;
    try {
      await client.query('BEGIN');
      for (const s of statements) await client.query(bind(s.sql, s.params ?? []));
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => { broken = true; });
      throw asDbError(e);
    } finally {
      client.release(broken);
    }
  }

  async close(): Promise<void> {
    await this.#pool.end();
  }
}

function asDbError(e: unknown): DbError {
  if (e instanceof DbError) return e;
  const x = e as { code?: unknown; message?: unknown };
  const code = typeof x.code === 'string' && /^[0-9A-Z]{5}$/.test(x.code) ? x.code : 'XX000';
  return new DbError(code, String(x.message ?? 'database error'));
}
