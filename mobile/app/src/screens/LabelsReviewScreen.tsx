import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { AudioPlayer } from '@/components/AudioPlayer';
import { getDb } from '@/db';
import { insertCorrection } from '@/db/queries';
import {
  STAGE1_LABELS,
  STAGE2_LABELS,
  type EventRow,
  type Stage1Label,
  type Stage2Label,
} from '@/db/types';
import { formatLabel, STAGE1_DISPLAY, STAGE2_DISPLAY } from '@/ml/labels';
import { readPrefs } from '@/storage/prefs';
import { colors, radii, spacing, type } from '@/theme';

export function LabelsReviewScreen() {
  const [events, setEvents] = useState<EventRow[]>([]);

  const load = useCallback(async () => {
    const prefs = await readPrefs();
    const db = await getDb();
    const rows = await db.getAllAsync<EventRow>(
      `SELECT * FROM events
       WHERE label_stage2 = 'unsure' OR confidence < ?
       ORDER BY recorded_at DESC
       LIMIT 100`,
      prefs.unsureThreshold
    );
    setEvents(rows);
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const correctStage1 = async (event: EventRow, target: Stage1Label) => {
    const original = formatLabel(event.label_stage1, event.label_stage2, event.confidence);
    await insertCorrection(event.id, original, STAGE1_DISPLAY[target], null);
    await load();
  };

  const correctStage2 = async (event: EventRow, target: Stage2Label) => {
    const original = formatLabel(event.label_stage1, event.label_stage2, event.confidence);
    await insertCorrection(event.id, original, `Cry · ${STAGE2_DISPLAY[target]}`, null);
    await load();
  };

  return (
    <FlatList
      data={events}
      keyExtractor={(e) => e.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <Text style={styles.header}>
          {events.length} events flagged as unsure or low-confidence
        </Text>
      }
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Nothing to review</Text>
          <Text style={styles.emptyBody}>
            Low-confidence and "unsure" events will appear here for quick correction.
          </Text>
        </View>
      }
      renderItem={({ item }) => (
        <View style={styles.card}>
          <Text style={styles.cardHeading}>
            {formatLabel(item.label_stage1, item.label_stage2, item.confidence)}
          </Text>
          {item.clip_path ? (
            <AudioPlayer uri={item.clip_path} />
          ) : (
            <Text style={styles.dim}>Clip no longer on disk.</Text>
          )}
          <Text style={styles.section}>Mark as:</Text>
          <View style={styles.chipRow}>
            {STAGE1_LABELS.map((c) => (
              <Pressable key={c} style={styles.chip} onPress={() => correctStage1(item, c)}>
                <Text style={styles.chipText}>{STAGE1_DISPLAY[c]}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.section}>If cry, reason:</Text>
          <View style={styles.chipRow}>
            {STAGE2_LABELS.map((c) => (
              <Pressable key={c} style={styles.chip} onPress={() => correctStage2(item, c)}>
                <Text style={styles.chipText}>{STAGE2_DISPLAY[c]}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: spacing.m, gap: spacing.m, paddingBottom: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  header: { ...type.small, color: colors.textDim, marginBottom: spacing.s },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.l,
    padding: spacing.m,
    gap: spacing.s,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeading: { ...type.bodyStrong, color: colors.text },
  dim: { ...type.small, color: colors.textDim },
  section: { ...type.small, color: colors.textDim, marginTop: spacing.s },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  chip: {
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipText: { ...type.small, color: colors.text },
  empty: { padding: spacing.xl, alignItems: 'center', gap: spacing.s },
  emptyTitle: { ...type.h3, color: colors.text },
  emptyBody: { ...type.body, color: colors.textDim, textAlign: 'center' },
});
