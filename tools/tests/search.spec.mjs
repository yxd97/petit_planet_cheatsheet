// 全站搜索（js/search.js + js/search-sources.js）。对着正式数据，期望值都从 data/*.json 读。
// 宿主用只引入 site.js 的 tools/host.html，顶栏的搜索框就是全站搜索框。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, expectNoHScroll, expectHitArea, params } from './helpers.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const recipes = read('recipes');
const items = read('items');
const flowers = read('flowers');
const regions = read('starsea');
const guides = read('guides');
const names = read('names');
const dye = read('dye');

const CROP = guides.find((g) => g.page === 'crops');
const CHAPTERS = CROP.sections.map((s) => s.id); // 丰硕、奇异、果王：每章一条
const LAYOUTER = '奇异作物布局器';
const HOST = 'tools/host.html';
const SEARCH_DATA = ['dye.json', 'flowers.json', 'guides.json', 'items.json', 'names.json', 'recipes.json', 'starsea.json'];
const PER_GROUP = 5;

const box = (page) => page.getByRole('combobox', { name: '全站搜索' });
const results = (page) => page.locator('.site-search .results');
const group = (page, name) => results(page).locator('section', { has: page.locator('h2', { hasText: new RegExp(`^${name}$`) }) });
/** 组里标题正好是 title 的结果。 */
const hit = (page, g, title) => group(page, g).locator('.res', { has: page.locator('.t', { hasText: new RegExp(`^${title}$`) }) });

const allTitles = new Set([
  ...recipes.map((r) => r.name), ...items.map((i) => i.name), ...flowers.flatMap((s) => [s.name, ...s.colors.map((c) => c.name)]),
  ...regions.flatMap((r) => [r.name, ...r.islands.map((i) => i.name)]), '染发', ...dye.hair_colors, ...guides.map((g) => g.title), ...CHAPTERS, LAYOUTER,
]);
// 各组的标题（登记顺序），用来推“完全相同的那组排在最前”
const GROUP_TITLES = [
  ['菜谱', recipes.map((r) => r.name)],
  ['花卉', flowers.flatMap((s) => [s.name, ...s.colors.map((c) => c.name)])],
  ['物品', items.map((i) => i.name)],
  ['星海', regions.flatMap((r) => [r.name, ...r.islands.map((i) => i.name)])],
  ['染发', ['染发', ...dye.hair_colors]],
  ['攻略', [...guides.map((g) => g.title), ...CHAPTERS, LAYOUTER]],
];
const firstGroup = (q) => GROUP_TITLES.find(([, ts]) => ts.includes(q))[0];
/** 名字不是别的东西名字的一部分：搜它只会完全命中，便于断言。 */
const alone = (name) => [...allTitles].every((t) => t === name || !t.includes(name));

const RECIPE = recipes.find((r) => alone(r.name));
const ITEM = items.find((it) => it.kind === '物品' && it.category === '作物' && alone(it.name) && items.filter((x) => x.name === it.name).length === 1);
const GROUP = items.find((it) => it.kind === '大类' && alone(it.name));
const [SPECIES, COLOR] = flowers.flatMap((s) => s.colors.map((c) => [s, c])).find(([, c]) => c.quality === '紫' && alone(c.name));
const [REGION, ISLAND] = regions.flatMap((r) => r.islands.map((is) => [r, is])).find(([, is]) => alone(is.name));
const GUIDE = guides.find((g) => g.page === 'breeding');

const ISLAND_ALIAS = names.find((n) => n.type === '星屿' && n.aliases.length);
const SAME_NAME = items.filter((it) => it.name === '紫罗兰');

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

