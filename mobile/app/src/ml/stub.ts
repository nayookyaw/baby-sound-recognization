import {
  STAGE1_LABELS,
  STAGE2_LABELS,
  type InferenceResult,
  type Stage1Label,
  type Stage2Label,
} from '@/db/types';

function softmax(xs: number[]): number[] {
  const m = Math.max(...xs);
  const exps = xs.map((x) => Math.exp(x - m));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
}

function hashStringToSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface StubInferenceParams {
  clipPath: string;
  durationMs: number;
  unsureThreshold: number;
}

export function stubInference(params: StubInferenceParams): InferenceResult {
  const seed = hashStringToSeed(params.clipPath + ':' + params.durationMs);
  const rand = mulberry32(seed);

  const stage1Logits = STAGE1_LABELS.map(() => rand() * 2 - 1);
  const biasIdx = Math.floor(rand() * STAGE1_LABELS.length);
  stage1Logits[biasIdx] += 1.5;
  const stage1Probs = softmax(stage1Logits);
  const stage1TopIdx = stage1Probs.indexOf(Math.max(...stage1Probs));
  const stage1Top = STAGE1_LABELS[stage1TopIdx] as Stage1Label;

  const stage1Map: Record<Stage1Label, number> = {} as Record<Stage1Label, number>;
  STAGE1_LABELS.forEach((c, i) => (stage1Map[c] = stage1Probs[i]!));

  let stage2Map: Record<Stage2Label, number> | null = null;
  let stage2Top: Stage2Label | 'unsure' | null = null;
  let confidence = stage1Probs[stage1TopIdx]!;

  if (stage1Top === 'cry') {
    const stage2Logits = STAGE2_LABELS.map(() => rand() * 2 - 1);
    stage2Logits[Math.floor(rand() * STAGE2_LABELS.length)] += 1.0;
    const stage2Probs = softmax(stage2Logits);
    stage2Map = {} as Record<Stage2Label, number>;
    STAGE2_LABELS.forEach((c, i) => (stage2Map![c] = stage2Probs[i]!));
    const topIdx = stage2Probs.indexOf(Math.max(...stage2Probs));
    const topProb = stage2Probs[topIdx]!;
    if (topProb >= params.unsureThreshold) {
      stage2Top = STAGE2_LABELS[topIdx] as Stage2Label;
      confidence = topProb;
    } else {
      stage2Top = 'unsure';
      confidence = topProb;
    }
  }

  return {
    label_stage1: stage1Top,
    label_stage2: stage2Top,
    confidence,
    stage1_probs: stage1Map,
    stage2_probs: stage2Map,
    model_version: 'stub-0.0.0',
    latency_ms: Math.round(120 + rand() * 200),
  };
}
