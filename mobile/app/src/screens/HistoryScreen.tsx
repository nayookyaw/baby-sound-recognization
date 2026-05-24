import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { listEvents } from '@/db/queries';
import { STAGE1_LABELS, type EventRow, type Stage1Label } from '@/db/types';
import { formatLabel, STAGE1_COLOR, STAGE1_DISPLAY } from '@/ml/labels';
import type { RootStackParamList } from '@/navigation/types';
import { colors, radii, spacing, type } from '@/theme';
import { formatDuration, formatTimestamp } from '@/util/time';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function HistoryScreen() {
  const navigation = useNavigation<Nav>();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [filter, setFilter] = useState<Stage1Label | null>(null);

  const load = useCallback(async () => {
    const rows = await listEvents({ label: filter ?? undefined, limit: 200 });
    setEvents(rows);
  }, [filter]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <View style={styles.wrap}>
      <View style={styles.filterRow}>
        <FilterChip label="All" active={filter === null} onPress={() => setFilter(null)} />
        {STAGE1_LABELS.map((c) => (
          <FilterChip
            key={c}
            label={STAGE1_DISPLAY[c]}
            color={STAGE1_COLOR[c]}
            active={filter === c}
            onPress={() => setFilter(c)}
          />
        ))}
      </View>

      <FlatList
        data={events}
        keyExtractor={(e) => e.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No recordings yet</Text>
            <Text style={styles.emptyBody}>
              Tap the record button on the home screen to capture one.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.row}
            onPress={() => navigation.navigate('EventDetail', { eventId: item.id })}
          >
            <View
              style={[styles.dot, { backgroundColor: STAGE1_COLOR[item.label_stage1] }]}
            />
            <View style={styles.rowText}>
              <Text style={styles.rowLabel} numberOfLines={1}>
                {formatLabel(item.label_stage1, item.label_stage2, item.confidence)}
              </Text>
              <Text style={styles.rowMeta}>
                {formatTimestamp(item.recorded_at)} · {formatDuration(item.duration_ms)}
              </Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

function FilterChip({
  label,
  active,
  color,
  onPress,
}: {
  label: string;
  active: boolean;
  color?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && (color ? { borderColor: color } : styles.chipActive)]}
    >
      {color && <View style={[styles.chipDot, { backgroundColor: color }]} />}
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.s,
    padding: spacing.m,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.m,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: { borderColor: colors.accent },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { ...type.small, color: colors.textDim },
  chipTextActive: { color: colors.text, fontWeight: '600' },
  list: { padding: spacing.m, gap: spacing.s, paddingBottom: spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    backgroundColor: colors.surface,
    padding: spacing.m,
    borderRadius: radii.m,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  rowText: { flex: 1 },
  rowLabel: { ...type.bodyStrong, color: colors.text },
  rowMeta: { ...type.small, color: colors.textDim, marginTop: 2 },
  empty: { padding: spacing.xl, alignItems: 'center', gap: spacing.s },
  emptyTitle: { ...type.h3, color: colors.text },
  emptyBody: { ...type.body, color: colors.textDim, textAlign: 'center' },
});
