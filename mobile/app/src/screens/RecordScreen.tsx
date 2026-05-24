import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AudioLevelMeter } from '@/components/AudioLevelMeter';
import { RecordButton } from '@/components/RecordButton';
import {
  RECORDING_OPTIONS,
  configureAudioMode,
  ensureMicPermission,
  meterDbToLinear,
} from '@/audio/recorder';
import { listEvents } from '@/db/queries';
import type { EventRow } from '@/db/types';
import { formatLabel, STAGE1_COLOR } from '@/ml/labels';
import type { RootStackParamList } from '@/navigation/types';
import { enforceRetentionIfDue } from '@/retention/enforce';
import { readPrefs, type AppPrefs } from '@/storage/prefs';
import { colors, radii, spacing, type } from '@/theme';
import { formatDuration, formatShortTime } from '@/util/time';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Tabs'>;

const SILENCE_DB_THRESHOLD = -40;
const SILENCE_MS_TO_AUTOSTOP = 2000;
const MIN_RECORD_MS_FOR_AUTOSTOP = 3000;
const STATE_POLL_MS = 100;

export function RecordScreen() {
  const navigation = useNavigation<Nav>();
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(recorder, STATE_POLL_MS);

  const [isBusy, setIsBusy] = useState(false);
  const [lastEvent, setLastEvent] = useState<EventRow | null>(null);
  const [prefs, setPrefs] = useState<AppPrefs | null>(null);
  const silenceStartRef = useRef<number | null>(null);
  const stoppingRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      void refreshLast();
      void enforceRetentionIfDue();
    }, [])
  );

  useEffect(() => {
    void (async () => setPrefs(await readPrefs()))();
  }, []);

  const refreshLast = async () => {
    const [latest] = await listEvents({ limit: 1 });
    setLastEvent(latest ?? null);
  };

  const durationMs = readDurationMs(recorderState);
  const meteringDb = recorderState.metering ?? -160;
  const level = meterDbToLinear(meteringDb);
  const isRecording = recorderState.isRecording;

  useEffect(() => {
    if (!isRecording || !prefs || stoppingRef.current) return;

    if (prefs.autoStopOnSilence && durationMs >= MIN_RECORD_MS_FOR_AUTOSTOP) {
      if (meteringDb < SILENCE_DB_THRESHOLD) {
        if (silenceStartRef.current === null) {
          silenceStartRef.current = durationMs;
        } else if (durationMs - silenceStartRef.current >= SILENCE_MS_TO_AUTOSTOP) {
          void stopRecording();
          return;
        }
      } else {
        silenceStartRef.current = null;
      }
    }

    if (durationMs >= prefs.maxRecordingSeconds * 1000) {
      void stopRecording();
    }
  }, [durationMs, meteringDb, isRecording, prefs]);

  const onPressRecord = async () => {
    if (isBusy) return;
    if (!isRecording) {
      await startRecording();
    } else {
      await stopRecording();
    }
  };

  const startRecording = async () => {
    const ok = await ensureMicPermission();
    if (!ok) {
      Alert.alert('Permission needed', 'Allow microphone access to record.');
      return;
    }
    const fresh = await readPrefs();
    setPrefs(fresh);

    try {
      await configureAudioMode();
      await recorder.prepareToRecordAsync();
      silenceStartRef.current = null;
      recorder.record();
    } catch (e) {
      Alert.alert('Could not start recording', String((e as Error).message ?? e));
    }
  };

  const stopRecording = async () => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;
    setIsBusy(true);
    try {
      const finalDurationMs = readDurationMs(recorderState);
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) {
        Alert.alert('Recording produced no file', 'Try again.');
        return;
      }
      if (finalDurationMs < 800) {
        Alert.alert('Too short', 'Try again with at least a couple of seconds of audio.');
        return;
      }
      navigation.navigate('Result', { clipUri: uri, durationMs: finalDurationMs });
    } catch (e) {
      Alert.alert('Could not stop cleanly', String((e as Error).message ?? e));
    } finally {
      setIsBusy(false);
      stoppingRef.current = false;
    }
  };

  const cancel = async () => {
    if (!isRecording) return;
    try {
      await recorder.stop();
    } catch {
      // ignore
    }
    silenceStartRef.current = null;
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.spacer} />

      <RecordButton isRecording={isRecording} isBusy={isBusy} onPress={onPressRecord} />

      <View style={styles.statusArea}>
        {isRecording ? (
          <>
            <Text style={styles.timer}>{formatDuration(durationMs)}</Text>
            <AudioLevelMeter level={level} />
            <Pressable onPress={cancel} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </>
        ) : (
          <Text style={styles.hint}>
            {prefs
              ? `Up to ${prefs.maxRecordingSeconds}s · auto-stop on silence ${
                  prefs.autoStopOnSilence ? 'ON' : 'OFF'
                }`
              : ' '}
          </Text>
        )}
      </View>

      {lastEvent && (
        <Pressable
          style={styles.lastCard}
          onPress={() => navigation.navigate('EventDetail', { eventId: lastEvent.id })}
        >
          <View style={styles.lastRow}>
            <View
              style={[styles.dot, { backgroundColor: STAGE1_COLOR[lastEvent.label_stage1] }]}
            />
            <Text style={styles.lastLabel} numberOfLines={1}>
              {formatLabel(lastEvent.label_stage1, lastEvent.label_stage2, lastEvent.confidence)}
            </Text>
          </View>
          <Text style={styles.lastMeta}>
            {formatShortTime(lastEvent.recorded_at)} · {formatDuration(lastEvent.duration_ms)}
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function readDurationMs(state: ReturnType<typeof useAudioRecorderState>): number {
  const anyState = state as unknown as {
    durationMillis?: number;
    currentTime?: number;
  };
  if (typeof anyState.durationMillis === 'number') return anyState.durationMillis;
  if (typeof anyState.currentTime === 'number') return Math.round(anyState.currentTime * 1000);
  return 0;
}

const styles = StyleSheet.create({
  wrap: {
    flexGrow: 1,
    padding: spacing.l,
    gap: spacing.l,
    backgroundColor: colors.bg,
    alignItems: 'center',
  },
  spacer: { height: spacing.xl },
  statusArea: { minHeight: 80, alignItems: 'center', justifyContent: 'center', gap: spacing.s },
  timer: { ...type.h1, color: colors.text, fontVariant: ['tabular-nums'] },
  hint: { ...type.small, color: colors.textDim },
  cancelBtn: {
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceElevated,
    marginTop: spacing.s,
  },
  cancelText: { ...type.small, color: colors.textDim },
  lastCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: radii.l,
    padding: spacing.m,
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
  },
  lastRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  dot: { width: 10, height: 10, borderRadius: 5 },
  lastLabel: { ...type.bodyStrong, color: colors.text, flexShrink: 1 },
  lastMeta: { ...type.small, color: colors.textDim },
});
