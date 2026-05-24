import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { exportEventsJson, shareFile } from '@/export/exporter';
import { colors, radii, spacing, type } from '@/theme';
import { daysAgo } from '@/util/time';

export function ExportScreen() {
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      Alert.alert('Export failed', String((e as Error).message ?? e));
    } finally {
      setBusy(null);
    }
  };

  const exportToday = () =>
    run('today', async () => {
      const path = await exportEventsJson(daysAgo(1));
      await shareFile(path);
    });

  const exportWeek = () =>
    run('week', async () => {
      const path = await exportEventsJson(daysAgo(7));
      await shareFile(path);
    });

  const exportAll = () =>
    run('all', async () => {
      const path = await exportEventsJson(null);
      await shareFile(path);
    });

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Text style={styles.intro}>
        Exports go through the Android share sheet. You pick where they end up — Drive, email,
        Bluetooth, your own choice. The app never sends them automatically.
      </Text>

      <Card>
        <Item
          label="Export today's recordings"
          description="JSON with events, corrections, full probability distributions. No audio."
          busy={busy === 'today'}
          onPress={exportToday}
        />
        <Item
          label="Export last 7 days"
          description="Same JSON, just the last week."
          busy={busy === 'week'}
          onPress={exportWeek}
        />
        <Item
          label="Export everything"
          description="All events across all time."
          busy={busy === 'all'}
          onPress={exportAll}
        />
      </Card>

      <Text style={styles.footer}>
        To export a single clip's audio, open the event in History and tap "Share clip."
      </Text>
    </ScrollView>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

function Item({
  label,
  description,
  busy,
  onPress,
}: {
  label: string;
  description: string;
  busy: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} disabled={busy} style={styles.item}>
      <View style={{ flex: 1 }}>
        <Text style={styles.itemLabel}>{label}</Text>
        <Text style={styles.itemDesc}>{description}</Text>
      </View>
      <Text style={styles.cta}>{busy ? '…' : 'Share'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: spacing.l, gap: spacing.l, backgroundColor: colors.bg, flexGrow: 1 },
  intro: { ...type.body, color: colors.text, lineHeight: 22 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.l,
    borderWidth: 1,
    borderColor: colors.border,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.m,
    gap: spacing.m,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemLabel: { ...type.bodyStrong, color: colors.text },
  itemDesc: { ...type.small, color: colors.textDim, marginTop: 2 },
  cta: { ...type.bodyStrong, color: colors.accent },
  footer: { ...type.small, color: colors.textDim, textAlign: 'center' },
});
