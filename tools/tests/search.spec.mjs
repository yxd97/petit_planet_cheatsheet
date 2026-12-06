// 全站搜索框外壳 + 登记接口。正式的搜索内容由 T16 登记，这里登记两组演示内容。
import { test, expect } from '@playwright/test';
import { watchErrors, expectNoHScroll, params, withSite } from './helpers.mjs';

async function registerDemo(page) {
  await withSite(page, (m) => {
    m.registerSearchSource({
      group: '菜谱',
      load: () => [{ title: '番茄龙虾汤', keys: ['龙虾番茄汤'], sub: '煮锅 · 汤羹', href: m.pageHref('recipes', { q: '番茄龙虾汤' }) }],
    });
    m.registerSearchSource({
      group: '物品',
      load: async () => [{ title: '螯龙虾', item: '螯龙虾' }, { title: '蓝龙虾', item: '蓝龙虾' }, { title: '番茄', item: '番茄' }],
    });
  });
}

test('搜索结果按登记的组显示，认别名；点物品结果弹小卡', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('about.html');
  await registerDemo(page);
  const box = page.getByRole('searchbox', { name: '全站搜索' });
  const results = page.locator('.site-search .results');

  await box.fill('龙虾');
  await expect(results.locator('h2')).toHaveText(['菜谱', '物品']);
  await expect(results.locator('section').nth(1).locator('.res')).toHaveText(['螯龙虾', '蓝龙虾']);
  await expectNoHScroll(page);

  await box.fill('番茄面');
  await expect(results.locator('.res')).toHaveCount(0);
  await expect(results).toHaveText('没有找到');

  await box.fill('龙虾番茄');
  await expect(results.locator('.res .t')).toHaveText(['番茄龙虾汤']);

  await box.fill('蓝龙');
  await results.getByRole('link', { name: '蓝龙虾' }).click();
  await expect(page.locator('dialog.itemcard h2')).toHaveText('蓝龙虾');
  await expect(results).toBeHidden();
  expect(errors).toEqual([]);
});

test('回车跳到第一条结果；Esc 收起结果', async ({ page }) => {
  await page.goto('index.html');
  await registerDemo(page);
  const box = page.getByRole('searchbox', { name: '全站搜索' });
  const results = page.locator('.site-search .results');
  await box.fill('番茄龙虾');
  await expect(results).toBeVisible();
  await box.press('Escape');
  await expect(results).toBeHidden();
  await box.fill('番茄龙虾汤');
  await expect(results.locator('.res')).toHaveCount(1);
  await box.press('Enter');
  await expect(page).toHaveURL(/\/recipes\.html\?q=/);
  expect(params(page)).toEqual({ q: '番茄龙虾汤' });
});
