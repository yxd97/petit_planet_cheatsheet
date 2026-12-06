// 果王页。对着正式数据 data/crops.json；期望值从数据和 js/crops-config.js 的显示规则算出，不写死。
// 设了 SHOTS_DIR 时另外截图（渲染验收用）。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { watchErrors, expectNoHScroll, expectHitArea, withSite } from './helpers.mjs';
import { visibleSections, visibleParas, visibleTables, hasHeader, legendKeys, FIGURES, ITEM_LIST } from '../../js/crops-config.js';

const all = JSON.parse(readFileSync(new URL('../../data/crops.json', import.meta.url), 'utf8'));
const secs = visibleSections(all);
const withLayouts = secs.filter((s) => s.layouts?.length);
const sec = (id) => `section.cs[id="${id}"]`;

test('章节标题都在，章节数一致，顺序对', async ({ page }) => {
  await page.goto('crops.html');
  await expect(page.locator('section.cs')).toHaveCount(secs.length);
  await expect(page.locator('section.cs h2')).toHaveText(secs.map((s) => s.title));
  await expect(page.locator('.toc a')).toHaveCount(secs.length);
});

test('每节开头是 summary，要显示的段落都在', async ({ page }) => {
  await page.goto('crops.html');
  for (const s of secs) {
    const el = page.locator(sec(s.id));
    if (s.summary) await expect(el.locator('.sum')).toHaveText(s.summary);
    await expect(el.locator('.txt p')).toHaveText(visibleParas(s));
  }
});

test('表格：数量一致，表头全空就不画表头', async ({ page }) => {
  await page.goto('crops.html');
  for (const s of secs) {
    const tables = visibleTables(s);
    await expect(page.locator(sec(s.id)).locator('table.table')).toHaveCount(tables.length);
    for (const [i, t] of tables.entries()) {
      const tb = page.locator(sec(s.id)).locator('table.table').nth(i);
      await expect(tb.locator('thead')).toHaveCount(hasHeader(t) ? 1 : 0);
      await expect(tb.locator('tbody tr')).toHaveCount(t.rows.length);
    }
  }
  expect(secs.some((s) => visibleTables(s).some((t) => !hasHeader(t))), '数据里应有表头全空的表').toBe(true);
});

test('布局网格：格子数和 cells 一致，图例齐全', async ({ page }) => {
  await page.goto('crops.html');
  expect(withLayouts.length).toBeGreaterThan(0);
  for (const s of withLayouts) {
    const grids = page.locator(sec(s.id)).locator('.lay-grid');
    await expect(grids).toHaveCount(s.layouts.length);
    for (const [i, l] of s.layouts.entries()) {
      const g = grids.nth(i);
      await expect(g.locator('.c')).toHaveCount(l.cells.length * l.cells[0].length);
      // 非空格子的文字按顺序和 cells 一致
      await expect(g.locator('.c')).toHaveText(l.cells.flat().map((c) => c ?? ''));
      const lg = page.locator(sec(s.id)).locator('.lay').nth(i).locator('.lg li');
      await expect(lg).toHaveCount(legendKeys(l).length);
    }
  }
});

test('?section= 滚到对应的节', async ({ page }) => {
  // 靠前的节：标题滚到顶栏下面；最后的节页面不够长，滚不到顶，只要求在视口里
  for (const s of [secs[3], secs[8], secs.at(-1)]) {
    await page.goto(`crops.html?section=${encodeURIComponent(s.id)}`);
    const h = page.locator(sec(s.id)).locator('h2');
    const last = s === secs.at(-1);
    const limit = last ? page.viewportSize().height : 200;
    await expect.poll(async () => (await h.boundingBox()).y, { message: `${s.id} 没滚到` }).toBeLessThan(limit);
    expect((await h.boundingBox()).y).toBeGreaterThan(0);
  }
});

