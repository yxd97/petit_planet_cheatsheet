// 冒烟测试：每页能打开、控制台没有报错、没有横向滚动、导航够得着且互通；“攻略”菜单；页脚的“关于”；首页的板块入口；数据库页的统一页头。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PAGES, NAV_TEXT, GUIDE_TEXT, GUIDE_PAGES, watchErrors, expectNoHScroll, expectHitArea } from './helpers.mjs';

const guides = JSON.parse(readFileSync(new URL('../../data/guides.json', import.meta.url), 'utf8'));
// 主导航 5 项（4 个链接 + “攻略”按钮）的图标（js/site.js 的 NAV），菜单里 3 项的图标（GUIDES）
const NAV_ICONS = ['pot', 'flower', 'map', 'palette', 'book'];
const MENU_ICONS = ['grid', 'sprout', 'layout'];
// 主导航的 5 项：4 个链接和“攻略”按钮（菜单里的链接不算）
const NAV_ITEMS = '.site-nav > a, .site-nav .nav-btn';
/** 每项里第一个图标的 #i-名字。 */
const iconsOf = (loc) => loc.evaluateAll((els) => els.map((e) => e.querySelector('use').getAttribute('href').slice(3)));

for (const name of PAGES) {
  test(`${name} 能打开、无报错、无横向滚动`, { tag: '@四种屏幕' }, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(name);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    // 导航：4 个链接 + “攻略”按钮，图标顺序 pot、flower、map、palette、book
    const links = page.locator('.site-nav > a');
    await expect(links).toHaveText(NAV_TEXT);
    expect(await links.evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(PAGES.slice(1, 5));
    const btn = page.getByRole('button', { name: '攻略' });
    await expect(btn).toHaveCount(1);
    expect(await iconsOf(page.locator(NAV_ITEMS))).toEqual(NAV_ICONS);
    await expect(page.getByRole('navigation', { name: '主导航' }).getByRole('link')).toHaveCount(NAV_TEXT.length);
    // 菜单里 3 项，默认收起
    const menuLinks = page.locator('#nav-menu a');
    await expect(menuLinks).toHaveText(GUIDE_TEXT);
    expect(await menuLinks.evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(GUIDE_PAGES);
    expect(await iconsOf(menuLinks)).toEqual(MENU_ICONS);
    await expect(page.locator('#nav-menu')).toBeHidden();
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await page.waitForLoadState('networkidle');
    await expectNoHScroll(page);

    // 导航在视口内够得着，每项可点区域不小于 44×44
    const vp = page.viewportSize();
    for (const a of await page.locator(NAV_ITEMS).all()) {
      await expectHitArea(a);
      const box = await a.boundingBox();
      expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
    }
    await expectHitArea(page.getByRole('combobox', { name: '全站搜索' }).locator('xpath=..'));

    // 当前页的标记：只有一处 aria-current="page"，指向本页；攻略页上，“攻略”按钮另有 aria-current="true"
    const current = page.locator('header [aria-current="page"], footer [aria-current="page"]');
    await expect(current).toHaveCount(1);
    expect(await current.getAttribute('href')).toBe(name);
    if (GUIDE_PAGES.includes(name)) {
      await expect(btn).toHaveAttribute('aria-current', 'true');
      await expect(page.locator('#nav-menu a[aria-current="page"]')).toHaveCount(1);
    } else {
      await expect(btn).not.toHaveAttribute('aria-current', /.*/);
    }

    // 页脚：只有“关于”
    await expect(page.locator('.site-foot a')).toHaveText(['关于']);
    await expect(page.locator('.site-foot a')).toHaveAttribute('href', 'about.html');

    expect(errors).toEqual([]);
  });
}

test('每页的入口通过导航互相跳转：4 个数据库页、菜单里的 3 个攻略页、页脚的关于', async ({ page }) => {
  const errors = watchErrors(page);
  const arrive = async (name) => {
    await expect(page).toHaveURL(new RegExp(`/petit_planet_cheatsheet/${name}$`));
    await expect(page.locator('h1')).toBeVisible();
  };
  await page.goto('index.html');
  for (const [i, text] of NAV_TEXT.entries()) {
    await page.locator('.site-nav > a', { hasText: text }).click();
    await arrive(PAGES[i + 1]);
    await expect(page.locator('.site-nav > a[aria-current="page"]')).toHaveText(text);
  }
  for (const [i, text] of GUIDE_TEXT.entries()) {
    await page.getByRole('button', { name: '攻略' }).click();
    await page.locator('#nav-menu a', { hasText: text }).click();
    await arrive(GUIDE_PAGES[i]);
    await expect(page.locator('#nav-menu a[aria-current="page"]')).toHaveText(text);
  }
  await page.locator('.site-foot a').click();
  await arrive('about.html');
  await page.locator('.brand').click();
  await arrive('index.html');
  expect(errors).toEqual([]);
});

// 自证：watchErrors 不算 net::ERR_ABORTED（跳页时浏览器取消旧请求），但真的加载失败（如图标 404）仍算报错。
// 上面每页的“无报错”检查和小卡测试都靠 watchErrors 抓它。宿主用只引入 site.js 的 tools/host.html。
test('图片 404 会被记成报错', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('tools/host.html');
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
  await page.evaluate(() => document.querySelector('main').insertAdjacentHTML('beforeend',
    '<img alt="" src="assets/items/%E4%B8%8D%E5%AD%98%E5%9C%A8.webp">'));
  await expect.poll(() => errors.some((e) => e.includes('HTTP 404') && e.includes('assets/items/不存在.webp'))).toBe(true);
});

