import * as FileSystem from 'expo-file-system/legacy';

const CLIPS_DIR = FileSystem.documentDirectory + 'clips/';

export async function ensureClipsDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(CLIPS_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(CLIPS_DIR, { intermediates: true });
  }
}

export function clipPathFor(eventId: string, ext: 'm4a' | 'opus' | 'wav' = 'm4a'): string {
  return `${CLIPS_DIR}clip-${eventId}.${ext}`;
}

export async function moveClipInto(tempUri: string, destPath: string): Promise<void> {
  await ensureClipsDir();
  await FileSystem.moveAsync({ from: tempUri, to: destPath });
}

export async function deleteClip(path: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(path, { idempotent: true });
  } catch {
    // best-effort
  }
}

export async function clipSizeBytes(path: string): Promise<number> {
  const info = await FileSystem.getInfoAsync(path, { size: true });
  return info.exists && 'size' in info ? (info.size ?? 0) : 0;
}

export async function totalClipBytes(): Promise<number> {
  await ensureClipsDir();
  const names = await FileSystem.readDirectoryAsync(CLIPS_DIR);
  let total = 0;
  for (const name of names) {
    const info = await FileSystem.getInfoAsync(CLIPS_DIR + name, { size: true });
    if (info.exists && 'size' in info) total += info.size ?? 0;
  }
  return total;
}

export async function wipeAllClips(): Promise<number> {
  await ensureClipsDir();
  const names = await FileSystem.readDirectoryAsync(CLIPS_DIR);
  for (const name of names) {
    await FileSystem.deleteAsync(CLIPS_DIR + name, { idempotent: true });
  }
  return names.length;
}
