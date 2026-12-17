// 奇异作物布局器页面 layout.html（js/layout.js）。算法本身的检查在 crop-layout.spec.mjs，这里只看页面：选作物、填长宽、出图、读屏文字、网址还原、三种提示、宽地滑动。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { plantLayout } from '../../js/crop-layout.js';
import { watchErrors, expectNoHScroll, expectHitArea, brokenImages } from './helpers.mjs';

const crops = JSON.parse(readFileSync(new URL('../../data/crops.json', import.meta.url), 'utf8'));
const ALL = crops.find((s) => s.id === '作物图鉴').related_items;
const chip = (page, k) => page.locator(`.ly-pick [data-crop="${k}"]`);
const say = (page) => page.locator('#ly-say');
const plotImgs = (page) => page.locator('#ly-plot .cp-plot img').evaluateAll((is) => is.map((i) => decodeURIComponent(i.src.split('/').pop().replace(/\.webp$/, ''))));
const url = (kinds, length, width) => `layout.html?crops=${encodeURIComponent(kinds.join(','))}&length=${length}&width=${width}`;

test('作物名单有 17 种，都是图片按钮', async ({ page }) => {
  expect(ALL).toHaveLength(17);
  await page.goto('layout.html');
  await expect(page.locator('.ly-pick [data-crop]')).toHaveCount(17);
  expect(await brokenImages(page)).toEqual([]);
  await expect(page.locator('#ly-plot .cp-plot')).toHaveCount(0); // 还没选，不出图
});