// ---------- 导航的排列 ----------

test('导航 5 项排成一行、互不重叠，手机竖屏时是屏幕底部的 5 列；顶栏只有平板竖屏把搜索框放到第二行', { tag: '@四种屏幕' }, async ({ page }, info) => {
  // 每页的顶栏和导航是同一段代码，只有首页的顶栏没有搜索框：看首页和另一页
  for (const name of ['index.html', 'recipes.html']) {
    await page.goto(name);
    const nav = page.locator('.site-nav');
    const items = page.locator(NAV_ITEMS);
    await expect(items).toHaveCount(NAV_TEXT.length + 1);
    const labels = ['菜谱', '花卉', '星海', '染发', '攻略'];
    const vp = page.viewportSize();
    const boxes = await items.evaluateAll((as) => as.map((a) => {
      const b = a.getBoundingClientRect();
      const t = a.querySelector('.t');
      // 文字没有被挤得换行或截断
      return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, clipped: t.scrollWidth > t.clientWidth + 1, lines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)) };
    }));
    for (const [i, b] of boxes.entries()) {
      expect(Math.round(b.y), `${name}：${labels[i]} 和第一项在同一行`).toBe(Math.round(boxes[0].y));
      if (i) expect(b.x, `${name}：${labels[i]} 不压到前一项`).toBeGreaterThanOrEqual(boxes[i - 1].r - 0.5);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.r, `${name}：${labels[i]} 不超出屏幕`).toBeLessThanOrEqual(vp.width + 0.5);
      expect(b.lines, `${name}：${labels[i]} 的文字只有一行`).toBe(1);
      expect(b.clipped, `${name}：${labels[i]} 的文字没有被裁`).toBe(false);
    }
    const pos = await nav.evaluate((el) => getComputedStyle(el).position);
    if (info.project.name === '手机竖屏') {
      // 固定在屏幕底部，5 列等宽，占满一行
      expect(pos).toBe('fixed');
      const nb = await nav.boundingBox();
      expect(Math.round(nb.y + nb.height)).toBe(vp.height);
      expect(Math.round(nb.width)).toBe(vp.width);
      for (const b of boxes) expect(Math.abs(b.w - boxes[0].w), '5 列等宽').toBeLessThan(1);
      // 滚到页面底部，页脚的“关于”（页面最后的东西）不被底部导航盖住
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      const [footBottom, navTop] = await page.evaluate(() => [document.querySelector('.site-foot a').getBoundingClientRect().bottom, document.querySelector('.site-nav').getBoundingClientRect().top]);
      expect(footBottom, `${name}：页脚的链接在底部导航上面`).toBeLessThanOrEqual(navTop);
    } else {
      expect(pos).not.toBe('fixed');
      // 在顶栏里，和站名同一行
      const brand = await page.locator('.brand').boundingBox();
      expect(boxes[0].x).toBeGreaterThanOrEqual(brand.x + brand.width);
      expect(Math.abs(boxes[0].y + boxes[0].h / 2 - (brand.y + brand.height / 2))).toBeLessThan(2);
    }
    if (name === 'index.html') continue;
    const mid = (b) => b.y + b.height / 2;
    const [head, brand, search] = [await page.locator('.site-head').boundingBox(), await page.locator('.brand').boundingBox(), await page.locator('.site-head .site-search').boundingBox()];
    if (info.project.name === '平板竖屏') {
      expect(search.y, '搜索框在第二行').toBeGreaterThanOrEqual(brand.y + brand.height);
    } else {
      // 手机横屏的屏幕只有 390px 高：顶栏吸在顶上，占两行的话内容就剩不下多少地方
      expect(Math.abs(mid(search) - mid(brand)), `搜索框和站名在同一行（顶栏高 ${Math.round(head.height)}px）`).toBeLessThan(4);
      expect(head.height, '顶栏只有一行高').toBeLessThanOrEqual(80);
    }
    expect(search.width, '搜索框够宽').toBeGreaterThanOrEqual(200);
  }
});

