import type { SQLiteDatabase } from 'expo-sqlite';

interface Migration {
  version: number;
  up: (db: SQLiteDatabase) => Promise<void>;
}

const migrations: Migration[] = [
  {
    version: 1,
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS events (
          id TEXT PRIMARY KEY NOT NULL,
          recorded_at INTEGER NOT NULL,
          duration_ms INTEGER NOT NULL,
          label_stage1 TEXT NOT NULL,
          label_stage2 TEXT,
          confidence REAL NOT NULL,
          full_probs_json TEXT NOT NULL,
          clip_path TEXT,
          model_version TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_events_recorded_at ON events (recorded_at DESC);
        CREATE INDEX IF NOT EXISTS idx_events_label_stage1 ON events (label_stage1);

        CREATE TABLE IF NOT EXISTS corrections (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          event_id TEXT NOT NULL,
          original_label TEXT NOT NULL,
          corrected_label TEXT NOT NULL,
          note TEXT,
          corrected_at INTEGER NOT NULL,
          FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_corrections_event ON corrections (event_id);

        CREATE TABLE IF NOT EXISTS user_prefs (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);
    },
  },
];

export async function migrate(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS _schema_version (version INTEGER PRIMARY KEY);
  `);
  const row = await db.getFirstAsync<{ version: number } | null>(
    'SELECT version FROM _schema_version ORDER BY version DESC LIMIT 1'
  );
  const current = row?.version ?? 0;
  for (const m of migrations) {
    if (m.version > current) {
      await m.up(db);
      await db.runAsync('INSERT INTO _schema_version (version) VALUES (?)', m.version);
    }
  }
}
