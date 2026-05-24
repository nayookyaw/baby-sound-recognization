import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AudioPlayer } from '@/components/AudioPlayer';
import { CorrectionModal, type CorrectionChoice } from '@/components/CorrectionModal';
import { ProbabilityBarChart } from '@/components/ProbabilityBarChart';
import { insertCorrection, insertEvent } from '@/db/queries';
import type { InferenceResult } from '@/db/types';
import { runInference } from '@/ml/inference';
import { formatLabel, STAGE1_COLOR, STAGE1_DISPLAY, STAGE2_DISPLAY } from '@/ml/labels';
import type { RootStackParamList } from '@/navigation/types';
import { clipPathFor, deleteClip, moveClipInto } from '@/storage/clips';
import { readPrefs } from '@/storage/prefs';
import { colors, radii, spacing, type } from '@/theme';
import { formatDuration } from '@/util/time';
import { newEventId } from '@/util/id';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Result'>;
type RP = RouteProp<RootStackParamList, 'Result'>;

export function ResultScreen() {
  const navigation = useNavigation<Nav>();
  const { clipUri, durationMs } = useRoute<RP>().params;
  const [result, setResult] = useState<InferenceResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedEventId, setSavedEventId] = useState<string | null>(null);
  const [correctionOpen, setCorrectionOpen] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const prefs = await readPrefs();
        const t0 = Date.now();
        const r = await runInference({
          clipPath: clipUri,
          durationMs,
          unsureThreshold: prefs.unsureThreshold,
        });
        const elapsed = Date.now() - t0;
        setResult({ ...r, latency_ms: r.latency_ms || elapsed });
      } catch (e) {
        setError(String((e as Error).message ?? e));
      }
    })();
  }, [clipUri, durationMs]);

  const onSave = async () => {
    if (!result) return;
    const id = newEventId();
    const dest = clipPathFor(id);
    try {
      await moveClipInto(clipUri, dest);
    } catch (e) {
      Alert.alert('Could not save clip', String((e as Error).message ?? e));
      return;
    }
    await insertEvent({
      id,
      recordedAt: Date.now() - durationMs,
      durationMs,
      result,
      clipPath: dest,
    });
    setSavedEventId(id);
  };

  const onDiscard = async () => {
    await deleteClip(clipUri);
    navigation.goBack();
  };

  const submitCorrection = async (choice: CorrectionChoice, note: string) => {
    if (!result || !savedEventId) return;
    const original = formatLabel(result.label_stage1, result.label_stage2, result.confidence);
    const corrected =
      choice.kind === 'stage1'
        ? STAGE1_DISPLAY[choice.value]
        : `Cry · ${STAGE2_DISPLAY[choice.reason]}`;
    await insertCorrection(savedEventId, original, corrected, note || null);
    setCorrectionOpen(false);
    Alert.alert('Saved', 'Correction recorded. The displayed label is updated.');
  };

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>Couldn't analyze this clip</Text>
        <Text style={styles.errorBody}>{error}</Text>
        <Pressable style={styles.actionBtnPrimary} onPress={() => navigation.goBack()}>
          <Text style={styles.actionTextPrimary}>Back</Text>
        </Pressable>
      </View>
    );
  }

  if (!result) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.analyzing}>Analyzing…</Text>
      </View>
    );
  }

  const headline = formatLabel(result.label_stage1, result.label_stage2, result.confidence);

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.headerCard}>
        <View style={[styles.tag, { backgroundColor: STAGE1_COLOR[result.label_stage1] }]}>
          <Text style={styles.tagText}>{STAGE1_DISPLAY[result.label_stage1]}</Text>
        </View>
        <Text style={styles.headline}>{headline}</Text>
        <Text style={styles.meta}>
          Duration: {formatDuration(durationMs)} · model {result.model_version} · {result.latency_ms} ms
        </Text>
      </View>

      <AudioPlayer uri={clipUri} />

      <ProbabilityBarChart
        title="Sound type"
        probs={result.stage1_probs}
        displayMap={STAGE1_DISPLAY}
        highlightKey={result.label_stage1}
        colorMap={STAGE1_COLOR}
      />

      {result.stage2_probs && (
        <ProbabilityBarChart
          title="Cry reason"
          probs={result.stage2_probs}
          displayMap={STAGE2_DISPLAY}
          highlightKey={result.label_stage2 && result.label_stage2 !== 'unsure' ? result.label_stage2 : undefined}
        />
      )}

      {!savedEventId ? (
        <View style={styles.actions}>
          <Pressable style={[styles.actionBtn, styles.actionBtnSecondary]} onPress={onDiscard}>
            <Text style={styles.actionTextSecondary}>Discard</Text>
          </Pressable>
          <Pressable style={[styles.actionBtn, styles.actionBtnPrimary]} onPress={onSave}>
            <Text style={styles.actionTextPrimary}>Save</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.actions}>
          <Pressable
            style={[styles.actionBtn, styles.actionBtnSecondary]}
            onPress={() => setCorrectionOpen(true)}
          >
            <Text style={styles.actionTextSecondary}>Was this wrong?</Text>
          </Pressable>
          <Pressable
            style={[styles.actionBtn, styles.actionBtnPrimary]}
            onPress={() => navigation.popToTop()}
          >
            <Text style={styles.actionTextPrimary}>Done</Text>
          </Pressable>
        </View>
      )}

      <CorrectionModal
        visible={correctionOpen}
        originalLabel={headline}
        onClose={() => setCorrectionOpen(false)}
        onSubmit={submitCorrection}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexGrow: 1,
    padding: spacing.l,
    gap: spacing.l,
    backgroundColor: colors.bg,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.m, backgroundColor: colors.bg },
  analyzing: { ...type.body, color: colors.textDim },
  errorTitle: { ...type.h2, color: colors.recording },
  errorBody: { ...type.body, color: colors.textDim, textAlign: 'center', paddingHorizontal: spacing.l },
  headerCard: {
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
  headline: { ...type.h2, color: colors.text },
  meta: { ...type.small, color: colors.textDim },
  actions: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
  actionBtn: {
    flex: 1,
    paddingVertical: spacing.m,
    borderRadius: radii.m,
    alignItems: 'center',
  },
  actionBtnPrimary: { backgroundColor: colors.accent },
  actionBtnSecondary: { backgroundColor: colors.surfaceElevated },
  actionTextPrimary: { ...type.bodyStrong, color: '#0b0d12' },
  actionTextSecondary: { ...type.bodyStrong, color: colors.textDim },
});