// ---------- “攻略”菜单 ----------

test('“攻略”菜单：鼠标悬停、点击、键盘（Esc 收起且焦点回到按钮）各能开合', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('recipes.html');
  const btn = page.getByRole('button', { name: '攻略' });
  const menu = page.locator('#nav-menu');
  const open = async (yes) => {
    await expect(menu).toBeVisible({ visible: yes });
    await expect(btn).toHaveAttribute('aria-expanded', String(yes));
  };
  await open(false);
  // 鼠标悬停：停一下就开，移开就收
  await btn.hover();
  await open(true);
  await page.mouse.move(640, 700);
  await open(false);
  // 点击：开，再点收；开着时三项都在菜单里
  await btn.click();
  await open(true);
  await expect(menu.getByRole('link')).toHaveText(GUIDE_TEXT);
  await btn.click();
  await open(false);
  // 键盘：Enter 打开，Tab 到第一项，Esc 收起并回到按钮
  await btn.focus();
  await page.keyboard.press('Enter');
  await open(true);
  await page.keyboard.press('Tab');
  await expect(menu.getByRole('link').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await open(false);
  await expect(btn).toBeFocused();
  expect(errors).toEqual([]);
});

test('手机竖屏上触屏点“攻略”：菜单从底部导航上方展开，不超出屏幕，点外面收起，点一项就到那一页', { tag: '@手机竖屏' }, async ({ page }) => {
  await page.goto('recipes.html');
  const btn = page.getByRole('button', { name: '攻略' });
  const menu = page.locator('#nav-menu');
  await btn.tap();
  await expect(menu).toBeVisible();
  const [m, n, vp] = [await menu.boundingBox(), await page.locator('.site-nav').boundingBox(), page.viewportSize()];
  expect(m.y + m.height, '菜单在导航上面').toBeLessThanOrEqual(n.y);
  expect(m.x).toBeGreaterThanOrEqual(0);
  expect(m.x + m.width).toBeLessThanOrEqual(vp.width);
  for (const a of await menu.getByRole('link').all()) await expectHitArea(a);
  await page.touchscreen.tap(vp.width / 2, 200);
  await expect(menu).toBeHidden();
  await btn.tap();
  await menu.getByRole('link', { name: GUIDE_TEXT[1] }).tap();
  await expect(page).toHaveURL(/\/crops\.html$/);
});

test('页脚的“关于”能点到；手机竖屏时不被底部导航盖住', { tag: '@四种屏幕' }, async ({ page }) => {
  await page.goto('index.html');
  const a = page.locator('.site-foot a');
  await a.scrollIntoViewIfNeeded();
  await expect(a).toBeInViewport({ ratio: 1 });
  await expectHitArea(a);
  // 滚到底后，它中心那一点上最上层的元素就是它（没被底部导航盖住）
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  expect(await a.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
  })).toBe(true);
  await a.click();
  await expect(page).toHaveURL(/\/about\.html$/);
});

// ---------- 四种视口之外的宽度：顶栏不多占行，导航不折行、不溢出 ----------

