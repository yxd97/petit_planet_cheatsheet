// 花卉页：配方查询、育种路线、网址定位、品质总表、花卉攻略。四种视口都跑。
// 期望值从 data/*.json 读，路线由 js/breeding.js 推（它本身另有单测 breeding.spec.mjs）。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { routeFor, recipesOf } from '../../js/breeding.js';
import { watchErrors, expectNoHScroll, expectHitArea, params, expectFullyShown } from './helpers.mjs';
import { uncertainText } from '../../js/util.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const flowers = read('flowers');
const guides = read('flower-guides');
const items = read('items');
const byName = new Map(flowers.flatMap((s) => s.colors.map((c) => [c.name, [s, c]])));
const totalColors = flowers.reduce((n, s) => n + s.colors.length, 0);
const QUALITIES = ['普通', '蓝', '紫', '金'];

const url = (p) => `flowers.html?${new URLSearchParams(p)}`;
const answer = (page) => page.locator('#answer');

/** 元素在屏幕上，而且没有被吸顶的顶栏挡住。 */
async function expectOnScreen(page, locator) {
  await expect(locator).toBeInViewport();
  const head = await page.locator('.site-head').boundingBox();
  const box = await locator.boundingBox();
  expect(box.y, '被顶栏挡住').toBeGreaterThanOrEqual(head.y + head.height);
}

/** 答案区显示的是这个花色：标题是花色全名。 */
async function expectShowing(page, c) {
  await expect(answer(page).locator('h2')).toHaveText(c.name);
  await expect(answer(page).locator('h2 [data-item]')).toHaveAttribute('data-item', c.name);
}

/** 路线的每一步都显示出来，文字里有亲本和产出。 */
async function expectRoute(page, sp, c) {
  const route = routeFor(sp, c.id);
  const lis = answer(page).locator('.route .steps > li');
  await expect(lis).toHaveCount(route.steps.length);
  for (const [i, s] of route.steps.entries()) {
    const text = await lis.nth(i).innerText();
    expect(text).toContain(String(i + 1));
    for (const p of s.parents) expect(text).toContain(p ?? '待确认');
    expect(text).toContain(s.child);
  }
  return route;
}

