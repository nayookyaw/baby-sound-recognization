import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Baby Sound Recognition',
  slug: 'baby-sound-recognition',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  assetBundlePatterns: ['**/*'],
  android: {
    package: 'com.babysound.recognition',
    versionCode: 1,
    permissions: ['RECORD_AUDIO'],
    blockedPermissions: [
      'INTERNET',
      'ACCESS_NETWORK_STATE',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_MICROPHONE',
      'POST_NOTIFICATIONS',
      'RECEIVE_BOOT_COMPLETED',
      'WAKE_LOCK',
    ],
  },
  plugins: [
    [
      'expo-audio',
      {
        microphonePermission:
          "This app records your baby's sounds when you tap Record. The mic only turns on while you are on the Record screen. Nothing is uploaded.",
      },
    ],
  ],
  experiments: {
    typedRoutes: false,
  },
};

export default config;