/** 当前视口下顶栏和导航的排法。 */
const headLayout = (page) => page.evaluate(() => {
  const head = document.querySelector('.site-head').getBoundingClientRect();
  const brand = document.querySelector('.brand').getBoundingClientRect();
  const nav = document.querySelector('.site-nav');
  const as = [...nav.querySelectorAll(':scope > a, .nav-btn')].map((a) => {
    const b = a.getBoundingClientRect();
    const t = a.querySelector('.t');
    return { x: b.left, r: b.right, y: Math.round(b.top), w: b.width, h: b.height, clipped: t.scrollWidth > t.clientWidth + 1 };
  });
  return {
    headH: head.height, fixed: getComputedStyle(nav).position === 'fixed', brandMid: brand.top + brand.height / 2,
    navMid: as[0].y + as[0].h / 2, rows: new Set(as.map((a) => a.y)).size, as,
    overlap: as.some((a, i) => i && a.x < as[i - 1].r - 0.5), sw: document.documentElement.scrollWidth, iw: innerWidth,
  };
});

/** 顶栏的高度上限：手机竖屏一行 64；600～839 两行（站名和导航一行，搜索框一行）124；更宽一行 72。 */
const headLimit = (w) => (w < 600 ? 64 : w < 840 ? 124 : 72);

function expectHead(d, w, what) {
  expect(d.rows, `${what}：导航只有一行`).toBe(1);
  expect(d.overlap, `${what}：导航项不重叠`).toBe(false);
  expect(d.as.some((a) => a.clipped), `${what}：导航文字没有被裁`).toBe(false);
  for (const a of d.as) {
    expect(a.x, `${what}：导航不伸出屏幕左边`).toBeGreaterThanOrEqual(-0.5);
    expect(a.r, `${what}：导航不伸出屏幕右边`).toBeLessThanOrEqual(w + 0.5);
    expect(Math.min(a.w, a.h), `${what}：导航每项至少 44×44（${a.w.toFixed(1)}×${a.h.toFixed(1)}）`).toBeGreaterThanOrEqual(44);
  }
  expect(d.headH, `${what}：顶栏高 ${d.headH}`).toBeLessThanOrEqual(headLimit(w) + 0.5);
  if (!d.fixed) expect(Math.abs(d.navMid - d.brandMid), `${what}：导航和站名在同一行`).toBeLessThan(2);
  expect(d.sw, `${what}：页面不横向滚动`).toBeLessThanOrEqual(d.iw);
}

test('从 320 到 1280 每 20px 一档（加常见手机宽度和断点两边）：导航不折行、不溢出，顶栏不超过上限；打开“攻略”菜单后菜单完整在屏幕内，页面不变宽', async ({ page }) => {
  const widths = [...new Set([...Array.from({ length: 49 }, (_, i) => 320 + i * 20), 360, 375, 390, 412, 599, 610, 625, 626, 640, 699, 768, 839, 844, 1023, 1024])].sort((a, b) => a - b);
  await page.goto('recipes.html');
  const btn = page.getByRole('button', { name: '攻略' });
  const menu = page.locator('#nav-menu');
  for (const w of widths) {
    await page.setViewportSize({ width: w, height: 800 });
    expectHead(await headLayout(page), w, `宽 ${w}`);
    await btn.click();
    await expect(menu).toBeVisible();
    const m = await menu.boundingBox();
    expect(m.x, `宽 ${w}：菜单不伸出屏幕左边`).toBeGreaterThanOrEqual(-0.5);
    expect(m.x + m.width, `宽 ${w}：菜单不伸出屏幕右边`).toBeLessThanOrEqual(w + 0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `宽 ${w}：打开菜单后页面不横向滚动`).toBeLessThanOrEqual(w);
    await btn.click();
    await expect(menu).toBeHidden();
  }
});

// ---------- 首页的板块入口 ----------

