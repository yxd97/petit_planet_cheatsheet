// 染发页（dye.html）：倒查、正查、杂交路线图、混染表、规则、网址参数和前进后退、待确认、四种视口的排版和可点区域。
// 对着正式数据。期望值由纯函数模块 js/dye-lookup.js 算（它自己的规则在 dye-lookup.spec.mjs 里另测），
// 这里看页面画出来的和它一致。逐个发色、逐朵花对照的几条和视口无关，只在电脑横屏跑。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, expectNoHScroll, expectHitArea, expectHash, params, startComposing, endComposing } from './helpers.mjs';
import { dyeIndex, singleFor, mixFor, flowerInfo, mixTable, searchFlowers } from '../../js/dye-lookup.js';
import { pedigree } from '../../js/breeding.js';
import { uncertainText } from '../../js/util.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const dye = read('dye');
const flowers = read('flowers');
const idx = dyeIndex(dye, flowers);
const enc = encodeURIComponent;
const hairUrl = (h) => `dye.html?hair=${enc(h)}`;
const flowerUrl = (f) => `dye.html?flower=${enc(f)}`;
const out = (page) => page.locator('#dy-out');
const field = (page, name) => out(page).locator('dt', { hasText: new RegExp(`^${name}$`) }).locator('xpath=following-sibling::dd[1]');
const desktopOnly = (info) => test.skip(info.project.name !== '电脑横屏', '逐个对照数据，和视口无关');
const ready = (page) => page.locator('#dy-hairs .chip').first().waitFor();
const PV = '粉紫罗兰';
const PV_WHY = uncertainText(dye.by_flower.find((e) => e.item === PV).uncertain_note);
const basisOf = new Map(dye.by_flower.map((e) => [e.item, e.single.basis]));
// by_hair 的 alternatives 末尾补上的蓝品花（图上没点名）只有这两种依据；页面上也只写这两种
const ADDED_BASIS = ['游戏里确认', '按花色推测'];
const shownBasis = (item) => (ADDED_BASIS.includes(basisOf.get(item)) ? basisOf.get(item) : null);
const onImage = (x) => !ADDED_BASIS.includes(basisOf.get(x.item));
// 单染图上点了名的 22 种花（含“+”搭配里的）；补上的蓝品花另列
const NAMED = [...new Set(dye.by_hair.flatMap((h) => [...h.preferred, ...h.alternatives, ...h.more_combos.flat()].filter(onImage).map((x) => x.item)))];
const ADDED = dye.by_hair.flatMap((h) => h.alternatives.filter((x) => !onImage(x)).map((x) => x.item));
const INFERRED_RULE = '蓝品花单染按花本身的颜色算：3 朵，染出同名的发色。标“按花色推测”的还没逐个在游戏里试过。';
const allColors = flowers.flatMap((s) => s.colors);
const quality = new Map(allColors.map((c) => [c.name, c.quality]));
const has = new Set(dye.by_flower.map((e) => e.item));
const GOLD = allColors.filter((c) => c.quality === '金').map((c) => c.name);
const NONE = allColors.filter((c) => c.quality !== '金' && !has.has(c.name)).map((c) => c.name);
/** 等网址变成这样（取消查询时页面用 history.back()，网址晚一点才变）。 */
const expectParams = (page, want) => expect.poll(() => params(page)).toEqual(want);

