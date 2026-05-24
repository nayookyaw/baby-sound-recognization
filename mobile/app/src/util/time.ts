export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export function formatTimestamp(epochMs: number): string {
  const d = new Date(epochMs);
  return d.toLocaleString();
}

export function formatShortTime(epochMs: number): string {
  const d = new Date(epochMs);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function daysAgo(n: number): number {
  return Date.now() - n * 24 * 60 * 60 * 1000;
}