test('点品种再点花色，看到配方和路线；网址跟着变', async ({ page }) => {
  const errors = watchErrors(page);
  const [sp, c] = byName.get('黑绒月季');
  await page.goto('flowers.html');
  const spBtn = page.locator(`.pickers button[data-species="${sp.id}"]:not([data-color])`);
  await expectHitArea(spBtn);
  await spBtn.click();
  await expect(spBtn).toHaveAttribute('aria-pressed', 'true');
  expect(params(page)).toEqual({ species: sp.id });
  // 选了品种：这个品种的全部配方
  await expect(answer(page).locator('.steps > li')).toHaveCount(sp.recipes.length);
  const colorBtns = page.locator('.pickers button[data-color]');
  await expect(colorBtns).toHaveCount(sp.colors.length);

  await page.locator(`.pickers button[data-color="${c.id}"]`).click();
  await expectShowing(page, c);
  expect(params(page)).toEqual({ species: sp.id, color: c.id });
  const own = recipesOf(sp, c.id);
  const recipeLis = answer(page).locator('.blk').first().locator('.steps > li');
  await expect(recipeLis).toHaveCount(own.length);
  for (const [i, r] of own.entries()) {
    const text = await recipeLis.nth(i).innerText();
    for (const p of r.parents) expect(text).toContain(p);
    expect(text).toContain(`${c.quality}品`);
  }
  await expectRoute(page, sp, c);
  // 答案在屏幕上
  await expectOnScreen(page, answer(page).locator('h2'));
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('紫品花色看到完整路线；花色名点开物品小卡', async ({ page }) => {
  const errors = watchErrors(page);
  // 数据里第一个有路线、至少两步的紫品花色
  const [sp, c] = [...byName.values()].find(([s, x]) => x.quality === '紫' && routeFor(s, x.id).status === 'ok' && routeFor(s, x.id).steps.length >= 2);
  await page.goto(url({ species: sp.id, color: c.id }));
  await expectShowing(page, c);
  const route = await expectRoute(page, sp, c);
  await expect(answer(page).locator('.route h3')).toContainText(`${route.steps.length} 步`);
  await answer(page).locator('h2 [data-item]').click();
  await expect(page.locator('dialog.itemcard h2')).toHaveText(c.name);
  expect(errors).toEqual([]);
});

test('多条配方：全部列出，另一种配法能展开', async ({ page }) => {
  const [sp, c] = [...byName.values()].find(([s, x]) => recipesOf(s, x.id).length > 1);
  await page.goto(url({ species: sp.id, color: c.id }));
  await expectShowing(page, c);
  const n = recipesOf(sp, c.id).length;
  await expect(answer(page).locator('.blk').first().locator('.steps > li')).toHaveCount(n);
  const alts = answer(page).locator('details.alt');
  await expect(alts).toHaveCount(n - 1);
  await alts.first().locator('summary').click();
  await expect(alts.first().locator('.steps > li').first()).toBeVisible();
  await expectNoHScroll(page);
});

test('待确认的花色显示“待确认”，普通花色显示不用杂交', async ({ page }) => {
  const [sp, c] = [...byName.values()].find(([s, x]) => routeFor(s, x.id).status === 'uncertain');
  await page.goto(url({ species: sp.id, color: c.id }));
  await expectShowing(page, c);
  await expectRoute(page, sp, c);
  await expect(answer(page).locator('.route h3 .tag.warn')).toHaveText('待确认');

  const [bs, bc] = [...byName.values()].find(([, x]) => x.quality === '普通');
  await page.goto(url({ species: bs.id, color: bc.id }));
  await expectShowing(page, bc);
  await expect(answer(page)).toContainText('普通花色，不用杂交');
  await expect(answer(page).locator('.route')).toHaveCount(0);
});

test('?flower= 能定位：花色全名、品种物品 id', async ({ page }) => {
  const errors = watchErrors(page);
  // 花色全名
  const [sp, c] = byName.get('星漫风铃草');
  await page.goto(url({ flower: c.name }));
  await expectShowing(page, c);
  // “紫罗兰”是紫罗兰品种里紫色那一朵的全名
  const [vs, vc] = byName.get('紫罗兰');
  await page.goto(url({ flower: '紫罗兰' }));
  await expectShowing(page, vc);
  // items.json 里类别为“花卉品种”的每一个物品（含“紫罗兰（品种）”）都定位到同名品种
  const kinds = items.filter((it) => it.category === '花卉品种');
  expect(kinds.map((it) => it.id)).toContain('紫罗兰（品种）');
  for (const it of kinds) {
    const target = flowers.find((s) => s.name === it.name);
    expect(target, `${it.id} 对不上品种`).toBeTruthy();
    await page.goto(url({ flower: it.id }));
    await expect(page.locator(`.pickers button[data-species="${target.id}"]:not([data-color])`)).toHaveAttribute('aria-pressed', 'true');
    await expect(answer(page).locator('h2')).toHaveText(target.name);
  }
  expect(errors).toEqual([]);
});

test('?species=&color= 定位，答案在屏幕上', async ({ page }) => {
  const [sp, c] = byName.get('香槟美人蕉');
  await page.goto(url({ species: sp.id, color: c.id }));
  await expectShowing(page, c);
  await expectOnScreen(page, answer(page).locator('h2'));
  await expect(page.locator(`.pickers button[data-color="${c.id}"]`)).toHaveAttribute('aria-pressed', 'true');
});

test('品质总表：格子数、花色数和数据一致；点花色定位到查询', async ({ page }) => {
  await page.goto('flowers.html');
  const table = page.locator('#quality table');
  await expect(table.locator('tbody tr')).toHaveCount(flowers.length);
  await expect(table.locator('tbody td')).toHaveCount(flowers.length * QUALITIES.length);
  await expect(table.locator('button.qc')).toHaveCount(totalColors);
  for (const [i, s] of flowers.entries()) {
    const row = table.locator('tbody tr').nth(i);
    await expect(row.locator('th')).toHaveText(s.name);
    for (const q of QUALITIES) {
      const ids = s.colors.filter((c) => c.quality === q).map((c) => c.id);
      await expect(row.locator(`td[data-quality="${q}"] button.qc`)).toHaveText(ids);
    }
  }
  const [sp, c] = [...byName.values()].find(([, x]) => x.quality === '金');
  const cell = table.locator(`button.qc[data-species="${sp.id}"][data-color="${c.id}"]`);
  await cell.scrollIntoViewIfNeeded();
  await expectHitArea(cell);
  await cell.click();
  await expectShowing(page, c);
  expect(params(page)).toEqual({ species: sp.id, color: c.id });
  await expectOnScreen(page, answer(page).locator('h2'));
  await expectNoHScroll(page);
});

test('花卉攻略：每节标题都在；布局格子数和数据一致；表格齐全', async ({ page }) => {
  await page.goto('flowers.html');
  const arts = page.locator('#guides article.guide');
  await expect(arts).toHaveCount(guides.length);
  for (const g of guides) {
    const art = page.locator(`article.guide[data-section="${g.id}"]`);
    await expect(art.locator('h3 .hl')).toHaveText(g.title);
    if (g.summary) await expect(art.locator('.sum')).toHaveText(g.summary);
    await expect(art.locator('.tag.warn')).toHaveCount(g.uncertain ? 1 : 0);
    const plots = art.locator('.plot');
    await expect(plots).toHaveCount(g.layouts?.length ?? 0);
    for (const [i, l] of (g.layouts ?? []).entries()) {
      const n = l.cells.reduce((s, r) => s + r.length, 0);
      await expect(plots.nth(i).locator('.cell')).toHaveCount(n);
      await expect(plots.nth(i).locator('.cell.empty')).toHaveCount(l.cells.flat().filter((k) => k == null).length);
    }
    const tables = art.locator('table');
    await expect(tables).toHaveCount(g.tables?.length ?? 0);
    for (const [i, t] of (g.tables ?? []).entries()) {
      await expect(tables.nth(i).locator('tbody tr')).toHaveCount(t.rows.length);
      await expect(tables.nth(i).locator('thead')).toHaveCount(t.headers.some((h) => h !== '') ? 1 : 0);
    }
    // 不再逐节写出处
    await expect(art).not.toContainText('出处：');
    await expect(art).not.toContainText('远行四刻');
  }
  await expectNoHScroll(page);
});

test('不加载来源数据文件 sources.json', async ({ page }) => {
  const requests = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await page.goto('flowers.html');
  await expect(page.locator('#guides article.guide').first()).toBeAttached();
  await page.waitForLoadState('networkidle');
  expect(requests.filter((p) => p.endsWith('/data/sources.json'))).toEqual([]);
});

test('?section= 滚到那一节；目录链接也能跳', async ({ page }) => {
  const g = guides.find((x) => x.layouts?.length);
  await page.goto(url({ section: g.id }));
  await expectOnScreen(page, page.locator(`article.guide[data-section="${g.id}"] h3`));
  const last = guides.at(-1);
  await page.locator(`#guides .toc a[data-goto="${last.id}"]`).click();
  await expectOnScreen(page, page.locator(`article.guide[data-section="${last.id}"] h3`));
  expect(params(page)).toEqual({ section: last.id });
});

test('无横向滚动、控制台无报错、图片全部加载成功', async ({ page }) => {
  const errors = watchErrors(page);
  const [sp, c] = byName.get('星什紫罗兰');
  await page.goto(url({ species: sp.id, color: c.id }));
  await page.waitForLoadState('networkidle');
  await expectNoHScroll(page);
  // 懒加载的图标改成立即加载，等每张都有结果（最多 10 秒），再看有没有加载失败的
  const broken = await page.evaluate(async () => {
    const imgs = [...document.querySelectorAll('main img')];
    const done = (im) => (im.complete ? null : new Promise((r) => { im.addEventListener('load', r); im.addEventListener('error', r); }));
    imgs.forEach((im) => { im.loading = 'eager'; });
    await Promise.race([Promise.all(imgs.map(done)), new Promise((r) => setTimeout(r, 10_000))]);
    return imgs.filter((im) => !im.complete || !im.naturalWidth).map((im) => decodeURIComponent(im.src));
  });
  expect(broken).toEqual([]);
  // 每个品种、每个花色的图标都在页面上
  const srcs = new Set(await page.locator('main img').evaluateAll((ims) => ims.map((im) => decodeURIComponent(new URL(im.src).pathname.split('/').slice(-2).join('/')))));
  for (const s of flowers) {
    expect(srcs.has(`flowers/${s.id}.webp`), s.id).toBe(true);
    for (const x of s.colors) expect(srcs.has(`items/${x.name}.webp`), x.name).toBe(true);
  }
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

// ---------- 定位和焦点、待确认的原因、花色名链接的可点区域 ----------

// 步数最多的花色：路线最长，最容易被挤出屏幕
const [LONG_SP, LONG_C] = [...byName.values()].filter(([sp, c]) => routeFor(sp, c.id).status === 'ok')
  .sort(([a, x], [b, y]) => routeFor(b, y.id).steps.length - routeFor(a, x.id).steps.length)[0];

/** 配方那块的标题、育种路线的标题和第一步都在屏幕上。 */
function expectRouteShown(page) {
  return expect(async () => {
    await expectFullyShown(page, answer(page).locator('.blk h3').first(), '“配方”标题');
    await expectFullyShown(page, answer(page).locator('.route h3'), '“育种路线”标题');
    await expectFullyShown(page, answer(page).locator('.route .steps > li').first(), '路线第一步');
  }).toPass({ timeout: 5000 });
}

test('打开花色的网址、点花色按钮后，配方和育种路线的开头都在屏幕上', async ({ page }) => {
  await page.goto(url({ species: LONG_SP.id, color: LONG_C.id }));
  await expectShowing(page, LONG_C);
  await expectRouteShown(page);
  await page.goto(url({ species: LONG_SP.id }));
  await page.locator(`.pickers button[data-color="${LONG_C.id}"]`).click();
  await expectShowing(page, LONG_C);
  await expectRouteShown(page);
});

test('选花色后焦点落到答案的标题；选品种后焦点留在品种按钮上', async ({ page }) => {
  await page.goto(url({ species: LONG_SP.id }));
  const colorBtn = page.locator(`.pickers button[data-color="${LONG_C.id}"]`);
  await colorBtn.focus();
  await page.keyboard.press('Enter');
  await expectShowing(page, LONG_C);
  await expect(answer(page).locator('h2')).toBeFocused();
  const other = flowers.find((x) => x !== LONG_SP);
  const spBtn = page.locator(`.pickers button[data-species="${other.id}"]:not([data-color])`);
  await spBtn.focus();
  await page.keyboard.press('Enter');
  await expect(spBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(spBtn).toBeFocused();
});

test('待确认的原因用次要文字直接显示，字段名换成中文', async ({ page }) => {
  // 品种待确认（矮牵牛）：原因写在品种标题下面
  for (const sp of flowers.filter((x) => x.uncertain)) {
    await page.goto(url({ species: sp.id }));
    const why = answer(page).locator('.head .ttl .why');
    await expect(why).toHaveText(uncertainText(sp.uncertain_note));
    expect(await why.innerText()).not.toMatch(/[a-z]{2,}：/);
  }
  // 配方待确认：原因写在“配方”那块的这条配方下面
  for (const sp of flowers) {
    for (const r of sp.recipes.filter((x) => x.uncertain)) {
      const c = sp.colors.find((x) => x.id === r.child);
      await page.goto(url({ species: sp.id, color: c.id }));
      const own = answer(page).locator('.blk').first();
      await expect(own.locator('.why', { hasText: uncertainText(r.uncertain_note) })).toBeVisible();
      expect(await own.innerText()).not.toMatch(/[a-z]{2,}：/);
    }
  }
  // 攻略节待确认：原因写在节标题下面
  await page.goto('flowers.html');
  for (const g of guides.filter((x) => x.uncertain)) {
    await expect(page.locator(`[data-section="${g.id}"] > p.lab`).first()).toHaveText(uncertainText(g.uncertain_note));
  }
});

test('矮牵牛的原因把“recipes：”“origin：”换成“配方：”“来源：”', async ({ page }) => {
  const sp = flowers.find((x) => x.uncertain && /recipes：/.test(x.uncertain_note) && /origin：/.test(x.uncertain_note));
  test.skip(!sp, '数据里没有同时带这两个字段名的品种');
  await page.goto(url({ species: sp.id }));
  const why = answer(page).locator('.head .ttl .why');
  await expect(why).toContainText('配方：');
  await expect(why).toContainText('来源：');
  await expect(why).not.toContainText('recipes');
});

test('答案标题里的花色名链接：可点区域不小于 44×44', async ({ page }) => {
  await page.goto(url({ species: LONG_SP.id, color: LONG_C.id }));
  await expectHitArea(answer(page).locator('h2 a.lnk'));
});

test('育种路线里有待确认的步骤时，“育种路线”标题带“待确认”', async ({ page }) => {
  const shown = [...byName.values()].filter(([sp, c]) => ['ok', 'uncertain'].includes(routeFor(sp, c.id).status));
  const warned = shown.filter(([sp, c]) => { const r = routeFor(sp, c.id); return r.status === 'uncertain' || r.steps.some((s) => s.recipe.uncertain); });
  const plain = shown.find((x) => !warned.includes(x));
  expect(warned.some(([sp, c]) => routeFor(sp, c.id).status === 'ok'), '数据里有亲本已知、但配方待确认的路线').toBe(true);
  for (const [[sp, c], n] of [...warned.map((x) => [x, 1]), [plain, 0]]) {
    await page.goto(url({ species: sp.id, color: c.id }));
    await expectShowing(page, c);
    await expect(answer(page).locator('.route h3 .tag.warn'), c.name).toHaveCount(n);
  }
});
