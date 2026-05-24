import { getDb } from '@/db';
import { expireClipsOlderThan } from '@/db/queries';
import { deleteClip } from '@/storage/clips';
import { readPrefs } from '@/storage/prefs';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const LAST_RUN_KEY = 'lastRetentionRun';

export async function enforceRetentionIfDue(): Promise<{ ran: boolean; deleted: number }> {
  const prefs = await readPrefs();
  const lastRun = await readLastRun();
  const now = Date.now();
  if (lastRun && now - lastRun < ONE_DAY_MS) {
    return { ran: false, deleted: 0 };
  }
  const cutoff = now - prefs.retentionDays * ONE_DAY_MS;
  const expiredPaths = await expireClipsOlderThan(cutoff);
  for (const p of expiredPaths) {
    await deleteClip(p);
  }
  await writeLastRun(now);
  return { ran: true, deleted: expiredPaths.length };
}

async function readLastRun(): Promise<number | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM user_prefs WHERE key = ?',
    LAST_RUN_KEY
  );
  if (!row?.value) return null;
  const n = Number(row.value);
  return Number.isFinite(n) ? n : null;
}

async function writeLastRun(ms: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO user_prefs (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    LAST_RUN_KEY,
    String(ms)
  );
}
