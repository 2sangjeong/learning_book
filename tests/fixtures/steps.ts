// content/math.json의 8단계를 읽는다(§1.3 표의 값은 그 파일이 정본이다).
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContentFile } from '../../src/content/loader.js';
import type { StepDef } from '../../src/content/types.js';
import type {
  AddGen,
  BundleGen,
  CountGen,
  EquationGen,
  FillGen,
  GeneratorConfig,
  PlaceValueGen,
} from '../../src/logic/generators/types.js';

type Step<G extends GeneratorConfig> = StepDef & { generator: G };

const content = loadContentFile(resolve(dirname(fileURLToPath(import.meta.url)), '../../content/math.json'));
export const ALL_STEPS: StepDef[] = content.books.flatMap((b) => b.steps);

function pick<G extends GeneratorConfig>(id: string): Step<G> {
  const s = ALL_STEPS.find((x) => x.id === id);
  if (s === undefined) throw new Error(`content/math.json에 ${id} 단계가 없다`);
  return s as Step<G>;
}

export const steps = {
  b1s1: pick<CountGen>('math.b1.s1'),
  b1s2: pick<FillGen>('math.b1.s2'),
  b1s3: pick<BundleGen>('math.b1.s3'),
  b1s4: pick<PlaceValueGen>('math.b1.s4'),
  b2s1: pick<AddGen>('math.b2.s1'),
  b2s2: pick<AddGen>('math.b2.s2'),
  b2s3: pick<AddGen>('math.b2.s3'),
  b2s4: pick<EquationGen>('math.b2.s4'),
};
