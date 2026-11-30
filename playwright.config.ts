import { defineConfig } from '@playwright/test';
const port = process.env.E2E_PORT || '4173';
export default defineConfig({
  testDir:'tests/e2e', outputDir:`test-results/${process.env.E2E_BROWSER_LABEL || 'default'}`, timeout:45000, workers:1,
  reporter:[['list'],['json',{outputFile:`artifacts/e2e-${process.env.E2E_BROWSER_LABEL || 'default'}.json`}]],
  use:{
    baseURL:`http://nebula.test:${port}`, trace:'retain-on-failure',
    launchOptions:{
      args:['--host-resolver-rules=MAP nebula.test 127.0.0.1','--no-proxy-server'],
      ...(process.env.E2E_BROWSER_EXECUTABLE?{executablePath:process.env.E2E_BROWSER_EXECUTABLE}:{}),
    },
    ...(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{}),
  },
  webServer:{command:'node scripts/e2e-server.mjs',url:`http://127.0.0.1:${port}/api/health`,reuseExistingServer:false,timeout:60000},
});