/** 页面上一棵树的形状：节点的花色短名、虚线圈、选中；亲本。读屏隐藏的树也照读。 */
const readTree = (tree) => tree.evaluate((t) => {
  const read = (ped) => {
    const pn = ped.querySelector(':scope > .pn');
    const n = { id: pn.querySelector('.nm').textContent };
    if (pn.classList.contains('ref')) n.ref = true;
    if (pn.classList.contains('on')) n.on = true;
    const kids = ped.querySelector(':scope > .kids');
    if (kids) n.kids = [...kids.children].map(read);
    return n;
  };
  return { shape: read(t.querySelector(':scope > .ped')), tw: t.querySelector(':scope > .tw')?.textContent ?? null };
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

test.beforeEach(async ({ page }) => {
  page.on('dialog', (d) => d.dismiss());
});

// ---------- 首屏 ----------

test('打开页面：标题、搜索框、10 种发色、混染表、规则（图上两条 + 按花色推测）；没选时不显示结果', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('dye.html');
  await ready(page);
  await expect(page.locator('main h1')).toHaveText('染发');
  const chips = page.locator('#dy-hairs .chip');
  await expect(chips).toHaveText(idx.hairs);
  for (const c of await chips.all()) await expect(c).toHaveAttribute('aria-pressed', 'false');
  // 每个发色按钮里有色块，名字用文字写出来
  await expect(page.locator('#dy-hairs .chip .hd')).toHaveCount(10);
  await expect(out(page)).toBeEmpty();
  await expect(page.locator('#dy-mix h2')).toHaveText('混染表');
  await expect(page.locator('#dy-mix > p')).toHaveText(dye.rules.find((r) => r.id === '混染').text);
  await expect(page.locator('#dy-rules li')).toHaveText([...['概率', '同色替换'].map((id) => dye.rules.find((r) => r.id === id).text), INFERRED_RULE]);
  await expect(page.locator('#dy-rules li[data-rule="按花色推测"]')).toHaveCount(1);
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

// ---------- 倒查 ----------

/** 结果区“单染”一块画出来的：能互换的组、要杂交的花。 */
const readSingle = (page) => out(page).locator('.dy-single').evaluate((blk) => ({
  swaps: [...blk.querySelectorAll('.dy-swap')].map((li) => ({
    color: li.querySelector('.dy-k')?.textContent.replace(/的普通花$/, '') ?? null,
    count: li.querySelector('.dy-line .tag:not(.key):not(.warn)').textContent,
    items: [...li.querySelectorAll('a[data-item]')].map((a) => a.dataset.item),
    preferred: [...li.querySelectorAll('.tag.key')].map((t) => t.parentElement.querySelector('a[data-item]').dataset.item),
  })),
  named: [...blk.querySelectorAll('.dy-named')].map((li) => ({
    item: li.querySelector('.dy-tog').dataset.route,
    count: li.querySelector('.dy-tog .tag:not(.key)').textContent,
    basis: li.querySelector('.dy-basis')?.textContent ?? null,
    expanded: li.querySelector('.dy-tog').getAttribute('aria-expanded'),
    hidden: li.querySelector('.dy-route').hidden,
  })),
}));

test('倒查 10 种发色：单染、混染和纯函数算的一致', async ({ page }, info) => {
  desktopOnly(info);
  const errors = watchErrors(page);
  for (const hair of idx.hairs) {
    await page.goto(hairUrl(hair));
    await ready(page);
    await expect(page.locator(`#dy-hairs .chip[data-hair="${hair}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#dy-hairs .chip[aria-pressed="true"]')).toHaveCount(1);
    await expect(out(page).locator('h2')).toHaveText(['单染', '混染']);
    const s = singleFor(idx, hair);
    const got = await readSingle(page);
    expect(got.swaps, `${hair}：普通花（同色互换）`).toEqual(s.swaps.map((g) => ({
      color: g.items.length > 1 ? g.color : null, count: `${g.count} 朵`, items: g.items.map((r) => r.item),
      preferred: g.items.filter((r) => r.preferred).map((r) => r.item),
    })));
    // 要杂交的花：默认只列花名和朵数，路线图收着
    // 依据只写“按花色推测”“游戏里确认”两种
    expect(got.named, `${hair}：要杂交的花`).toEqual(s.named.map((r) => ({ item: r.item, count: `${r.count} 朵`, basis: shownBasis(r.item), expanded: 'false', hidden: true })));
    await expect(out(page).locator('.dy-swap .dy-basis'), `${hair}：普通花不写依据`).toHaveCount(0);
    // 优先用的（by_hair 的 preferred 只有一项时）标“优先”
    const bh = dye.by_hair.find((h) => h.hair === hair);
    await expect(out(page).locator('.dy-single .tag.key')).toHaveCount(bh.preferred.length === 1 ? 1 : 0);
    // 混染：每一对两种颜色，各 30 朵；点名的搭配写在对应的一对下面；每种颜色能用的花
    const m = mixFor(idx, hair);
    const pairs = out(page).locator('.dy-pairs > li');
    await expect(pairs).toHaveCount(m.pairs.length);
    for (const [i, p] of m.pairs.entries()) {
      await expect(pairs.nth(i).locator('.dy-line .dy-k')).toHaveText(p.colors.map((c) => `${c}的花`));
      await expect(pairs.nth(i).locator('.dy-line .tag')).toHaveText([`${m.count} 朵`, `${m.count} 朵`]);
      const egs = pairs.nth(i).locator('.dy-eg');
      await expect(egs).toHaveCount(p.examples.length);
      for (const [j, eg] of p.examples.entries()) {
        await expect(egs.nth(j).locator('a[data-item]')).toHaveText(eg.items.map((x) => x.item));
        await expect(egs.nth(j).locator('.tag.key')).toHaveCount(eg.preferred ? 1 : 0);
      }
    }
    await expect(out(page).locator('.dy-pools dt')).toHaveText(m.pools.map((p) => `${p.color}的花`));
    for (const [i, p] of m.pools.entries()) {
      await expect(out(page).locator('.dy-pools dd').nth(i).locator('a[data-item]')).toHaveText(p.items.map((r) => r.item));
    }
    // 混染表里这个发色的格子标出来了
    const on = await page.locator('#dy-mix td.on').evaluateAll((tds) => tds.map((td) => td.dataset.hair));
    expect(new Set(on), hair).toEqual(new Set(mixTable(idx).flat().includes(hair) ? [hair] : []));
    expect(on.length).toBe(mixTable(idx).flat().filter((h) => h === hair).length);
  }
  expect(errors).toEqual([]);
});

test('倒查：同色的普通花合成一行，写“X 色的普通花，任选一种”，列出有哪些', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(hairUrl('白色'));
  const swap = out(page).locator('.dy-swap');
  await expect(swap).toHaveCount(1);
  await expect(swap.locator('.dy-line')).toContainText('白色的普通花');
  await expect(swap.locator('.dy-line')).toContainText('任选一种');
  await expect(swap.locator('.dy-line .tag')).toHaveText('30 朵');
  const names = singleFor(idx, '白色').swaps[0].items.map((r) => r.item);
  expect(names[0]).toBe('白雏菊');
  await expect(swap.locator('.dy-names a[data-item]')).toHaveText(names);
  // 优先用的白雏菊带“优先”，排第一
  await expect(swap.locator('.dy-names li').first().locator('.tag.key')).toHaveText('优先');
  // 普通花不用杂交：没有路线图的按钮
  await expect(out(page).locator('.dy-single .dy-tog')).toHaveCount(0);
  // 花名点了弹物品小卡
  await swap.locator('a[data-item="白百合"]').click();
  await expect(page.locator('dialog.itemcard h2')).toHaveText('白百合');
  expect(errors).toEqual([]);
});

// ---------- 杂交路线图 ----------

test('路线图：默认收起，点一朵花展开，再点收起；和花卉图鉴同一朵花的路线一致', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(hairUrl('青色'));
  const tog = out(page).locator('.dy-tog[data-route="堇紫雏菊"]');
  await expect(tog).toHaveAttribute('aria-expanded', 'false');
  const region = page.locator(`#${await tog.getAttribute('aria-controls')}`);
  await expect(region).toBeHidden();
  await expect(out(page).locator('.tree')).toHaveCount(0);
  await expectHitArea(tog);
  await tog.click();
  await expect(tog).toHaveAttribute('aria-expanded', 'true');
  await expect(region).toBeVisible();
  const tree = region.locator('.tree');
  await expect(tree).toHaveCount(1);
  const got = await readTree(tree);
  // 和 breeding.js 推出来的一样
  const sp = flowers.find((s) => s.id === '雏菊');
  expect(got.shape).toEqual(shapeOf(pedigree(sp, '堇紫'), '堇紫'));
  // 和花卉图鉴页这个花色的系谱一样（花卉图鉴页的节点是按钮，这里只是图）
  await expect(region.locator('.pn')).not.toHaveCount(0);
  await expect(region.locator('button.pn')).toHaveCount(0);
  await expect(region.getByRole('link', { name: '配方与育种' })).toHaveAttribute('href', `flowers.html?flower=${enc('堇紫雏菊')}`);
  const steps = await region.locator('ol.vh li').allTextContents();
  expect(steps.length).toBeGreaterThan(0);
  await page.goto('flowers.html?species=雏菊&color=堇紫');
  const fTree = page.locator('#answer .trees').first().locator('.tree').first();
  expect(await readTree(fTree)).toEqual(got);
  expect(await page.locator('#answer ol.vh').first().locator('li').allTextContents()).toEqual(steps);
  // 再点收起
  await page.goto(hairUrl('青色'));
  await tog.click();
  await expect(region).toBeVisible();
  await tog.click();
  await expect(tog).toHaveAttribute('aria-expanded', 'false');
  await expect(region).toBeHidden();
  expect(errors).toEqual([]);
});

test('路线图：只用键盘也能展开、收起', async ({ page }) => {
  await page.goto(hairUrl('粉色'));
  const tog = out(page).locator('.dy-tog[data-route="淡粉雏菊"]');
  await tog.focus();
  await page.keyboard.press('Enter');
  await expect(tog).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator(`#${await tog.getAttribute('aria-controls')} .tree`)).toBeVisible();
  await page.keyboard.press('Space');
  await expect(tog).toHaveAttribute('aria-expanded', 'false');
  await expect(tog).toBeFocused();
});

test('路线图：全部要杂交的花都和 breeding.js 推出来的一致', async ({ page }, info) => {
  desktopOnly(info);
  test.setTimeout(120_000); // 蓝品、紫品共 33 朵，一朵开一次页面
  const errors = watchErrors(page);
  for (const item of dye.by_flower.filter((e) => quality.get(e.item) !== '普通').map((e) => e.item)) {
    const f = flowerInfo(idx, item);
    await page.goto(flowerUrl(item));
    const tog = field(page, '杂交').locator('.dy-tog');
    await tog.click();
    const tree = field(page, '杂交').locator('.tree');
    await expect(tree, item).toHaveCount(1);
    expect((await readTree(tree)).shape, item).toEqual(shapeOf(pedigree(f.sp, f.c.id), f.c.id));
  }
  expect(errors).toEqual([]);
});

// ---------- 正查 ----------

/** 正查一朵花，看单染、混染两栏（或“染发”一栏）。 */
async function expectFlower(page, item) {
  const f = flowerInfo(idx, item);
  await page.goto(flowerUrl(item));
  await expect(out(page).locator('h2 a[data-item]'), item).toHaveText(item);
  await expect(page.locator('#dy-hairs .chip[aria-pressed="true"]')).toHaveCount(0);
  const dts = out(page).locator('dt');
  const breed = f.quality !== '普通';
  if (f.status === 'entry') {
    await expect(dts).toHaveText(['单染', '混染', ...(breed ? ['杂交'] : []), '花卉']);
    await expect(field(page, '单染').locator('a[data-hair]')).toHaveText(f.single.hair);
    await expect(field(page, '单染').locator('.tag')).toHaveText(`${f.single.count} 朵`);
    // 依据：按花色推测、游戏里确认照字面写在朵数后面；图上写明、同色互换不写
    const basis = shownBasis(item);
    if (basis) await expect(field(page, '单染').locator('.dy-basis'), item).toHaveText(basis);
    else await expect(field(page, '单染').locator('.dy-basis'), item).toHaveCount(0);
    if (f.mix) {
      const rows = field(page, '混染').locator('li');
      await expect(rows, item).toHaveCount(8);
      await expect(rows.locator('> span:first-child')).toHaveText(f.mix.map((x) => `和${x.with}的花`));
      await expect(rows.locator('a[data-hair]')).toHaveText(f.mix.map((x) => x.hair));
      await expect(rows.locator('.tag')).toHaveText(f.mix.map(() => '各 30 朵'));
    } else {
      // 蓝品、紫品没有混染资料：写“暂无资料”，不是“不能混染”；混染表里不标哪一行
      await expect(field(page, '混染')).toHaveText('暂无资料');
      await expect(page.locator('#dy-mix tr.on')).toHaveCount(0);
    }
  } else {
    await expect(dts).toHaveText(['染发', ...(breed ? ['杂交'] : []), '花卉']);
    // 金品、暂无资料按 flowers.json 的品质另判，不靠被测模块
    await expect(field(page, '染发')).toHaveText(GOLD.includes(item) ? '金品花用来挑染，这里还没有收录' : '暂无资料');
  }
  expect(f.status === 'entry', `${item}：有没有条目`).toBe(has.has(item));
  // 要杂交的才有路线图；都有去花卉图鉴的链接
  await expect(out(page).locator('.dy-tog')).toHaveCount(breed ? 1 : 0);
  await expect(field(page, '花卉').getByRole('link', { name: '配方与育种' })).toHaveAttribute('href', `flowers.html?flower=${enc(item)}`);
}

test('正查：单染图点名的 22 种花、几朵没有条目的、全部金品', async ({ page }, info) => {
  desktopOnly(info);
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  expect(NAMED).toHaveLength(22);
  // 没有条目的：没点名的紫品，没有蓝品
  expect(NONE.length).toBeGreaterThan(0);
  expect(NONE.every((item) => quality.get(item) === '紫')).toBe(true);
  for (const item of [...NAMED, ...NONE.slice(0, 4), ...GOLD, PV]) await expectFlower(page, item);
  expect(errors).toEqual([]);
});

test('正查：补上的蓝品花（图上没点名）都有单染结果，写着依据', async ({ page }, info) => {
  desktopOnly(info);
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  // 独立口径：flowers.json 里的蓝品花色，减去图上点了名的
  const blue = allColors.filter((c) => c.quality === '蓝').map((c) => c.name);
  expect(ADDED.sort()).toEqual(blue.filter((item) => !NAMED.includes(item)).sort());
  for (const item of ADDED) {
    expect(shownBasis(item), item).not.toBeNull();
    await expectFlower(page, item);
  }
  expect(errors).toEqual([]);
});

test('正查：普通花、蓝品（图上写明、游戏里确认、按花色推测）、金品、暂无资料各一朵', async ({ page }) => {
  const errors = watchErrors(page);
  for (const item of ['红向日葵', '淡粉雏菊', '紫霞百合', '奶桃帝王花', '香槟美人蕉', '奶桃大花马齿苋']) {
    await expectFlower(page, item);
    await expectNoHScroll(page);
  }
  expect(errors).toEqual([]);
});

test('正查：点发色跳到倒查这个发色，焦点落到按下的发色按钮上', async ({ page }) => {
  await page.goto(flowerUrl('红向日葵'));
  const link = field(page, '混染').locator('a[data-hair="橙色"]').first();
  await expectHitArea(link);
  await link.click();
  await expect(page).toHaveURL(/dye\.html\?hair=/);
  expect(params(page)).toEqual({ hair: '橙色' });
  const chip = page.locator('#dy-hairs .chip[data-hair="橙色"]');
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(chip).toBeFocused();
  await expect(out(page).locator('.dy-single')).toBeVisible();
});

// ---------- 本页搜索 ----------

test('搜花名：认别名，点结果正查；回车选第一个；清除按钮', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('dye.html');
  await ready(page);
  const input = page.getByRole('searchbox', { name: '搜索花名' });
  await input.fill('香槟雏菊');
  const hits = page.locator('#dy-hits .chip');
  await expect(hits).toHaveCount(1);
  await expect(hits.first()).toContainText('淡粉雏菊');
  await hits.first().click();
  expect(params(page)).toEqual({ flower: '淡粉雏菊' });
  await expect(out(page).locator('h2')).toBeFocused();
  await expect(input).toHaveValue('');
  await expect(page.locator('#dy-hits')).toBeHidden();
  // 回车：选第一个结果
  await input.fill('白马齿苋');
  await input.press('Enter');
  expect(params(page)).toEqual({ flower: '白大花马齿苋' });
  // 没有找到
  await input.fill('不存在的花');
  await expect(page.locator('#dy-hits')).toHaveText('没有找到');
  // 清除按钮
  await page.locator('.db-find .clear').click();
  await expect(input).toHaveValue('');
  await expect(page.locator('#dy-hits')).toBeHidden();
  expect(errors).toEqual([]);
});

test('搜花名：输入法组字期间不过滤，上屏后才搜', async ({ page }) => {
  await page.goto('dye.html');
  await ready(page);
  const input = page.getByRole('searchbox', { name: '搜索花名' });
  await startComposing(input, 'xiangbin');
  await expect(page.locator('#dy-hits')).toBeHidden();
  await endComposing(input, '香槟');
  await expect(page.locator('#dy-hits .chip')).toHaveCount(2);
});

// ---------- 混染表 ----------

test('混染表：9 × 9，36 对两侧一致，对角线空着，和数据相同', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('dye.html');
  const table = page.locator('#dy-mix table');
  await expect(table.locator('thead th')).toHaveCount(9);
  await expect(table.locator('tbody tr')).toHaveCount(9);
  const cells = await table.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.dataset.hair ?? null)));
  expect(cells).toEqual(mixTable(idx));
  // 两侧一致、对角线空着
  for (let i = 0; i < 9; i++) {
    expect(cells[i][i]).toBeNull();
    for (let j = 0; j < 9; j++) expect(cells[i][j]).toBe(cells[j][i]);
  }
  // 每一对都和 pairs 一致
  const colors = idx.colors;
  for (const p of dye.mixing.pairs) expect(cells[colors.indexOf(p.colors[0])][colors.indexOf(p.colors[1])]).toBe(p.hair);
  // 行头、列头、格子都写出全名
  expect(await table.locator('thead th').allTextContents()).toEqual(colors);
  expect(await table.locator('tbody th').allTextContents()).toEqual(colors);
  expect(await table.locator('tbody td[data-hair]').first().textContent()).toBe(cells[0][1]);
  await expect(table.locator('td[data-hair] .hd')).toHaveCount(72);
  // 整张表放得下：页面不横向滚动；手机竖屏上整张表在屏幕宽度内
  await expectNoHScroll(page);
  const box = await table.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  expect(errors).toEqual([]);
});

