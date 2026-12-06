// 星海页截图（渲染验收用）。只在设了 SHOTS_DIR 时运行，图存到该目录：<视口>-星海-<名字>.png。
// 例：SHOTS_DIR=../../work/logs/T15_screens npx playwright test starsea-screens
import { test } from '@playwright/test';
import path from 'node:path';

const DIR = process.env.SHOTS_DIR;
test.use({ deviceScaleFactor: 2 });

const SHOTS = [
  ['T31', 'starsea.html?region=T31', null],
  ['H83', 'starsea.html?region=H83', null],
  ['H83-选中3', 'starsea.html?region=H83&island=3', null],
  ['T31-选中12', 'starsea.html?region=T31&island=12', null],
  ['H84清单', 'starsea.html?region=H84&island=2', null],
  ['搜索-苹果', 'starsea.html?region=T31', async (page) => {
    await page.getByRole('searchbox', { name: '特产搜索' }).fill('苹果');
  }],
  ['搜索-没有', 'starsea.html', async (page) => {
    await page.getByRole('searchbox', { name: '特产搜索' }).fill('番茄');
  }],
  ['特产动物展开', 'starsea.html?region=H84', async (page) => {
    await page.locator('.ss-fold summary').click();
  }],
];

for (const [label, url, act] of SHOTS) {
  test(`截图 星海 ${label}`, async ({ page }, info) => {
    test.skip(!DIR, '没有设 SHOTS_DIR');
    await page.goto(url);
    await page.locator('.ss-tabs a[aria-current]').waitFor();
    if (act) await act(page);
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-星海-${label}.png`), fullPage: true });
  });
}