test('六组都搜得到，链接指向对应页面的网址参数', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(HOST);
  const cases = [
    ['菜谱', RECIPE.name, `recipes.html?q=${encodeURIComponent(RECIPE.name)}`],
    ['物品', ITEM.name, `#item=${encodeURIComponent(ITEM.id)}`],
    ['物品', GROUP.name, `#item=${encodeURIComponent(GROUP.id)}`],
    ['花卉', COLOR.name, `flowers.html?species=${encodeURIComponent(SPECIES.id)}&color=${encodeURIComponent(COLOR.id)}`],
    ['星海', ISLAND.name, `starsea.html?region=${encodeURIComponent(REGION.id)}&island=${ISLAND.no}`],
    ['染发', '粉色', `dye.html?hair=${encodeURIComponent('粉色')}`],
    ['染发', '染发', 'dye.html'],
    ['攻略', GUIDE.title, 'breeding.html'],
    ['攻略', CROP.title, 'crops.html'],
    ['攻略', '丰硕', `crops.html?section=${encodeURIComponent('丰硕')}`],
    ['攻略', LAYOUTER, 'layout.html'],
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

// ---------- “攻略”组：每篇一条，分章的每章一条，再加布局器 ----------

test('攻略组：每篇攻略一条链到攻略页，每章一条链到对应章，布局器一条；条目只有分章的那几条带次要文字', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(HOST);
  for (const g of guides) {
    await box(page).fill(g.title);
    const a = hit(page, '攻略', g.title);
    await expect(a, g.title).toHaveCount(1);
    await expect(a).toHaveText(g.title);
    await expect(a).toHaveAttribute('href', `${g.page}.html`);
  }
  // 每章一条：标题是章名，次要文字是攻略名（章名“果王”和攻略“果王培育”同时出现时，分得清哪条是哪条）
  for (const id of CHAPTERS) {
    await box(page).fill(id);
    const a = hit(page, '攻略', id);
    await expect(a, id).toHaveCount(1);
    await expect(a.locator('.lab')).toHaveText(CROP.title);
    await expect(a).toHaveAttribute('href', `crops.html?section=${encodeURIComponent(id)}`);
    await expectHitArea(a);
  }
  await box(page).fill('布局器');
  const lay = hit(page, '攻略', LAYOUTER);
  await expect(lay).toHaveCount(1);
  await expect(lay.locator('.lab')).toHaveCount(0);
  await expect(lay).toHaveAttribute('href', 'layout.html');
  expect(errors).toEqual([]);
});

test('攻略组：搜“丰硕”只到丰硕章，搜“奇异”到奇异章和布局器，搜“果王培育”到整篇；keywords 里的词也搜得到整篇', async ({ page }) => {
  await page.goto(HOST);
  const titles = async () => (await group(page, '攻略').locator('.res .t').allTextContents()).sort();
  await box(page).fill('丰硕');
  // 章名不在整篇的 keywords 里：整篇那条不出，只有章那一条
  expect(await titles()).toEqual(['丰硕']);
  await box(page).fill('奇异');
  expect(await titles()).toEqual(['奇异', LAYOUTER].sort());
  await box(page).fill('果王培育');
  expect(await titles()).toEqual(['果王培育']);
  // 每个关键词：攻略组正好是标题或关键词含这个词的那几篇，加上名字含这个词的章和布局器（它认“布局器”“奇异”“布局”）
  const want = (k) => [
    ...guides.filter((x) => [x.title, ...x.keywords].some((s) => s.includes(k))).map((x) => x.title),
    ...CHAPTERS.filter((c) => c.includes(k)),
    ...([LAYOUTER, '布局器', '奇异', '布局'].some((s) => s.includes(k)) ? [LAYOUTER] : []),
  ].sort();
  for (const g of guides) {
    expect(g.keywords.length, `${g.title} 有关键词`).toBeGreaterThan(0);
    for (const k of g.keywords) {
      await box(page).fill(k);
      await expect(hit(page, '攻略', g.title), `${g.title}：${k}`).toHaveAttribute('href', `${g.page}.html`);
      expect(await titles(), k).toEqual(want(k));
    }
  }
  expect(GUIDE.keywords).toContain('退化');
  // 关键词只搜得到攻略，不显示在结果里
  await box(page).fill('退化');
  await expect(hit(page, '攻略', GUIDE.title).locator('.t')).toHaveText(GUIDE.title);
  await expect(hit(page, '攻略', GUIDE.title)).not.toContainText('退化');
});

// ---------- “染发”组：染发页和 10 种发色 ----------

test('染发组：10 种发色各一条，搜“粉色”“染粉色”都到 dye.html?hair=粉色；点了到染发页倒查这个发色', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(HOST);
  for (const h of dye.hair_colors) {
    for (const q of [h, `染${h}`]) {
      await box(page).fill(q);
      const a = hit(page, '染发', h);
      await expect(a, q).toHaveCount(1);
      await expect(a).toHaveAttribute('href', `dye.html?hair=${encodeURIComponent(h)}`);
      await expect(a.locator('.lab')).toHaveText('发色');
    }
  }
  // 发色名正好相同时，染发组排在最前
  await box(page).fill('橙色');
  await expect(results(page).locator('h2').first()).toHaveText('染发');
  // “发色”“鲜花染发”找到染发页
  for (const q of ['发色', '鲜花染发']) {
    await box(page).fill(q);
    await expect(hit(page, '染发', '染发'), q).toHaveAttribute('href', 'dye.html');
  }
  await box(page).fill('染粉色');
  await hit(page, '染发', '粉色').click();
  await expect(page).toHaveURL(/\/dye\.html\?/);
  expect(params(page)).toEqual({ hair: '粉色' });
  await expect(page.locator('#dy-hairs .chip[aria-pressed="true"]')).toHaveText('粉色');
  expect(errors).toEqual([]);
});

