// 染发页（dye.html）：怎么算、选发色和两条路线、查一朵花、杂交路线图、混色表、自动滚动、网址参数和前进后退、待确认、四种视口的排版和可点区域。
// 对着正式数据。期望值在本文件里直接从 dye.json + flowers.json 另算（ref*，不用被测模块 js/dye-lookup.js），
// 再加几处写死的锚（橙色单色 15 种花、混色 7 个组合；黑色单色只有嫣紫小丽花；淡粉雏菊配白色 → 橙色；粉紫罗兰在紫色里）。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, expectNoHScroll, expectHitArea, expectHash, expectFullyShown, params } from './helpers.mjs';
import { pedigree } from '../../js/breeding.js';
import { uncertainText } from '../../js/util.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const dye = read('dye');
const flowers = read('flowers');
const enc = encodeURIComponent;
const hairUrl = (h, more = {}) => `dye.html?${new URLSearchParams({ hair: h, ...more })}`;
const flowerUrl = (f) => `dye.html?flower=${enc(f)}`;
const out = (page) => page.locator('#dy-out');
const fx = (page) => page.locator('#dy-flower');
const field = (page, name) => fx(page).locator('dt', { hasText: new RegExp(`^${name}$`) }).locator('xpath=following-sibling::dd[1]');
const ready = (page) => page.locator('#dy-hairs .chip').first().waitFor();
const chip = (page, hair) => page.locator(`#dy-hairs .chip[data-hair="${hair}"]`);
const pressed = (page) => page.locator('#dy-hairs .chip[aria-pressed="true"]');
const seg = (page, route) => page.locator(`#dy-seg [data-route="${route}"]`);
const combo = (page, a, b) => out(page).locator(`.dy-combo[data-pair="${a} ${b}"]`);
const tree = (page, item) => page.locator(`button[data-tree="${item}"]`);
const search = (page) => page.getByRole('searchbox', { name: '查一朵花' });
/** 等网址变成这样（取消查询时页面用 history.back()，网址晚一点才变）。 */
const expectParams = (page, want) => expect.poll(() => params(page)).toEqual(want);

// ---------- 按机制另写的一份 ----------
const Q = ['普通', '蓝', '紫', '金'];
const QNAME = { 普通: '普通', 蓝: '蓝品', 紫: '紫品', 金: '金品' };
const allColors = flowers.flatMap((s) => s.colors);
const quality = new Map(allColors.map((c) => [c.name, c.quality]));
const entry = new Map(dye.by_flower.map((e) => [e.item, e]));
const COLORS = dye.hair_colors.filter((h) => dye.mixing.pairs.some((p) => p.colors.includes(h)));
const findPair = (a, b) => dye.mixing.pairs.find((p) => (p.colors[0] === a && p.colors[1] === b) || (p.colors[0] === b && p.colors[1] === a)) ?? null;
/** 一朵花配别的颜色：[[别的颜色, 发色, 那一对]]，按混色表的顺序。 */
const refMix = (item) => {
  const c = entry.get(item).color;
  return COLORS.filter((x) => x !== c && findPair(c, x)).map((x) => [x, findPair(c, x).hair, findPair(c, x).colors]);
};
/** 页面上一棵树的形状：节点的花色短名、虚线圈、选中；亲本。读屏隐藏的树也照读。 */
const readTree = (t) => t.evaluate((el) => {
  const rd = (ped) => {
    const pn = ped.querySelector(':scope > .pn');
    const n = { id: pn.querySelector('.nm').textContent };
    if (pn.classList.contains('ref')) n.ref = true;
    if (pn.classList.contains('on')) n.on = true;
    const kids = ped.querySelector(':scope > .kids');
    if (kids) n.kids = [...kids.children].map(rd);
    return n;
  };
  return { shape: rd(el.querySelector(':scope > .ped')), tw: el.querySelector(':scope > .tw')?.textContent ?? null };
});
/** pedigree() 的树写成同样的形状。 */
const shapeOf = (n, on) => {
  if (n == null) return { id: '待确认' };
  const s = { id: n.id };
  if (n.ref) s.ref = true;
  if (n.id === on) s.on = true;
  if (n.kids) s.kids = n.kids.map((k) => shapeOf(k, on));
  return s;
};
const spOf = (item) => flowers.find((s) => s.colors.some((c) => c.name === item));
const cOf = (item) => allColors.find((c) => c.name === item);

test.beforeEach(async ({ page }) => {
  page.on('dialog', (d) => d.dismiss());
});

// ---------- 刚打开 ----------

