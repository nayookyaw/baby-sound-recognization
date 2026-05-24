import { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { STAGE1_LABELS, STAGE2_LABELS, type Stage1Label, type Stage2Label } from '@/db/types';
import { STAGE1_DISPLAY, STAGE2_DISPLAY } from '@/ml/labels';
import { colors, radii, spacing, type } from '@/theme';

export type CorrectionChoice =
  | { kind: 'stage1'; value: Stage1Label }
  | { kind: 'cry'; reason: Stage2Label };

export interface CorrectionModalProps {
  visible: boolean;
  originalLabel: string;
  onClose: () => void;
  onSubmit: (choice: CorrectionChoice, note: string) => void;
}

export function CorrectionModal({ visible, originalLabel, onClose, onSubmit }: CorrectionModalProps) {
  const [choice, setChoice] = useState<CorrectionChoice | null>(null);
  const [note, setNote] = useState('');

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>What was it really?</Text>
          <Text style={styles.subtitle}>Original: {originalLabel}</Text>
          <ScrollView contentContainerStyle={styles.scroll}>
            <Text style={styles.sectionTitle}>Sound type</Text>
            <View style={styles.options}>
              {STAGE1_LABELS.map((c) => {
                const selected = choice?.kind === 'stage1' && choice.value === c;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setChoice({ kind: 'stage1', value: c })}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                      {STAGE1_DISPLAY[c]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionTitle}>… or cry reason</Text>
            <View style={styles.options}>
              {STAGE2_LABELS.map((c) => {
                const selected = choice?.kind === 'cry' && choice.reason === c;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setChoice({ kind: 'cry', reason: c })}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                      Cry · {STAGE2_DISPLAY[c]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionTitle}>Note (optional)</Text>
            <TextInput
              style={styles.input}
              value={note}
              onChangeText={setNote}
              multiline
              placeholder="e.g. just finished feeding"
              placeholderTextColor={colors.textFaint}
            />
          </ScrollView>

          <View style={styles.actions}>
            <Pressable onPress={onClose} style={[styles.actionBtn, styles.cancel]}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => choice && onSubmit(choice, note)}
              disabled={!choice}
              style={[styles.actionBtn, styles.submit, !choice && styles.submitDisabled]}
            >
              <Text style={styles.submitText}>Save correction</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.m,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '85%',
    backgroundColor: colors.surface,
    borderRadius: radii.l,
    padding: spacing.l,
    gap: spacing.s,
  },
  title: { ...type.h2, color: colors.text },
  subtitle: { ...type.small, color: colors.textDim, marginBottom: spacing.s },
  scroll: { gap: spacing.s, paddingBottom: spacing.s },
  sectionTitle: { ...type.bodyStrong, color: colors.text, marginTop: spacing.s },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  chip: {
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceElevated,
  },
  chipSelected: { borderColor: colors.accent, backgroundColor: '#1c2840' },
  chipText: { ...type.small, color: colors.textDim },
  chipTextSelected: { color: colors.text, fontWeight: '600' },
  input: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.m,
    padding: spacing.m,
    color: colors.text,
    minHeight: 64,
  },
  actions: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
  actionBtn: {
    flex: 1,
    paddingVertical: spacing.m,
    borderRadius: radii.m,
    alignItems: 'center',
  },
  cancel: { backgroundColor: colors.surfaceElevated },
  cancelText: { ...type.bodyStrong, color: colors.textDim },
  submit: { backgroundColor: colors.accent },
  submitDisabled: { opacity: 0.4 },
  submitText: { ...type.bodyStrong, color: '#0b0d12' },
});