test('首页入口在很窄的手机上（宽 320～390）：4 个数据库页一行、3 个攻略页一行，图标框不比格子宽、不重叠，每个可点区域至少 44px 宽', { tag: '@手机竖屏' }, async ({ page }) => {
  for (const w of [320, 360, 375, 390]) {
    await page.setViewportSize({ width: w, height: 740 });
    await page.goto('index.html');
    const as = await page.locator('nav.home-go a').evaluateAll((els) => els.map((a) => {
      const r = a.getBoundingClientRect();
      const d = a.querySelector('.dish').getBoundingClientRect();
      const t = a.querySelector(':scope > span:last-child');
      return { l: r.left, r: r.right, y: Math.round(r.top), w: r.width, dl: d.left, dr: d.right, clipped: t.scrollWidth > t.clientWidth + 1 };
    }));
    expect(as, `宽 ${w}：7 个入口`).toHaveLength(7);
    expect(as.slice(0, 4).map((a) => a.y), `宽 ${w}：前 4 个一行`).toEqual(Array(4).fill(as[0].y));
    expect(as.slice(4).map((a) => a.y), `宽 ${w}：后 3 个一行`).toEqual(Array(3).fill(as[4].y));
    expect(as[4].y, `宽 ${w}：攻略页在数据库页下面`).toBeGreaterThan(as[0].y);
    for (const [i, a] of as.entries()) {
      expect(a.w, `宽 ${w}：第 ${i + 1} 个入口的宽`).toBeGreaterThanOrEqual(44);
      expect(a.clipped, `宽 ${w}：第 ${i + 1} 个入口的文字没有被裁`).toBe(false);
      expect(a.dl, `宽 ${w}：第 ${i + 1} 个图标框不伸出格子`).toBeGreaterThanOrEqual(a.l - 0.5);
      expect(a.dr).toBeLessThanOrEqual(a.r + 0.5);
      if (i && a.y === as[i - 1].y) expect(a.dl, `宽 ${w}：图标框不重叠`).toBeGreaterThanOrEqual(as[i - 1].dr - 0.5);
    }
    await expectNoHScroll(page);
  }
});

test('首页有 7 个板块入口：4 个数据库页排一行，3 个攻略页排下一行', { tag: '@四种屏幕' }, async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('index.html');
  const go = page.locator('nav.home-go a');
  // 顺序：数据库页和导航一样，后面是菜单里的 3 个攻略页
  const want = [...NAV_TEXT, ...GUIDE_TEXT];
  expect(want).toEqual(['菜谱', '花卉', '星海', '染发', '花卉杂交', '果王培育', '奇异作物布局器']);
  await expect(go).toHaveText(want);
  expect(await go.evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(PAGES.slice(1, 8));
  expect(await go.locator('svg use').evaluateAll((us) => us.map((u) => u.getAttribute('href')))).toEqual([...NAV_ICONS.slice(0, 4), ...MENU_ICONS].map((n) => `#i-${n}`));
  await expect(page.getByRole('navigation', { name: '板块' }).getByRole('link')).toHaveCount(want.length);
  const vp = page.viewportSize();
  const boxes = [];
  for (const a of await go.all()) {
    await expect(a).toBeVisible();
    await expectHitArea(a);
    const b = await a.boundingBox();
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(vp.width);
    boxes.push(b);
  }
  // 前 4 个一行、后 3 个一行；同一行里从左到右就是上面的顺序、一样宽
  for (const [i, b] of boxes.entries()) {
    const first = i < 4 ? 0 : 4;
    expect(Math.round(b.y), `“${want[i]}”和同一行的第一个在同一行`).toBe(Math.round(boxes[first].y));
    expect(Math.abs(b.width - boxes[first].width), `“${want[i]}”和同一行的第一个一样宽`).toBeLessThan(1);
    if (i !== first) expect(b.x, `“${want[i]}”在“${want[i - 1]}”右边`).toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width - 0.5);
  }
  expect(boxes[4].y, '攻略页在数据库页下面').toBeGreaterThanOrEqual(boxes[0].y + boxes[0].height);
  // 文字没有被截断；前 6 个只有一行（布局器的名字长，可以分两行）
  const labels = await go.locator('> span:last-child').evaluateAll((ss) => ss.map((t) => ({
    lines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)), clipped: t.scrollWidth > t.clientWidth + 1 })));
  expect(labels.map((l) => l.clipped)).toEqual(want.map(() => false));
  expect(labels.slice(0, 6).map((l) => l.lines)).toEqual(Array(6).fill(1));
  // 互不重叠
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      const apart = a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5 || a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5;
      expect(apart, '入口互不重叠').toBe(true);
    }
  }
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

// ---------- 数据库页的统一页头 ----------

const DB_PAGES = [['recipes.html', '菜谱', '搜索菜谱'], ['flowers.html', '花卉图鉴', '搜索花色'], ['starsea.html', '星海', '特产搜索'], ['dye.html', '染发', '查一朵花']];

