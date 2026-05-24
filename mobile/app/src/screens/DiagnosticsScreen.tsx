import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import modelsManifest from '../../assets/models/models.json';

import { getCountsByLabel } from '@/db/queries';
import { exportDiagnosticsJson, shareFile, type DiagnosticsCounters } from '@/export/exporter';
import { totalClipBytes } from '@/storage/clips';
import { colors, radii, spacing, type } from '@/theme';

export function DiagnosticsScreen() {
  const [counters, setCounters] = useState<DiagnosticsCounters | null>(null);

  useEffect(() => {
    void (async () => {
      const byLabel = await getCountsByLabel();
      const total = Object.values(byLabel).reduce((a, b) => a + b, 0);
      const bytes = await totalClipBytes();
      setCounters({
        totalEvents: total,
        totalClipBytes: bytes,
        byLabel,
        modelVersion: (modelsManifest as { model_version?: string }).model_version ?? 'unknown',
        appVersion: '0.1.0',
      });
    })();
  }, []);

  const share = async () => {
    if (!counters) return;
    try {
      const path = await exportDiagnosticsJson(counters);
      await shareFile(path);
    } catch (e) {
      Alert.alert('Share failed', String((e as Error).message ?? e));
    }
  };

  if (!counters) {
    return (
      <View style={styles.center}>
        <Text style={styles.dim}>Loading…</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Text style={styles.intro}>
        Counters only — no audio, no event content, no labels of specific clips. You can share this
        with the developer via the Android share sheet.
      </Text>

      <Card title="App">
        <KV k="App version" v={counters.appVersion} />
        <KV k="Model version" v={counters.modelVersion} />
      </Card>

      <Card title="Storage">
        <KV k="Total clips on disk" v={`${(counters.totalClipBytes / 1024).toFixed(1)} KB`} />
        <KV k="Total events" v={String(counters.totalEvents)} />
      </Card>

      <Card title="Events by label">
        {Object.entries(counters.byLabel).map(([k, v]) => (
          <KV key={k} k={k} v={String(v)} />
        ))}
      </Card>

      <Pressable style={styles.btn} onPress={share}>
        <Text style={styles.btnText}>Share diagnostics JSON</Text>
      </Pressable>
    </ScrollView>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvKey}>{k}</Text>
      <Text style={styles.kvVal}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: spacing.l, gap: spacing.l, backgroundColor: colors.bg, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  dim: { ...type.body, color: colors.textDim },
  intro: { ...type.small, color: colors.textDim, lineHeight: 18 },
  sectionTitle: { ...type.h3, color: colors.text, marginBottom: spacing.s, marginLeft: spacing.s },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.l,
    borderWidth: 1,
    borderColor: colors.border,
  },
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: spacing.m,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  kvKey: { ...type.body, color: colors.textDim },
  kvVal: { ...type.bodyStrong, color: colors.text, fontVariant: ['tabular-nums'] },
  btn: {
    backgroundColor: colors.accent,
    paddingVertical: spacing.m,
    borderRadius: radii.m,
    alignItems: 'center',
  },
  btnText: { ...type.bodyStrong, color: '#0b0d12' },
});
