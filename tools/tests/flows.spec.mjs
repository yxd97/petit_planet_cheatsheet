// 全流程测试：对应本站的设计原则“从输入关键词到看到答案最多点 2 下”：打字不算，点击用 tap() 记数。
// 期望值都从 data/*.json 读。四种视口都跑。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { routeFor } from '../../js/breeding.js';
import { watchErrors, expectNoHScroll, params, expectFullyShown } from './helpers.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const recipes = read('recipes');
const items = read('items');
const flowers = read('flowers');
const regions = read('starsea');
const guides = read('guides');
const itemById = new Map(items.map((it) => [it.id, it]));

const home = (page) => page.locator('.home-search');
const box = (page) => home(page).getByRole('combobox', { name: '全站搜索' });
const group = (page, name) => home(page).locator('.results section', { has: page.locator('h2', { hasText: new RegExp(`^${name}$`) }) });
const hit = (page, g, title) => group(page, g).locator('.res', { has: page.locator('.t', { hasText: new RegExp(`^${title}$`) }) });
const card = (page) => page.locator('dialog.itemcard');
const field = (page, name) => card(page).locator('dt', { hasText: name }).locator('xpath=following-sibling::dd[1]');

/** 记点击次数的点击。 */
function counter() {
  const c = { n: 0 };
  c.tap = async (locator) => { c.n += 1; await locator.click(); };
  return c;
}

// 菜名：带槽位、菜名不是别的菜名一部分的第一道（三色果米糕在数据里就用它）
const RECIPE = recipes.find((r) => r.name === '三色果米糕') ?? recipes.find((r) => r.slots.length);
// 花色：有至少两步路线的紫品花色，优先黑绒月季
const COLORS = flowers.flatMap((s) => s.colors.map((c) => [s, c]));
const [SP, COLOR] = COLORS.find(([, c]) => c.name === '黑绒月季')
  ?? COLORS.find(([s, c]) => c.quality === '紫' && routeFor(s, c.id).steps.length >= 2);
// 全站搜索里各组的标题（攻略组：整篇、每章、布局器）
const TITLES = new Set([...guides.map((g) => g.title), ...guides.flatMap((g) => (g.sections ?? []).map((s) => s.id)), '奇异作物布局器', ...recipes.map((r) => r.name), ...items.map((it) => it.name),
  ...flowers.flatMap((s) => [s.name, ...s.colors.map((c) => c.name)]), ...regions.flatMap((r) => [r.name, ...r.islands.map((is) => is.name)])]);
// 食材：竹笋（有获取途径）
const FOOD = itemById.get('竹笋') ?? items.find((it) => it.category === '作物' && it.obtain.length);

