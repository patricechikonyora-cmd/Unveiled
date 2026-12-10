// Database access. The API depends only on the `Db` interface.
// - PsqlDb: zero-dependency adapter that shells out to `psql`. Used for development and tests in environments
//   without npm access. Values are rendered as safely quoted SQL literals; not intended for production load.
// - Production: implement `Db` with a pooled driver such as `pg` (see docs/decisions/0004-api-layer.md).

import { execFile } from 'node:child_process';

export type SqlValue = string | number | boolean | null | undefined | Date | readonly string[] | Record<string, unknown>;

export interface Statement {
  readonly sql: string;
  readonly params?: readonly SqlValue[];
}

export interface Db {
  /** Run one statement that returns rows (SELECT, RETURNING, or a function call) and get them as objects. */
  query<T = Record<string, unknown>>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  /** Run several statements atomically in one transaction. */
  transaction(statements: readonly Statement[]): Promise<void>;
}

export class DbError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function quoteString(s: string): string {
  if (s.includes('\0')) throw new DbError('22021', 'invalid character in input');
  return `'${s.replace(/'/g, "''")}'`;
}

/** Render a value as a SQL literal. Requires standard_conforming_strings=on (set on every call). */
export function literal(v: SqlValue): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new DbError('22003', 'invalid number');
    return String(v);
  }
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (v instanceof Date) return quoteString(v.toISOString());
  if (Array.isArray(v)) {
    const items = v.map((x) => `"${String(x).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`);
    return quoteString(`{${items.join(',')}}`);
  }
  if (typeof v === 'object') return quoteString(JSON.stringify(v));
  return quoteString(v as string);
}

export function bind(sql: string, params: readonly SqlValue[] = []): string {
  return sql.replace(/\$(\d+)/g, (_, n: string) => {
    const i = Number(n) - 1;
    if (i < 0 || i >= params.length) throw new DbError('08P01', `missing parameter $${n}`);
    return literal(params[i]);
  });
}

export class PsqlDb implements Db {
  readonly url: string;
  constructor(url: string) {
    this.url = url;
  }

  private run(script: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = execFile(
        'psql',
        [this.url, '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-qAt', '-X'],
        { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
        (err, stdout, stderr) => {
          if (!err) return resolve(stdout);
          const m = /ERROR:\s+([0-9A-Z]{5}):\s+([^\n]+)/.exec(stderr);
          reject(m ? new DbError(m[1]!, m[2]!) : new DbError('XX000', stderr.trim() || String(err)));
        },
      );
      child.stdin?.end(`SET standard_conforming_strings = on;\n${script}`);
    });
  }

  async query<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    const out = await this.run(`WITH q AS (${bind(sql, params)}) SELECT coalesce(json_agg(q), '[]'::json) FROM q;`);
    return JSON.parse(out.trim() || '[]') as T[];
  }

  async transaction(statements: readonly Statement[]): Promise<void> {
    const body = statements.map((s) => `${bind(s.sql, s.params ?? [])};`).join('\n');
    await this.run(`BEGIN;\n${body}\nCOMMIT;`);
  }
}