// ---------- 网址参数、前进后退 ----------

const chip = (page, hair) => page.locator(`#dy-hairs .chip[data-hair="${hair}"]`);
const pressed = (page) => page.locator('#dy-hairs .chip[aria-pressed="true"]');
/** 空状态：网址里没有查询参数，没有结果，没有按下的发色。 */
async function expectEmpty(page, what) {
  await expectParams(page, {});
  await expect(out(page), what).toBeEmpty();
  await expect(pressed(page), what).toHaveCount(0);
}
/** 页面显示的是这个查询。 */
async function expectShows(page, q, what) {
  await expectParams(page, q);
  if (q.hair) {
    await expect(pressed(page), what).toHaveText(q.hair);
    await expect(out(page).locator('.dy-single'), what).toBeVisible();
  } else {
    await expect(pressed(page), what).toHaveCount(0);
    await expect(out(page).locator('h2 a[data-item]'), what).toHaveText(q.flower);
  }
}
const historyLength = (page) => page.evaluate(() => history.length);
/** 离开本页：回到先打开的 about:blank。 */
const expectLeft = (page, what) => expect.poll(() => page.url(), what).toBe('about:blank');

/** 六种换查询的办法（点发色、搜花点结果、正查里点发色、搜花按回车），依次做；做完一步，网址是后面那个。 */
const STEPS = [
  [(page) => chip(page, '粉色').click(), { hair: '粉色' }],
  [(page) => chip(page, '橙色').click(), { hair: '橙色' }],
  [async (page) => { await page.getByRole('searchbox', { name: '搜索花名' }).fill('淡粉雏菊'); await page.locator('#dy-hits .chip').first().click(); }, { flower: '淡粉雏菊' }],
  [(page) => field(page, '单染').locator('a[data-hair]').click(), { hair: '粉色' }],
  [async (page) => { const input = page.getByRole('searchbox', { name: '搜索花名' }); await input.fill('白马齿苋'); await input.press('Enter'); }, { flower: '白大花马齿苋' }],
  [(page) => chip(page, '黄色').click(), { hair: '黄色' }],
];
async function runSteps(page, n) {
  for (const [act, want] of STEPS.slice(0, n)) {
    await act(page);
    await expectShows(page, want, JSON.stringify(want));
  }
  return STEPS[n - 1][1];
}

