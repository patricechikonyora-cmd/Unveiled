// Ends a private test: permanently deletes every member account and everything they created (profiles,
// answers, portraits, letters, Haven, Pulse, matches, sessions). Staff accounts, reviewed content and the
// audit log are kept. Refuses to run unless APP_ENV is not "production" and --confirm is given.
// Usage: APP_ENV=staging DATABASE_URL=... node scripts/wipe-tester-data.ts --confirm
import { psql } from './migrate.ts';

const url = process.env['DATABASE_URL'];
if (!url) { console.error('DATABASE_URL is not set.'); process.exit(1); }
if ((process.env['APP_ENV'] ?? 'production') === 'production') { console.error('Refusing: set APP_ENV=staging. This script never runs against production.'); process.exit(1); }
const members = psql(url, `SELECT count(*) FROM accounts a WHERE NOT EXISTS (SELECT 1 FROM account_roles r WHERE r.account_id = a.id AND r.role <> 'member');`).trim();
if (!process.argv.includes('--confirm')) {
  console.log(`This would permanently delete ${members} member account(s) and all of their data. Run again with --confirm to do it.`);
  process.exit(0);
}
psql(url, `DO $$ DECLARE v uuid; BEGIN
  FOR v IN SELECT a.id FROM accounts a WHERE NOT EXISTS (SELECT 1 FROM account_roles r WHERE r.account_id = a.id AND r.role <> 'member') LOOP
    PERFORM delete_account(v);
  END LOOP;
  UPDATE content_items SET status = 'retired' WHERE origin = 'generated' AND status <> 'published';
  INSERT INTO audit_events (action, subject_type, allowed, metadata) VALUES ('testers.wiped', 'environment', true, jsonb_build_object('accounts', ${Number(members)}));
END $$;`);
const left = psql(url, `SELECT count(*) FROM accounts a WHERE NOT EXISTS (SELECT 1 FROM account_roles r WHERE r.account_id = a.id AND r.role <> 'member');`).trim();
console.log(`Deleted ${members} member account(s). Member accounts remaining: ${left}.`);
