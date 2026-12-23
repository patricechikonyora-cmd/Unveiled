// Regular work that must happen whether or not a member or staff member is online: closing overdue introductions,
// raising missed "I'm safe" alerts after a date, expiring second chances, and deleting data that is past its keep-by date.
// Every job is a database function that locks its own rows, so running it twice at once is safe.
import type { Db } from './db.ts';

export const JOBS: readonly { readonly name: string; readonly sql: string }[] = [
  { name: 'dates', sql: 'SELECT process_dates() AS r' },
  { name: 'expiry', sql: 'SELECT expire_due_matches() AS r' },
  { name: 'second-chance', sql: 'SELECT process_second_chance() AS r' },
  { name: 'pulse', sql: 'SELECT pulse_tick()::text AS r' },
  { name: 'pulse-purge', sql: 'SELECT pulse_purge() AS r' },
  { name: 'credentials', sql: 'SELECT purge_expired_credentials() AS r' },
];

/** Runs every job once. One failing job never stops the others. Returns the names of any that failed. */
export async function runJobs(db: Db, onError: (error: unknown, job: string) => void = () => {}): Promise<string[]> {
  const failed: string[] = [];
  for (const job of JOBS) {
    try { await db.query(job.sql); } catch (e) { failed.push(job.name); onError(e, job.name); }
  }
  return failed;
}

/** Runs the jobs now and then every `minutes`, never overlapping. Returns a function that stops them. */
export function startJobs(db: Db, onError: (error: unknown, job: string) => void, minutes = 5): () => void {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await runJobs(db, onError); } finally { busy = false; }
  };
  void tick();
  const timer = setInterval(() => void tick(), minutes * 60_000);
  timer.unref();
  return () => clearInterval(timer);
}
