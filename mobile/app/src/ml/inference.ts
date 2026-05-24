import modelsManifest from '../../assets/models/models.json';

import type { InferenceResult } from '@/db/types';
import { stubInference } from './stub';

const USE_STUB = (modelsManifest as { stub?: boolean }).stub !== false;

let warned = false;

export interface InferenceParams {
  clipPath: string;
  durationMs: number;
  unsureThreshold: number;
}

export async function runInference(params: InferenceParams): Promise<InferenceResult> {
  if (USE_STUB) {
    if (!warned && __DEV__) {
      console.warn(
        '[inference] Using STUB model (random-but-deterministic outputs). ' +
          'Run ml/scripts/make_stub_models.py to generate real stub .tflite, or train + export real models.'
      );
      warned = true;
    }
    await new Promise((r) => setTimeout(r, 120));
    return stubInference(params);
  }

  return runTflite(params);
}

async function runTflite(params: InferenceParams): Promise<InferenceResult> {
  if (!warned && __DEV__) {
    console.warn(
      '[inference] Real TFLite inference path not yet wired up. ' +
        'Falling back to stub. To enable: install react-native-fast-tflite, ' +
        'add a YAMNet TFLite asset, and implement the embedding pipeline here.'
    );
    warned = true;
  }
  return stubInference(params);
}
