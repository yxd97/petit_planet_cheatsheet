// 截图（渲染验收用）。只在设了环境变量 SHOTS_DIR 时运行，图存到该目录：<视口>-<页面>.png。
// 例：SHOTS_DIR=../../work/logs/T11_screens npx playwright test screens
import { test } from '@playwright/test';
import path from 'node:path';
import { PAGES, withSite } from './helpers.mjs';

const DIR = process.env.SHOTS_DIR;
const SHOTS = [
  ...PAGES.map((p) => [p.replace('.html', ''), p]),
  ['小卡-苹果', `index.html#item=${encodeURIComponent('苹果')}`],
  ['小卡-蔬菜', `recipes.html#item=${encodeURIComponent('蔬菜')}`],
  ['部件样例', 'tools/parts.html'],
];

for (const [label, url] of SHOTS) {
  test(`截图 ${label}`, async ({ page }, info) => {
    test.skip(!DIR, '没有设 SHOTS_DIR');
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-${label}.png`), fullPage: !url.includes('#item=') });
  });
}

test('截图 搜索结果', async ({ page }, info) => {
  test.skip(!DIR, '没有设 SHOTS_DIR');
  await page.goto('recipes.html');
  await withSite(page, (m) => {
    m.registerSearchSource({ group: '菜谱', load: () => [{ title: '番茄龙虾汤', sub: '煮锅 · 汤羹', href: 'recipes.html' }] });
    m.registerSearchSource({ group: '物品', load: () => [{ title: '螯龙虾', item: '螯龙虾' }, { title: '蓝龙虾', item: '蓝龙虾' }] });
  });
  await page.getByRole('searchbox', { name: '全站搜索' }).fill('龙虾');
  await page.locator('.site-search .res').first().waitFor();
  await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-搜索结果.png`) });
});
