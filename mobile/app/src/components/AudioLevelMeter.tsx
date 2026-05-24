import { StyleSheet, View } from 'react-native';

import { colors, radii } from '@/theme';

export interface AudioLevelMeterProps {
  level: number;
  bars?: number;
}

export function AudioLevelMeter({ level, bars = 24 }: AudioLevelMeterProps) {
  const lit = Math.round(Math.min(1, Math.max(0, level)) * bars);
  return (
    <View style={styles.row}>
      {Array.from({ length: bars }).map((_, i) => {
        const active = i < lit;
        const hue = i < bars * 0.6 ? colors.success : i < bars * 0.85 ? colors.warning : colors.recording;
        return (
          <View
            key={i}
            style={[
              styles.bar,
              { backgroundColor: active ? hue : colors.border, height: 6 + (i / bars) * 18 },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 3,
    height: 32,
  },
  bar: {
    width: 4,
    borderRadius: radii.s,
  },
});
