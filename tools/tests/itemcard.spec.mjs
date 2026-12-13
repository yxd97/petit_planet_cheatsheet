// 物品小卡。对着正式数据 data/*.json。
// 图标看 has_icon：为 true 时小卡请求 assets/items/<物品 id>.webp，要返回 200 并真的显示出来；
// 不为 true 时显示占位格，不许请求图标。期望值都从数据里读，不写死哪个物品有没有图标。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PAGES, watchErrors, expectNoHScroll, expectHitArea, expectHash, params, withSite } from './helpers.mjs';
import { recipesUsing, priceLines } from '../../js/itemcard.js';
import { uncertainText } from '../../js/util.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const items = read('items');
const recipes = read('recipes');
const byId = new Map(items.map((it) => [it.id, it]));
const dishNames = (id) => recipesUsing(byId.get(id), recipes).map(({ recipe }) => recipe.name);

const card = (page) => page.locator('dialog.itemcard');
/** 小卡里某一栏（dt 文字为 name）的内容 dd。按栏找，不靠位置，也不在整张小卡里按名字碰运气。 */
const field = (page, name) => card(page).locator('dt', { hasText: name }).locator('xpath=following-sibling::dd[1]');
const hash = (id) => `#item=${encodeURIComponent(id)}`;
// 宿主页：只引入 site.js 的最小页面（tools/host.html），自己不加载数据、不放图片，不和正式页面的内容互相干扰
const HOST = 'tools/host.html';

/** 记下对物品图标 assets/items/ 的响应：[{ path: 'assets/items/…'（已解码）, status }]。宿主页面自己的图片（如菜谱页的菜品图标）不算。 */
function watchAssets(page) {
  const list = [];
  page.on('response', (r) => {
    const p = decodeURIComponent(new URL(r.url()).pathname);
    const i = p.indexOf('/assets/items/');
    if (i >= 0) list.push({ path: p.slice(i + 1), status: r.status() });
  });
  return list;
}

const hasIcon = (id) => byId.get(id).has_icon === true;

/** 小卡标题行的图标按 has_icon：有图标就要加载成功、真的显示（自然宽度大于 0）；没有就是占位格、没有 img。 */
async function expectThumb(page, id) {
  if (hasIcon(id)) {
    const img = card(page).locator('.thumb img');
    await expect(img).toHaveAttribute('src', `assets/items/${encodeURIComponent(id)}.webp`);
    await expect.poll(() => img.evaluate((el) => (el.complete ? el.naturalWidth : 0))).toBeGreaterThan(0);
    await expect(card(page).locator('.thumb.empty')).toHaveCount(0);
  } else {
    await expect(card(page).locator('.thumb.empty')).toBeVisible();
    await expect(card(page).locator('img')).toHaveCount(0);
  }
}

/** 请求过的图标正好是打开过的、有图标的物品的图标，并且都返回 200。 */
function expectIconRequests(assets, ids) {
  const want = [...new Set(ids.filter(hasIcon).map((id) => `assets/items/${id}.webp`))].sort();
  expect([...new Set(assets.map((a) => a.path))].sort()).toEqual(want);
  for (const a of assets) expect(a.status, a.path).toBe(200);
}

// 没有图标的物品：从数据里挑一种树
const NO_ICON = items.find((it) => it.kind === '物品' && it.category === '树木' && it.has_icon !== true)?.id;

/** 便签完整落在视口内（顶部胶带也算）。 */
async function expectNoteInViewport(page) {
  const box = await card(page).locator('.note').boundingBox();
  const vp = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
}

test('#item= 直接打开小卡；点星屿跳到星海页并带上区和编号', async ({ page }) => {
  const errors = watchErrors(page);
  const assets = watchAssets(page);
  await page.goto(`${HOST}${hash('苹果')}`);
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('h2')).toHaveText('苹果');
  await expectThumb(page, '苹果');
  await expect(card(page).locator('dt')).toHaveText(['从哪获得', '价格', '能做的菜']);

  // 每条途径一行
  const rows = field(page, '从哪获得').locator('li');
  await expect(rows).toHaveCount(byId.get('苹果').obtain.length);
  await expect(rows.first()).toContainText('采集');
  await expect(rows.first()).toContainText('摇晃果树或伐木后拾取获得');
  await expect(field(page, '能做的菜').locator('a .lnk')).toHaveText(dishNames('苹果'));

  await expectHitArea(card(page).getByRole('button', { name: '关闭' }));
  for (const a of await card(page).locator('a.go').all()) {
    await a.scrollIntoViewIfNeeded();
    await expectHitArea(a);
  }
  await expectNoHScroll(page);
  await expectNoteInViewport(page);

  // 星屿产出：竹笋产在禾夏 H83 的 4 号竹夜屿
  await page.goto(`${HOST}${hash('竹笋')}`);
  await field(page, '从哪获得').locator('li').filter({ hasText: '竹夜屿' }).getByRole('link').click();
  await expect(page).toHaveURL(/\/starsea\.html\?/);
  expect(params(page)).toEqual({ region: 'H83', island: '4' });

  // 区内通用产出跳到区
  await page.goto(`${HOST}${hash('树胶')}`);
  await field(page, '从哪获得').getByRole('link', { name: '禾夏‑H84区（沐雪季）' }).click();
  expect(params(page)).toEqual({ region: 'H84' });
  expectIconRequests(assets, ['苹果', '竹笋', '树胶']);
  expect(errors).toEqual([]);
});

