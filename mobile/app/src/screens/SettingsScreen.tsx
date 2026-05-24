import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { resetDb } from '@/db';
import type { RootStackParamList } from '@/navigation/types';
import { wipeAllClips } from '@/storage/clips';
import { readPrefs, writePref, type AppPrefs } from '@/storage/prefs';
import { colors, radii, spacing, type } from '@/theme';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const DURATION_OPTIONS = [15, 30, 60];
const RETENTION_OPTIONS = [7, 30, 90, 3650];
const THRESHOLD_OPTIONS = [0.35, 0.55, 0.7, 0.85];

export function SettingsScreen() {
  const navigation = useNavigation<Nav>();
  const [prefs, setPrefs] = useState<AppPrefs | null>(null);
  const [dobDraft, setDobDraft] = useState('');
  const [nameDraft, setNameDraft] = useState('');
  const [versionTaps, setVersionTaps] = useState(0);

  useEffect(() => {
    void (async () => {
      const p = await readPrefs();
      setPrefs(p);
      setDobDraft(p.babyDob ?? '');
      setNameDraft(p.babyName ?? '');
    })();
  }, []);

  if (!prefs) return <View style={styles.center}><Text style={styles.dim}>Loading…</Text></View>;

  const update = async <K extends keyof AppPrefs>(key: K, value: AppPrefs[K]) => {
    await writePref(key, value);
    setPrefs({ ...prefs, [key]: value });
  };

  const tapVersion = () => {
    const next = versionTaps + 1;
    setVersionTaps(next);
    if (next >= 5) {
      setVersionTaps(0);
      navigation.navigate('Diagnostics');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Section title="Recording">
        <Row label="Max recording length">
          <SegmentedControl
            options={DURATION_OPTIONS}
            value={prefs.maxRecordingSeconds}
            renderLabel={(v) => `${v}s`}
            onChange={(v) => void update('maxRecordingSeconds', v)}
          />
        </Row>
        <Row label="Auto-stop on silence">
          <Switch
            value={prefs.autoStopOnSilence}
            onValueChange={(v) => void update('autoStopOnSilence', v)}
          />
        </Row>
      </Section>

      <Section title="Classification">
        <Row label="Cry-reason confidence threshold">
          <SegmentedControl
            options={THRESHOLD_OPTIONS}
            value={prefs.unsureThreshold}
            renderLabel={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => void update('unsureThreshold', v)}
          />
        </Row>
        <Text style={styles.help}>
          Below this confidence, the cry reason is shown as "unsure" rather than guessing.
        </Text>
      </Section>

      <Section title="Storage">
        <Row label="Keep clips for">
          <SegmentedControl
            options={RETENTION_OPTIONS}
            value={prefs.retentionDays}
            renderLabel={(v) => (v >= 3650 ? 'Forever' : `${v}d`)}
            onChange={(v) => void update('retentionDays', v)}
          />
        </Row>
      </Section>

      <Section title="Baby">
        <Row label="Date of birth (YYYY-MM-DD)">
          <TextInput
            style={styles.input}
            value={dobDraft}
            onChangeText={setDobDraft}
            onBlur={() => void update('babyDob', dobDraft || null)}
            placeholder="2025-06-12"
            placeholderTextColor={colors.textFaint}
          />
        </Row>
        <Row label="Name">
          <TextInput
            style={styles.input}
            value={nameDraft}
            onChangeText={setNameDraft}
            onBlur={() => void update('babyName', nameDraft || null)}
            placeholder="Sam"
            placeholderTextColor={colors.textFaint}
          />
        </Row>
      </Section>

      <Section title="Privacy & data">
        <ActionRow
          label="Export everything"
          onPress={() => navigation.navigate('Export')}
        />
        <ActionRow
          label="Review unsure / low-confidence events"
          onPress={() => navigation.navigate('LabelsReview')}
        />
        <ActionRow
          label="Delete all clips"
          danger
          onPress={() => {
            Alert.alert(
              'Delete all clips?',
              'Audio files are removed. Event metadata stays. This cannot be undone.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    const n = await wipeAllClips();
                    Alert.alert('Done', `${n} files removed.`);
                  },
                },
              ]
            );
          }}
        />
        <ActionRow
          label="Reset app"
          danger
          onPress={() => {
            Alert.alert(
              'Reset app?',
              'Drops every event, clip, and preference. Returns to first-run setup.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Reset',
                  style: 'destructive',
                  onPress: async () => {
                    await wipeAllClips();
                    await resetDb();
                    Alert.alert('Reset complete', 'Please relaunch the app.');
                  },
                },
              ]
            );
          }}
        />
      </Section>

      <Pressable onPress={tapVersion} style={styles.versionWrap}>
        <Text style={styles.version}>baby-sound-recognition v0.1.0</Text>
      </Pressable>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowValue}>{children}</View>
    </View>
  );
}

function ActionRow({
  label,
  onPress,
  danger,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable style={styles.actionRow} onPress={onPress}>
      <Text style={[styles.actionLabel, danger && styles.actionDanger]}>{label}</Text>
    </Pressable>
  );
}

function SegmentedControl<T extends string | number>({
  options,
  value,
  renderLabel,
  onChange,
}: {
  options: readonly T[];
  value: T;
  renderLabel: (v: T) => string;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.segmented}>
      {options.map((o) => {
        const active = o === value;
        return (
          <Pressable
            key={String(o)}
            onPress={() => onChange(o)}
            style={[styles.segment, active && styles.segmentActive]}
          >
            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
              {renderLabel(o)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: spacing.m, gap: spacing.l, backgroundColor: colors.bg, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  dim: { ...type.body, color: colors.textDim },
  section: { gap: spacing.s },
  sectionTitle: { ...type.h3, color: colors.text, marginLeft: spacing.s },
  sectionBody: {
    backgroundColor: colors.surface,
    borderRadius: radii.l,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.m,
  },
  rowLabel: { ...type.body, color: colors.text, flexShrink: 1 },
  rowValue: { },
  help: { ...type.small, color: colors.textDim, padding: spacing.m, paddingTop: 0 },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.pill,
    padding: 2,
  },
  segment: {
    paddingHorizontal: spacing.m,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  segmentActive: { backgroundColor: colors.accent },
  segmentText: { ...type.small, color: colors.textDim },
  segmentTextActive: { color: '#0b0d12', fontWeight: '700' },
  input: {
    minWidth: 140,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.m,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
    color: colors.text,
  },
  actionRow: {
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  actionLabel: { ...type.body, color: colors.text },
  actionDanger: { color: colors.recording },
  versionWrap: { alignItems: 'center', paddingVertical: spacing.l },
  version: { ...type.small, color: colors.textFaint },
});