test('走通：点 4 种作物 → 填长宽 → 出图 → 每种几株 → 读屏文字 → 刷新还原', async ({ page }) => {
  const errors = watchErrors(page);
  const pick = ALL.slice(0, 4);
  await page.goto('layout.html');
  for (const k of pick) await chip(page, k).click();
  for (const k of pick) await expect(chip(page, k)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#ly-n')).toHaveText('已选 4 种');
  // 默认 6×6，选够 4 种就出图，没有“生成”按钮
  await expect(page.getByRole('button', { name: /生成/ })).toHaveCount(0);
  await expect(page.locator('#ly-plot .cp-cell')).toHaveCount(36);
  await page.locator('#ly-length').fill('8');
  await page.locator('#ly-width').fill('5');
  const want = plantLayout(pick, 8, 5);
  await expect(page.locator('#ly-plot .cp-cell')).toHaveCount(40);
  expect(await plotImgs(page)).toEqual(want.cells.flat());
  // 每种几株
  await expect(page.locator('#ly-counts li')).toHaveCount(4);
  await expect(page.locator('#ly-counts li')).toHaveText(want.counts.map((c) => `${c.kind}${c.n} 株`));
  expect(want.counts.reduce((s, c) => s + c.n, 0)).toBe(40);
  // 读屏：#ly-say 是 status，说明图的大小和种类数；#ly-plot 里一行一条
  await expect(say(page)).toHaveAttribute('role', 'status');
  await expect(say(page)).toHaveText('布局图 5 行 8 列，4 种作物。');
  await expect(page.locator('#ly-plot > ol li')).toHaveText(want.cells.map((row, i) => `第 ${i + 1} 行 ${row.join('、')}`));
  await expect(page.locator('#ly-plot .cp-plot')).toHaveAttribute('aria-hidden', 'true'); // 图本身不念，念上面那几行
  // 选择和长宽写进网址，刷新后还原
  expect(new URL(page.url()).searchParams.get('crops')).toBe(pick.join(','));
  expect(new URL(page.url()).searchParams.get('length')).toBe('8');
  await page.reload();
  for (const k of pick) await expect(chip(page, k)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#ly-length')).toHaveValue('8');
  await expect(page.locator('#ly-width')).toHaveValue('5');
  expect(await plotImgs(page)).toEqual(want.cells.flat());
  // 再点一下取消选择：不到 4 种，图收起
  await chip(page, pick[0]).click();
  await expect(page.locator('#ly-plot .cp-plot')).toHaveCount(0);
  expect(await brokenImages(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('认不出的网址参数忽略，不报错：不认识的作物、重复的作物、乱写的长宽', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`layout.html?crops=${encodeURIComponent(`不存在,${ALL[0]},${ALL[0]}`)}&length=abc&width=0`);
  await expect(page.locator('.ly-pick [aria-pressed="true"]')).toHaveCount(1);
  await expect(page.locator('#ly-n')).toHaveText('已选 1 种');
  await expect(page.locator('#ly-length')).toHaveValue('6');
  await expect(page.locator('#ly-width')).toHaveValue('6');
  expect(errors).toEqual([]);
});

test('提示 1：不到 4 种，不出图，写明至少要 4 种', async ({ page }) => {
  await page.goto(url(ALL.slice(0, 3), 6, 6));
  await expect(page.locator('#ly-msg')).toContainText('至少选 4 种');
  await expect(say(page)).toContainText('至少选 4 种');
  await expect(page.locator('#ly-plot .cp-plot')).toHaveCount(0);
  await expect(page.locator('#ly-counts li')).toHaveCount(0);
});

test('提示 2：格数够但有作物没种进去，说出是哪种；按铺出来的结果判断（3×10 种 17 种漏 1 种）', async ({ page }) => {
  const res = plantLayout(ALL, 10, 3);
  expect(res.missing).toHaveLength(1);
  await page.goto(url(ALL, 10, 3));
  await expect(page.locator('#ly-msg')).toContainText(`没种进去：${res.missing[0]}`);
  await expect(say(page)).toContainText(`没种进去：${res.missing[0]}`);
  await expect(page.locator('#ly-plot .cp-cell')).toHaveCount(30); // 照样出图
  // 把地加大，提示就没了
  await page.locator('#ly-width').fill('6');
  await expect(page.locator('#ly-msg')).toHaveText('');
});

test('提示 3：长或宽不是 1 到 99 的整数，不出图，在输入框旁边说明；aria-invalid 是 "true"，改对后去掉', async ({ page }) => {
  await page.goto(url(ALL.slice(0, 5), 6, 6));
  await expect(page.locator('#ly-plot .cp-plot')).toHaveCount(1);
  for (const bad of ['0', '100', '1.5', '']) {
    await page.locator('#ly-length').fill(bad);
    await expect(page.locator('#ly-length-err'), `长填“${bad}”`).toHaveText('填 1 到 99 的整数');
    await expect(page.locator('#ly-length')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#ly-width')).not.toHaveAttribute('aria-invalid', /.*/); // 宽没填错
    await expect(say(page)).toContainText('长：填 1 到 99 的整数');
    await expect(page.locator('#ly-plot .cp-plot')).toHaveCount(0);
  }
  await page.locator('#ly-width').fill('100');
  await expect(say(page)).toContainText('宽：填 1 到 99 的整数');
  await page.locator('#ly-length').fill('99');
  await page.locator('#ly-width').fill('1');
  await expect(page.locator('#ly-length')).not.toHaveAttribute('aria-invalid', /.*/);
  await expect(page.locator('#ly-length-err')).toHaveText('');
  await expect(page.locator('#ly-plot .cp-cell')).toHaveCount(99);
});

test('宽地：格子缩到 28px 不再缩，在图的范围里左右滑动，页面不横向滚动；作物按钮可点区域不小于 44×44', { tag: '@四种屏幕' }, async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(url(ALL.slice(0, 4), 99, 3));
  const plot = page.locator('#ly-plot');
  await expect(plot.locator('.cp-cell')).toHaveCount(297);
  await expectNoHScroll(page);
  const m = await plot.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, cell: el.querySelector('.cp-cell').getBoundingClientRect().width, right: el.getBoundingClientRect().right }));
  expect(m.sw, '图比容器宽，容器自己滑动').toBeGreaterThan(m.cw);
  expect(m.right).toBeLessThanOrEqual(page.viewportSize().width);
  expect(m.cell, '格子不小于 28px').toBeGreaterThanOrEqual(27.5);
  // 左边在头，右边还有：右边线是虚线（more-r）；滑到底反过来
  await expect(plot).toHaveClass(/more-r/);
  await expect(plot).not.toHaveClass(/more-l/);
  await plot.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  await expect(plot).toHaveClass(/more-l/);
  await expect(plot).not.toHaveClass(/more-r/);
  await expectNoHScroll(page);
  for (const a of await page.locator('.ly-pick [data-crop]').all()) await expectHitArea(a);
  expect(errors).toEqual([]);
});