test('点物品链接弹小卡；Esc 关闭后焦点回到链接、网址片段清掉', async ({ page }) => {
  const errors = watchErrors(page);
  const assets = watchAssets(page);
  await page.goto('recipes.html');
  await withSite(page, (m) => document.querySelector('main').insertAdjacentHTML('beforeend', `<p>${m.itemLink('瘦小番茄')}</p>`));

  const link = page.locator('main a[data-item]');
  await link.click();
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('h2')).toHaveText('瘦小番茄');
  await expectThumb(page, '瘦小番茄');
  await expectHash(page, hash('瘦小番茄'));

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

  expectIconRequests(assets, ['瘦小番茄']);
  expect(errors).toEqual([]);
});

test('没有图标的物品显示占位格，不请求任何图标', async ({ page }) => {
  expect(NO_ICON, '数据里应该有没有图标的树').toBeTruthy();
  const errors = watchErrors(page);
  const assets = watchAssets(page);
  await page.goto(`${HOST}${hash(NO_ICON)}`);
  await expect(card(page).locator('h2')).toHaveText(byId.get(NO_ICON).name);
  await expectThumb(page, NO_ICON);
  await page.waitForLoadState('networkidle');
  expect(assets).toEqual([]);
  expect(errors).toEqual([]);
});

test('金色海胆（火焰海胆）的小卡“能做的菜”列出梦幻海胆丛林筵；紫色海胆的不列', async ({ page }) => {
  const errors = watchErrors(page);
  const gold = items.filter((it) => it.kind === '物品' && it.quality === '金' && it.groups.includes('海胆'));
  expect(gold.map((it) => it.id)).toContain('火焰海胆');
  for (const it of gold) {
    expect(dishNames(it.id), it.id).toContain('梦幻海胆丛林筵');
    await page.goto('about:blank');
    await page.goto(`${HOST}${hash(it.id)}`);
    const dish = field(page, '能做的菜').locator('li', { hasText: '梦幻海胆丛林筵' });
    await expect(dish, it.id).toHaveCount(1);
    await expect(dish.locator('.lab')).toHaveText('需金色');
  }
  const purple = items.find((it) => it.quality === '紫' && it.groups.includes('海胆'));
  expect(dishNames(purple.id)).not.toContain('梦幻海胆丛林筵');
  expect(errors).toEqual([]);
});

test('能做的菜跳到菜谱页，网址参数正确编码', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`starsea.html${hash('瘦小番茄')}`);
  const dish = field(page, '能做的菜').getByRole('link', { name: '番茄龙虾汤' });
  await expect(dish).toHaveAttribute('href', `recipes.html?q=${encodeURIComponent('番茄龙虾汤')}`);
  await dish.click();
  await expect(page).toHaveURL(/\/recipes\.html\?q=/);
  expect(params(page)).toEqual({ q: '番茄龙虾汤' });
  expect(errors).toEqual([]);
});

test('能做的菜看品质：该品质及以上都能放，靠品质要求对上的标出要求', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${HOST}${hash('瑰黄果王黄瓜')}`);
  const dd = field(page, '能做的菜');
  await expect(dd.locator('a .lnk')).toHaveText(dishNames('瑰黄果王黄瓜'));
  // 金色黄瓜放得进要求紫色黄瓜、蔬菜的槽位：列出，标“至少紫色”
  for (const name of ['健康金玉沙拉', '时蔬烧烤派对', '冬虫夏草煲', '珍蔬麦饮']) {
    await expect(dd.locator('li', { hasText: name }).locator('.lab')).toHaveText('至少紫色');
  }
  await expect(dd.locator('li', { hasText: '梦幻锦绣香蔬宴' }).locator('.lab')).toHaveText('需金色');
  await expect(dd.locator('li', { hasText: '梦幻舒身沙拉' }).locator('.lab')).toHaveText('需金色');
  await expect(dd.locator('li', { hasText: '果蔬沙拉' }).locator('.lab')).toHaveCount(0);
  await expect(dd.locator('.lab')).toHaveCount(6);

  // 普通的花放不进要求紫色鲜花的槽位
  await page.evaluate((h) => { location.hash = h; }, hash('黄雏菊'));
  await expect(card(page).locator('h2')).toHaveText('黄雏菊');
  await expect(field(page, '能做的菜').getByRole('link', { name: '甜瓜珍色花茶' })).toHaveCount(0);

  // 大类：要求紫色蔬菜的菜也列出，标“至少紫色”
  await page.evaluate((h) => { location.hash = h; }, hash('蔬菜'));
  await expect(card(page).locator('h2')).toHaveText('蔬菜');
  await expect(field(page, '能做的菜').locator('li', { hasText: '冬虫夏草煲' }).locator('.lab')).toHaveText('至少紫色');
  expect(errors).toEqual([]);
});

test('大类列出成员，点成员换成成员的小卡', async ({ page }) => {
  const errors = watchErrors(page);
  const assets = watchAssets(page);
  await page.goto(`${HOST}${hash('蔬菜')}`);
  await expect(card(page).locator('dt')).toHaveText(['包括', '能做的菜']);
  await expectThumb(page, '蔬菜');
  const members = items.filter((it) => it.groups.includes('蔬菜')).map((it) => it.name);
  await expect(field(page, '包括').getByRole('link')).toHaveText(members);
  await expect(field(page, '能做的菜').locator('a .lnk')).toHaveText(dishNames('蔬菜'));

  const tomato = field(page, '包括').locator(`[data-item="番茄"]`);
  await tomato.scrollIntoViewIfNeeded();
  await tomato.click();
  await expect(card(page).locator('h2')).toHaveText('番茄');
  await expectHash(page, hash('番茄'));
  await expectThumb(page, '番茄');
  // 番茄 是物品，又被 瘦小番茄 等列为所属大类：三栏都有
  await expect(card(page).locator('dt')).toHaveText(["从哪获得", "价格", "包括", "能做的菜"]);
  await expect(field(page, '能做的菜').getByRole('link', { name: '番茄龙虾汤' })).toBeAttached();
  await expectNoHScroll(page);
  expectIconRequests(assets, ['蔬菜', '番茄']);
  expect(errors).toEqual([]);
});

test('大类成员没列全时，在“包括”下面写出总数（不写“wiki 自述”）；维护说明不显示', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${HOST}${hash('海鲜')}`);
  const note = byId.get('海鲜').notes.find((n) => n.startsWith('wiki 自述共'));
  expect(note).toBeTruthy();
  await expect(field(page, '包括').locator('p.lab')).toHaveText(note.replace(/^wiki 自述/, ''));
  await expect(field(page, '包括').locator('p.lab')).toHaveText(/^共 \d+ 种，这里列出 \d+ 种/);
  await expect(card(page)).not.toContainText('wiki');
  await expect(card(page)).not.toContainText('成员依据');
  // 列全了的大类不写
  await page.goto(`${HOST}${hash('蔬菜')}`);
  await expect(field(page, '包括').locator('p.lab')).toHaveCount(0);
  await expect(card(page)).not.toContainText('成员依据');
  expect(errors).toEqual([]);
});