test('花色改了正名：搜旧名“黑绒紫罗兰”“炽霞大花马齿苋”得到新名的花，新名直接也搜得到', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(HOST);
  for (const [OLD, NEW, spId, cid] of [['黑绒紫罗兰', '雾绒紫罗兰', '紫罗兰', '雾绒'], ['炽霞大花马齿苋', '绮霞大花马齿苋', '大花马齿苋', '绮霞']]) {
    const sp = flowers.find((s) => s.id === spId);
    expect(sp.colors.find((c) => c.id === cid)?.name, `${spId} 的花色 ${cid}`).toBe(NEW);
    expect(allTitles.has(OLD), `${OLD} 不再是任何东西的名字`).toBe(false);
    for (const q of [OLD, NEW]) {
      await box(page).fill(q);
      // 花卉组：去花色页，网址里是新的花色 id
      const flower = hit(page, '花卉', NEW);
      await expect(flower, q).toHaveCount(1);
      await expect(flower).toHaveAttribute('href', `flowers.html?species=${encodeURIComponent(spId)}&color=${encodeURIComponent(cid)}`);
      // 物品组：弹新名的小卡
      const item = hit(page, '物品', NEW);
      await expect(item, q).toHaveCount(1);
      await expect(item).toHaveAttribute('data-item', NEW);
      // 结果里显示的都是新名
      await expect(results(page).locator('.res .t', { hasText: OLD })).toHaveCount(0);
    }
    await box(page).fill(OLD);
    await hit(page, '物品', NEW).click();
    await expect(page.locator('dialog.itemcard h2')).toHaveText(NEW);
    await page.keyboard.press('Escape');
  }
  // 品种别名 + 改名前的短名（“炽霞马齿苋”）也照旧搜得到
  for (const q of ['炽霞马齿苋', '绮霞马齿苋']) {
    await box(page).fill(q);
    await expect(hit(page, '花卉', '绮霞大花马齿苋'), q).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});