for (const [name, title, label] of DB_PAGES) {
  test(`${name} 的页头：标题和本页搜索框，宽屏并成一行，手机竖屏上下排`, { tag: '@四种屏幕' }, async ({ page }) => {
    await page.goto(name);
    const top = page.locator('main .db-top');
    await expect(top).toHaveCount(1);
    await expect(top.locator('h1')).toHaveText(title);
    const input = top.locator('.db-find').getByRole('searchbox', { name: label });
    await expect(input).toBeVisible();
    await expectHitArea(input.locator('xpath=ancestor::label[1]'));
    const [h, f] = [await top.locator('h1').boundingBox(), await top.locator('.db-find').boundingBox()];
    const vp = page.viewportSize();
    expect(f.x + f.width, '搜索框不超出屏幕').toBeLessThanOrEqual(vp.width);
    expect(f.width, '搜索框够宽').toBeGreaterThanOrEqual(240);
    if (vp.width >= 600) {
      expect(f.x, '搜索框在标题右边').toBeGreaterThanOrEqual(h.x + h.width);
      expect(Math.abs(f.y + f.height / 2 - (h.y + h.height / 2)), '和标题对齐').toBeLessThan(2);
    } else {
      expect(f.y, '搜索框在标题下面').toBeGreaterThanOrEqual(h.y + h.height);
      expect(Math.round(f.x)).toBe(Math.round(h.x));
    }
    await expectNoHScroll(page);
  });
}

// ---------- 坏网址、数据读不到 ----------

// 每页打开后一定有的内容（数据渲染出来的东西）
const READY = {
  'index.html': '.home-search input',
  'recipes.html': 'details.rcp',
  'flowers.html': '#fl-body article.chart',
  'starsea.html': '.ss-tabs a',
  'dye.html': '#dy-hairs .chip',
  'breeding.html': '#rules ul.check > li',
  'crops.html': '.cg-ch:not([hidden]) ul.check > li',
  'layout.html': '.ly-pick [data-crop]',
  'about.html': '#ab-license a',
};
// 截坏的值：“竹笋”编码后截掉最后 3 个字符
const BROKEN = '%E7%AB%B9%E7%AC';

for (const name of PAGES) {
  test(`${name} 带截坏的参数和 #item= 片段也能正常打开`, async ({ page }) => {
    const errors = watchErrors(page);
    // 每个页面读的参数都给一个截坏的值
    const qs = ['q', 'species', 'color', 'flower', 'section', 'region', 'island', 'item', 'hair', 'crops', 'length', 'width'].map((k) => `${k}=${BROKEN}`).join('&');
    for (const u of [`${name}?${qs}`, `${name}#item=${BROKEN}`, `${name}#item=%`]) {
      await page.goto('about:blank'); // 只差片段时 goto 不重新加载页面
      await page.goto(u);
      await expect(page.locator(READY[name]).first()).toBeAttached();
      await expect(page.locator('.site-nav > a')).toHaveCount(NAV_TEXT.length);
      await expect(page.locator('dialog.itemcard[open]')).toHaveCount(0);
      // 截坏的 ?section= 也当作没有：花卉页不转到别的页面
      expect(new URL(page.url()).pathname.endsWith(`/${name}`), `${u} 留在本页`).toBe(true);
      // 截坏的参数当作没有：输入框里不出现乱码
      for (const input of await page.locator('input').all()) expect(await input.inputValue()).not.toContain('\uFFFD');
    }
    expect(errors).toEqual([]);
  });
}

test('数据文件读不到时，页面主体写一句提示', async ({ page }) => {
  const guidePages = guides.map((g) => [`${g.page}.html`, 'guides']);
  expect(guidePages.map(([name]) => name).sort()).toEqual(['breeding.html', 'crops.html']);
  // 布局器的作物名单在 crops.json
  for (const [name, file] of [['layout.html', 'crops'], ['recipes.html', 'recipes'], ['flowers.html', 'flowers'], ['starsea.html', 'starsea'], ['dye.html', 'dye'], ['dye.html', 'flowers'], ...guidePages]) {
    await page.route(`**/data/${file}.json`, (route) => route.fulfill({ status: 500, body: '' }));
    await page.goto(name);
    await expect(page.locator('main').getByRole('alert')).toHaveText('数据没有加载出来，请刷新重试');
    await expect(page.locator('main .load-fail')).toHaveCount(1);
    await page.unroute(`**/data/${file}.json`);
  }
  // 断网式的失败（请求直接失败）也一样
  await page.route('**/data/items.json', (route) => route.abort());
  await page.goto('recipes.html');
  await expect(page.locator('main').getByRole('alert')).toHaveText('数据没有加载出来，请刷新重试');
});
