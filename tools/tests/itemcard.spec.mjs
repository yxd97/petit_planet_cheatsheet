// 物品小卡。用示例数据（本地服务器在正式数据不存在时用 data/examples 代替）。
import { test, expect } from '@playwright/test';
import { watchErrors, expectNoHScroll, expectHitArea, expectHash, params, withSite } from './helpers.mjs';

// 示例数据里 苹果、番茄 标了 has_icon，但图标文件要等 T10 才有；只放过这两个文件的 404。
const MISSING_ICONS = [/assets\/items\/(苹果|番茄)\.webp$/];

const card = (page) => page.locator('dialog.itemcard');

test('#item= 直接打开小卡；点星屿跳到星海页并带上区和编号', async ({ page }) => {
  const errors = watchErrors(page, MISSING_ICONS);
  await page.goto(`index.html#item=${encodeURIComponent('苹果')}`);
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('h2')).toHaveText('苹果');
  await expect(card(page).locator('img')).toHaveAttribute('src', `assets/items/${encodeURIComponent('苹果')}.webp`);
  await expect(card(page).locator('dt')).toHaveText(['从哪获得', '能做的菜']);
  await expect(card(page).locator('dd').nth(1)).toHaveText('暂无资料');

  // 每条途径一行：3 个星屿 + 1 条采集
  const rows = card(page).locator('dd').first().locator('li');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(3)).toContainText('采集');
  await expect(rows.nth(3)).toContainText('摇晃果树或伐木后拾取');

  await expectHitArea(card(page).getByRole('button', { name: '关闭' }));
  for (const a of await card(page).locator('a.go').all()) await expectHitArea(a);
  await expectNoHScroll(page);
  // 小卡完整落在视口内（顶部胶带也算）
  const box = await card(page).locator('.note').boundingBox();
  const vp = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);

  await rows.filter({ hasText: '海岸小憩之屿' }).getByRole('link').click();
  await expect(page).toHaveURL(/\/starsea\.html\?/);
  expect(params(page)).toEqual({ region: 'H83', island: '11' });

  // 区内通用产出跳到区
  await page.goto(`index.html#item=${encodeURIComponent('树胶')}`);
  await card(page).getByRole('link', { name: '禾夏‑H84区（沐雪季）' }).click();
  expect(params(page)).toEqual({ region: 'H84' });
  expect(errors).toEqual([]);
});

test('点物品链接弹小卡；Esc 关闭后焦点回到链接、网址片段清掉；没有图标时不请求图标', async ({ page }) => {
  const errors = watchErrors(page);
  const iconRequests = [];
  page.on('request', (r) => { if (r.url().includes('/assets/')) iconRequests.push(r.url()); });
  await page.goto('recipes.html');
  await withSite(page, (m) => document.querySelector('main').insertAdjacentHTML('beforeend', `<p>${m.itemLink('瘦小番茄')}</p>`));

  const link = page.locator('main a[data-item]');
  await link.click();
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('h2')).toHaveText('瘦小番茄');
  await expect(card(page).locator('.thumb.empty')).toBeVisible();
  await expectHash(page, `#item=${encodeURIComponent('瘦小番茄')}`);

  await page.keyboard.press('Escape');
  await expect(card(page)).toBeHidden();
  await expect(link).toBeFocused();
  await expectHash(page, '');

  // 键盘打开、关闭按钮关闭
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(card(page)).toBeVisible();
  await expect(card(page).getByRole('button', { name: '关闭' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(card(page)).toBeHidden();
  await expect(link).toBeFocused();

  // 点遮罩关闭
  await link.click();
  await expect(card(page)).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(card(page)).toBeHidden();

  expect(iconRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test('能做的菜跳到菜谱页，网址参数正确编码', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`starsea.html#item=${encodeURIComponent('瘦小番茄')}`);
  const dish = card(page).getByRole('link', { name: '番茄龙虾汤' });
  await expect(dish).toHaveAttribute('href', `recipes.html?q=${encodeURIComponent('番茄龙虾汤')}`);
  await dish.click();
  await expect(page).toHaveURL(/\/recipes\.html\?q=/);
  expect(params(page)).toEqual({ q: '番茄龙虾汤' });
  expect(errors).toEqual([]);
});

test('大类列出成员，点成员换成成员的小卡', async ({ page }) => {
  const errors = watchErrors(page, MISSING_ICONS);
  await page.goto(`flowers.html#item=${encodeURIComponent('蔬菜')}`);
  await expect(card(page).locator('dt')).toHaveText(['包括', '能做的菜']);
  await expect(card(page).locator('dd').first().getByRole('link')).toHaveText(['番茄', '瘦小番茄']);
  await expect(card(page).locator('dd').nth(1)).toHaveText('暂无资料');

  await card(page).getByRole('link', { name: '番茄', exact: true }).click();
  await expect(card(page).locator('h2')).toHaveText('番茄');
  await expectHash(page, `#item=${encodeURIComponent('番茄')}`);
  // 番茄 是物品，又被 瘦小番茄 列为所属大类：三栏都有
  await expect(card(page).locator('dt')).toHaveText(['从哪获得', '包括', '能做的菜']);
  await expect(card(page).getByRole('link', { name: '番茄龙虾汤' })).toBeVisible();
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('数据文件只请求一次；空壳页不加载数据', async ({ page }) => {
  const dataRequests = [];
  page.on('request', (r) => { if (r.url().includes('/data/')) dataRequests.push(decodeURIComponent(r.url())); });
  await page.goto('crops.html');
  await page.waitForLoadState('networkidle');
  expect(dataRequests).toEqual([]);

  for (const id of ['螯龙虾', '医生虾', '螯龙虾']) {
    await page.evaluate((h) => { location.hash = h; }, `item=${encodeURIComponent(id)}`);
    await expect(card(page)).toBeVisible();
    await expect(card(page).locator('h2')).toHaveText(id);
    await page.keyboard.press('Escape');
    await expect(card(page)).toBeHidden();
    await expectHash(page, '');
  }
  expect(dataRequests.map((u) => u.split('/').pop()).sort()).toEqual(['items.json', 'recipes.json', 'starsea.json']);
});