test('星屿改了名：搜旧名找到新名的岛；“陶罐之屿”现在是塔法 12 号岛的正式名', async ({ page }) => {
  const errors = watchErrors(page);
  const islandAt = (rid, no) => regions.find((r) => r.id === rid).islands.find((is) => is.no === no);
  const link = (rid, is) => `starsea.html?region=${encodeURIComponent(rid)}&island=${is.no}`;
  await page.goto(HOST);
  // [旧名, 区, 编号]：编号没变，岛改了名
  for (const [old, rid, no] of [['望洋之屿', 'T31', 1], ['金秋麦浪之屿', 'H83', 7], ['陶罐花池之屿', 'T31', 12]]) {
    const is = islandAt(rid, no);
    expect(is.aliases, `${is.name} 的旧名`).toContain(old);
    await box(page).fill(old);
    const a = hit(page, '星海', is.name);
    await expect(a, old).toHaveCount(1);
    await expect(a).toHaveAttribute('href', link(rid, is));
    // 结果里显示的是新名，没有哪一条叫旧名
    await expect(results(page).locator('.res .t', { hasText: old })).toHaveCount(0);
  }
  // 撞名：旧的“陶罐之屿”改叫小罐屿；现在的“陶罐之屿”是原来的陶罐花池之屿。搜“陶罐之屿”只到 12 号
  const small = regions.find((r) => r.id === 'T31').islands.find((is) => is.name === '小罐屿');
  const pot = islandAt('T31', 12);
  expect(pot.name).toBe('陶罐之屿');
  expect(small.aliases ?? []).not.toContain('陶罐之屿');
  await box(page).fill('陶罐之屿');
  await expect(hit(page, '星海', '陶罐之屿')).toHaveAttribute('href', link('T31', pot));
  await expect(hit(page, '星海', '小罐屿')).toHaveCount(0);
  // 点旧名的结果，到星海页看到的是新名
  await box(page).fill('望洋之屿');
  await hit(page, '星海', islandAt('T31', 1).name).click();
  await expect(page).toHaveURL(/\/starsea\.html\?/);
  expect(params(page)).toEqual({ region: 'T31', island: '1' });
  await expect(page.locator('#ss-detail-title')).toHaveText(islandAt('T31', 1).name);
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

test('排序：完全相同 > 开头相同 > 包含；染发组不收花名，搜花名时最前面是花卉组', async ({ page }) => {
  await page.goto(HOST);
  await box(page).fill('淡粉雏菊');
  await expect(results(page).locator('h2').first()).toHaveText('花卉');
  await expect(group(page, '染发')).toHaveCount(0);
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

test('键盘：上下选、回车打开、Esc 收起；走到“还有 N 条”按回车展开', async ({ page }) => {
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
  // “还有 N 条”也能走到，回车展开，选中项换成新露出来的第一条
  const more = results(page).locator('.more').first();
  const at = await more.evaluate((m) => [...m.closest('.results').querySelectorAll('.res, .more')].indexOf(m));
  await box(page).press('ArrowDown'); // 从最后一条转回第一条
  for (let i = 0; i < at; i++) await box(page).press('ArrowDown');
  await expect(more).toHaveAttribute('aria-selected', 'true');
  await box(page).press('Enter');
  await expect(links.nth(at)).toHaveClass(/\bres\b.*\bon\b/);
  // 回车打开选中的那条
  await box(page).fill(RECIPE.name);
  await expect(hit(page, '菜谱', RECIPE.name)).toHaveCount(1);
  await box(page).press('ArrowDown');
  await box(page).press('Enter');
  await expect(page).toHaveURL(/\/recipes\.html\?q=/);
  expect(params(page)).toEqual({ q: RECIPE.name });
});

test('搜索还在等数据时焦点离开了搜索框：数据到了以后结果框不再展开', async ({ page }) => {
  const errors = watchErrors(page);
  // 拦住一个搜索数据文件，等焦点移走后再放行（最多拦 10 秒，免得测试卡住）。不靠时序碰运气
  let release;
  const gate = new Promise((r) => { release = r; });
  await page.route('**/data/recipes.json', async (route) => {
    await Promise.race([gate, new Promise((r) => setTimeout(r, 10_000))]);
    await route.continue();
  });
  await page.goto(HOST);
  await page.locator('main').evaluate((m) => { m.innerHTML = '<button type="button" id="elsewhere">别处</button>'; });
  const asked = page.waitForRequest('**/data/recipes.json');
  await box(page).fill(RECIPE.name); // 获得焦点、输入：两次搜索都在等 recipes.json
  await asked;
  await page.locator('#elsewhere').focus();
  await expect(page.locator('#elsewhere')).toBeFocused();
  release();
  // 等搜索数据全到、排在后面的搜索也跑完（再过一个宏任务）
  await page.evaluate(async (files) => {
    await Promise.all(files.map((f) => fetch(`data/${f}`).then((r) => r.text())));
    await new Promise((r) => setTimeout(r, 100));
  }, SEARCH_DATA);
  await expect(box(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(results(page)).toBeHidden();
  await page.unroute('**/data/recipes.json');
  // 焦点回来：照常出结果
  await box(page).focus();
  await expect(hit(page, '菜谱', RECIPE.name)).toHaveCount(1);
  await expect(box(page)).toHaveAttribute('aria-expanded', 'true');
  expect(errors).toEqual([]);
});

test('点物品结果弹小卡，结果框收起；小卡按 Esc 关掉、焦点回到搜索框：结果框照旧展开；搜不到写“没有找到”', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(HOST);
  await box(page).fill(ITEM.name);
  await hit(page, '物品', ITEM.name).click();
  await expect(page.locator('dialog.itemcard[open] h2')).toHaveText(ITEM.name);
  await expect(results(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.itemcard[open]')).toHaveCount(0);
  await expect(box(page)).toBeFocused();
  await expect(hit(page, '物品', ITEM.name)).toBeVisible();
  await expect(box(page)).toHaveAttribute('aria-expanded', 'true');
  await box(page).fill('没有这种东西呀');
  await expect(results(page)).toHaveText('没有找到');
  expect(errors).toEqual([]);
});

// ---------- 读屏语义 ----------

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
  await expect(input).not.toHaveAttribute('aria-activedescendant', /.*/);
});

// 四个搜索框的清除按钮：框里有字时才出现，点了清空、焦点回到输入框、照常按空输入过滤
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
  ['花卉页搜索', 'flowers.html', (p) => p.locator('#fl-q'), COLOR.name,
    async (p) => { await expect(p.locator('#fl-hits button.chip .t').first()).toHaveText(COLOR.name); },
    async (p) => { await expect(p.locator('#fl-hits')).toBeHidden(); expect(params(p)).toEqual({}); }],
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
