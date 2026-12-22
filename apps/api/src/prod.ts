// Hosted entry point (staging and, later, production). Reads settings from environment variables, serves the
// member app at /app/ and the staff console at /staff/, and never starts with a missing or weak secret.
// Local development keeps using main.ts.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi } from './server.ts';
import { PsqlDb } from './db.ts';
import { PostmarkMailer, SentryReporter } from './services.ts';
import { AnthropicDiscoveryAI } from '../../../packages/discovery/src/index.ts';

const env = (name: string): string | undefined => process.env[name]?.trim() || undefined;
const problems: string[] = [];
const url = env('DATABASE_URL');
const pepper = env('SESSION_PEPPER');
const publicUrl = env('PUBLIC_URL');
const environment = env('APP_ENV') ?? 'staging';
const staging = environment !== 'production';
const inviteCode = env('INVITE_CODE');
if (!url) problems.push('DATABASE_URL is required');
if (!pepper || pepper.length < 32) problems.push('SESSION_PEPPER must be at least 32 characters');
if (!publicUrl || !publicUrl.startsWith('https://')) problems.push('PUBLIC_URL must be the https address of this site');
if (staging && (!inviteCode || inviteCode.length < 8)) problems.push('INVITE_CODE (8+ characters) is required outside production');
const postmarkToken = env('POSTMARK_SERVER_TOKEN');
const mailFrom = env('MAIL_FROM');
if (postmarkToken && !mailFrom) problems.push('MAIL_FROM is required when POSTMARK_SERVER_TOKEN is set');
if (problems.length) {
  console.error(`Unveiled cannot start:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const sentryDsn = env('SENTRY_DSN');
const aiKey = env('ANTHROPIC_API_KEY');
const hops = Number(env('TRUSTED_PROXY_HOPS') ?? 0);

createApi({
  db: new PsqlDb(url!),
  sessionPepper: pepper!,
  secureCookies: true,
  sessionTtlHours: Number(env('SESSION_TTL_HOURS') ?? 72),
  staticSites: [{ prefix: '/app/', dir: join(root, 'apps/web/public') }, { prefix: '/staff/', dir: join(root, 'apps/admin/public') }],
  trustedProxyHops: Number.isInteger(hops) && hops >= 0 ? hops : 0,
  staging,
  publicUrl: publicUrl!,
  ...(inviteCode ? { inviteCode } : {}),
  ...(postmarkToken ? { mailer: new PostmarkMailer(postmarkToken, mailFrom!) } : {}),
  ...(sentryDsn ? { errorReporter: new SentryReporter(sentryDsn, environment) } : {}),
  ...(aiKey ? { discoveryAI: new AnthropicDiscoveryAI(aiKey, env('DISCOVERY_MODEL') ?? 'claude-haiku-5-5') } : {}),
}).listen(Number(env('PORT') ?? 8080), () => {
  console.log(`Unveiled (${environment}) listening. Email: ${postmarkToken ? 'on' : 'off'}. Error reports: ${sentryDsn ? 'on' : 'off'}. Adaptive questions: ${aiKey ? 'on' : 'off'}.`);
});
