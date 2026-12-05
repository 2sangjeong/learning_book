export interface ServerConfig {
  port: number;
  stage: 'staging' | 'prod';
  version: string;
  dataDir: string;
  contentFile: string;
  profilesSeedFile?: string;
  /** 목소리 팩 폴더(VOICES_DIR, 기본 /voices). 없으면 팩 없음. */
  voicesDir?: string;
  now?: () => number;
  /** 정적 파일 위치. 기본은 실행 파일 옆의 ../client(dist/client). 테스트에서 바꾼다. */
  staticDir?: string;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

function required(env: Record<string, string | undefined>, key: string): string {
  const v = env[key];
  if (v === undefined || v === '') throw new ConfigError(`${key} 환경변수가 필요합니다`);
  return v;
}

export function loadConfig(env: Record<string, string | undefined>): ServerConfig {
  const rawPort = required(env, 'PORT');
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError('PORT는 1~65535 정수여야 합니다');
  }
  const stage = required(env, 'STAGE');
  if (stage !== 'staging' && stage !== 'prod') {
    throw new ConfigError('STAGE는 staging 또는 prod여야 합니다');
  }
  return {
    port,
    stage,
    version: required(env, 'APP_VERSION'),
    dataDir: env['DATA_DIR'] || '/data',
    contentFile: env['CONTENT_FILE'] || '/app/content/math.json',
    voicesDir: env['VOICES_DIR'] || '/voices',
    ...(env['PROFILES_SEED_FILE'] ? { profilesSeedFile: env['PROFILES_SEED_FILE'] } : {}),
  };
}
