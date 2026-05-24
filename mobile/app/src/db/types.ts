export type Stage1Label =
  | 'cry'
  | 'fuss'
  | 'coo_babble'
  | 'laugh'
  | 'cough_sneeze'
  | 'other';

export type Stage2Label =
  | 'hungry'
  | 'tired'
  | 'discomfort'
  | 'pain'
  | 'needs_burping';

export const STAGE1_LABELS: readonly Stage1Label[] = [
  'cry',
  'fuss',
  'coo_babble',
  'laugh',
  'cough_sneeze',
  'other',
];

export const STAGE2_LABELS: readonly Stage2Label[] = [
  'hungry',
  'tired',
  'discomfort',
  'pain',
  'needs_burping',
];

export interface EventRow {
  id: string;
  recorded_at: number;
  duration_ms: number;
  label_stage1: Stage1Label;
  label_stage2: Stage2Label | 'unsure' | null;
  confidence: number;
  full_probs_json: string;
  clip_path: string | null;
  model_version: string;
  created_at: number;
}

export interface CorrectionRow {
  id: number;
  event_id: string;
  original_label: string;
  corrected_label: string;
  note: string | null;
  corrected_at: number;
}

export interface InferenceResult {
  label_stage1: Stage1Label;
  label_stage2: Stage2Label | 'unsure' | null;
  confidence: number;
  stage1_probs: Record<Stage1Label, number>;
  stage2_probs: Record<Stage2Label, number> | null;
  model_version: string;
  latency_ms: number;
}