test('网址：选发色、搜花都写进网址；刷新还在；再点按下的发色取消', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('dye.html');
  await ready(page);
  await runSteps(page, 3);
  await page.reload();
  await expectShows(page, { flower: '淡粉雏菊' });
  // 再点按下的发色：取消
  await page.goto(hairUrl('黑色'));
  await chip(page, '黑色').click();
  await expectEmpty(page);
  expect(errors).toEqual([]);
});

test('后退：查 1 次、查 6 次，都是后退一次回到空状态，再一次离开本页；前进回到最后一次查询', async ({ page }) => {
  const errors = watchErrors(page);
  for (const n of [1, 6]) {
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
  for (const url of [hairUrl('粉色'), flowerUrl('香槟雏菊')]) {
    await page.goto('about:blank');
    await page.goto(url);
    await ready(page);
    const len = await historyLength(page);
    for (const [act, want] of STEPS.slice(1, 4)) { await act(page); await expectShows(page, want, url); }
    expect(await historyLength(page), url).toBe(len);
    await page.goBack();
    await expectLeft(page, `${url}：后退一次离开本页`);
  }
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

test('后退：取消查询（再点按下的发色）不留“按了后退页面没变”的一步；查了又取消几次，后退的次数不变多', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('about:blank');
  await page.goto('dye.html');
  await ready(page);
  const len = await historyLength(page);
  for (let i = 1; i <= 3; i++) {
    await runSteps(page, 2);
    await chip(page, '橙色').click(); // 取消
    await expectEmpty(page, `第 ${i} 次取消`);
    expect(await historyLength(page), `第 ${i} 次取消后`).toBe(len + 1);
  }
  // 取消后按后退：直接离开本页（不是停在另一个空状态上）；前进回到空状态，再前进回到取消前的查询
  await page.goBack();
  await expectLeft(page, '取消后后退');
  await page.goForward();
  await ready(page);
  await expectEmpty(page, '前进一次');
  await page.goForward();
  await expectShows(page, { hair: '橙色' }, '前进两次');
  // 取消后再查询，又算第一次：后退一次回到空状态，再一次离开
  await chip(page, '橙色').click();
  await expectEmpty(page, '再取消');
  await chip(page, '青色').click();
  await expectShows(page, { hair: '青色' });
  await page.goBack();
  await expectEmpty(page, '再查询后后退');
  await page.goBack();
  await expectLeft(page, '再查询后后退两次');

  // 刷新以后取消：照样回到空状态那一笔，后退离开本页
  await page.goto('dye.html');
  await ready(page);
  await chip(page, '白色').click();
  await page.reload();
  await expectShows(page, { hair: '白色' }, '刷新后');
  await chip(page, '白色').click();
  await expectEmpty(page, '刷新后取消');
  await page.goBack();
  await expectLeft(page, '刷新后取消再后退');

  // 带着参数打开后取消：这一笔换成空状态，后退离开本页；再查询又记一笔
  await page.goto('about:blank');
  await page.goto(hairUrl('黑色'));
  await ready(page);
  const len2 = await historyLength(page);
  await chip(page, '黑色').click();
  await expectEmpty(page, '带参数打开后取消');
  expect(await historyLength(page)).toBe(len2);
  await chip(page, '绿色').click();
  await expectShows(page, { hair: '绿色' });
  await page.goBack();
  await expectEmpty(page, '带参数打开、取消、再查询后后退');
  await page.goBack();
  await expectLeft(page, '带参数打开、取消、再查询后后退两次');
  expect(errors).toEqual([]);
});

test('网址：别名换成全名；乱写的参数当作没有，不报错', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(flowerUrl('香槟雏菊'));
  await expect(out(page).locator('h2 a[data-item]')).toHaveText('淡粉雏菊');
  expect(params(page)).toEqual({ flower: '淡粉雏菊' });
  for (const qs of ['hair=粉', 'hair=金色', 'flower=月季', 'flower=不存在', 'hair=%E7%B2%89%E8', 'flower=%', 'foo=1', 'hair=&flower=']) {
    await page.goto(`dye.html?${qs}`);
    await ready(page);
    await expect(out(page), qs).toBeEmpty();
    await expect(page.locator('#dy-hairs .chip[aria-pressed="true"]')).toHaveCount(0);
    expect(new URL(page.url()).search, `${qs}：网址理干净`).toBe('');
  }
  // 两个都给：以花为准
  await page.goto('dye.html?hair=黑色&flower=粉月季');
  await expect(out(page).locator('h2 a[data-item]')).toHaveText('粉月季');
  expect(params(page)).toEqual({ flower: '粉月季' });
  // #item= 片段留着，小卡照常弹出
  await page.goto(`dye.html?hair=粉色#item=${enc('粉月季')}`);
  await expect(page.locator('dialog.itemcard h2')).toHaveText('粉月季');
  expect(params(page)).toEqual({ hair: '粉色' });
  expect(errors).toEqual([]);
});

test('小卡开着时按后退、前进：小卡跟着网址走（网址里没有 #item= 就关掉，有就开着）；小卡不冲掉历史的标记', async ({ page }, info) => {
  test.skip(info.project.name !== '电脑横屏', '和视口无关，跑一次就够');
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
/** 点结果里的花名开小卡，再点小卡里的“染发”。 */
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

test('本页链接：倒查名单里开小卡、点小卡的“染发”去正查，来回几次：后退一次回空状态，再一次离开', async ({ page }) => {
  const errors = watchErrors(page);
  const len = await openEmpty(page);
  await chip(page, '粉色').click();
  await viaCard(page, '粉月季');
  await field(page, '单染').locator('a[data-hair]').click();
  await expectShows(page, { hair: '粉色' });
  await viaCard(page, PV);
  await expectTwoBacks(page, len, '倒查 → 小卡 → 正查 → 倒查 → 小卡 → 正查');
  expect(errors).toEqual([]);
});

test('本页链接：正查里开这朵花自己的小卡，再点“染发”：查询不变，片段去掉，后退一次回空状态', async ({ page }) => {
  const errors = watchErrors(page);
  const len = await openEmpty(page);
  const input = page.getByRole('searchbox', { name: '搜索花名' });
  await input.fill('粉月季');
  await input.press('Enter');
  await expectShows(page, { flower: '粉月季' });
  await viaCard(page, '粉月季', out(page).locator('h2'));
  await expectTwoBacks(page, len, '正查 → 自己的小卡 → 染发');
  expect(errors).toEqual([]);
});

test('本页链接：顶栏导航的“染发”回到空状态；已经是空状态时点了不多记历史', async ({ page }) => {
  const errors = watchErrors(page);
  const len = await openEmpty(page);
  await navDye(page).click();
  await expectEmpty(page, '空状态点导航');
  expect(await historyLength(page)).toBe(len);
  await chip(page, '粉色').click();
  await navDye(page).click();
  await expectEmpty(page, '粉色 → 导航');
  await chip(page, '黄色').click();
  await expectShows(page, { hair: '黄色' });
  await navDye(page).click();
  await expectEmpty(page, '黄色 → 导航');
  // 导航回到的就是空状态那一笔：后退一次离开本页；前进回到最后一次查询
  expect(await historyLength(page)).toBe(len + 1);
  await page.goBack();
  await expectLeft(page, '导航回到空状态后后退');
  await page.goForward();
  await ready(page);
  await page.goForward();
  await expectShows(page, { hair: '黄色' }, '前进两次');
  await chip(page, '红色').click();
  await expectTwoBacks(page, len, '粉色 → 导航 → 黄色 → 导航 → 前进 → 红色');
  expect(errors).toEqual([]);
});

test('本页链接：顶栏全站搜索的发色结果、物品结果的小卡“染发”：后退一次回空状态，再一次离开', async ({ page }) => {
  const errors = watchErrors(page);
  const len = await openEmpty(page);
  await chip(page, '红色').click();
  await viaSiteSearch(page, '粉色', '染发', '粉色');
  await expectShows(page, { hair: '粉色' });
  await viaSiteSearch(page, '黄色', '染发', '黄色');
  await expectShows(page, { hair: '黄色' });
  await viaSiteSearch(page, '粉月季', '物品', '粉月季');
  await expect(openCard(page).locator('h2')).toContainText('粉月季');
  await cardDyeLink(page).click();
  await expectShows(page, { flower: '粉月季' });
  await expectSearchClosed(page, '全站搜索的小卡 → 染发');
  await expectTwoBacks(page, len, '全站搜索 ×3');
  // 空状态时从全站搜索开小卡再点“染发”：空状态那一笔的片段也去掉，后退回去小卡不弹出
  const len2 = await openEmpty(page);
  await viaSiteSearch(page, '紫霞百合', '物品', '紫霞百合');
  await expect(openCard(page).locator('h2')).toContainText('紫霞百合');
  await cardDyeLink(page).click();
  await expectShows(page, { flower: '紫霞百合' });
  await expectSearchClosed(page, '空状态 → 全站搜索的小卡 → 染发');
  await expectTwoBacks(page, len2, '空状态 → 全站搜索的小卡 → 染发');
  expect(errors).toEqual([]);
});

test('本页链接：带参数打开后走这些路，后退一次就离开本页', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('about:blank');
  await page.goto(hairUrl('粉色'));
  await ready(page);
  const len = await historyLength(page);
  await viaCard(page, '粉月季');
  await viaSiteSearch(page, '黄色', '染发', '黄色');
  await expectShows(page, { hair: '黄色' });
  await navDye(page).click();
  await expectEmpty(page, '带参数打开 → 导航');
  expect(await historyLength(page)).toBe(len);
  await page.goBack();
  await expectLeft(page, '带参数打开后后退一次');
  expect(errors).toEqual([]);
});

test('本页链接：带修饰键、非左键、带 # 片段、指向别的页面的点击不拦，照浏览器默认', async ({ page }) => {
  await page.goto(flowerUrl('粉月季'));
  await ready(page);
  const got = await page.evaluate(() => {
    // 记下页面自己的处理之后 defaultPrevented 是什么；记完自己拦下，免得真的跳走
    let seen = null;
    addEventListener('click', (e) => { seen = e.defaultPrevented; e.preventDefault(); });
    const nav = document.querySelector('.site-nav a[aria-current="page"]');
    const extra = (href) => { const a = document.createElement('a'); a.href = href; a.textContent = href; document.querySelector('main').append(a); return a; };
    const click = (el, init = {}) => { seen = null; el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init })); return seen; };
    return {
      plain: click(nav),
      ctrl: click(nav, { ctrlKey: true }),
      shift: click(nav, { shiftKey: true }),
      alt: click(nav, { altKey: true }),
      meta: click(nav, { metaKey: true }),
      middle: click(nav, { button: 1 }),
      hash: click(extra('dye.html?hair=%E7%BA%A2%E8%89%B2#top')),
      other: click(extra('flowers.html?flower=%E7%B2%89%E6%9C%88%E5%AD%A3')),
      otherParam: click(extra('dye.html?hair=%E7%BA%A2%E8%89%B2&x=1')),
      sameQuery: click(extra('dye.html?hair=%E7%BA%A2%E8%89%B2')),
    };
  });
  expect(got).toEqual({ plain: true, ctrl: false, shift: false, alt: false, meta: false, middle: false, hash: false, other: false, otherParam: false, sameQuery: true });
});