test('首页搜菜名 → 点结果 → 看到配方（2 下以内）', { tag: '@四种屏幕' }, async ({ page }) => {
  const errors = watchErrors(page);
  const c = counter();
  await page.goto('index.html');
  await box(page).fill(RECIPE.name);
  await c.tap(hit(page, '菜谱', RECIPE.name));
  await expect(page).toHaveURL(/\/recipes\.html\?q=/);
  const opened = page.locator('details.rcp[open]');
  await expect(opened.locator('.nm')).toHaveText(RECIPE.name);
  await expect(opened.locator('.slots li')).toHaveCount(RECIPE.slots.length);
  await expect(opened.locator('.slots li').first()).toBeInViewport();
  expect(c.n).toBeLessThanOrEqual(2);
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('首页搜花色 → 点结果 → 看到它的系谱树（2 下以内）', { tag: '@四种屏幕' }, async ({ page }) => {
  const errors = watchErrors(page);
  const c = counter();
  await page.goto('index.html');
  await box(page).fill(COLOR.name);
  await c.tap(hit(page, '花卉', COLOR.name));
  await expect(page).toHaveURL(/\/flowers\.html\?/);
  expect(params(page)).toMatchObject({ species: SP.id, color: COLOR.id });
  await expect(page.locator('#answer h2 a[data-item]')).toHaveText(COLOR.name);
  // 系谱树：每一步的产出都是一个展开的节点（前面有它的两个亲本），树根是搜的这个花色
  const route = routeFor(SP, COLOR.id);
  const tree = page.locator('#answer > .trees .tree');
  await expect(tree).toHaveCount(1);
  const open = await tree.locator('.kids + .pn').evaluateAll((ns) => ns.map((n) => n.dataset.color));
  expect([...open].sort()).toEqual(route.steps.map((s) => s.child).sort());
  expect(open.at(-1)).toBe(COLOR.id);
  await expect(tree.locator('.pn.on')).toHaveAttribute('data-color', COLOR.id);
  // 给读屏软件的步骤和路线一样多，最后一步配出这个花色
  const steps = page.locator('#answer > ol.vh > li');
  await expect(steps).toHaveCount(route.steps.length);
  await expect(steps.last()).toContainText(route.steps.at(-1).child);
  // 答案的标题在屏幕上，树也露出来了
  await expect(async () => { await expectFullyShown(page, page.locator('#answer h2'), '答案的标题'); }).toPass({ timeout: 5000 });
  await expect(page.locator('#answer > .trees')).toBeInViewport();
  expect(c.n).toBeLessThanOrEqual(2);
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('首页搜食材 → 点结果 → 物品小卡里看到获取途径（2 下以内）', { tag: '@四种屏幕' }, async ({ page }) => {
  const errors = watchErrors(page);
  const c = counter();
  await page.goto('index.html');
  await box(page).fill(FOOD.name);
  await c.tap(hit(page, '物品', FOOD.name));
  await expect(card(page).locator('h2')).toHaveText(FOOD.name);
  await expect(field(page, '从哪获得').locator('li')).toHaveCount(FOOD.obtain.length);
  await expect(field(page, '从哪获得')).toBeInViewport();
  expect(c.n).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});

test('菜谱页点食材 → 物品小卡 → 点星屿 → 星海页高亮那个星屿，不用手动换页', { tag: '@四种屏幕' }, async ({ page }) => {
  const errors = watchErrors(page);
  // 数据里第一道：某个槽位的食材（或大类）有星屿产出
  const islandOf = (id) => itemById.get(id)?.obtain.find((o) => o.island);
  const r = recipes.find((x) => x.slots.some((s) => islandOf(s.group)));
  const slot = r.slots.find((s) => islandOf(s.group));
  const ob = islandOf(slot.group);
  const region = regions.find((x) => x.islands.some((is) => is.id === ob.island));
  const island = region.islands.find((is) => is.id === ob.island);

  await page.goto(`recipes.html?q=${encodeURIComponent(r.name)}`);
  await page.locator('details.rcp[open] .slots').locator(`a[data-item="${slot.group}"]`).first().click();
  await expect(card(page).locator('h2')).toHaveText(itemById.get(slot.group).name);
  await field(page, '从哪获得').getByRole('link', { name: `${region.name} · ${island.name}` }).click();
  await expect(page).toHaveURL(/\/starsea\.html\?/);
  expect(params(page)).toEqual({ region: region.id, island: String(island.no) });
  await expect(page.locator('#ss-detail-title')).toHaveText(island.name);
  const sel = region.has_map ? `.ss-map a.isl[data-no="${island.no}"]` : `.ss-list a[data-no="${island.no}"]`;
  await expect(page.locator(sel)).toHaveAttribute('aria-current', '');
  expect(errors).toEqual([]);
});

test('首页点示例问题 → 点结果 → 看到答案（2 下以内）', { tag: '@四种屏幕' }, async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('index.html');
  const asks = page.locator('.home-ask [data-q]');
  const qs = await asks.evaluateAll((bs) => bs.map((b) => b.dataset.q));
  expect(qs.length).toBeGreaterThanOrEqual(3);
  for (const [i, q] of qs.entries()) {
    const c = counter();
    await page.goto('index.html');
    await c.tap(asks.nth(i));
    await expect(box(page)).toHaveValue(q);
    // 示例的关键词在搜索结果里有完全对得上的一条，排在第一条：名字就是它（如“果王”→ 果王培育的“果王”一章），或者它是某篇攻略的关键词
    const first = home(page).locator('.results .res').first();
    const guide = guides.find((g) => g.keywords.includes(q));
    const exact = TITLES.has(q) ? q : guide?.title;
    expect(exact, `“${q}”在数据里要有完全对得上的条目`).toBeTruthy();
    await expect(first.locator('.t')).toHaveText(exact);
    const href = await first.getAttribute('href');
    const item = await first.getAttribute('data-item');
    await c.tap(first);
    if (item) {
      // 物品：小卡里有获取途径
      await expect(card(page).locator('h2')).toHaveText(itemById.get(item).name);
      await expect(field(page, '从哪获得').locator('li').first()).toBeVisible();
    } else {
      const want = new URL(href, page.url());
      await expect.poll(() => new URL(page.url()).pathname).toBe(want.pathname);
      expect(params(page)).toMatchObject(Object.fromEntries(want.searchParams));
      // 落地页上能看到这个名字
      await expect(page.locator('main')).toContainText(q);
    }
    expect(c.n, q).toBeLessThanOrEqual(2);
  }
  expect(errors).toEqual([]);
});