test('花色和花卉品种的小卡能跳到花卉页', async ({ page }) => {
  const errors = watchErrors(page);
  for (const id of ['黑绒月季', '紫罗兰（品种）']) {
    await page.goto(`${HOST}${hash(id)}`);
    await expect(card(page).locator('dt').first()).toHaveText('花卉');
    const link = field(page, '花卉').getByRole('link');
    await expect(link).toHaveText('配方与育种');
    await expect(link).toHaveAttribute('href', `flowers.html?flower=${encodeURIComponent(id)}`);
    await expectHitArea(link);
    await link.click();
    await expect(page).toHaveURL(/\/flowers\.html\?flower=/);
    expect(params(page)).toEqual({ flower: id });
    // 花卉页认出了它：花色看到它自己的系谱，品种看到这个品种的系谱图
    if (byId.get(id).category === '花卉品种') {
      await expect(page.locator('#fl-chips [aria-pressed="true"]')).toHaveText(byId.get(id).name);
      await expect(page.locator('#fl-body article.chart')).toHaveCount(1);
    } else {
      await expect(page.locator('#answer h2 a[data-item]')).toHaveText(id);
    }
  }
  // 不是花的没有这一栏
  await page.goto(`${HOST}${hash('番茄')}`);
  await expect(card(page).locator('dt')).toHaveText(["从哪获得", "价格", "包括", "能做的菜"]);
  expect(errors).toEqual([]);
});

// ---------- 染发 ----------

const dye = read('dye');
const dyeOf = new Map(dye.by_flower.map((e) => [e.item, e]));

test('花的小卡有“染发”一栏：供的颜色和一份几朵，点了到染发页查这朵花', async ({ page }) => {
  const errors = watchErrors(page);
  for (const [id, text] of [['淡粉雏菊', '粉色 · 3 朵'], ['红向日葵', '红色 · 30 朵'], ['嫣紫小丽花', '黑色 · 2 朵'], ['香槟美人蕉', '橙色 · 1 朵']]) {
    await page.goto('about:blank');
    await page.goto(`${HOST}${hash(id)}`);
    // 紧跟在“花卉”后面
    await expect(card(page).locator('dt').nth(1), id).toHaveText('染发');
    const link = field(page, '染发').getByRole('link');
    await expect(link).toHaveText(text);
    await expect(link).toHaveAttribute('href', `dye.html?flower=${encodeURIComponent(id)}`);
    await expectHitArea(link);
    // 不写依据，不标待确认
    await expect(field(page, '染发')).toHaveText(text);
    await expect(field(page, '染发').locator('.tag.warn, .lab')).toHaveCount(0);
  }
  await field(page, '染发').getByRole('link').click();
  await expect(page).toHaveURL(/\/dye\.html\?/);
  expect(params(page)).toEqual({ flower: '香槟美人蕉' });
  await expect(page.locator('#dy-flower h2 a[data-item]')).toHaveText('香槟美人蕉');
  expect(errors).toEqual([]);
});

test('“染发”一栏：全部花都有，写供的颜色和朵数；朵数按 items.json 的品质对 counts', async ({ page }, info) => {
  test.skip(info.project.name !== '电脑横屏', '逐个对照数据，和视口无关');
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  // 独立口径：items.json 里类别为花的物品，每一个都要有这一栏；朵数从它自己的品质推
  const all = items.filter((it) => it.category === '花');
  expect(all).toHaveLength(93);
  await page.goto(HOST);
  for (const it of all) {
    const e = dyeOf.get(it.id);
    expect(e, it.id).toBeTruthy();
    expect(e.count, it.id).toBe(dye.counts[it.quality]);
    await page.evaluate((h) => { location.hash = h; }, hash(it.id));
    await expect(card(page).locator('h2'), it.id).toContainText(it.name);
    const link = field(page, '染发').getByRole('link');
    await expect(link, it.id).toHaveText(`${e.color} · ${dye.counts[it.quality]} 朵`);
    await expect(link).toHaveAttribute('href', `dye.html?flower=${encodeURIComponent(it.id)}`);
  }
  expect(errors).toEqual([]);
});

