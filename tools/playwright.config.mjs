// Playwright 配置：四种视口 × 全部测试。用系统装的 Edge（channel: 'msedge'），不另下载浏览器内核。
// 本地服务器由 webServer 启动，测试结束由 Playwright 关掉。
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.PORT || 4173); // 端口被占时用环境变量 PORT 换一个
const BASE = `http://127.0.0.1:${PORT}/petit_planet_cheatsheet/`;
const phone = { isMobile: true, hasTouch: true };

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  timeout: 30_000, // 单个测试
  globalTimeout: 10 * 60_000, // 整轮
  expect: { timeout: 5_000 },
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  use: {
    baseURL: BASE,
    channel: 'msedge',
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
  },
  projects: [
    { name: '手机竖屏', use: { viewport: { width: 390, height: 844 }, ...phone } },
    { name: '手机横屏', use: { viewport: { width: 844, height: 390 }, ...phone } },
    { name: '平板竖屏', use: { viewport: { width: 768, height: 1024 }, ...phone } },
    { name: '电脑横屏', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: 'node server.mjs',
    url: BASE,
    env: { PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: 15_000,
  },
});