test('打开页面：标题、查一朵花、怎么算（rules 除“概率”外的三条 + counts 的朵数）、10 个发色；没选时没有路线切换和结果，混色表收着', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('dye.html');
  await ready(page);
  await expect(page.locator('main h1')).toHaveText('染发');
  await expect(search(page)).toHaveAttribute('placeholder', '查一朵花，如 淡粉雏菊');
  // 怎么算：rules 里除“概率”外的几条，按数据的顺序，原文照写；开头的词压马克笔；“一份”那条后面是 counts 画的标签
  const rules = dye.rules.filter((r) => r.id !== '概率');
  expect(rules.map((r) => r.id)).toEqual(['一份', '单色', '混色']);
  const items = page.locator('#dy-how .dy-rules > li');
  await expect(items).toHaveCount(3);
  await expect(items.locator('.dy-rt')).toHaveText(rules.map((r) => r.text));
  await expect(items.locator('b.hl')).toHaveText(['一份颜色', '单色', '混色']);
  await expect(items.first().locator('.dy-qs .tag')).toHaveText(Q.map((q) => `${QNAME[q]} ${dye.counts[q]} 朵`));
  await expect(items.first().locator('.dy-qs .tag')).toHaveText(['普通 30 朵', '蓝品 3 朵', '紫品 2 朵', '金品 1 朵']);
  // “概率”不在怎么算里，空状态时不显示
  await expect(page.locator('.dy-note')).toHaveCount(0);
  await expect(page.locator('#h-pick')).toHaveText('染什么颜色');
  await expect(page.locator('#dy-hairs .chip')).toHaveText(dye.hair_colors);
  for (const c of await page.locator('#dy-hairs .chip').all()) await expect(c).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#dy-hairs .chip .hd')).toHaveCount(10);
  await expect(page.locator('#dy-seg')).toBeHidden();
  await expect(out(page)).toBeHidden();
  await expect(fx(page)).toBeHidden();
  await expect(page.locator('.dy-mix-tog')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#dy-table')).toBeHidden();
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('“概率”一句：选了发色后写在结果下面（单色、混色都有），查一朵花时不写', async ({ page }) => {
  const text = dye.rules.find((r) => r.id === '概率').text;
  for (const url of [hairUrl('橙色'), hairUrl('橙色', { route: 'mix' }), hairUrl('橙色', { route: 'mix', pair: '白色 粉色' })]) {
    await page.goto(url);
    const note = page.locator('.dy-note');
    await expect(note, url).toHaveCount(1);
    await expect(note).toHaveText(text);
    // 在结果的最后
    expect(await out(page).evaluate((el) => el.lastElementChild.classList.contains('dy-note')), url).toBe(true);
  }
  await page.goto(flowerUrl('淡粉雏菊'));
  await expect(page.locator('.dy-note')).toHaveCount(0);
});

test('手机首屏：标题、查花的搜索框、怎么算、10 个发色、收起的混色表都在底部导航之上；360 宽不横向滚动', { tag: '@手机竖屏' }, async ({ page }, info) => {
  for (const [w, h] of [[390, 844], [360, 800], [360, 740]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('about:blank');
    await page.goto('dye.html');
    await ready(page);
    const m = await page.evaluate(() => {
      const bottom = (sel) => Math.round(document.querySelector(sel).getBoundingClientRect().bottom);
      return {
        h1: bottom('main h1'), find: bottom('.db-find'), how: bottom('#dy-how'),
        hairs: Math.round(Math.max(...[...document.querySelectorAll('#dy-hairs .chip')].map((b) => b.getBoundingClientRect().bottom))),
        mix: bottom('.dy-mix-tog'), nav: Math.round(document.querySelector('.site-nav').getBoundingClientRect().top), y: scrollY,
      };
    });
    info.annotations.push({ type: '首屏', description: `${w}×${h}：最后一个发色按钮底边 ${m.hairs}，混色表一行底边 ${m.mix}，底部导航顶边 ${m.nav}` });
    expect(m.y).toBe(0);
    await expectNoHScroll(page);
    if (w === 390) {
      for (const k of ['h1', 'find', 'how', 'hairs', 'mix']) expect(m[k], `${w}×${h}：${k} 的底边在底部导航之上`).toBeLessThanOrEqual(m.nav);
      for (const c of await page.locator('#dy-hairs .chip').all()) await expectFullyShown(page, c, '发色按钮');
    }
  }
});

// ---------- 选发色：两条路线 ----------

test('写死的锚：橙色单色 15 种花、混色 7 个组合；黑色单色只有嫣紫小丽花；粉紫罗兰在紫色里', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(hairUrl('橙色'));
  await expect(page.locator('#dy-seg .chip')).toHaveText(['单色15 种花', '混色7 种组合']);
  await expect(out(page).locator('.dy-fi')).toHaveCount(15);
  await expect(out(page).locator('.dy-qh')).toHaveText(['普通30 朵', '蓝品3 朵', '紫品2 朵', '金品1 朵']);
  await page.goto(hairUrl('橙色', { route: 'mix' }));
  await expect(out(page).locator('.dy-combo')).toHaveText(['白色 + 粉色', '白色 + 黄色', '红色 + 粉色', '红色 + 绿色', '红色 + 黄色', '粉色 + 绿色', '粉色 + 黄色']);
  await page.goto(hairUrl('黑色'));
  await expect(out(page).locator('.dy-qh')).toHaveText(['紫品2 朵']);
  await expect(out(page).locator('.dy-fi .lnk')).toHaveText(['嫣紫小丽花']);
  await page.goto(hairUrl('紫色'));
  await expect(out(page).locator('.dy-grp[data-q="普通"] .dy-fi', { hasText: '粉紫罗兰' })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('换发色时路线跟着留下（组合不留）；从空状态选发色是单色；用键盘换路线、选组合焦点不丢', async ({ page }) => {
  await page.goto('dye.html');
  await ready(page);
  await chip(page, '橙色').click();
  await expectParams(page, { hair: '橙色' });
  await seg(page, 'mix').focus();
  await page.keyboard.press('Enter');
  await expectParams(page, { hair: '橙色', route: 'mix' });
  await expect(seg(page, 'mix')).toBeFocused();
  await combo(page, '白色', '粉色').focus();
  await page.keyboard.press('Space');
  await expect(combo(page, '白色', '粉色')).toBeFocused();
  await expectParams(page, { hair: '橙色', route: 'mix', pair: '白色 粉色' });
  await chip(page, '红色').click();
  await expectParams(page, { hair: '红色', route: 'mix' });
  await expect(out(page).locator('.dy-part')).toHaveCount(0);
  // 再点按下的组合：收起两份
  await combo(page, '粉色', '紫色').click();
  await expect(out(page).locator('.dy-part')).toHaveCount(2);
  await combo(page, '粉色', '紫色').click();
  await expect(out(page).locator('.dy-part')).toHaveCount(0);
  await expectParams(page, { hair: '红色', route: 'mix' });
  await seg(page, 'single').click();
  await expectParams(page, { hair: '红色' });
});

// ---------- 一朵花：普通花开小卡，要杂交的展开路线图 ----------

test('一份里的花：普通花点了弹物品小卡；要杂交的花点了在那一行下面展开路线图（第一次展开才画），再点收起；和花卉图鉴同一朵花的路线一致', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(hairUrl('青色'));
  // 普通花：链接，开小卡
  const plain = out(page).locator('a.dy-fi[data-item="青雏菊"]');
  await expectHitArea(plain);
  await plain.click();
  await expect(page.locator('dialog.itemcard[open] h2')).toHaveText('青雏菊');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.itemcard[open]')).toHaveCount(0);
  // 要杂交的花：按钮
  const tog = tree(page, '堇紫雏菊');
  await expect(tog).toHaveAttribute('aria-expanded', 'false');
  const region = page.locator(`#${await tog.getAttribute('aria-controls')}`);
  await expect(region).toBeHidden();
  await expect(out(page).locator('.tree')).toHaveCount(0);
  await expectHitArea(tog);
  await tog.click();
  await expect(tog).toHaveAttribute('aria-expanded', 'true');
  await expect(region).toBeVisible();
  // 展开的路线图占一整行，在这朵花下面
  const [tb, rb, grid] = [await tog.boundingBox(), await region.boundingBox(), await region.locator('xpath=..').boundingBox()];
  expect(rb.y).toBeGreaterThanOrEqual(tb.y + tb.height);
  expect(Math.abs(rb.x - grid.x)).toBeLessThan(1);
  expect(Math.abs(rb.width - grid.width)).toBeLessThan(1);
  const t = region.locator('.tree');
  await expect(t).toHaveCount(1);
  const got = await readTree(t);
  expect(got.shape).toEqual(shapeOf(pedigree(spOf('堇紫雏菊'), '堇紫'), '堇紫'));
  await expect(region.locator('button.pn')).toHaveCount(0);
  await expect(region.getByRole('link', { name: '配方与育种' })).toHaveAttribute('href', `flowers.html?flower=${enc('堇紫雏菊')}`);
  const steps = await region.locator('ol.vh li').allTextContents();
  expect(steps.length).toBeGreaterThan(0);
  // 路线图下面能开这朵花的小卡
  const card = region.locator('a[data-item="堇紫雏菊"]');
  await expectHitArea(card);
  await card.click();
  await expect(page.locator('dialog.itemcard[open] h2')).toHaveText('堇紫雏菊');
  await page.keyboard.press('Escape');
  // 和花卉图鉴页这个花色的系谱一样
  await page.goto('flowers.html?species=雏菊&color=堇紫');
  const fTree = page.locator('#answer .trees').first().locator('.tree').first();
  expect(await readTree(fTree)).toEqual(got);
  expect(await page.locator('#answer ol.vh').first().locator('li').allTextContents()).toEqual(steps);
  // 再点收起
  await page.goto(hairUrl('青色'));
  await tog.click();
  await expect(tog).toHaveAttribute('aria-expanded', 'true');
  await tog.click();
  await expect(tog).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator(`#${await tog.getAttribute('aria-controls')}`)).toBeHidden();
  expect(errors).toEqual([]);
});

// ---------- 查一朵花 ----------

/** 查一朵花，看标题行、单色、混色、杂交，和另算的比。 */
async function expectFlower(page, item) {
  const e = entry.get(item);
  const q = quality.get(item);
  await page.goto(flowerUrl(item));
  await expect(fx(page).locator('h2 a[data-item]'), item).toHaveText(item);
  await expect(pressed(page)).toHaveCount(0);
  await expect(page.locator('#dy-seg')).toBeHidden();
  await expect(out(page)).toBeHidden();
  await expect(fx(page).locator('.dy-sum'), item).toHaveText(`${QNAME[q]}放够${e.count} 朵是一份${e.color}`);
  await expect(fx(page).locator('dt'), item).toHaveText(['单色', '混色', ...(q !== '普通' ? ['杂交'] : [])]);
  const single = field(page, '单色').getByRole('link');
  await expect(single).toHaveText(e.color);
  await expect(single).toHaveAttribute('href', hairUrl(e.color));
  const mix = refMix(item);
  const rows = field(page, '混色').locator('li');
  if (!mix.length) await expect(field(page, '混色'), item).toHaveText(`${e.color}的花没有混色搭配`);
  await expect(rows, item).toHaveCount(mix.length);
  if (mix.length) {
    await expect(rows.locator('.dy-pt')).toHaveText(mix.map(([w]) => w));
    await expect(rows.getByRole('link')).toHaveText(mix.map(([, h]) => h));
    expect(await rows.getByRole('link').evaluateAll((as) => as.map((a) => a.getAttribute('href'))), item)
      .toEqual(mix.map(([, h, p]) => hairUrl(h, { route: 'mix', pair: p.join(' ') })));
  }
  await expect(fx(page).locator('.dy-tog')).toHaveCount(q !== '普通' ? 1 : 0);
}

test('查一朵花：写死的锚（淡粉雏菊配白色 → 橙色……；嫣紫小丽花没有混色搭配）；普通、蓝、紫、金品各一朵', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(flowerUrl('淡粉雏菊'));
  await expect(fx(page).locator('.dy-sum')).toHaveText('蓝品放够3 朵是一份粉色');
  const rows = field(page, '混色').locator('li');
  await expect(rows).toHaveText(['配白色橙色', '配红色橙色', '配紫色红色', '配蓝色紫色', '配青色紫色', '配绿色橙色', '配黄色橙色', '配橙色红色']);
  await expect(rows.first().getByRole('link')).toHaveAttribute('href', `dye.html?hair=${enc('橙色')}&route=mix&pair=${enc('白色')}+${enc('粉色')}`);
  await expect(field(page, '杂交').locator('.dy-tog')).toHaveText('看路线');
  await page.goto(flowerUrl('嫣紫小丽花'));
  await expect(field(page, '混色')).toHaveText('黑色的花没有混色搭配');
  for (const item of ['红向日葵', '紫霞百合', '黑绒月季', '香槟美人蕉']) {
    await expectFlower(page, item);
    await expectNoHScroll(page);
  }
  expect(errors).toEqual([]);
});

test('查一朵花：点单色的发色到这个发色的单色，点混色的发色到那个组合；焦点落到按下的发色按钮上', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(flowerUrl('淡粉雏菊'));
  const single = field(page, '单色').getByRole('link');
  await expectHitArea(single);
  await single.click();
  await expectParams(page, { hair: '粉色' });
  await expect(chip(page, '粉色')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, '粉色')).toBeFocused();
  await expect(seg(page, 'single')).toHaveAttribute('aria-pressed', 'true');
  await expect(fx(page)).toBeHidden();
  await page.goto(flowerUrl('淡粉雏菊'));
  const link = field(page, '混色').locator('li').first().getByRole('link');
  await expectHitArea(link);
  await link.click();
  await expectParams(page, { hair: '橙色', route: 'mix', pair: '白色 粉色' });
  await expect(chip(page, '橙色')).toBeFocused();
  await expect(combo(page, '白色', '粉色')).toHaveAttribute('aria-pressed', 'true');
  await expect(out(page).locator('.dy-part h3')).toHaveText(['第一份：白色', '第二份：粉色']);
  // 用指针点的：滚到露出路线切换
  await expect.poll(async () => { try { await expectFullyShown(page, page.locator('#dy-seg')); return true; } catch { return false; } }).toBe(true);
  expect(errors).toEqual([]);
});

