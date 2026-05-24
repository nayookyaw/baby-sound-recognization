import { StyleSheet, Text, View } from 'react-native';

import { colors, radii, type } from '@/theme';

export interface ProbabilityBarChartProps {
  title: string;
  probs: Record<string, number>;
  displayMap?: Record<string, string>;
  highlightKey?: string | null;
  colorMap?: Record<string, string>;
}

export function ProbabilityBarChart({
  title,
  probs,
  displayMap,
  highlightKey,
  colorMap,
}: ProbabilityBarChartProps) {
  const entries = Object.entries(probs).sort(([, a], [, b]) => b - a);
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      {entries.map(([key, val]) => {
        const isTop = highlightKey ? key === highlightKey : false;
        const color = colorMap?.[key] ?? (isTop ? colors.accent : colors.border);
        return (
          <View key={key} style={styles.row}>
            <Text style={[styles.label, isTop && styles.labelTop]}>
              {displayMap?.[key] ?? key}
            </Text>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round(val * 100)}%`, backgroundColor: color }]} />
            </View>
            <Text style={[styles.pct, isTop && styles.pctTop]}>{Math.round(val * 100)}%</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  title: { ...type.h3, color: colors.text, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { ...type.small, color: colors.textDim, width: 110 },
  labelTop: { color: colors.text, fontWeight: '600' },
  track: {
    flex: 1,
    height: 10,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radii.pill },
  pct: { ...type.small, color: colors.textDim, width: 44, textAlign: 'right' },
  pctTop: { color: colors.text, fontWeight: '600' },
});