test('本页搜索：超过 12 个时写“还有 N 个，再多打几个字”', async ({ page }) => {
  await page.goto('dye.html');
  await ready(page);
  const input = page.getByRole('searchbox', { name: '搜索花名' });
  const all = searchFlowers(idx, '紫').length;
  expect(all).toBeGreaterThan(12);
  await input.fill('紫');
  await expect(page.locator('#dy-hits .chip')).toHaveCount(12);
  await expect(page.locator('#dy-hits .dy-more')).toHaveText(`还有 ${all - 12} 个，再多打几个字`);
  await input.fill('紫罗兰');
  expect(searchFlowers(idx, '紫罗兰').length).toBeLessThanOrEqual(12);
  await expect(page.locator('#dy-hits .dy-more')).toHaveCount(0);
});

test('混染表在宽 360 的手机上整张放得下；600～719 宽也放得下；320 宽只在表格里横向滚动', async ({ page }, info) => {
  test.skip(info.project.name !== '手机竖屏', '用手机的模拟、换宽度看，一种视口跑一次就够');
  const measure = () => page.locator('#dy-mix .table-wrap').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
  for (const [w, h] of [[360, 740], [375, 667], [600, 800], [640, 360], [700, 800], [719, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(hairUrl('紫色'));
    const m = await measure();
    expect(m.sw, `宽 ${w}：表格放得下（表 ${m.sw}，框 ${m.cw}）`).toBeLessThanOrEqual(m.cw);
    await expectNoHScroll(page);
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(hairUrl('紫色'));
  await expectNoHScroll(page);
  const box = await page.locator('#dy-mix .table-wrap').boundingBox();
  expect(box.x + box.width, '宽 320：表格的框不伸出屏幕').toBeLessThanOrEqual(320);
});

// ---------- 待确认 ----------

test('待确认：花色本身拿不准（香槟美人蕉的名字）在正查标题旁也标出来，原因和染发资料的待确认分开写', async ({ page }) => {
  const errors = watchErrors(page);
  const champ = allColors.find((c) => c.name === '香槟美人蕉');
  expect(champ.uncertain).toBe(true);
  await page.goto(flowerUrl('香槟美人蕉'));
  await expect(out(page).locator('h2 .tag.warn')).toHaveText('待确认');
  await expect(out(page).locator('.ttl > .why')).toHaveCount(1);
  await expect(out(page).locator('.ttl > .why[data-of="flower"]')).toHaveText(uncertainText(champ.uncertain_note));
  await expect(out(page).locator('.ttl > .why[data-of="flower"]')).toHaveText(/^名称：/);
  // 粉紫罗兰：拿不准的是染发资料（花的颜色）
  await page.goto(flowerUrl(PV));
  await expect(out(page).locator('.ttl > .why')).toHaveCount(1);
  await expect(out(page).locator('.ttl > .why[data-of="dye"]')).toHaveText(PV_WHY);
  // 两种都有时（改数据模拟：粉紫罗兰的花色本身也标待确认）：标题旁一个标签，原因各一行
  await page.route('**/data/flowers.json', async (route) => {
    const data = await (await route.fetch()).json();
    const c = data.flatMap((s) => s.colors).find((x) => x.name === PV);
    Object.assign(c, { uncertain: true, uncertain_note: 'name：测试用的原因' });
    await route.fulfill({ json: data });
  });
  await page.goto(flowerUrl(PV));
  await expect(out(page).locator('h2 .tag.warn')).toHaveCount(1);
  await expect(out(page).locator('.ttl > .why')).toHaveText(['名称：测试用的原因', PV_WHY]);
  await page.unroute('**/data/flowers.json');
  // 都没有的不标
  await page.goto(flowerUrl('白雏菊'));
  await expect(out(page).locator('.tag.warn, .why')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('待确认：粉紫罗兰在倒查、混染、正查、小卡里都带标签和原因', async ({ page }) => {
  const errors = watchErrors(page);
  expect(PV_WHY).toBe('花的颜色：按花名算粉色，还没在游戏里确认');
  const expectTagged = async (scope, where) => {
    const li = scope.locator('li:not(.dy-swap)', { has: page.locator(`a[data-item="${PV}"]`) });
    await expect(li, where).toHaveCount(1);
    await expect(li.locator('.tag.warn'), where).toHaveText('待确认');
    await expect(li.locator('.why'), where).toHaveText(PV_WHY);
  };
  // 倒查粉色：单染的“粉色的普通花”那组
  await page.goto(hairUrl('粉色'));
  const pinkSwap = out(page).locator('.dy-single .dy-swap', { has: page.locator(`a[data-item="${PV}"]`) });
  await expect(pinkSwap.locator('.dy-line .dy-k')).toHaveText('粉色的普通花');
  await expectTagged(out(page).locator('.dy-single'), '粉色·单染');
  // 别的花不带
  await expect(out(page).locator('.dy-single .tag.warn')).toHaveCount(1);
  // 倒查紫色：单染里不再有它（混染里粉色的花和别的颜色配出紫色时，它作为粉色的花出现，见下面）
  await page.goto(hairUrl('紫色'));
  await expect(out(page).locator('.dy-single')).toBeVisible();
  await expect(out(page).locator(`.dy-single a[data-item="${PV}"]`)).toHaveCount(0);
  await expect(out(page).locator('.dy-single .tag.warn')).toHaveCount(0);
  // 混染里列粉色的花的地方都有它；列紫色的花的地方没有它
  const pinkPools = idx.hairs.filter((h) => mixFor(idx, h).pools.some((p) => p.color === '粉色'));
  expect(pinkPools.length).toBeGreaterThan(0);
  for (const hair of pinkPools) {
    await page.goto(hairUrl(hair));
    await expectTagged(out(page).locator('.dy-pools'), `${hair}·混染`);
    const dd = out(page).locator('.dy-pools dt', { hasText: /^粉色的花$/ }).locator('xpath=following-sibling::dd[1]');
    await expect(dd.locator(`a[data-item="${PV}"]`), `${hair}·混染·粉色的花`).toHaveCount(1);
  }
  for (const hair of idx.hairs.filter((h) => mixFor(idx, h).pools.some((p) => p.color === '紫色') && !pinkPools.includes(h))) {
    await page.goto(hairUrl(hair));
    await expect(out(page).locator(`.dy-pools a[data-item="${PV}"]`), `${hair}·混染`).toHaveCount(0);
  }
  // 正查：标题旁标签，原因在标题下面，字段名换成中文
  await page.goto(flowerUrl(PV));
  await expect(out(page).locator('h2 .tag.warn')).toHaveText('待确认');
  await expect(out(page).locator('.ttl > .why')).toHaveText(PV_WHY);
  await expect(out(page)).not.toContainText('flower_color');
  // 按粉色算：单染粉色 30 朵；混染和粉月季（粉色的基础花）一样；混染表里粉色那一行加粗
  await expect(field(page, '单染').locator('a[data-hair]')).toHaveText('粉色');
  await expect(field(page, '单染').locator('.tag')).toHaveText('30 朵');
  await expect(page.locator('#dy-mix tr.on')).toHaveAttribute('data-color', '粉色');
  const mixOf = async () => field(page, '混染').locator('li').evaluateAll((lis) => lis.map((li) => li.textContent));
  const pvMix = await mixOf();
  await page.goto(flowerUrl('粉月季'));
  expect(pvMix).toEqual(await mixOf());
  // 没有待确认的花不带
  await page.goto(flowerUrl('紫罗兰'));
  await expect(out(page).locator('.tag.warn')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// ---------- 排版、可点区域 ----------

test('四种视口：各种状态下不横向滚动；发色按钮、花名、路线图按钮、发色链接的可点区域不小于 44×44', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(hairUrl('橙色'));
  await expectNoHScroll(page);
  for (const chip of await page.locator('#dy-hairs .chip').all()) await expectHitArea(chip);
  for (const a of (await out(page).locator('a[data-item]').all()).slice(0, 6)) await expectHitArea(a);
  const tog = out(page).locator('.dy-tog').first();
  await expectHitArea(tog);
  await tog.click();
  await expectNoHScroll(page);
  // 路线图比屏幕宽时只在图里横向滚动
  const trees = out(page).locator('.dy-route .trees');
  const tb = await trees.boundingBox();
  expect(tb.x + tb.width).toBeLessThanOrEqual(page.viewportSize().width);

  await page.goto(flowerUrl('白雏菊'));
  await expectNoHScroll(page);
  for (const a of await field(page, '混染').locator('a[data-hair]').all()) await expectHitArea(a);
  await expectHitArea(field(page, '花卉').getByRole('link'));
  await page.goto(flowerUrl('堇紫雏菊'));
  await field(page, '杂交').locator('.dy-tog').click();
  await expectNoHScroll(page);
  await expectHitArea(field(page, '杂交').locator('.dy-tog'));
  expect(errors).toEqual([]);
});

test('倒查两块：横屏并排，竖屏上下排（单染在前）', async ({ page }) => {
  await page.goto(hairUrl('橙色'));
  const [a, b] = [await out(page).locator('.dy-single').boundingBox(), await out(page).locator('.dy-mixed').boundingBox()];
  const vp = page.viewportSize();
  if (vp.width > vp.height && vp.width >= 720) {
    expect(b.x, '混染在单染右边').toBeGreaterThanOrEqual(a.x + a.width);
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);
  } else {
    expect(b.y, '混染在单染下面').toBeGreaterThanOrEqual(a.y + a.height);
  }
});

test('选了发色后，结果的开头在第一屏', async ({ page }) => {
  await page.goto(hairUrl('粉色'));
  const h = out(page).locator('.dy-single h2');
  await expect(h).toBeInViewport();
});
