import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AudioPlayer } from '@/components/AudioPlayer';
import { CorrectionModal, type CorrectionChoice } from '@/components/CorrectionModal';
import { ProbabilityBarChart } from '@/components/ProbabilityBarChart';
import { deleteEvent, getEvent, insertCorrection, listCorrections } from '@/db/queries';
import { STAGE1_LABELS, type CorrectionRow, type EventRow, type Stage1Label, type Stage2Label } from '@/db/types';
import { shareClip } from '@/export/exporter';
import { formatLabel, STAGE1_COLOR, STAGE1_DISPLAY, STAGE2_DISPLAY } from '@/ml/labels';
import type { RootStackParamList } from '@/navigation/types';
import { deleteClip } from '@/storage/clips';
import { colors, radii, spacing, type } from '@/theme';
import { formatDuration, formatTimestamp } from '@/util/time';

type Nav = NativeStackNavigationProp<RootStackParamList, 'EventDetail'>;
type RP = RouteProp<RootStackParamList, 'EventDetail'>;

interface Parsed {
  stage1: Record<string, number>;
  stage2: Record<string, number> | null;
}

export function EventDetailScreen() {
  const navigation = useNavigation<Nav>();
  const { eventId } = useRoute<RP>().params;
  const [event, setEvent] = useState<EventRow | null>(null);
  const [corrections, setCorrections] = useState<CorrectionRow[]>([]);
  const [correctionOpen, setCorrectionOpen] = useState(false);

  const load = useCallback(async () => {
    const e = await getEvent(eventId);
    setEvent(e);
    if (e) setCorrections(await listCorrections(e.id));
  }, [eventId]);

  useEffect(() => { void load(); }, [load]);

  if (!event) {
    return (
      <View style={styles.center}>
        <Text style={styles.dim}>Loading…</Text>
      </View>
    );
  }

  const parsed = safeParse(event.full_probs_json);
  const latestCorrection = corrections[0]?.corrected_label;
  const displayLabel = latestCorrection ?? formatLabel(event.label_stage1, event.label_stage2, event.confidence);

  const onDelete = () => {
    Alert.alert(
      'Delete this recording?',
      'The clip and event row will be removed permanently.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (event.clip_path) await deleteClip(event.clip_path);
            await deleteEvent(event.id);
            navigation.goBack();
          },
        },
      ]
    );
  };

  const submitCorrection = async (choice: CorrectionChoice, note: string) => {
    const original = formatLabel(event.label_stage1, event.label_stage2, event.confidence);
    const corrected =
      choice.kind === 'stage1'
        ? STAGE1_DISPLAY[choice.value]
        : `Cry · ${STAGE2_DISPLAY[choice.reason]}`;
    await insertCorrection(event.id, original, corrected, note || null);
    setCorrectionOpen(false);
    await load();
  };

  const shareThis = async () => {
    if (!event.clip_path) {
      Alert.alert('No clip', 'This event has no audio clip on disk anymore.');
      return;
    }
    try {
      await shareClip(event.clip_path);
    } catch (e) {
      Alert.alert('Share failed', String((e as Error).message ?? e));
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.card}>
        <View style={[styles.tag, { backgroundColor: STAGE1_COLOR[event.label_stage1] }]}>
          <Text style={styles.tagText}>{STAGE1_DISPLAY[event.label_stage1]}</Text>
        </View>
        <Text style={styles.h2}>{displayLabel}</Text>
        <Text style={styles.meta}>
          {formatTimestamp(event.recorded_at)} · {formatDuration(event.duration_ms)} · model {event.model_version}
        </Text>
        {latestCorrection && (
          <Text style={styles.correctedNote}>
            Corrected from "{formatLabel(event.label_stage1, event.label_stage2, event.confidence)}"
          </Text>
        )}
      </View>

      {event.clip_path ? (
        <AudioPlayer uri={event.clip_path} />
      ) : (
        <Text style={styles.dim}>Clip no longer on disk (retention or manual delete).</Text>
      )}

      {parsed && (
        <ProbabilityBarChart
          title="Sound type"
          probs={parsed.stage1}
          displayMap={STAGE1_DISPLAY}
          highlightKey={event.label_stage1}
          colorMap={STAGE1_COLOR}
        />
      )}

      {parsed?.stage2 && (
        <ProbabilityBarChart
          title="Cry reason"
          probs={parsed.stage2}
          displayMap={STAGE2_DISPLAY}
          highlightKey={
            event.label_stage2 && event.label_stage2 !== 'unsure' ? event.label_stage2 : undefined
          }
        />
      )}

      <View style={styles.actions}>
        <Pressable style={[styles.actionBtn, styles.secondary]} onPress={() => setCorrectionOpen(true)}>
          <Text style={styles.secondaryText}>Was this wrong?</Text>
        </Pressable>
        {event.clip_path && (
          <Pressable style={[styles.actionBtn, styles.secondary]} onPress={shareThis}>
            <Text style={styles.secondaryText}>Share clip</Text>
          </Pressable>
        )}
      </View>

      <Pressable style={[styles.actionBtn, styles.destructive]} onPress={onDelete}>
        <Text style={styles.destructiveText}>Delete this recording</Text>
      </Pressable>

      {corrections.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.h3}>Correction history</Text>
          {corrections.map((c) => (
            <View key={c.id} style={styles.correctionRow}>
              <Text style={styles.correctionLabel}>
                {c.original_label} → {c.corrected_label}
              </Text>
              {c.note && <Text style={styles.correctionNote}>"{c.note}"</Text>}
              <Text style={styles.correctionTime}>{formatTimestamp(c.corrected_at)}</Text>
            </View>
          ))}
        </View>
      )}

      <CorrectionModal
        visible={correctionOpen}
        originalLabel={displayLabel}
        onClose={() => setCorrectionOpen(false)}
        onSubmit={submitCorrection}
      />
    </ScrollView>
  );
}

function safeParse(s: string): Parsed | null {
  try {
    const obj = JSON.parse(s);
    if (obj && typeof obj === 'object') {
      return { stage1: obj.stage1 ?? {}, stage2: obj.stage2 ?? null };
    }
  } catch {
    // ignore
  }
  return null;
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, padding: spacing.l, gap: spacing.l, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  dim: { ...type.body, color: colors.textDim },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.l,
    padding: spacing.l,
    gap: spacing.s,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tag: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
  },
  tagText: { ...type.small, color: '#0b0d12', fontWeight: '700' },
  h2: { ...type.h2, color: colors.text },
  h3: { ...type.h3, color: colors.text },
  meta: { ...type.small, color: colors.textDim },
  correctedNote: { ...type.small, color: colors.warning, marginTop: 4 },
  actions: { flexDirection: 'row', gap: spacing.s },
  actionBtn: { flex: 1, paddingVertical: spacing.m, borderRadius: radii.m, alignItems: 'center' },
  secondary: { backgroundColor: colors.surfaceElevated },
  secondaryText: { ...type.bodyStrong, color: colors.textDim },
  destructive: { backgroundColor: '#3a1a1a' },
  destructiveText: { ...type.bodyStrong, color: colors.recording },
  correctionRow: { gap: 2 },
  correctionLabel: { ...type.body, color: colors.text },
  correctionNote: { ...type.small, color: colors.textDim, fontStyle: 'italic' },
  correctionTime: { ...type.small, color: colors.textFaint },
});
