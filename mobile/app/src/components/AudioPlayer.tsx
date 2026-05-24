import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radii, type } from '@/theme';
import { formatDuration } from '@/util/time';

export interface AudioPlayerProps {
  uri: string;
}

export function AudioPlayer({ uri }: AudioPlayerProps) {
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);

  const positionMs = Math.round((status.currentTime ?? 0) * 1000);
  const durationMs = Math.round((status.duration ?? 0) * 1000);
  const pct = durationMs > 0 ? positionMs / durationMs : 0;
  const isPlaying = status.playing ?? false;

  const toggle = () => {
    if (isPlaying) {
      player.pause();
    } else {
      if (positionMs >= durationMs && durationMs > 0) {
        player.seekTo(0);
      }
      player.play();
    }
  };

  return (
    <View style={styles.wrap}>
      <Pressable onPress={toggle} style={styles.button}>
        <Text style={styles.buttonText}>{isPlaying ? 'Pause' : 'Play'}</Text>
      </Pressable>
      <View style={styles.progress}>
        <View style={[styles.progressFill, { width: `${Math.min(100, pct * 100)}%` }]} />
      </View>
      <Text style={styles.time}>
        {formatDuration(positionMs)} / {formatDuration(durationMs)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  button: {
    backgroundColor: colors.accent,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radii.m,
  },
  buttonText: { ...type.bodyStrong, color: '#0b0d12' },
  progress: {
    flex: 1,
    height: 6,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: colors.accent },
  time: { ...type.small, color: colors.textDim, width: 80, textAlign: 'right' },
});
