import type { NavigatorScreenParams } from '@react-navigation/native';

export type TabParamList = {
  RecordTab: undefined;
  HistoryTab: undefined;
  SettingsTab: undefined;
};

export type RootStackParamList = {
  FirstRun: undefined;
  Tabs: NavigatorScreenParams<TabParamList>;
  Result: { clipUri: string; durationMs: number };
  EventDetail: { eventId: string };
  LabelsReview: undefined;
  Export: undefined;
  Diagnostics: undefined;
};
