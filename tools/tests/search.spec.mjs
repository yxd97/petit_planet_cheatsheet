// 全站搜索（js/search.js + js/search-sources.js）。对着正式数据，期望值都从 data/*.json 读。
// 宿主用只引入 site.js 的 tools/host.html，顶栏的搜索框就是全站搜索框。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, expectNoHScroll, expectHitArea, params, startComposing, endComposing } from './helpers.mjs';
import { visibleSections } from '../../js/crops-config.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const recipes = read('recipes');
const items = read('items');
const flowers = read('flowers');
const regions = read('starsea');
const guides = read('flower-guides');
const crops = read('crops');
const names = read('names');

const HOST = 'tools/host.html';
const SEARCH_DATA = ['crops.json', 'flower-guides.json', 'flowers.json', 'items.json', 'names.json', 'recipes.json', 'starsea.json'];
const PER_GROUP = 5;

const box = (page) => page.getByRole('combobox', { name: '全站搜索' });
const results = (page) => page.locator('.site-search .results');
const group = (page, name) => results(page).locator('section', { has: page.locator('h2', { hasText: new RegExp(`^${name}$`) }) });
/** 组里标题正好是 title 的结果。 */
const hit = (page, g, title) => group(page, g).locator('.res', { has: page.locator('.t', { hasText: new RegExp(`^${title}$`) }) });

const allTitles = new Set([
  ...recipes.map((r) => r.name), ...items.map((i) => i.name), ...flowers.flatMap((s) => [s.name, ...s.colors.map((c) => c.name)]),
  ...regions.flatMap((r) => [r.name, ...r.islands.map((i) => i.name)]), ...guides.map((g) => g.title), ...crops.map((c) => c.title),
]);
// 各组的标题（登记顺序），用来推“完全相同的那组排在最前”
const GROUP_TITLES = [
  ['菜谱', recipes.map((r) => r.name)],
  ['花卉', flowers.flatMap((s) => [s.name, ...s.colors.map((c) => c.name)])],
  ['物品', items.map((i) => i.name)],
  ['星海', regions.flatMap((r) => [r.name, ...r.islands.map((i) => i.name)])],
  ['攻略', [...guides.map((g) => g.title), ...visibleSections(crops).map((c) => c.title)]],
];
const firstGroup = (q) => GROUP_TITLES.find(([, ts]) => ts.includes(q))[0];
/** 名字不是别的东西名字的一部分：搜它只会完全命中，便于断言。 */
const alone = (name) => [...allTitles].every((t) => t === name || !t.includes(name));

const RECIPE = recipes.find((r) => alone(r.name));
const ITEM = items.find((it) => it.kind === '物品' && it.category === '作物' && alone(it.name) && items.filter((x) => x.name === it.name).length === 1);
const GROUP = items.find((it) => it.kind === '大类' && alone(it.name));
const [SPECIES, COLOR] = flowers.flatMap((s) => s.colors.map((c) => [s, c])).find(([, c]) => c.quality === '紫' && alone(c.name));
const [REGION, ISLAND] = regions.flatMap((r) => r.islands.map((is) => [r, is])).find(([, is]) => alone(is.name));
const GUIDE = guides.find((g) => alone(g.title));
const CROP = visibleSections(crops).find((s) => alone(s.title));
const ISLAND_ALIAS = names.find((n) => n.type === '星屿' && n.aliases.length);
const SAME_NAME = items.filter((it) => it.name === '紫罗兰');

test('选出的测试用条目都在数据里', () => {
  for (const x of [RECIPE, ITEM, GROUP, SPECIES, COLOR, REGION, ISLAND, GUIDE, CROP, ISLAND_ALIAS]) expect(x).toBeTruthy();
  expect(SAME_NAME.length, '数据里有两个叫“紫罗兰”的物品').toBe(2);
});

