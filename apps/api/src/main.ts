// Development entry point. Production should use a pooled Db driver (see docs/decisions/0004-api-layer.md).
import { createApi } from './server.ts';
import { PsqlDb } from './db.ts';

const url = process.env['DATABASE_URL'];
const pepper = process.env['SESSION_PEPPER'];
if (!url || !pepper || pepper.length < 16) {
  console.error('Set DATABASE_URL and SESSION_PEPPER (16+ characters).');
  process.exit(1);
}
const port = Number(process.env['PORT'] ?? 8080);
createApi({ db: new PsqlDb(url), sessionPepper: pepper, secureCookies: process.env['NODE_ENV'] === 'production' })
  .listen(port, () => console.log(`Unveiled API (development) on http://localhost:${port}`));
