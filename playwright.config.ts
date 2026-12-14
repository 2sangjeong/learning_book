import { defineConfig, devices } from '@playwright/test';
import { firstLanIPv4 } from './tests/e2e/lan.js';

// 프로젝트마다 서버와 데이터 폴더를 따로 둔다: 첫 실행 시험은 빈 DB가 필요하고, PIN 잠금 시험은 서버를 60초 잠근다.
// 서버는 시작할 때마다 자기 데이터 폴더를 지운다. 내용은 slice(2권 2단계)로 고정한다.
const CHROMIUM_PORT = 4173;
const WEBKIT_PORT = 4174;
const INSECURE = /비보안 출처/; // 루프백이 아닌 주소(http, 비보안 컨텍스트)로 여는 시험은 insecure 프로젝트에서만 돌린다
const hasLan = firstLanIPv4() !== null; // 주소 값은 실행할 때 찾고 기록하지 않는다
const skipWebkit = process.env['PW_SKIP_WEBKIT'] === '1'; // WebKit 시스템 라이브러리가 없는 PC에서는 끈다
// docs/design/2026-12-11-playwright-gpu-rendering-guide.md
const renderArgs = process.env['PW_GPU'] === '1'
  ? ['--use-angle=vulkan', '--enable-gpu-rasterization', '--ignore-gpu-blocklist']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const serverEnv = (port: number, dir: string): Record<string, string> => ({
  PORT: String(port),
  STAGE: 'staging',
  APP_VERSION: 'e2e',
  DATA_DIR: `.e2e-data/${dir}`,
  CONTENT_FILE: 'content/math.slice.json',
});

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  projects: [
    {
      name: 'chromium',
      grepInvert: INSECURE,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: `http://127.0.0.1:${CHROMIUM_PORT}`,
        launchOptions: { args: renderArgs },
      },
    },
    ...(skipWebkit
      ? []
      : [
          {
            name: 'webkit',
            testMatch: /(shell|tenFrameAdd|slice|steps|voice|subtract|groups)\.spec\.ts/,
            grepInvert: INSECURE,
            use: { ...devices['Desktop Safari'], baseURL: `http://127.0.0.1:${WEBKIT_PORT}` },
          },
        ]),
    ...(hasLan
      ? [
          {
            name: 'insecure',
            testMatch: /slice\.spec\.ts/,
            grep: INSECURE,
            use: {
              ...devices['Desktop Chrome'],
              launchOptions: { args: renderArgs },
            },
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: 'npm run build && rm -rf .e2e-data/chromium && node dist/server/main.js',
      url: `http://127.0.0.1:${CHROMIUM_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: serverEnv(CHROMIUM_PORT, 'chromium'),
    },
    ...(skipWebkit
      ? []
      : [
          {
            // 첫 서버가 빌드를 마친 뒤에 뜬다(같은 dist를 쓴다).
            command: `until curl -sf http://127.0.0.1:${CHROMIUM_PORT}/api/health >/dev/null; do sleep 1; done; rm -rf .e2e-data/webkit && node dist/server/main.js`,
            url: `http://127.0.0.1:${WEBKIT_PORT}/api/health`,
            reuseExistingServer: false,
            timeout: 120_000,
            env: serverEnv(WEBKIT_PORT, 'webkit'),
          },
        ]),
  ],
});
