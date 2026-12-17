// 星海页截图（渲染验收用）。只在设了 SHOTS_DIR 时运行，图存到该目录：<视口>-星海-<名字>.png。
// 名字带“首屏”的只截第一屏，其余截整页。
// 例：SHOTS_DIR=<截图目录> npx playwright test starsea-screens
import { test } from '@playwright/test';
import path from 'node:path';

const DIR = process.env.SHOTS_DIR;
test.skip(!DIR, '没有设 SHOTS_DIR'); // 写在文件开头：跳过时不开页面（写在用例里，每个跳过的用例都要先开一个页面）
test.use({ deviceScaleFactor: 2 });

const SHOTS = [
  ['T31-首屏', 'starsea.html?region=T31', null],
  ['H83-首屏', 'starsea.html?region=H83', null],
  ['H84-首屏', 'starsea.html?region=H84', null],
  // H84 选中雪栈之屿（有 3 颗旅行漂流星）：打开页面时滚到详情和高亮的星屿都露出来的位置
  ['H84-选中12-首屏', 'starsea.html?region=H84&island=12', null],
  // 从禾夏 H83 点沐雪季星门，切到 H84
  ['H83-点星门-首屏', 'starsea.html?region=H83', async (page) => {
    await page.locator('.ss-map a.gate[data-to="H84"]').click();
    await page.locator('.ss-map a.gate[data-to="H83"]').waitFor();
    await page.waitForTimeout(800); // 等平滑滚动停下
  }],
  ['T31-选中矿谷屿', 'starsea.html?region=T31&island=8', null],
  ['搜索-苹果', 'starsea.html?region=T31', async (page) => {
    await page.getByRole('searchbox', { name: '特产搜索' }).fill('苹果');
  }],
  ['搜索-没有', 'starsea.html', async (page) => {
    await page.getByRole('searchbox', { name: '特产搜索' }).fill('番茄');
  }],
  ['T31-概览待确认', 'starsea.html?region=T31', null],
  ['特产动物展开', 'starsea.html?region=H84', async (page) => {
    await page.locator('.ss-fold summary').click();
  }],
];

for (const [label, url, act] of SHOTS) {
  test(`截图 星海 ${label}`, async ({ page }, info) => {
    await page.goto(url);
    await page.locator('.ss-tabs a[aria-current]').waitFor();
    if (act) await act(page);
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-星海-${label}.png`), fullPage: !label.endsWith('首屏') });
  });
}
