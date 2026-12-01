import {defineConfig} from '@playwright/test';
export default defineConfig({
  testDir:'tests/compare',outputDir:'test-results/compare',timeout:120000,workers:1,
  reporter:[['list'],['json',{outputFile:'artifacts/compare/results.json'}]],
  use:{trace:'retain-on-failure',...(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{})},
  webServer:[
    {command:'node scripts/demo-server.mjs previous',url:'http://127.0.0.1:4175/api/health',reuseExistingServer:false,timeout:180000},
    {command:'node scripts/demo-server.mjs current',url:'http://127.0.0.1:4176/api/health',reuseExistingServer:false,timeout:180000},
  ],
});
