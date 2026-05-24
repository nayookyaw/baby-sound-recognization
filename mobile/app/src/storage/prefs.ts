import { getDb } from '@/db';

export interface AppPrefs {
  babyDob: string | null;
  babyName: string | null;
  maxRecordingSeconds: number;
  autoStopOnSilence: boolean;
  unsureThreshold: number;
  retentionDays: number;
  firstRunComplete: boolean;
}

const DEFAULTS: AppPrefs = {
  babyDob: null,
  babyName: null,
  maxRecordingSeconds: 30,
  autoStopOnSilence: true,
  unsureThreshold: 0.55,
  retentionDays: 30,
  firstRunComplete: false,
};

export async function readPrefs(): Promise<AppPrefs> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM user_prefs'
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    babyDob: map.get('babyDob') ?? DEFAULTS.babyDob,
    babyName: map.get('babyName') ?? DEFAULTS.babyName,
    maxRecordingSeconds: numberOr(map.get('maxRecordingSeconds'), DEFAULTS.maxRecordingSeconds),
    autoStopOnSilence: boolOr(map.get('autoStopOnSilence'), DEFAULTS.autoStopOnSilence),
    unsureThreshold: numberOr(map.get('unsureThreshold'), DEFAULTS.unsureThreshold),
    retentionDays: numberOr(map.get('retentionDays'), DEFAULTS.retentionDays),
    firstRunComplete: boolOr(map.get('firstRunComplete'), DEFAULTS.firstRunComplete),
  };
}

export async function writePref<K extends keyof AppPrefs>(key: K, value: AppPrefs[K]): Promise<void> {
  const db = await getDb();
  const str = value === null ? '' : String(value);
  await db.runAsync(
    `INSERT INTO user_prefs (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    key,
    str
  );
}

function numberOr(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function boolOr(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw === '') return fallback;
  return raw === 'true' || raw === '1';
}