// ---------- 本页搜索 ----------

test('查一朵花的搜索框：认别名，点结果查这朵花；回车选第一个；没有找到；清除按钮', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('dye.html');
  await ready(page);
  const input = search(page);
  await input.fill('香槟雏菊');
  const hits = page.locator('#dy-hits .chip');
  await expect(hits).toHaveCount(1);
  await expect(hits.first()).toContainText('淡粉雏菊');
  await hits.first().click();
  expect(params(page)).toEqual({ flower: '淡粉雏菊' });
  await expect(fx(page).locator('h2')).toBeFocused();
  await expect(input).toHaveValue('');
  await expect(page.locator('#dy-hits')).toBeHidden();
  // 回车：选第一个结果
  await input.fill('白马齿苋');
  await input.press('Enter');
  expect(params(page)).toEqual({ flower: '白大花马齿苋' });
  await input.fill('不存在的花');
  await expect(page.locator('#dy-hits')).toHaveText('没有找到');
  await page.locator('.db-find .clear').click();
  await expect(input).toHaveValue('');
  await expect(page.locator('#dy-hits')).toBeHidden();
  expect(errors).toEqual([]);
});

// ---------- 混色表 ----------

test('混色表：默认收起，点开是 9 × 9，两侧一致，对角线空着，和数据相同；查发色、查花时标出来', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(hairUrl('粉色'));
  const tog = page.locator('.dy-mix-tog');
  await expect(tog).toHaveText('混色表');
  await expectHitArea(tog);
  await tog.click();
  await expect(tog).toHaveAttribute('aria-expanded', 'true');
  const table = page.locator('#dy-table table');
  await expect(table).toBeVisible();
  await expect(table.locator('thead th')).toHaveText(COLORS);
  await expect(table.locator('tbody th')).toHaveText(COLORS);
  const cells = await table.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.dataset.hair ?? null)));
  expect(cells).toEqual(COLORS.map((a) => COLORS.map((b) => (a === b ? null : findPair(a, b).hair))));
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) expect(cells[i][j]).toBe(cells[j][i]);
  await expect(table.locator('td[data-hair] .hd')).toHaveCount(72);
  // 查粉色：粉色的格子压马克笔
  const on = await table.locator('td.on').evaluateAll((tds) => tds.map((td) => td.dataset.hair));
  expect(on).toEqual(Array(cells.flat().filter((h) => h === '粉色').length).fill('粉色'));
  await expect(table.locator('tr.on')).toHaveCount(0);
  // 查一朵花：这朵花的颜色那一行加粗；黑色的花没有这一行
  await page.goto(flowerUrl('淡粉雏菊'));
  await expect(page.locator('#dy-table tr.on')).toHaveAttribute('data-color', '粉色');
  await expect(page.locator('#dy-table td.on')).toHaveCount(0);
  await page.goto(flowerUrl('嫣紫小丽花'));
  await expect(page.locator('#dy-table tr.on')).toHaveCount(0);
  // 再点收起
  await page.locator('.dy-mix-tog').click();
  await page.locator('.dy-mix-tog').click();
  await expect(page.locator('#dy-table')).toBeHidden();
  expect(errors).toEqual([]);
});

