import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radii, type } from '@/theme';

export interface RecordButtonProps {
  isRecording: boolean;
  isBusy?: boolean;
  onPress: () => void;
}

export function RecordButton({ isRecording, isBusy, onPress }: RecordButtonProps) {
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={onPress}
        disabled={isBusy}
        style={({ pressed }) => [
          styles.outer,
          isRecording && styles.outerRecording,
          pressed && !isBusy && styles.outerPressed,
          isBusy && styles.outerDisabled,
        ]}
      >
        <View style={[styles.inner, isRecording && styles.innerRecording]} />
      </Pressable>
      <Text style={styles.label}>
        {isBusy ? 'Working…' : isRecording ? 'Tap to stop' : 'Tap to record'}
      </Text>
    </View>
  );
}

const SIZE = 160;

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  outer: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.border,
  },
  outerRecording: {
    borderColor: colors.recording,
    backgroundColor: '#3a1a1a',
  },
  outerPressed: { opacity: 0.85 },
  outerDisabled: { opacity: 0.5 },
  inner: {
    width: SIZE * 0.55,
    height: SIZE * 0.55,
    borderRadius: (SIZE * 0.55) / 2,
    backgroundColor: colors.recording,
  },
  innerRecording: {
    width: SIZE * 0.32,
    height: SIZE * 0.32,
    borderRadius: radii.s,
  },
  label: { ...type.bodyStrong, color: colors.textDim, marginTop: 16 },
});
