import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import { listEvents, listCorrections } from '@/db/queries';
import type { EventRow } from '@/db/types';

export async function exportEventsJson(sinceMs?: number | null): Promise<string> {
  const events = await listEvents({ sinceMs, limit: 100000 });
  const enriched = await Promise.all(
    events.map(async (e) => ({
      ...e,
      full_probs: safeParse(e.full_probs_json),
      corrections: await listCorrections(e.id),
    }))
  );
  const json = JSON.stringify(
    {
      exported_at: new Date().toISOString(),
      count: enriched.length,
      events: enriched,
    },
    null,
    2
  );

  const path = `${FileSystem.cacheDirectory}export-events-${Date.now()}.json`;
  await FileSystem.writeAsStringAsync(path, json, { encoding: FileSystem.EncodingType.UTF8 });
  return path;
}

export async function shareFile(path: string, mimeType: string = 'application/json'): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing not available on this device');
  }
  await Sharing.shareAsync(path, { mimeType, dialogTitle: 'Export' });
}

export async function shareClip(clipPath: string): Promise<void> {
  await shareFile(clipPath, 'audio/mp4');
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export interface DiagnosticsCounters {
  totalEvents: number;
  totalClipBytes: number;
  byLabel: Record<string, number>;
  modelVersion: string;
  appVersion: string;
}

export async function exportDiagnosticsJson(counters: DiagnosticsCounters): Promise<string> {
  const json = JSON.stringify(
    {
      exported_at: new Date().toISOString(),
      counters,
      note: 'No audio. No labels of specific clips. Counters only.',
    },
    null,
    2
  );
  const path = `${FileSystem.cacheDirectory}diagnostics-${Date.now()}.json`;
  await FileSystem.writeAsStringAsync(path, json, { encoding: FileSystem.EncodingType.UTF8 });
  return path;
}

export function summarizeEvents(events: EventRow[]): string {
  const byLabel = new Map<string, number>();
  for (const e of events) {
    byLabel.set(e.label_stage1, (byLabel.get(e.label_stage1) ?? 0) + 1);
  }
  return Array.from(byLabel.entries())
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');
}