// ---------- 自动滚动 ----------

const scrollY = (page) => page.evaluate(() => scrollY);
/** 数页面自己调了几次 scrollTo（reveal、scrollToEl 都用它）。Playwright 点击前把元素滚进屏幕、浏览器把滚动位置收到底，都不算。 */
const countScrolls = (page) => page.evaluate(() => {
  window.__scrolls = 0;
  const own = window.scrollTo;
  window.scrollTo = function (...a) { window.__scrolls++; return own.apply(this, a); };
});
const scrolls = (page) => page.evaluate(() => window.__scrolls);

test('自动滚动：用指针选了发色，滚到露出路线切换和结果的开头；带参数打开、换路线、换组合不滚', { tag: '@手机和电脑' }, async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('dye.html');
  await ready(page);
  expect(await scrollY(page)).toBe(0);
  await chip(page, '橙色').click();
  // 平滑滚动：等它停下
  await expect.poll(async () => { try { await expectFullyShown(page, page.locator('#dy-seg')); return true; } catch { return false; } }).toBe(true);
  let last = -1;
  await expect.poll(async () => { const y = await scrollY(page); const still = y === last; last = y; return still; }, { intervals: [200] }).toBe(true);
  await expectFullyShown(page, page.locator('#dy-seg'), '路线切换');
  await expect(out(page).locator('.dy-rh h2')).toBeInViewport();
  const vp = page.viewportSize();
  if (vp.width < 600) {
    // 手机竖屏：结果不在首屏，确实滚了；路线切换放到顶栏下面
    expect(last).toBeGreaterThan(0);
    const [segBox, head] = [await page.locator('#dy-seg').boundingBox(), await page.locator('.site-head').boundingBox()];
    expect(Math.abs(segBox.y - (head.y + head.height + 16))).toBeLessThan(2);
  }
  // 换路线、选组合：页面自己不滚
  await countScrolls(page);
  await seg(page, 'mix').click();
  await expect(out(page).locator('.dy-combo')).not.toHaveCount(0);
  await combo(page, '白色', '粉色').click();
  await expect(out(page).locator('.dy-part')).toHaveCount(2);
  await page.waitForTimeout(400);
  expect(await scrolls(page)).toBe(0);
  // 对照：回到单色、页顶，再选发色（结果比一屏长），调了
  await seg(page, 'single').click();
  await page.evaluate(() => { document.documentElement.scrollTop = 0; window.__scrolls = 0; });
  await chip(page, '黄色').click();
  await expect.poll(() => scrolls(page)).toBeGreaterThan(0);
  // 带参数打开：不滚
  await page.goto(hairUrl('橙色', { route: 'mix', pair: '白色 粉色' }));
  await ready(page);
  await page.waitForTimeout(400);
  expect(await scrollY(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('自动滚动：系统设了“减少动态效果”时直接到位，没设时平滑滚动', { tag: '@手机竖屏' }, async ({ page }) => {
  /** 派发一次指针点击（detail 为 1），紧接着在同一步里读 scrollY：直接到位的已经滚了，平滑的还没动。 */
  const clickNow = (hair) => page.evaluate((h) => {
    document.querySelector(`#dy-hairs [data-hair="${h}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, button: 0 }));
    return scrollY;
  }, hair);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('dye.html');
  await ready(page);
  expect(await clickNow('橙色'), '减少动态效果：直接到位').toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('about:blank');
  await page.goto('dye.html');
  await ready(page);
  expect(await clickNow('橙色'), '平滑滚动：同一步里还没动').toBe(0);
  await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
});

// ---------- 网址参数、前进后退 ----------

/** 空状态：网址里没有查询参数，没有结果，没有按下的发色。 */
async function expectEmpty(page, what) {
  await expectParams(page, {});
  await expect(out(page), what).toBeHidden();
  await expect(fx(page), what).toBeHidden();
  await expect(pressed(page), what).toHaveCount(0);
}
/** 页面显示的是这个查询（网址参数的写法：pair 是“白色 粉色”）。 */
async function expectShows(page, want, what) {
  await expectParams(page, want);
  if (want.hair) {
    await expect(pressed(page), what).toHaveText(want.hair);
    await expect(seg(page, want.route ?? 'single'), what).toHaveAttribute('aria-pressed', 'true');
    await expect(out(page), what).toBeVisible();
    await expect(out(page).locator('.dy-combo[aria-pressed="true"]'), what).toHaveCount(want.pair ? 1 : 0);
    if (want.pair) await expect(out(page).locator('.dy-combo[aria-pressed="true"]'), what).toHaveAttribute('data-pair', want.pair);
    await expect(fx(page), what).toBeHidden();
  } else {
    await expect(pressed(page), what).toHaveCount(0);
    await expect(fx(page).locator('h2 a[data-item]'), what).toHaveText(want.flower);
    await expect(out(page), what).toBeHidden();
  }
}
const historyLength = (page) => page.evaluate(() => history.length);
/** 离开本页：回到先打开的 about:blank。 */
const expectLeft = (page, what) => expect.poll(() => page.url(), what).toBe('about:blank');

/** 八种换查询的办法，依次做；做完一步，网址是后面那个。 */
const STEPS = [
  [(page) => chip(page, '粉色').click(), { hair: '粉色' }],
  [(page) => chip(page, '橙色').click(), { hair: '橙色' }],
  [(page) => seg(page, 'mix').click(), { hair: '橙色', route: 'mix' }],
  [(page) => combo(page, '白色', '粉色').click(), { hair: '橙色', route: 'mix', pair: '白色 粉色' }],
  [async (page) => { await search(page).fill('淡粉雏菊'); await page.locator('#dy-hits .chip').first().click(); }, { flower: '淡粉雏菊' }],
  [(page) => field(page, '单色').getByRole('link').click(), { hair: '粉色' }],
  [async (page) => { await search(page).fill('白马齿苋'); await search(page).press('Enter'); }, { flower: '白大花马齿苋' }],
  [(page) => chip(page, '黄色').click(), { hair: '黄色' }],
];
async function runSteps(page, n) {
  for (const [act, want] of STEPS.slice(0, n)) {
    await act(page);
    await expectShows(page, want, JSON.stringify(want));
  }
  return STEPS[n - 1][1];
}

test('网址：选发色、换路线、选组合、查花都写进网址；刷新还在；再点按下的发色取消', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('dye.html');
  await ready(page);
  await runSteps(page, 4);
  await page.reload();
  await expectShows(page, { hair: '橙色', route: 'mix', pair: '白色 粉色' });
  await expect(out(page).locator('.dy-part')).toHaveCount(2);
  expect(new URL(page.url()).search).toBe(`?hair=${enc('橙色')}&route=mix&pair=${enc('白色')}+${enc('粉色')}`);
  await page.goto('dye.html');
  await ready(page);
  await runSteps(page, 5);
  await page.reload();
  await expectShows(page, { flower: '淡粉雏菊' });
  // 再点按下的发色：取消
  await page.goto(hairUrl('黑色', { route: 'mix' }));
  await chip(page, '黑色').click();
  await expectEmpty(page);
  expect(errors).toEqual([]);
});

test('后退：查 1 次、查 8 次（含换路线、选组合），都是后退一次回到空状态，再一次离开本页；前进回到最后一次查询', async ({ page }) => {
  const errors = watchErrors(page);
  for (const n of [1, STEPS.length]) {
    const what = `查 ${n} 次`;
    await page.goto('about:blank');
    await page.goto('dye.html');
    await ready(page);
    const len = await historyLength(page);
    const last = await runSteps(page, n);
    expect(await historyLength(page), `${what}：只多记一笔`).toBe(len + 1);
    await page.goBack();
    await expectEmpty(page, `${what}：后退一次`);
    await page.goBack();
    await expectLeft(page, `${what}：后退两次离开本页`);
    await page.goForward();
    await ready(page);
    await expectEmpty(page, `${what}：前进一次`);
    await page.goForward();
    await expectShows(page, last, `${what}：前进两次`);
  }
  expect(errors).toEqual([]);
});

test('后退：带着参数直接打开（外链、物品小卡的“染发”链接），之后的查询只替换，后退一次就离开本页', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('about:blank');
  await page.goto(hairUrl('粉色'));
  await ready(page);
  const len = await historyLength(page);
  for (const [act, want] of STEPS.slice(1, 3)) { await act(page); await expectShows(page, want); }
  expect(await historyLength(page)).toBe(len);
  await page.goBack();
  await expectLeft(page, '后退一次离开本页');
  // 从物品小卡的“染发”链接进来：后退一次回到原来的页面
  await page.goto(`index.html#item=${enc('淡粉雏菊')}`);
  await page.locator('dialog.itemcard[open] dt', { hasText: '染发' }).waitFor();
  await page.locator('dialog.itemcard[open]').getByRole('link', { name: /粉色/ }).click();
  await expectShows(page, { flower: '淡粉雏菊' });
  await chip(page, '红色').click();
  await expectShows(page, { hair: '红色' });
  await page.goBack();
  await expect(page).toHaveURL(/\/index\.html#item=/);
  expect(errors).toEqual([]);
});

test('后退：取消查询（再点按下的发色）不留“按了后退页面没变”的一步', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('about:blank');
  await page.goto('dye.html');
  await ready(page);
  const len = await historyLength(page);
  await runSteps(page, 4);
  await chip(page, '橙色').click(); // 取消
  await expectEmpty(page, '取消');
  expect(await historyLength(page), '取消后').toBe(len + 1);
  // 取消后按后退：直接离开本页，不是停在另一个空状态上
  await page.goBack();
  await expectLeft(page, '取消后后退');

  // 带着参数打开后取消：这一笔换成空状态，后退离开本页
  await page.goto('about:blank');
  await page.goto(hairUrl('黑色'));
  await ready(page);
  const len2 = await historyLength(page);
  await chip(page, '黑色').click();
  await expectEmpty(page, '带参数打开后取消');
  expect(await historyLength(page)).toBe(len2);
  await page.goBack();
  await expectLeft(page, '带参数打开、取消后后退');
  expect(errors).toEqual([]);
});

test('网址：改名前的旧名换成新名；认不出的发色当作没有，网址理干净', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(flowerUrl('黑绒紫罗兰'));
  await expect(fx(page).locator('h2 a[data-item]')).toHaveText('雾绒紫罗兰');
  expect(params(page)).toEqual({ flower: '雾绒紫罗兰' });
  await page.goto('dye.html?hair=金色');
  await ready(page);
  await expectEmpty(page);
  expect(new URL(page.url()).search).toBe('');
  expect(errors).toEqual([]);
});

test('小卡开着时按后退、前进：小卡跟着网址走（网址里没有 #item= 就关掉，有就开着）；小卡不冲掉历史的标记', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('about:blank');
  await page.goto('dye.html');
  await ready(page);
  await chip(page, '粉色').click();
  await chip(page, '红色').click();
  await expectShows(page, { hair: '红色' });
  await out(page).locator('a[data-item="红朱顶红"]').first().click();
  // 看小卡是不是真的开着：关着的小卡里旧内容还在，只看标题文字测不出
  const card = page.locator('dialog.itemcard[open]');
  await expect(card).toBeVisible();
  await expect(card.locator('h2')).toHaveText('红朱顶红');
  await expectHash(page, `#item=${enc('红朱顶红')}`);
  // 后退：回到空状态；网址里没有 #item=，小卡关掉
  await page.goBack();
  await expectEmpty(page, '小卡开着时后退');
  await expect(card).toBeHidden();
  expect(new URL(page.url()).hash).toBe('');
  // 前进：回到红色，那一笔的网址带着 #item=，小卡跟着打开（查询参数也变了，浏览器不派发 hashchange，只有 popstate）
  await page.goForward();
  await expectShows(page, { hair: '红色' }, '前进');
  await expect(card).toBeVisible();
  await expect(card.locator('h2')).toHaveText('红朱顶红');
  // 等后退时关小卡的 close 事件早就派发完，片段还在（晚到的事件不清掉新开的小卡的片段）
  await page.waitForTimeout(300);
  await expectHash(page, `#item=${enc('红朱顶红')}`);
  await expect(card).toBeVisible();
  // 关掉小卡后再后退、前进，都不再弹出
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expectHash(page, ''); // 关闭后片段清掉（close 事件是异步的，等它清完再后退）
  await page.goBack();
  await expectEmpty(page, '关掉小卡后后退');
  await expect(card).toBeHidden();
  await page.goForward();
  await expectShows(page, { hair: '红色' }, '关掉小卡后前进');
  await expect(card).toBeHidden();
  // 小卡开过、关过，这一笔仍记得是从空状态来的：取消查询回到空状态，后退离开本页
  await chip(page, '红色').click();
  await expectEmpty(page, '开关过小卡后取消');
  await page.goBack();
  await expectLeft(page, '开关过小卡后取消再后退');
  expect(errors).toEqual([]);
});

// ---------- 本页上指向本页的链接：不整页跳转，后退次数照旧 ----------

const openCard = (page) => page.locator('dialog.itemcard[open]');
/** 小卡里“染发”一栏的链接。 */
const cardDyeLink = (page) => openCard(page).locator('dt', { hasText: '染发' }).locator('xpath=following-sibling::dd[1]').getByRole('link');
/** 点 scope 里的花名开小卡，再点小卡里的“染发”。 */
async function viaCard(page, item, scope = out(page)) {
  await scope.locator(`a[data-item="${item}"]`).first().click();
  await expect(openCard(page).locator('h2')).toContainText(item);
  await cardDyeLink(page).click();
  await expectShows(page, { flower: item }, `小卡的“染发”：${item}`);
  await expect(openCard(page)).toHaveCount(0);
  await expectHash(page, '');
}
const siteSearch = (page) => page.getByRole('combobox', { name: '全站搜索' });
/** 顶栏全站搜索，点某一组里标题正好是 title 的结果。 */
async function viaSiteSearch(page, q, groupName, title) {
  await siteSearch(page).fill(q);
  const grp = page.locator('.site-search .results section', { has: page.locator('h2', { hasText: new RegExp(`^${groupName}$`) }) });
  await grp.locator('.res', { has: page.locator('.t', { hasText: new RegExp(`^${title}$`) }) }).first().click();
}
const navDye = (page) => page.locator('.site-nav a[aria-current="page"]');
/** 全站搜索的结果列表收起了，10 个发色按钮都点得到（没被列表盖住）。 */
async function expectSearchClosed(page, what) {
  await page.waitForTimeout(100); // 小卡关掉时焦点回搜索框引起的那次搜索要是还会把列表画出来，这时已经画了
  await expect(siteSearch(page), what).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.site-search .results'), what).toBeHidden();
  for (const c of await page.locator('#dy-hairs .chip').all()) await c.click({ trial: true, timeout: 3_000 });
}
/** 走完以后：后退 1 次回到空状态（小卡不弹出），再 1 次离开本页；历史只多一笔。 */
async function expectTwoBacks(page, len, what) {
  expect(await historyLength(page), `${what}：只多记一笔`).toBe(len + 1);
  await page.waitForTimeout(300); // 关小卡的 close 事件早就派发完
  await expect(openCard(page), what).toHaveCount(0);
  await page.goBack();
  await expectEmpty(page, `${what}：后退一次`);
  await page.waitForTimeout(300);
  await expect(openCard(page), `${what}：后退后小卡不弹出`).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe('');
  await page.goBack();
  await expectLeft(page, `${what}：后退两次离开本页`);
}
async function openEmpty(page) {
  await page.goto('about:blank');
  await page.goto('dye.html');
  await ready(page);
  return historyLength(page);
}

test('本页链接：一份里的花开小卡、点小卡的“染发”去查这朵花，再点里面的发色，中间点导航的“染发”、用全站搜索：后退一次回空状态，再一次离开', async ({ page }) => {
  const errors = watchErrors(page);
  const len = await openEmpty(page);
  await chip(page, '粉色').click();
  await viaCard(page, '粉月季');
  // 查一朵花里的混色发色：到那个组合
  await field(page, '混色').locator('li').first().getByRole('link').click();
  await expectShows(page, { hair: '橙色', route: 'mix', pair: '白色 粉色' });
  await viaCard(page, '白雏菊', out(page).locator('.dy-part').first());
  await field(page, '单色').getByRole('link').click();
  await expectShows(page, { hair: '白色' });
  // 路线图下面的小卡链接
  await chip(page, '橙色').click();
  await tree(page, '炽橙向日葵').click();
  await viaCard(page, '炽橙向日葵', out(page).locator('.dy-route'));
  // 导航的“染发”：回到空状态那一笔，不多记历史
  await navDye(page).click();
  await expectEmpty(page, '点导航');
  expect(await historyLength(page)).toBe(len + 1);
  // 顶栏全站搜索：发色结果、物品结果的小卡
  await viaSiteSearch(page, '黄色', '染发', '黄色');
  await expectShows(page, { hair: '黄色' });
  await viaSiteSearch(page, '粉月季', '物品', '粉月季');
  await expect(openCard(page).locator('h2')).toContainText('粉月季');
  await cardDyeLink(page).click();
  await expectShows(page, { flower: '粉月季' });
  await expectSearchClosed(page, '全站搜索的小卡 → 染发');
  // 查一朵花时开这朵花自己的小卡：查询不变
  await viaCard(page, '粉月季', fx(page).locator('h2'));
  await expectTwoBacks(page, len, '走完一圈');
  expect(errors).toEqual([]);
});

test('本页链接：按住 Ctrl 点，照浏览器默认开新标签，本页不动', async ({ page, context }) => {
  await page.goto(flowerUrl('粉月季'));
  await ready(page);
  const [tab] = await Promise.all([context.waitForEvent('page'), navDye(page).click({ modifiers: ['Control'] })]);
  await expect(tab).toHaveURL(/\/dye\.html$/);
  await expectShows(page, { flower: '粉月季' });
});

// ---------- 待确认 ----------

const NOTE = 'color：测试用的原因';
const NOTE_TEXT = uncertainText(NOTE);
/** 改数据模拟：粉紫罗兰（紫色的普通花）的染发资料标待确认。正式数据里现在没有待确认的条目。 */
const markPv = (page) => page.route('**/data/dye.json', async (route) => {
  const data = await (await route.fetch()).json();
  Object.assign(data.by_flower.find((e) => e.item === '粉紫罗兰'), { uncertain: true, uncertain_note: NOTE });
  await route.fulfill({ json: data });
});

test('待确认：一份里的花、查一朵花、物品小卡都带标签和原因，字段名换成中文（改数据模拟）；花色本身拿不准的也标（香槟美人蕉）', async ({ page }) => {
  const errors = watchErrors(page);
  expect(dye.by_flower.filter((e) => e.uncertain)).toEqual([]);
  expect(NOTE_TEXT).toBe('颜色：测试用的原因');
  await markPv(page);
  // 紫色单色：花名下面一个标签，原因写在这一组下面
  await page.goto(hairUrl('紫色'));
  const fi = out(page).locator('a.dy-fi[data-item="粉紫罗兰"]');
  await expect(fi.locator('.tag.warn')).toHaveText('待确认');
  await expect(out(page).locator('.tag.warn')).toHaveCount(1);
  await expect(out(page).locator('.dy-grp[data-q="普通"] > .why')).toHaveText(`粉紫罗兰 · ${NOTE_TEXT}`);
  // 混色里紫色那一份也带
  await page.goto(hairUrl('红色', { route: 'mix', pair: '粉色 紫色' }));
  await expect(out(page).locator('.dy-part').nth(1).locator('.tag.warn')).toHaveCount(1);
  await expect(out(page).locator('.dy-part').nth(0).locator('.tag.warn')).toHaveCount(0);
  // 查一朵花：标题旁标签，原因在标题下面
  await page.goto(flowerUrl('粉紫罗兰'));
  await expect(fx(page).locator('h2 .tag.warn')).toHaveText('待确认');
  await expect(fx(page).locator('.ttl > .why')).toHaveCount(1);
  await expect(fx(page).locator('.ttl > .why[data-of="dye"]')).toHaveText(NOTE_TEXT);
  await expect(fx(page)).not.toContainText('color：');
  // 小卡的“染发”一栏
  await page.goto(`dye.html#item=${enc('粉紫罗兰')}`);
  const dd = openCard(page).locator('dt', { hasText: '染发' }).locator('xpath=following-sibling::dd[1]');
  await expect(dd.getByRole('link')).toHaveText('紫色 · 30 朵');
  await expect(dd.locator('.tag.warn')).toHaveText('待确认');
  await expect(dd.locator('.lab')).toHaveText(NOTE_TEXT);
  // 花色本身拿不准（名字）：查一朵花的标题旁也标，原因另写
  const champ = cOf('香槟美人蕉');
  expect(champ.uncertain).toBe(true);
  await page.goto(flowerUrl('香槟美人蕉'));
  await expect(fx(page).locator('h2 .tag.warn')).toHaveText('待确认');
  await expect(fx(page).locator('.ttl > .why')).toHaveText([uncertainText(champ.uncertain_note)]);
  // 没有拿不准的不标
  await page.goto(flowerUrl('白雏菊'));
  await expect(fx(page).locator('.tag.warn, .why')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// ---------- 排版、可点区域 ----------

test('四种视口：各种状态下不横向滚动；两份横屏并排、竖屏上下排；发色按钮、路线切换、组合、花、路线图里的链接、发色链接的可点区域不小于 44×44', { tag: '@四种屏幕' }, async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(hairUrl('橙色'));
  await expectNoHScroll(page);
  for (const c of await page.locator('#dy-hairs .chip').all()) await expectHitArea(c);
  for (const b of await page.locator('#dy-seg .chip').all()) await expectHitArea(b);
  for (const a of (await out(page).locator('.dy-fi').all()).slice(0, 6)) await expectHitArea(a);
  await tree(page, '炽橙向日葵').click();
  await expectNoHScroll(page);
  for (const a of await out(page).locator('.dy-route a').all()) await expectHitArea(a);
  // 路线图比屏幕宽时只在图里横向滚动
  const tb = await out(page).locator('.dy-route .trees').boundingBox();
  expect(tb.x + tb.width).toBeLessThanOrEqual(page.viewportSize().width);

  await page.goto(hairUrl('橙色', { route: 'mix', pair: '白色 粉色' }));
  await expectNoHScroll(page);
  for (const c of await out(page).locator('.dy-combo').all()) await expectHitArea(c);
  const vp = page.viewportSize();
  const [a, b] = [await out(page).locator('.dy-part').nth(0).boundingBox(), await out(page).locator('.dy-part').nth(1).boundingBox()];
  if (vp.width > vp.height) expect(b.x, '第二份在第一份右边').toBeGreaterThanOrEqual(a.x + a.width);
  else expect(b.y, '第二份在第一份下面').toBeGreaterThanOrEqual(a.y + a.height);
  // 电脑横屏：路线切换在发色右边，底边对齐
  if (vp.width >= 1200) {
    const [last, s] = [await page.locator('#dy-hairs .chip').last().boundingBox(), await page.locator('#dy-seg').boundingBox()];
    expect(s.x).toBeGreaterThan(last.x + last.width);
    expect(Math.abs(s.y + s.height - (last.y + last.height))).toBeLessThan(2);
  }
  await page.locator('.dy-mix-tog').click();
  await expectNoHScroll(page);

  await page.goto(flowerUrl('淡粉雏菊'));
  await expectNoHScroll(page);
  for (const a of await fx(page).locator('dd a').all()) await expectHitArea(a);
  await expectHitArea(fx(page).locator('h2 a'));
  await field(page, '杂交').locator('.dy-tog').click();
  await expectNoHScroll(page);
  await expectHitArea(field(page, '杂交').locator('.dy-tog'));
  expect(errors).toEqual([]);
});

test('按宽度扫：刚打开、选了发色（单色、混色选了组合）、展开混色表都不横向滚动；宽 360 起混色表整张放得下', { tag: '@手机横屏' }, async ({ page }) => {
  test.setTimeout(90_000);
  const sizes = [...Array.from({ length: 16 }, (_, i) => [700 + i * 4, 390]), [320, 568], [360, 800], [390, 844], [600, 800], [768, 1024], [1024, 768], [1280, 800]];
  const bad = [];
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    for (const url of ['dye.html', hairUrl('橙色'), hairUrl('橙色', { route: 'mix', pair: '白色 粉色' })]) {
      await page.goto(url);
      await ready(page);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth,
        rows: new Set([...document.querySelectorAll('#dy-hairs .chip')].map((c) => Math.round(c.getBoundingClientRect().top))).size }));
      if (m.sw > w || m.iw !== w) bad.push(`${w}×${h} ${decodeURIComponent(url)}：scrollWidth ${m.sw}，innerWidth ${m.iw}`);
      // 排法不变：横屏宽 720 起一行 10 个，别的是 5 × 2
      const want = w > h && w >= 720 ? 1 : 2;
      if (m.rows !== want) bad.push(`${w}×${h} ${decodeURIComponent(url)}：发色排成 ${m.rows} 行，应是 ${want} 行`);
    }
    // 现在是混色选了组合：展开混色表
    await page.locator('.dy-mix-tog').click();
    const t = await page.evaluate(() => { const el = document.querySelector('#dy-table .table-wrap'); return { over: el.scrollWidth - el.clientWidth, sw: document.documentElement.scrollWidth }; });
    if (t.sw > w) bad.push(`${w}×${h} 混色表：scrollWidth ${t.sw}`);
    if (w >= 360 && t.over > 0) bad.push(`${w}×${h} 混色表：表格比框宽 ${t.over}`);
  }
  expect(bad).toEqual([]);
});
