import type { GeneratorConfig } from '../logic/generators/types.js';
import type { LineFragment } from '../logic/lines.js';
import type { ActivityType, StepId } from '../logic/problem.js';

export interface StepDef {
  id: StepId;
  title: string;
  activity: ActivityType;
  mastery: { requiredCleanSolves: number; parentConfirm: boolean };
  generator: GeneratorConfig;
  lines: Record<string, LineFragment[]>;
}

export interface BookDef {
  id: string;
  title: string;
  icon: string;
  available: boolean;
  sculpture?: string;
  steps: StepDef[];
}

export interface ContentDoc {
  subject: 'math';
  version: string;
  voiceIndex: Record<string, string>;
  books: BookDef[];
}
