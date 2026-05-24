import type { Stage1Label, Stage2Label } from '@/db/types';

export const STAGE1_DISPLAY: Record<Stage1Label, string> = {
  cry: 'Cry',
  fuss: 'Fuss',
  coo_babble: 'Coo / babble',
  laugh: 'Laugh',
  cough_sneeze: 'Cough / sneeze',
  other: 'Other',
};

export const STAGE2_DISPLAY: Record<Stage2Label, string> = {
  hungry: 'Hungry',
  tired: 'Tired',
  discomfort: 'Discomfort',
  pain: 'Pain',
  needs_burping: 'Needs burping',
};

export const STAGE1_COLOR: Record<Stage1Label, string> = {
  cry: '#d9534f',
  fuss: '#f0ad4e',
  coo_babble: '#5cb85c',
  laugh: '#5bc0de',
  cough_sneeze: '#9b59b6',
  other: '#9aa0a6',
};

export function formatLabel(
  stage1: Stage1Label,
  stage2: Stage2Label | 'unsure' | null,
  confidence: number
): string {
  if (stage1 !== 'cry' || stage2 === null) {
    return `${STAGE1_DISPLAY[stage1]} · ${(confidence * 100).toFixed(0)}%`;
  }
  if (stage2 === 'unsure') {
    return `Cry · reason unclear · ${(confidence * 100).toFixed(0)}%`;
  }
  return `Cry · ${STAGE2_DISPLAY[stage2]} · ${(confidence * 100).toFixed(0)}%`;
}
