// Development entry point. Production should use a pooled Db driver (see docs/decisions/0004-api-layer.md).
import { createApi } from './server.ts';
import { PsqlDb } from './db.ts';
import { AnthropicDiscoveryAI } from '../../../packages/discovery/src/index.ts';

const url = process.env['DATABASE_URL'];
const pepper = process.env['SESSION_PEPPER'];
if (!url || !pepper || pepper.length < 16) {
  console.error('Set DATABASE_URL and SESSION_PEPPER (16+ characters).');
  process.exit(1);
}
const port = Number(process.env['PORT'] ?? 8080);
// Adaptive Discovery questions are generated only when a key is configured (server-side only) and only for members
// who opt in. Without it, members are offered the reviewed bank and told when new questions are not available yet.
const aiKey = process.env['ANTHROPIC_API_KEY'];
createApi({
  db: new PsqlDb(url), sessionPepper: pepper, secureCookies: process.env['NODE_ENV'] === 'production',
  ...(aiKey ? { discoveryAI: new AnthropicDiscoveryAI(aiKey, process.env['DISCOVERY_MODEL'] ?? 'claude-haiku-5-5') } : {}),
})
  .listen(port, () => console.log(`Unveiled API (development) on http://localhost:${port}`));
