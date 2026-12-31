// Hosted entry point (staging and, later, production). Reads settings from environment variables, serves the
// member app at /app/ and the staff console at /staff/, and never starts with a missing or weak secret.
// Local development keeps using main.ts.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi } from './server.ts';
import { migrate } from '../../../scripts/migrate.ts';
import { ensureFirstAdmin, firstAdminProblems } from './first-run.ts';
import { PgDb } from './pg-db.ts';
import { startJobs } from './jobs.ts';
import { productionProblems, type LegalSettings } from './legal.ts';
import { PostmarkMailer, SentryReporter } from './services.ts';
import { AnthropicDiscoveryAI } from '../../../packages/discovery/src/index.ts';

const env = (name: string): string | undefined => process.env[name]?.trim() || undefined;
const problems: string[] = [];
const url = env('DATABASE_URL');
const pepper = env('SESSION_PEPPER');
// Until your own address is connected, Render's own address for the service is used.
const publicUrl = env('PUBLIC_URL') ?? env('RENDER_EXTERNAL_URL');
const environment = env('APP_ENV') ?? 'staging';
const staging = environment !== 'production';
const inviteCode = env('INVITE_CODE');
if (!url) problems.push('DATABASE_URL is required');
if (!pepper || pepper.length < 32) problems.push('SESSION_PEPPER must be at least 32 characters');
if (!publicUrl || !publicUrl.startsWith('https://')) problems.push('PUBLIC_URL must be the https address of this site');
if (staging && (!inviteCode || inviteCode.length < 8)) problems.push('INVITE_CODE (8+ characters) is required outside production');
const adminEmail = env('FIRST_ADMIN_EMAIL'), adminPassword = env('FIRST_ADMIN_PASSWORD');
problems.push(...firstAdminProblems(adminEmail, adminPassword));
const postmarkToken = env('POSTMARK_SERVER_TOKEN');
const mailFrom = env('MAIL_FROM');
if (postmarkToken && !mailFrom) problems.push('MAIL_FROM is required when POSTMARK_SERVER_TOKEN is set');
const optional = (key: string, value: string | undefined) => (value ? { [key]: value } : {});
const legal: LegalSettings = {
  draft: env('LEGAL_REVIEWED') !== 'yes',
  ...optional('entity', env('LEGAL_ENTITY')), ...optional('address', env('LEGAL_ADDRESS')), ...optional('email', env('CONTACT_EMAIL')),
  ...optional('safetyName', env('SAFETY_CONTACT_NAME')), ...optional('safetyEmail', env('SAFETY_CONTACT_EMAIL')),
};
// The public version never opens with unfinished legal pages or nobody named for safety.
if (!staging) problems.push(...productionProblems(legal), ...(postmarkToken ? [] : ['POSTMARK_SERVER_TOKEN: without email, members cannot reset a password']));
if (problems.length) {
  console.error(`Unveiled cannot start:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const sentryDsn = env('SENTRY_DSN');
const aiKey = env('ANTHROPIC_API_KEY');
const hops = Number(env('TRUSTED_PROXY_HOPS') ?? 0);

if (env('MIGRATE_ON_START') === 'yes') {
  try { const done = migrate(url!); console.log(done.length ? `Database prepared: ${done.length} steps.` : 'Database is up to date.'); }
  catch { console.error('Unveiled cannot start: the database could not be prepared. Check that it is available.'); process.exit(1); } // details could hold the connection address
}
const db = new PgDb(url!);
if (adminEmail && adminPassword) console.log(`First staff login: ${await ensureFirstAdmin(db, adminEmail, adminPassword)}.`);
const errorReporter = sentryDsn ? new SentryReporter(sentryDsn, environment) : undefined;
startJobs(db, (e, job) => { console.error(`Job failed: ${job}`); errorReporter?.report(e, { method: 'JOB', route: job }); });

createApi({
  db,
  legal,
  sessionPepper: pepper!,
  secureCookies: true,
  sessionTtlHours: Number(env('SESSION_TTL_HOURS') ?? 72),
  staticSites: [{ prefix: '/app/', dir: join(root, 'apps/web/public') }, { prefix: '/staff/', dir: join(root, 'apps/admin/public') }],
  trustedProxyHops: Number.isInteger(hops) && hops >= 0 ? hops : 0,
  staging,
  publicUrl: publicUrl!,
  ...(inviteCode ? { inviteCode } : {}),
  ...(postmarkToken ? { mailer: new PostmarkMailer(postmarkToken, mailFrom!) } : {}),
  ...(errorReporter ? { errorReporter } : {}),
  ...(aiKey ? { discoveryAI: new AnthropicDiscoveryAI(aiKey, env('DISCOVERY_MODEL') ?? 'claude-haiku-5-5') } : {}),
}).listen(Number(env('PORT') ?? 8080), () => {
  console.log(`Unveiled (${environment}) listening. Email: ${postmarkToken ? 'on' : 'off'}. Error reports: ${sentryDsn ? 'on' : 'off'}. Adaptive questions: ${aiKey ? 'on' : 'off'}.`);
});
