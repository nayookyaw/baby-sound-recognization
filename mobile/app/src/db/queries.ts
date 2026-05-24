import { getDb } from './index';
import type {
  CorrectionRow,
  EventRow,
  InferenceResult,
  Stage1Label,
} from './types';

export interface NewEventInput {
  id: string;
  recordedAt: number;
  durationMs: number;
  result: InferenceResult;
  clipPath: string | null;
}

export async function insertEvent(input: NewEventInput): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO events
       (id, recorded_at, duration_ms, label_stage1, label_stage2,
        confidence, full_probs_json, clip_path, model_version, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.id,
    input.recordedAt,
    input.durationMs,
    input.result.label_stage1,
    input.result.label_stage2,
    input.result.confidence,
    JSON.stringify({
      stage1: input.result.stage1_probs,
      stage2: input.result.stage2_probs,
    }),
    input.clipPath,
    input.result.model_version,
    Date.now()
  );
}

export interface ListEventsFilter {
  label?: Stage1Label | null;
  sinceMs?: number | null;
  limit?: number;
  offset?: number;
}

export async function listEvents(filter: ListEventsFilter = {}): Promise<EventRow[]> {
  const db = await getDb();
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (filter.label) {
    where.push('label_stage1 = ?');
    args.push(filter.label);
  }
  if (filter.sinceMs) {
    where.push('recorded_at >= ?');
    args.push(filter.sinceMs);
  }
  const sql = `
    SELECT * FROM events
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY recorded_at DESC
    LIMIT ? OFFSET ?
  `;
  args.push(filter.limit ?? 100, filter.offset ?? 0);
  return db.getAllAsync<EventRow>(sql, ...args);
}

export async function getEvent(id: string): Promise<EventRow | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<EventRow>('SELECT * FROM events WHERE id = ?', id);
  return row ?? null;
}

export async function deleteEvent(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM events WHERE id = ?', id);
}

export async function deleteAllClips(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ clip_path: string | null }>(
    'SELECT clip_path FROM events WHERE clip_path IS NOT NULL'
  );
  const paths = rows.map((r) => r.clip_path!).filter(Boolean);
  await db.runAsync('UPDATE events SET clip_path = NULL');
  return paths;
}

export async function insertCorrection(
  eventId: string,
  originalLabel: string,
  correctedLabel: string,
  note: string | null
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO corrections (event_id, original_label, corrected_label, note, corrected_at)
     VALUES (?, ?, ?, ?, ?)`,
    eventId,
    originalLabel,
    correctedLabel,
    note,
    Date.now()
  );
}

export async function listCorrections(eventId: string): Promise<CorrectionRow[]> {
  const db = await getDb();
  return db.getAllAsync<CorrectionRow>(
    'SELECT * FROM corrections WHERE event_id = ? ORDER BY corrected_at DESC',
    eventId
  );
}

export async function countEventsOlderThan(cutoffMs: number): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM events WHERE recorded_at < ? AND clip_path IS NOT NULL',
    cutoffMs
  );
  return row?.n ?? 0;
}

export async function expireClipsOlderThan(cutoffMs: number): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ clip_path: string | null }>(
    'SELECT clip_path FROM events WHERE recorded_at < ? AND clip_path IS NOT NULL',
    cutoffMs
  );
  const paths = rows.map((r) => r.clip_path!).filter(Boolean);
  await db.runAsync('UPDATE events SET clip_path = NULL WHERE recorded_at < ?', cutoffMs);
  return paths;
}

export async function getCountsByLabel(): Promise<Record<string, number>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ label_stage1: string; n: number }>(
    'SELECT label_stage1, COUNT(*) AS n FROM events GROUP BY label_stage1'
  );
  return Object.fromEntries(rows.map((r) => [r.label_stage1, r.n]));
}
