import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { ensureMicPermission } from '@/audio/recorder';
import type { RootStackParamList } from '@/navigation/types';
import { writePref } from '@/storage/prefs';
import { colors, radii, spacing, type } from '@/theme';

type Nav = NativeStackNavigationProp<RootStackParamList, 'FirstRun'>;

export function FirstRunScreen() {
  const navigation = useNavigation<Nav>();
  const [dob, setDob] = useState('');
  const [name, setName] = useState('');
  const [step, setStep] = useState<'welcome' | 'permission' | 'baby'>('welcome');
  const [requesting, setRequesting] = useState(false);

  const requestMic = async () => {
    setRequesting(true);
    const ok = await ensureMicPermission();
    setRequesting(false);
    if (!ok) {
      Alert.alert(
        'Microphone permission needed',
        'The app records your baby\'s sounds when you tap Record. Without microphone permission it can\'t do anything.'
      );
      return;
    }
    setStep('baby');
  };

  const finish = async () => {
    if (dob) await writePref('babyDob', dob);
    if (name) await writePref('babyName', name);
    await writePref('firstRunComplete', true);
    navigation.replace('Tabs', { screen: 'RecordTab' });
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      {step === 'welcome' && (
        <View style={styles.section}>
          <Text style={styles.h1}>Welcome</Text>
          <Text style={styles.body}>
            This app records your baby's sounds when you tap <Text style={styles.strong}>Record</Text>,
            and tells you what it heard.
          </Text>
          <Text style={styles.body}>
            The microphone only turns on while you are on the Record screen. Everything happens on
            this phone. Nothing is uploaded.
          </Text>
          <PrimaryButton label="Get started" onPress={() => setStep('permission')} />
        </View>
      )}

      {step === 'permission' && (
        <View style={styles.section}>
          <Text style={styles.h1}>Microphone permission</Text>
          <Text style={styles.body}>
            We need access to your microphone so we can record audio when you tap Record.
          </Text>
          <Text style={styles.body}>
            The app does not request internet permission — it cannot send your audio anywhere even if
            it wanted to.
          </Text>
          <PrimaryButton
            label={requesting ? 'Requesting…' : 'Allow microphone access'}
            onPress={requestMic}
            disabled={requesting}
          />
        </View>
      )}

      {step === 'baby' && (
        <View style={styles.section}>
          <Text style={styles.h1}>About your baby</Text>
          <Text style={styles.bodyDim}>Optional — only used to weight the model.</Text>

          <View style={styles.field}>
            <Text style={styles.label}>Baby's date of birth (YYYY-MM-DD)</Text>
            <TextInput
              style={styles.input}
              value={dob}
              onChangeText={setDob}
              placeholder="2025-06-12"
              placeholderTextColor={colors.textFaint}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Name (optional)</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Sam"
              placeholderTextColor={colors.textFaint}
            />
          </View>

          <PrimaryButton label="Done" onPress={finish} />
        </View>
      )}
    </ScrollView>
  );
}

function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        pressed && !disabled && styles.buttonPressed,
        disabled && styles.buttonDisabled,
      ]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, padding: spacing.l, gap: spacing.l, backgroundColor: colors.bg },
  section: { gap: spacing.m, marginTop: spacing.xl },
  h1: { ...type.h1, color: colors.text },
  body: { ...type.body, color: colors.text, lineHeight: 22 },
  bodyDim: { ...type.body, color: colors.textDim },
  strong: { fontWeight: '700', color: colors.text },
  field: { gap: spacing.s },
  label: { ...type.small, color: colors.textDim },
  input: {
    backgroundColor: colors.surface,
    borderRadius: radii.m,
    padding: spacing.m,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: radii.m,
    paddingVertical: spacing.m,
    alignItems: 'center',
    marginTop: spacing.m,
  },
  buttonPressed: { opacity: 0.85 },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { ...type.bodyStrong, color: '#0b0d12' },
});