test('点目录能滚到那一节，网址同步', async ({ page }) => {
  await page.goto('crops.html');
  const s = secs[8];
  await page.locator('.toc details').evaluate((d) => { d.open = true; });
  await page.locator(`.toc a[data-to="${s.id}"]`).click();
  await expect.poll(async () => (await page.locator(sec(s.id)).locator('h2').boundingBox()).y).toBeLessThan(200);
  expect(new URL(page.url()).searchParams.get('section')).toBe(s.id);
});

test('点 related_items 的作物弹出物品小卡', async ({ page }) => {
  await page.goto('crops.html');
  const listed = secs.filter((s) => ITEM_LIST.includes(s.id));
  expect(listed.length).toBeGreaterThan(0);
  for (const s of listed) {
    const links = page.locator(sec(s.id)).locator('a[data-item]');
    await expect(links).toHaveCount(s.related_items.length);
    await links.first().scrollIntoViewIfNeeded();
    await expectHitArea(links.first());
    await links.first().click();
    await expect(page.locator('dialog.itemcard h2')).toHaveText(s.related_items[0]);
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.itemcard')).toBeHidden();
  }
});

test('配图加载成功，在讲果王的节里，图注只写图上是什么', async ({ page }) => {
  await page.goto('crops.html');
  for (const [id, f] of Object.entries(FIGURES)) {
    const img = page.locator(sec(id)).locator(`img[src="${f.src}"]`);
    await expect(img).toHaveCount(1);
    await expect.poll(() => img.evaluate((el) => (el.complete ? el.naturalWidth : 0))).toBe(f.width);
    expect(await img.evaluate((el) => el.naturalHeight)).toBe(f.height);
    await expect(page.locator(sec(id)).locator('figcaption.lab')).toHaveText(f.alt);
  }
});

test('不再标出处：节标题旁只有“待确认”；页面上没有作者名', async ({ page }) => {
  await page.goto('crops.html');
  for (const s of secs) {
    const head = page.locator(sec(s.id)).locator('.cs-head');
    await expect(head.locator('a')).toHaveCount(0);
    await expect(head.locator('.tag')).toHaveCount(s.uncertain ? 1 : 0);
    await expect(head.locator('.tag.warn')).toHaveCount(s.uncertain ? 1 : 0);
  }
  await expect(page.locator('.cs-list')).not.toContainText('星布谷地攻略组');
  await expect(page.locator('.cs-list')).not.toContainText('玩家攻略');
});

test('标题重名的节，目录里分得清', async ({ page }) => {
  await page.goto('crops.html');
  const dups = secs.filter((s) => secs.filter((x) => x.title === s.title).length > 1);
  expect(dups.length, '数据里有重名的节').toBeGreaterThan(0);
  const texts = await page.locator('.toc a').allTextContents();
  expect(new Set(texts).size).toBe(texts.length);
});

test('无横向滚动、控制台无报错、图片都加载成功', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('crops.html');
  await page.waitForLoadState('networkidle');
  await expectNoHScroll(page);
  const broken = await page.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src));
  expect(broken).toEqual([]);
  await page.goto(`crops.html?section=${encodeURIComponent(secs.at(-1).id)}`);
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

const DIR = process.env.SHOTS_DIR;
test('截图', async ({ page }, info) => {
  test.skip(!DIR, '没有设 SHOTS_DIR');
  const out = (n) => path.resolve(DIR, `${info.project.name}-${n}.png`);
  await page.goto('crops.html');
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: out('第一屏') });
  await page.screenshot({ path: out('整页'), fullPage: true });
  const shot = async (id, n) => {
    await page.goto(`crops.html?section=${encodeURIComponent(id)}`);
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: out(n) });
  };
  await shot('丰硕作物', '3x3布局');
  await shot('攻略图-种植果王', '大布局');
  await shot('变异作物', '表格');
  await shot('攻略图-作物品质分类', '无表头表格');
  await shot('攻略图-奇异作物', 'ABCD布局');
  await shot('作物图鉴', '图鉴');
});