test('“染发”一栏：待确认的带标签和原因（改数据模拟）；数据里没有的花、花卉品种、不是花的物品不显示这一栏', async ({ page }) => {
  const errors = watchErrors(page);
  const note = 'color：测试用的原因';
  await page.route('**/data/dye.json', async (route) => {
    const data = await (await route.fetch()).json();
    Object.assign(data.by_flower.find((e) => e.item === '粉紫罗兰'), { uncertain: true, uncertain_note: note });
    data.by_flower = data.by_flower.filter((e) => e.item !== '白雏菊');
    await route.fulfill({ json: data });
  });
  await page.goto(`${HOST}${hash('粉紫罗兰')}`);
  await expect(field(page, '染发').getByRole('link')).toHaveText('紫色 · 30 朵');
  await expect(field(page, '染发').locator('.tag.warn')).toHaveText('待确认');
  await expect(field(page, '染发').locator('.lab')).toHaveText(uncertainText(note));
  await expect(field(page, '染发').locator('.lab')).toHaveText('颜色：测试用的原因');
  for (const id of ['白雏菊', '紫罗兰（品种）', '番茄']) {
    await page.goto('about:blank');
    await page.goto(`${HOST}${hash(id)}`);
    await expect(card(page).locator('h2')).toContainText(byId.get(id).name);
    await expect(card(page).locator('dt', { hasText: '染发' }), id).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('dye.json 读不到时：花的小卡照常打开、不显示“染发”一栏，页面上不写“数据没有加载出来”', async ({ page }) => {
  await page.route('**/data/dye.json', (route) => route.fulfill({ status: 500, body: '' }));
  for (const name of [HOST, 'recipes.html', 'flowers.html']) {
    await page.goto('about:blank');
    await page.goto(`${name}${hash('淡粉雏菊')}`);
    await expect(card(page).locator('h2')).toHaveText('淡粉雏菊');
    await expect(card(page).locator('dt').first()).toHaveText('花卉');
    await expect(card(page).locator('dt', { hasText: '染发' })).toHaveCount(0);
    await expect(card(page).locator('dt', { hasText: '从哪获得' })).toHaveCount(1);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('main .load-fail'), name).toHaveCount(0);
    // 换一个花的小卡也一样
    await page.evaluate((h) => { location.hash = h; }, hash('粉月季'));
    await expect(card(page).locator('h2')).toHaveText('粉月季');
    await expect(card(page).locator('dt', { hasText: '染发' })).toHaveCount(0);
    await expect(page.locator('main .load-fail'), name).toHaveCount(0);
  }
  // 染发页自己要用 dye.json：读不到时照常写提示
  await page.goto('dye.html');
  await expect(page.locator('main').getByRole('alert')).toHaveText('数据没有加载出来，请刷新重试');
});

test('关掉的同一步里又打开（换物品、同一个物品）：晚到的 close 事件不清掉新开的小卡的 #item=', async ({ page }, info) => {
  test.skip(info.project.name !== '电脑横屏', '和视口无关，跑一次就够');
  const errors = watchErrors(page);
  const open = page.locator('dialog.itemcard[open]');
  /** 在页面里同一步做完 act，再等 close 事件派发完（它是排队派发的，晚 1～100ms 不等），返回小卡和网址片段。 */
  const run = (act, arg) => withSite(page, async (m, [src, a]) => {
    const d = document.querySelector('dialog.itemcard');
    const closed = new Promise((r) => d.addEventListener('close', r, { once: true }));
    new Function('m', 'a', `return (${src})(m, a)`)(m, a);
    await Promise.race([closed, new Promise((r) => setTimeout(r, 2000))]);
    await new Promise((r) => setTimeout(r, 50));
    return { open: d.open, title: d.querySelector('h2')?.textContent ?? null, hash: decodeURIComponent(location.hash) };
  }, [act.toString(), arg]);

  for (const [what, act, arg, want] of [
    // 点关闭（或 Esc、点遮罩）的同一刻把片段改成另一个物品
    ['关掉后改片段', (m, h) => { document.querySelector('dialog.itemcard').close(); location.hash = h; }, hash('番茄'), '番茄'],
    // 后退关掉后马上前进、代码里关了又开：同一个物品
    ['关了又开同一个', (m) => { m.closeItem(); m.openItem('苹果', null); }, null, '苹果'],
    // 关了又开另一个
    ['关了又开另一个', (m) => { m.closeItem(); m.openItem('番茄', null); }, null, '番茄'],
  ]) {
    await page.goto('about:blank');
    await page.goto(`${HOST}${hash('苹果')}`);
    await expect(open.locator('h2')).toHaveText('苹果');
    const got = await run(act, arg);
    expect.soft(got, what).toEqual({ open: true, title: want, hash: `#item=${want}` }); // soft：三种情况都看一遍
    await expect.soft(open.locator('h2'), what).toHaveText(want);
  }
  // 真的关掉（Esc）：片段照常清掉
  await page.keyboard.press('Escape');
  await expect(open).toHaveCount(0);
  await expectHash(page, '');
  expect(errors).toEqual([]);
});

test('等数据的时候换了物品、或者小卡被关掉：先前那次等完数据后不再弹出', async ({ page }, info) => {
  test.skip(info.project.name !== '电脑横屏', '和视口无关，跑一次就够');
  const open = page.locator('dialog.itemcard[open]');
  /** 拦住 dye.json，返回放行的函数。最多拦 10 秒，免得测试卡住。 */
  const hold = async () => {
    let release;
    const gate = new Promise((r) => { release = r; });
    await page.route('**/data/dye.json', async (route) => {
      await Promise.race([gate, new Promise((r) => setTimeout(r, 10_000))]);
      await route.continue();
    });
    return release;
  };
  /** 等 dye.json 到了、排在它后面的打开小卡也跑完（再过一个宏任务）。 */
  const settle = () => withSite(page, async (m) => { await m.loadData('dye', { quiet: true }); await new Promise((r) => setTimeout(r, 0)); });

  // 换物品：先开花（要等 dye.json），没等到就换成番茄（不是花，不用等）；dye.json 到了以后，小卡仍是番茄
  let release = await hold();
  await page.goto(`${HOST}${hash('苹果')}`); // 先把 items 等三个文件加载好，只剩 dye.json 要等
  await expect(open.locator('h2')).toHaveText('苹果');
  await page.evaluate((h) => { location.hash = h; }, hash('淡粉雏菊'));
  await page.evaluate((h) => { location.hash = h; }, hash('番茄'));
  await expect(open.locator('h2')).toHaveText('番茄');
  release();
  await settle();
  await expect(open.locator('h2')).toHaveText('番茄');
  await expectHash(page, hash('番茄'));
  await page.unroute('**/data/dye.json');

  // 关掉：开花的小卡还在等 dye.json 时关掉（如按了后退）；dye.json 到了以后也不弹出
  release = await hold();
  await page.goto('about:blank');
  await page.goto(HOST);
  await page.waitForLoadState('networkidle');
  await page.evaluate((h) => { location.hash = h; }, hash('淡粉雏菊'));
  await page.waitForRequest('**/data/dye.json');
  await withSite(page, (m) => m.closeItem());
  release();
  await settle();
  await expect(open).toHaveCount(0);
  await page.unroute('**/data/dye.json');
});

test('dye.json 第一次打开花的小卡时才加载，只加载一次；别的物品的小卡不加载它', async ({ page }) => {
  const data = [];
  page.on('request', (r) => { if (r.url().includes('/data/')) data.push(decodeURIComponent(r.url()).split('/').pop()); });
  await page.goto(HOST);
  await page.waitForLoadState('networkidle');
  for (const id of ['番茄', '淡粉雏菊', '粉月季', '苹果']) {
    await page.evaluate((h) => { location.hash = h; }, hash(id));
    await expect(card(page).locator('h2')).toHaveText(id);
    if (id === '番茄') expect(data).not.toContain('dye.json');
    await page.keyboard.press('Escape');
    await expect(card(page)).toBeHidden();
  }
  await page.waitForLoadState('networkidle');
  expect(data.sort()).toEqual(['dye.json', 'items.json', 'recipes.json', 'starsea.json']);
});

test('改过名的物品：#item=<旧 id> 打开改名后的物品，网址片段换成新 id', async ({ page }) => {
  const errors = watchErrors(page);
  const [OLD, NEW] = ['香槟雏菊', '淡粉雏菊'];
  expect(byId.has(OLD), '旧 id 不再是一个物品').toBe(false);
  expect(byId.get(NEW).aliases).toContain(OLD);
  // 数据里凡是别名不和别的物品 id 重名的，都能这样找到；这里把它们都过一遍（宿主页）
  const renamed = items.flatMap((it) => (it.aliases ?? []).filter((a) => !byId.has(a)).map((a) => [a, it]));
  expect(renamed.map(([a]) => a)).toContain(OLD);
  const owners = (a) => items.filter((it) => (it.aliases ?? []).includes(a));
  for (const [alias, it] of renamed.filter(([a]) => owners(a).length === 1)) {
    await page.goto('about:blank');
    await page.goto(`${HOST}${hash(alias)}`);
    await expect(card(page).locator('h2'), alias).toContainText(it.name);
    await expectHash(page, hash(it.id));
  }
  // 明确的用例：任意页面带旧片段打开，编码过的、没编码的都行
  for (const name of [HOST, ...PAGES]) {
    for (const frag of [hash(OLD), `#item=${OLD}`]) {
      await page.goto('about:blank'); // 先离开，下一句是整页打开而不是只改片段
      await page.goto(`${name}${frag}`);
      await expect(card(page).locator('h2'), `${name}${frag}`).toHaveText(NEW);
      await expectHash(page, hash(NEW));
    }
  }
  // 图标是改名后的文件；它是花色，能去花卉页
  await expectThumb(page, NEW);
  await expect(field(page, '花卉').getByRole('link')).toHaveAttribute('href', `flowers.html?flower=${encodeURIComponent(NEW)}`);
  // 关掉以后片段清掉；页面开着时把片段改成旧 id 也一样
  await page.keyboard.press('Escape');
  await expect(card(page)).toBeHidden();
  await expectHash(page, '');
  await page.evaluate((h) => { location.hash = h; }, hash(OLD));
  await expect(card(page).locator('h2')).toHaveText(NEW);
  await expectHash(page, hash(NEW));
  // 数据里没有的 id 照旧不弹
  await page.goto('about:blank');
  await page.goto(`${HOST}${hash('香槟月季')}`);
  await page.waitForLoadState('networkidle');
  await expect(page.locator('dialog.itemcard[open]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('花色改了正名：#item=<旧名> 打开改名后的花；花的物品别名就是花色的别名', async ({ page }) => {
  const errors = watchErrors(page);
  // 每个花的物品都带着 flowers.json 里这个花色的全部别名（改名前的旧名、wiki 另一处的写法），小卡只认 items.json 的别名
  for (const sp of read('flowers')) for (const c of sp.colors) expect(byId.get(c.name).aliases, c.name).toEqual(c.aliases ?? []);
  // [打开用的写法, 小卡上的物品]：两朵金品改了正名，旧名是别名；新名直接打开；花色的另一个写法也打开
  const cases = [['黑绒紫罗兰', '雾绒紫罗兰'], ['炽霞大花马齿苋', '绮霞大花马齿苋'], ['雾绒紫罗兰', '雾绒紫罗兰'],
    ['绮霞大花马齿苋', '绮霞大花马齿苋'], ['摇篮百子莲', '摇蓝百子莲'], ['浅粉小丽花', '淡粉小丽花']];
  for (const [q, id] of cases) {
    if (q !== id) expect(byId.has(q), `${q} 不是一个物品的 id`).toBe(false);
    for (const frag of [hash(q), `#item=${q}`]) {
      await page.goto('about:blank');
      await page.goto(`${HOST}${frag}`);
      await expect(card(page).locator('h2'), frag).toHaveText(id);
      await expectHash(page, hash(id));
    }
    // 图标是改名后的文件；它是花色，能去花卉页
    await expectThumb(page, id);
    await expect(field(page, '花卉').getByRole('link')).toHaveAttribute('href', `flowers.html?flower=${encodeURIComponent(id)}`);
  }
  expect(errors).toEqual([]);
});

test('“香槟美人蕉”的小卡显示“待确认”和原因（名字拿不准，另一个写法是别名）', async ({ page }) => {
  const errors = watchErrors(page);
  const it = byId.get('香槟美人蕉');
  expect(it.uncertain, 'items.json 里“香槟美人蕉”标了待确认').toBe(true);
  expect(it.aliases).toContain('淡粉美人蕉');
  for (const id of ['香槟美人蕉', '淡粉美人蕉']) {
    await page.goto('about:blank');
    await page.goto(`${HOST}${hash(id)}`);
    await expect(card(page).locator('h2')).toContainText('香槟美人蕉');
    await expect(card(page).locator('h2 .tag.warn')).toHaveText('待确认');
    // 原因用次要文字写在标题下面，字段名换成中文
    const why = card(page).locator('.ttl > .lab', { hasText: uncertainText(it.uncertain_note) });
    await expect(why).toBeVisible();
    await expect(why).toHaveText(/^名称：/);
    await expect(card(page).locator('.ttl')).not.toContainText('name：');
    await expectHash(page, hash('香槟美人蕉'));
  }
  // 没有待确认的花色不带
  await page.goto('about:blank');
  await page.goto(`${HOST}${hash('淡粉雏菊')}`);
  await expect(card(page).locator('h2')).toHaveText('淡粉雏菊');
  await expect(card(page).locator('.tag.warn')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('特别的 id（含“或”、全角括号）能编码、解码、打开', async ({ page }) => {
  const errors = watchErrors(page);
  for (const id of ['素菜或荤菜', '水果或鲜花', '紫罗兰（品种）']) {
    // 编码过的片段
    await page.goto(`${HOST}${hash(id)}`);
    await expect(card(page).locator('h2')).toHaveText(byId.get(id).name);
    await expectHash(page, hash(id));
    // 没编码的片段（玩家手打或别处复制来的）
    await page.goto('about:blank'); // 先离开，下一句是整页打开而不是只改片段
    await page.goto(`${HOST}#item=${id}`);
    await expect(card(page).locator('h2')).toHaveText(byId.get(id).name);
    await expectHash(page, hash(id));
    // itemLink 生成的链接
    await page.keyboard.press('Escape');
    await withSite(page, (m, i) => document.querySelector('main').insertAdjacentHTML('beforeend', `<p>${m.itemLink(i)}</p>`), id);
    await page.locator(`main a[data-item="${id}"]`).click();
    await expect(card(page).locator('h2')).toHaveText(byId.get(id).name);
    await expectHash(page, hash(id));
  }
  // 从品种的成员点到花色“紫罗兰”（品种的显示名也是“紫罗兰”，所以按 id 认）
  await field(page, '包括').locator('[data-item="紫罗兰"]').click();
  await expectHash(page, hash('紫罗兰'));
  await expect(card(page).locator('dt').first()).toHaveText('花卉');
  expect(errors).toEqual([]);
});

test('内容很长时在小卡内部滚动，不撑破屏幕', async ({ page }) => {
  const errors = watchErrors(page);
  // 小麦：55 道菜；蔬菜：73 个成员（星海的逐岛产出撤下后，获取途径最多的物品也只有几条，撑不满小卡）
  for (const id of ['小麦', '蔬菜']) {
    await page.goto(`${HOST}${hash(id)}`);
    await expect(card(page).locator('h2')).toHaveText(id);
    await expectNoteInViewport(page);
    const body = card(page).locator('.note-body');
    const { sh, ch } = await body.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
    expect(sh, '内容比小卡高，应该在小卡内部滚动').toBeGreaterThan(ch);
    // 滚到最后一行（最后一栏的最后一条，或“暂无资料”），它要完整露在小卡的可见区域里
    const last = card(page).locator('dd').last().locator('li, .none').last();
    await last.scrollIntoViewIfNeeded();
    const [b, l] = [await body.boundingBox(), await last.boundingBox()];
    expect(l.y).toBeGreaterThanOrEqual(b.y);
    expect(l.y + l.height).toBeLessThanOrEqual(b.y + b.height + 1);
    await expectNoHScroll(page);
  }
  expect(errors).toEqual([]);
});

test('数据文件只请求一次；宿主页不加载数据', async ({ page }) => {
  const dataRequests = [];
  page.on('request', (r) => { if (r.url().includes('/data/')) dataRequests.push(decodeURIComponent(r.url())); });
  await page.goto(HOST);
  await page.waitForLoadState('networkidle');
  expect(dataRequests).toEqual([]);

  for (const id of ['螯龙虾', '医生虾', '螯龙虾']) {
    await page.evaluate((h) => { location.hash = h; }, hash(id));
    await expect(card(page)).toBeVisible();
    await expect(card(page).locator('h2')).toHaveText(id);
    await page.keyboard.press('Escape');
    await expect(card(page)).toBeHidden();
    await expectHash(page, '');
  }
  expect(dataRequests.map((u) => u.split('/').pop()).sort()).toEqual(['items.json', 'recipes.json', 'starsea.json']);
});

// ---------- 途径类型、待确认的原因、两个字的物品名的可点区域 ----------

// 途径只写了区、类型不是星屿产出的物品（钓鱼、赶海、捕虫等）：每种类型挑一个
const REGION_ONLY = items.flatMap((it) => it.obtain.filter((o) => o.region && !o.island && o.type !== '星屿产出').map((o) => ({ it, o })));
const regionName = new Map(read('starsea').map((r) => [r.id, r.name]));

test('途径带星海区时，途径类型（钓鱼、赶海、捕虫等）和区名都显示', async ({ page }) => {
  expect(REGION_ONLY.length).toBeGreaterThan(0);
  for (const type of new Set(REGION_ONLY.map(({ o }) => o.type))) {
    const { it, o } = REGION_ONLY.find((x) => x.o.type === type);
    await page.goto(`${HOST}${hash(it.id)}`);
    const row = field(page, '从哪获得').locator('li', { has: page.getByRole('link', { name: regionName.get(o.region) }) });
    await expect(row).toHaveCount(1);
    await expect(row.locator(':scope > span').first()).toHaveText(type);
  }
});

test('途径说明里的“；待确认：原因”：“待确认”显示成标签，原因照写', async ({ page }) => {
  const DOUBT = '；待确认：';
  const it = items.find((x) => x.obtain.some((o) => (o.note ?? '').includes(DOUBT)));
  expect(it, '数据里有带待确认的途径说明').toBeTruthy();
  const o = it.obtain.find((x) => (x.note ?? '').includes(DOUBT));
  const [text, why] = o.note.split(DOUBT);
  await page.goto(`${HOST}${hash(it.id)}`);
  const row = field(page, '从哪获得').locator('li').filter({ has: page.getByRole('link', { name: regionName.get(o.region) }) }).filter({ hasText: text });
  await expect(row).toHaveCount(1);
  await expect(row.locator('.tag.warn')).toHaveText('待确认');
  await expect(row.locator('.lab')).toHaveText([text, why]);
  await expect(row).not.toContainText(DOUBT);
  // 不带待确认的说明不标
  const plain = it.obtain.find((x) => x.region && x.note && !x.note.includes(DOUBT));
  if (plain) {
    const other = field(page, '从哪获得').locator('li').filter({ has: page.getByRole('link', { name: regionName.get(plain.region) }) }).filter({ hasText: plain.note });
    await expect(other.locator('.tag.warn')).toHaveCount(0);
  }
});

test('星屿产出的途径说明照原样写在星屿后面（如“限定：三色”）', async ({ page }) => {
  // 数据里的说明不讲出处：没有“wiki”“玩家攻略”这类字样
  for (const it of items) {
    for (const o of it.obtain) expect(o.note ?? '', `${it.id} 的途径说明`).not.toMatch(/wiki|玩家攻略/);
  }
  const islandName = new Map(read('starsea').flatMap((r) => r.islands.map((is) => [is.id, is.name])));
  const it = items.find((x) => x.obtain.some((o) => o.island && o.note));
  const o = it.obtain.find((x) => x.island && x.note);
  await page.goto(`${HOST}${hash(it.id)}`);
  const row = field(page, '从哪获得').locator('li').filter({ has: page.getByRole('link', { name: new RegExp(`· ${islandName.get(o.island)}$`) }) });
  await expect(row).toHaveCount(1);
  await expect(row.locator('.lab')).toHaveText(o.note);
});

test('待确认的物品：原因用次要文字写在标题下面，字段名换成中文', async ({ page }) => {
  // 正式数据里现在没有待确认的物品：把一个物品改成待确认再打开小卡
  const id = '竹笋';
  const note = 'quality：测试用的原因';
  await page.route('**/data/items.json', async (route) => {
    const list = await (await route.fetch()).json();
    Object.assign(list.find((x) => x.id === id), { uncertain: true, uncertain_note: note });
    await route.fulfill({ json: list });
  });
  await page.goto(`${HOST}${hash(id)}`);
  await expect(card(page).locator('h2 .tag.warn')).toHaveText('待确认');
  await expect(card(page).locator('.ttl .lab').last()).toHaveText(uncertainText(note));
  await expect(card(page).locator('.ttl .lab').last()).toHaveText(/^品质：/);
  await expect(card(page).locator('[title]')).toHaveCount(0);
});

test('“包括”里两个字的物品：可点区域不小于 44×44', async ({ page }) => {
  const group = items.find((it) => it.kind === '大类' && items.some((m) => m.groups.includes(it.id) && m.name.length <= 2));
  await page.goto(`${HOST}${hash(group.id)}`);
  const links = field(page, '包括').locator('a.go');
  await expect(links.first()).toBeVisible();
  for (const a of await links.all()) {
    if ((await a.innerText()).length <= 2) await expectHitArea(a);
  }
});


// ---------- 价格栏和烹饪提示 ----------
const open = async (page, id) => {
  await page.goto(`${HOST}${hash(id)}`);
  await expect(card(page).locator('h2')).toHaveText(id);
};
const dts = (page) => card(page).locator('dt');

test('价格栏：只有卖价的普通物品（苹果）', async ({ page }) => {
  await open(page, '苹果');
  const lines = field(page, '价格').locator('li');
  await expect(lines).toHaveText(['卖价 2 碎钱']);
  await expect(dts(page)).toHaveText(['从哪获得', '价格', '能做的菜']); // 价格紧跟在“从哪获得”后面
  await expectNoHScroll(page);
});

test('价格栏：作物写卖价和种子价（甜瓜）', async ({ page }) => {
  await open(page, '甜瓜');
  await expect(field(page, '价格').locator('li')).toHaveText(['卖价 24 碎钱', '种子 2 碎钱']);
  await expectNoHScroll(page);
});

test('价格栏：生物写三档卖价并标明 1、2、3 星（暗雷龙）', async ({ page }) => {
  await open(page, '暗雷龙');
  const li = field(page, '价格').locator('li');
  await expect(li).toHaveCount(1);
  await expect(li.locator('span').first()).toHaveText('卖价 180 / 198 / 234 碎钱');
  await expect(li.locator('.lab')).toHaveText('1 / 2 / 3 星');
  await expectNoHScroll(page);
});

test('价格栏：买的是本体写“买价”（蛋）', async ({ page }) => {
  await open(page, '蛋');
  await expect(field(page, '价格').locator('li')).toHaveText(['卖价 2 碎钱', '买价 10 碎钱']);
});

test('价格栏：没有 price 的物品和大类不显示这一栏，也不写“暂无资料”', async ({ page }) => {
  const none = items.find((it) => it.kind === '物品' && !it.price && !it.cook_warning).id;
  await open(page, none);
  await expect(dts(page).filter({ hasText: '价格' })).toHaveCount(0);
  await open(page, '蔬菜');
  await expect(dts(page).filter({ hasText: '价格' })).toHaveCount(0);
  expect(items.filter((it) => it.kind === '大类' && it.price)).toEqual([]);
});

test('价格栏：页面上没有出处字样', async ({ page }) => {
  await open(page, '甜瓜');
  const text = await card(page).innerText();
  for (const s of ['wiki', 'gamewith', 'meowdb', 'GameWith']) expect(text.toLowerCase()).not.toContain(s.toLowerCase());
});

test('priceLines：各种写法', () => {
  expect(priceLines(undefined)).toEqual([]);
  expect(priceLines({ sell: 24 })).toEqual([{ text: '卖价 24 碎钱' }]);
  expect(priceLines({ sell_stars: [1, 2, 3] })).toEqual([{ text: '卖价 1 / 2 / 3 碎钱', note: '1 / 2 / 3 星' }]);
  expect(priceLines({ sell: 24, buy: 2, buy_what: '种子' }).at(-1)).toEqual({ text: '种子 2 碎钱' });
  expect(priceLines({ sell: 2, buy: 10, buy_what: '本体' }).at(-1)).toEqual({ text: '买价 10 碎钱' });
});

test('烹饪提示：整句话用 .tag.warn 显示在标题下面，不列“能做的菜”，也不写“暂无资料”', async ({ page }) => {
  const warned = items.filter((it) => it.cook_warning);
  expect(warned.length).toBe(8);
  for (const id of ['正直爱洁蟹', '豹鳎']) {
    await open(page, id);
    await expect(card(page).locator('.cook .tag.warn')).toHaveText(byId.get(id).cook_warning);
    await expect(card(page).locator('.cook .tag.warn')).toBeInViewport();
    await expect(dts(page).filter({ hasText: '能做的菜' })).toHaveCount(0);
    await expect(card(page)).not.toContainText('暂无资料');
    await expect(field(page, '价格').locator('li')).toHaveCount(1); // 生物照常显示价格
    await expectNoHScroll(page);
    await expectNoteInViewport(page);
  }
  // 别的物品没有提示
  await open(page, '苹果');
  await expect(card(page).locator('.cook')).toHaveCount(0);
});