test('搜索数据在搜索框获得焦点时才加载，每个文件只取一次', async ({ page }) => {
  const errors = watchErrors(page);
  const data = [];
  page.on('request', (r) => { if (r.url().includes('/data/')) data.push(decodeURIComponent(r.url()).split('/').pop()); });
  await page.goto(HOST);
  await page.waitForLoadState('networkidle');
  expect(data, '页面打开时不加载数据').toEqual([]);
  await box(page).focus();
  await expect.poll(() => [...data].sort()).toEqual(SEARCH_DATA);
  await box(page).fill(RECIPE.name);
  await expect(hit(page, '菜谱', RECIPE.name)).toHaveCount(1);
  await box(page).fill(ITEM.name);
  await expect(hit(page, '物品', ITEM.name)).toHaveCount(1);
  await page.waitForLoadState('networkidle');
  expect([...data].sort(), '每个文件只请求一次').toEqual(SEARCH_DATA);
  expect(errors).toEqual([]);
});

test('五组都搜得到，链接指向对应页面的网址参数', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(HOST);
  const cases = [
    ['菜谱', RECIPE.name, `recipes.html?q=${encodeURIComponent(RECIPE.name)}`],
    ['物品', ITEM.name, `#item=${encodeURIComponent(ITEM.id)}`],
    ['物品', GROUP.name, `#item=${encodeURIComponent(GROUP.id)}`],
    ['花卉', COLOR.name, `flowers.html?species=${encodeURIComponent(SPECIES.id)}&color=${encodeURIComponent(COLOR.id)}`],
    ['星海', ISLAND.name, `starsea.html?region=${encodeURIComponent(REGION.id)}&island=${ISLAND.no}`],
    ['攻略', GUIDE.title, `flowers.html?section=${encodeURIComponent(GUIDE.id)}`],
    ['攻略', CROP.title, `crops.html?section=${encodeURIComponent(CROP.id)}`],
  ];
  for (const [g, q, href] of cases) {
    await box(page).fill(q);
    const a = hit(page, g, q);
    await expect(a, `${g}：${q}`).toHaveCount(1);
    await expect(a).toHaveAttribute('href', href);
    // 完全相同的那组排在最前
    await expect(results(page).locator('h2').first()).toHaveText(firstGroup(q));
  }
  // 大类的次要文字写“食材大类”
  await box(page).fill(GROUP.name);
  await expect(hit(page, '物品', GROUP.name).locator('.lab')).toHaveText('食材大类');
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('认别名：names.json 和数据自己的 aliases', async ({ page }) => {
  await page.goto(HOST);
  // 星屿的别名（names.json）
  await box(page).fill(ISLAND_ALIAS.aliases[0]);
  await expect(hit(page, '星海', ISLAND_ALIAS.name)).toHaveCount(1);
  // 花卉品种的别名（flowers.json 的 aliases）
  const sp = flowers.find((s) => s.aliases.length && !allTitles.has(s.aliases[0]));
  await box(page).fill(sp.aliases[0]);
  await expect(hit(page, '花卉', sp.name)).toHaveCount(1);
  // 物品的别名（names.json 按物品名登记，如“虾类”→ 虾）
  const n = names.find((x) => x.type === '物品' && items.some((it) => it.name === x.name || it.id === x.name));
  const it = items.find((x) => x.name === n.name || x.id === n.name);
  await box(page).fill(n.aliases[0]);
  await expect(hit(page, '物品', it.name)).toHaveCount(1);
});

test('同名的结果靠次要文字分清：两个“紫罗兰”', async ({ page }) => {
  await page.goto(HOST);
  await box(page).fill('紫罗兰');
  const both = hit(page, '物品', '紫罗兰');
  await expect(both).toHaveCount(2);
  const subs = await both.locator('.lab').allTextContents();
  expect(new Set(subs).size, '两条的次要文字不一样').toBe(2);
  expect(subs.some((s) => s.startsWith('花色'))).toBe(true);
  expect(subs.some((s) => s.startsWith('花卉品种'))).toBe(true);
  // 点花卉品种那条，打开的是品种的小卡
  const id = SAME_NAME.find((x) => x.category === '花卉品种').id;
  await both.filter({ hasText: '花卉品种' }).click();
  await expect(page.locator('dialog.itemcard')).toBeVisible();
  await expect.poll(() => decodeURIComponent(new URL(page.url()).hash)).toBe(`#item=${id}`);
});

test('排序：完全相同 > 开头相同 > 包含', async ({ page }) => {
  await page.goto(HOST);
  // 找一个物品名 q：另有物品名以它开头、也有物品名只是包含它（如“番茄”“番茄……”“瘦小番茄”）
  const ns = items.map((it) => it.name);
  const q = ns.find((n) => ns.some((x) => x !== n && x.startsWith(n)) && ns.some((x) => x.includes(n) && !x.startsWith(n)));
  expect(q).toBeTruthy();
  await box(page).fill(q);
  const g = group(page, '物品');
  await expect(g.locator('.res').first()).toBeVisible();
  if (await g.locator('.more').count()) await g.locator('.more').click(); // 有“还有 N 条”就展开
  const titles = await g.locator('.res .t').allTextContents();
  const rank = (t) => (t === q ? 0 : t.startsWith(q) ? 1 : 2);
  const ranks = titles.filter((t) => t.includes(q)).map(rank);
  expect(ranks[0]).toBe(0);
  expect(ranks, '按档位排好').toEqual([...ranks].sort((a, b) => a - b));
});

test('每组先列 5 条，“还有 N 条”展开其余的', async ({ page }) => {
  await page.goto(HOST);
  // 物品名里带“果王”的很多
  const n = items.filter((it) => it.name.includes('果王')).length;
  expect(n).toBeGreaterThan(PER_GROUP);
  await box(page).fill('果王');
  const g = group(page, '物品');
  await expect(g.locator('.res')).toHaveCount(PER_GROUP);
  await expect(g.locator('.more')).toHaveText(`还有 ${n - PER_GROUP} 条`);
  await g.locator('.more').click();
  await expect(g.locator('.res')).toHaveCount(n);
  await expect(g.locator('.more')).toHaveCount(0);
  await expect(results(page)).toBeVisible();
  await expect(box(page)).toBeFocused();
});

test('键盘：上下选、回车打开、Esc 收起', async ({ page }) => {
  await page.goto(HOST);
  await box(page).fill(RECIPE.name);
  await expect(hit(page, '菜谱', RECIPE.name)).toHaveCount(1);
  await box(page).press('Escape');
  await expect(results(page)).toBeHidden();
  await box(page).fill('之屿');
  await expect(results(page)).toBeVisible();
  const links = results(page).locator('.res, .more'); // 上下键走结果和“还有 N 条”
  // 刚出结果时一条都不选，结果框停在最上面
  await expect(results(page).locator('.res.on')).toHaveCount(0);
  expect(await results(page).evaluate((el) => el.scrollTop)).toBe(0);
  await box(page).press('ArrowDown');
  await expect(links.nth(0)).toHaveClass(/\bon\b/);
  await box(page).press('ArrowDown');
  await expect(links.nth(1)).toHaveClass(/\bon\b/);
  await expect(links.nth(0)).not.toHaveClass(/\bon\b/);
  await box(page).press('ArrowUp');
  await expect(links.nth(0)).toHaveClass(/\bon\b/);
  await box(page).press('ArrowUp'); // 到顶后转到最后一条
  await expect(links.last()).toHaveClass(/\bon\b/);
  // 回车打开选中的那条
  await box(page).fill(RECIPE.name);
  await expect(hit(page, '菜谱', RECIPE.name)).toHaveCount(1);
  await box(page).press('ArrowDown');
  await box(page).press('Enter');
  await expect(page).toHaveURL(/\/recipes\.html\?q=/);
  expect(params(page)).toEqual({ q: RECIPE.name });
});

test('点物品结果弹物品小卡，结果框收起', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(HOST);
  await box(page).fill(ITEM.name);
  await hit(page, '物品', ITEM.name).click();
  await expect(page.locator('dialog.itemcard h2')).toHaveText(ITEM.name);
  await expect(results(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.itemcard')).toBeHidden();
  await box(page).fill('没有这种东西呀');
  await expect(results(page)).toHaveText('没有找到');
  expect(errors).toEqual([]);
});

// ---------- 输入法组字、读屏语义 ----------

test('输入法组字期间不过滤，组字结束后再过滤', async ({ page }) => {
  await page.goto(HOST);
  await startComposing(box(page), 'xx');
  await expect(results(page)).toBeHidden();
  await expect(box(page)).toHaveAttribute('aria-expanded', 'false');
  await endComposing(box(page), RECIPE.name);
  await expect(hit(page, '菜谱', RECIPE.name)).toBeVisible();
});

test('读屏语义：组合框、结果列表、展开状态、当前选中项', async ({ page }) => {
  await page.goto(HOST);
  const input = box(page);
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  const list = page.locator(`#${await input.getAttribute('aria-controls')}`);
  await expect(list).toHaveAttribute('role', 'listbox');
  await input.fill(RECIPE.name);
  await expect(input).toHaveAttribute('aria-expanded', 'true');
  await expect(list.getByRole('option', { name: RECIPE.name })).toHaveCount(1);
  await expect(list.getByRole('group', { name: '菜谱' })).toHaveCount(1);
  await input.press('ArrowDown');
  const id = await input.getAttribute('aria-activedescendant');
  await expect(list.locator(`[id="${id}"]`)).toHaveAttribute('aria-selected', 'true');
  await expect(list.locator('[aria-selected="true"]')).toHaveCount(1);
  await input.press('Escape');
  await expect(input).toHaveAttribute('aria-expanded', 'false');
});

test('读屏语义：Esc 收起后不再指着选中项；上下键能走到“还有 N 条”，回车展开', async ({ page }) => {
  await page.goto(HOST);
  const input = box(page);
  await input.fill('之屿');
  const more = results(page).locator('.more').first();
  await expect(more).toBeVisible();
  const opts = results(page).locator('.res, .more');
  const idx = await more.evaluate((m) => [...m.closest('.results').querySelectorAll('.res, .more')].indexOf(m));
  for (let i = 0; i <= idx; i++) await input.press('ArrowDown');
  await expect(more).toHaveAttribute('aria-selected', 'true');
  await expect(input).toHaveAttribute('aria-activedescendant', await more.getAttribute('id'));
  const g = group(page, await more.getAttribute('data-group')); // 按组名找：展开后整个结果框会重画
  const before = await g.locator('.res').count();
  await input.press('Enter');
  await expect(g.locator('.more')).toHaveCount(0);
  await expect(g.locator('.res')).not.toHaveCount(before);
  await expect(opts.nth(idx)).toHaveAttribute('aria-selected', 'true'); // 新露出来的第一条
  await expect(opts.nth(idx)).toHaveAttribute('href', /./); // 是一条结果（链接），不是“还有 N 条”按钮
  await input.press('Escape');
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  await expect(input).not.toHaveAttribute('aria-activedescendant', /.*/);
});

// 三个搜索框的清除按钮：框里有字时才出现，点了清空、焦点回到输入框、照常按空输入过滤
const CLEAR_CASES = [
  ['全站搜索', 'recipes.html', (p) => p.locator('.site-search input'), RECIPE.name,
    async (p) => { await expect(p.locator('.site-search .results')).toBeVisible(); },
    async (p) => { await expect(p.locator('.site-search .results')).toBeHidden(); }],
  ['菜谱页搜索', 'recipes.html', (p) => p.locator('#rcp-q'), RECIPE.name,
    async (p) => { await expect(p.locator('details.rcp:visible')).toHaveCount(1); },
    async (p) => { await expect(p.locator('details.rcp:visible')).toHaveCount(recipes.length); expect(params(p)).toEqual({}); }],
  ['星海特产搜索', 'starsea.html', (p) => p.locator('.ss-find input'), ITEM.name,
    async (p) => { await expect(p.locator('.ss-hits')).toBeVisible(); },
    async (p) => { await expect(p.locator('.ss-hits')).toBeHidden(); }],
];

for (const [name, url, inputOf, text, filtered, cleared] of CLEAR_CASES) {
  test(`${name}：清除按钮`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(url);
    const input = inputOf(page);
    const btn = input.locator('xpath=..').getByRole('button', { name: '清空' });
    await expect(btn).toBeHidden();
    await input.fill(text);
    await filtered(page);
    await expect(btn).toBeVisible();
    await expectHitArea(btn);
    await expect(btn.locator('svg use')).toHaveAttribute('href', '#i-x');
    await btn.click();
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await expect(btn).toBeHidden();
    await cleared(page);
    expect(errors).toEqual([]);
  });
}
