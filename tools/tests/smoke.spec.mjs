// 冒烟测试：每页能打开、控制台没有报错、没有横向滚动、导航够得着且互通；首页的板块入口；数据库页的统一页头。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PAGES, NAV_TEXT, watchErrors, expectNoHScroll, expectHitArea } from './helpers.mjs';

const guides = JSON.parse(readFileSync(new URL('../../data/guides.json', import.meta.url), 'utf8'));
// 导航各项的图标（js/site.js 的 NAV）
const NAV_ICONS = ['pot', 'flower', 'map', 'palette', 'grid', 'sprout', 'info'];

for (const name of PAGES) {
  test(`${name} 能打开、无报错、无横向滚动`, async ({ page, request }) => {
    const errors = watchErrors(page);
    await page.goto(name);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    const nav = page.locator('.site-nav a');
    await expect(nav).toHaveText(NAV_TEXT);
    expect(await nav.evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(PAGES.slice(1));
    expect(await nav.locator('svg use').evaluateAll((us) => us.map((u) => u.getAttribute('href')))).toEqual(NAV_ICONS.map((n) => `#i-${n}`));
    await expect(page.getByRole('navigation', { name: '主导航' }).getByRole('link')).toHaveCount(NAV_TEXT.length);
    await page.waitForLoadState('networkidle');
    await expectNoHScroll(page);

    // 导航在视口内够得着，每项可点区域不小于 44×44
    const vp = page.viewportSize();
    for (const a of await nav.all()) {
      await expectHitArea(a);
      const box = await a.boundingBox();
      expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
    }
    await expectHitArea(page.getByRole('combobox', { name: '全站搜索' }).locator('xpath=..'));

    // 当前页在导航里有标记
    const current = page.locator('header [aria-current="page"]');
    await expect(current).toHaveCount(1);
    expect(await current.getAttribute('href')).toBe(name);

    // 站名和导航的链接都指向能打开的页面，并且在子路径下
    const hrefs = await page.locator('.brand, .site-nav a').evaluateAll((as) => as.map((a) => a.href));
    expect(hrefs).toHaveLength(NAV_TEXT.length + 1);
    for (const href of hrefs) {
      expect(new URL(href).pathname).toMatch(/^\/petit_planet_cheatsheet\/[a-z]+\.html$/);
      expect((await request.get(href)).status(), href).toBe(200);
    }

    expect(errors).toEqual([]);
  });
}

test('八个页面通过导航互相跳转', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('index.html');
  for (const [i, text] of NAV_TEXT.entries()) {
    await page.locator('.site-nav a', { hasText: text }).click();
    await expect(page).toHaveURL(new RegExp(`/petit_planet_cheatsheet/${PAGES[i + 1]}$`));
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.site-nav a[aria-current="page"]')).toHaveText(text);
  }
  await page.locator('.brand').click();
  await expect(page).toHaveURL(/\/petit_planet_cheatsheet\/index\.html$/);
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

test('站点根地址跳到子路径首页', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/petit_planet_cheatsheet\/$/);
  await expect(page.locator('.site-nav a')).toHaveCount(NAV_TEXT.length);
});

// ---------- 导航的排列 ----------

test('导航 7 项排成一行、互不重叠；手机竖屏时是屏幕底部的 7 列', async ({ page }, info) => {
  for (const name of PAGES) {
    await page.goto(name);
    const nav = page.locator('.site-nav');
    await expect(nav.locator('a')).toHaveCount(NAV_TEXT.length);
    const vp = page.viewportSize();
    const boxes = await nav.locator('a').evaluateAll((as) => as.map((a) => {
      const b = a.getBoundingClientRect();
      const t = a.querySelector('span:last-child');
      // 文字没有被挤得换行或截断
      return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, clipped: t.scrollWidth > t.clientWidth + 1, lines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)) };
    }));
    for (const [i, b] of boxes.entries()) {
      expect(Math.round(b.y), `${name}：${NAV_TEXT[i]} 和第一项在同一行`).toBe(Math.round(boxes[0].y));
      if (i) expect(b.x, `${name}：${NAV_TEXT[i]} 不压到前一项`).toBeGreaterThanOrEqual(boxes[i - 1].r - 0.5);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.r, `${name}：${NAV_TEXT[i]} 不超出屏幕`).toBeLessThanOrEqual(vp.width + 0.5);
      expect(b.lines, `${name}：${NAV_TEXT[i]} 的文字只有一行`).toBe(1);
    }
    const pos = await nav.evaluate((el) => getComputedStyle(el).position);
    if (info.project.name === '手机竖屏') {
      // 固定在屏幕底部，7 列等宽，占满一行
      expect(pos).toBe('fixed');
      const nb = await nav.boundingBox();
      expect(Math.round(nb.y + nb.height)).toBe(vp.height);
      expect(Math.round(nb.width)).toBe(vp.width);
      for (const b of boxes) expect(Math.abs(b.w - boxes[0].w), '7 列等宽').toBeLessThan(1);
      // 滚到页面底部，最后的内容不被底部导航盖住
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      const [mainBottom, navTop] = await page.evaluate(() => [document.querySelector('main').lastElementChild.getBoundingClientRect().bottom, document.querySelector('.site-nav').getBoundingClientRect().top]);
      expect(mainBottom, `${name}：页面最后的内容在底部导航上面`).toBeLessThanOrEqual(navTop);
    } else {
      expect(pos).not.toBe('fixed');
      // 在顶栏里，和站名同一行
      const brand = await page.locator('.brand').boundingBox();
      expect(boxes[0].x).toBeGreaterThanOrEqual(brand.x + brand.width);
      expect(Math.abs(boxes[0].y + boxes[0].h / 2 - (brand.y + brand.height / 2))).toBeLessThan(2);
    }
  }
});

test('顶栏：横屏时站名、导航、搜索框排在一行；只有平板竖屏把搜索框放到第二行', async ({ page }, info) => {
  // 首页的顶栏没有搜索框，看别的页面
  for (const name of PAGES.slice(1)) {
    await page.goto(name);
    const [head, brand, search] = [await page.locator('.site-head').boundingBox(), await page.locator('.brand').boundingBox(), await page.locator('.site-head .site-search').boundingBox()];
    const mid = (b) => b.y + b.height / 2;
    if (info.project.name === '平板竖屏') {
      expect(search.y, `${name}：搜索框在第二行`).toBeGreaterThanOrEqual(brand.y + brand.height);
    } else {
      // 手机横屏的屏幕只有 390px 高：顶栏吸在顶上，占两行的话内容就剩不下多少地方
      expect(Math.abs(mid(search) - mid(brand)), `${name}：搜索框和站名在同一行（顶栏高 ${Math.round(head.height)}px）`).toBeLessThan(4);
      expect(head.height, `${name}：顶栏只有一行高`).toBeLessThanOrEqual(80);
    }
    expect(search.width, `${name}：搜索框够宽`).toBeGreaterThanOrEqual(200);
  }
});

// ---------- 四种视口之外的宽度：顶栏不多占行，导航不折行、不溢出 ----------

/** 当前视口下顶栏和导航的排法。 */
const headLayout = (page) => page.evaluate(() => {
  const head = document.querySelector('.site-head').getBoundingClientRect();
  const brand = document.querySelector('.brand').getBoundingClientRect();
  const nav = document.querySelector('.site-nav');
  const as = [...nav.querySelectorAll('a')].map((a) => {
    const b = a.getBoundingClientRect();
    const t = a.querySelector('span:last-child');
    return { x: b.left, r: b.right, y: Math.round(b.top), w: b.width, h: b.height, clipped: t.scrollWidth > t.clientWidth + 1 };
  });
  return {
    headH: head.height, fixed: getComputedStyle(nav).position === 'fixed', brandMid: brand.top + brand.height / 2,
    navMid: as[0].y + as[0].h / 2, rows: new Set(as.map((a) => a.y)).size, as,
    overlap: as.some((a, i) => i && a.x < as[i - 1].r - 0.5), sw: document.documentElement.scrollWidth, iw: innerWidth,
  };
});

/** 顶栏的高度上限（改成 7 项导航以前各宽度段的高度）：手机竖屏一行 64；600～839 两行（站名和导航一行，搜索框一行）124；更宽一行 72。 */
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

test('窄的横屏手机 640×360、窄平板 600×800：顶栏不多占一行，导航一行、每项 44×44', async ({ page }, info) => {
  test.skip(info.project.name !== '手机横屏', '用手机的模拟（isMobile）看，一种视口跑一次就够');
  for (const [w, h] of [[640, 360], [600, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const name of ['recipes.html', 'dye.html']) {
      await page.goto(name);
      const d = await headLayout(page);
      expectHead(d, w, `${w}×${h} ${name}`);
      expect(d.headH, `${w}×${h} ${name}：顶栏最多两行（站名和导航、搜索框）`).toBeLessThanOrEqual(124.5);
      for (const a of await page.locator('.site-nav a').all()) await expectHitArea(a);
    }
  }
});

test('从 320 到 1280 每 20px 一档（加常见手机宽度）：导航不折行、不溢出，顶栏不比 6 项导航时高', async ({ page }, info) => {
  test.skip(info.project.name !== '电脑横屏', '只换宽度，一种视口跑一次就够');
  const widths = [...new Set([...Array.from({ length: 49 }, (_, i) => 320 + i * 20), 360, 375, 390, 412, 640, 768, 844, 1024])].sort((a, b) => a - b);
  await page.goto('recipes.html');
  for (const w of widths) {
    await page.setViewportSize({ width: w, height: 800 });
    expectHead(await headLayout(page), w, `宽 ${w}`);
  }
});

// ---------- 首页的板块入口 ----------

test('首页入口在很窄的手机上（宽 320、360）：一行 6 个，图标框不比格子宽、不重叠，每个可点区域至少 44px 宽', async ({ page }, info) => {
  test.skip(info.project.name !== '手机竖屏', '用手机的模拟看，一种视口跑一次就够');
  for (const w of [320, 360, 375, 390]) {
    await page.setViewportSize({ width: w, height: 740 });
    await page.goto('index.html');
    const as = await page.locator('nav.home-go a').evaluateAll((els) => els.map((a) => {
      const r = a.getBoundingClientRect();
      const d = a.querySelector('.dish').getBoundingClientRect();
      return { l: r.left, r: r.right, y: Math.round(r.top), w: r.width, dl: d.left, dr: d.right };
    }));
    expect(new Set(as.map((a) => a.y)).size, `宽 ${w}：排一行`).toBe(1);
    for (const [i, a] of as.entries()) {
      expect(a.w, `宽 ${w}：第 ${i + 1} 个入口的宽`).toBeGreaterThanOrEqual(44);
      expect(a.dl, `宽 ${w}：第 ${i + 1} 个图标框不伸出格子`).toBeGreaterThanOrEqual(a.l - 0.5);
      expect(a.dr).toBeLessThanOrEqual(a.r + 0.5);
      if (i) expect(a.dl, `宽 ${w}：图标框不重叠`).toBeGreaterThanOrEqual(as[i - 1].dr - 0.5);
    }
    await expectNoHScroll(page);
  }
});

test('首页有 6 个板块入口：菜谱、花卉、星海、染发、杂交、果王，都能点进去', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('index.html');
  const go = page.locator('nav.home-go a');
  // 和导航去掉“关于”后一样：同样的顺序、文字、页面、图标
  const want = NAV_TEXT.slice(0, -1);
  expect(want).toEqual(['菜谱', '花卉', '星海', '染发', '杂交', '果王']);
  await expect(go).toHaveText(want);
  expect(await go.evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(PAGES.slice(1, -1));
  expect(await go.locator('svg use').evaluateAll((us) => us.map((u) => u.getAttribute('href')))).toEqual(NAV_ICONS.slice(0, -1).map((n) => `#i-${n}`));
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
  // 6 个排成一行（手机竖屏也是，不折成两行），从左到右就是上面的顺序，一样宽
  for (const [i, b] of boxes.entries()) {
    expect(Math.round(b.y), `“${want[i]}”和第一个在同一行`).toBe(Math.round(boxes[0].y));
    expect(Math.abs(b.width - boxes[0].width), `“${want[i]}”和第一个一样宽`).toBeLessThan(1);
    if (i) expect(b.x, `“${want[i]}”在“${want[i - 1]}”右边`).toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width - 0.5);
  }
  // 文字没有被挤得换行或截断
  const labels = await go.locator('> span:last-child').evaluateAll((ss) => ss.map((t) => ({
    lines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)), clipped: t.scrollWidth > t.clientWidth + 1 })));
  expect(labels).toEqual(want.map(() => ({ lines: 1, clipped: false })));
  // 互不重叠
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      const apart = a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5 || a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5;
      expect(apart, '入口互不重叠').toBe(true);
    }
  }
  await expectNoHScroll(page);
  for (const [i, text] of want.entries()) {
    await page.goto('index.html');
    await go.nth(i).click();
    await expect(page).toHaveURL(new RegExp(`/petit_planet_cheatsheet/${PAGES[i + 1]}$`));
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('.site-nav a[aria-current="page"]')).toHaveText(text);
  }
  expect(errors).toEqual([]);
});

// ---------- 数据库页的统一页头 ----------

const DB_PAGES = [['recipes.html', '菜谱', '搜索菜谱'], ['flowers.html', '花卉图鉴', '搜索花色'], ['starsea.html', '星海', '特产搜索'], ['dye.html', '染发', '查一朵花']];

for (const [name, title, label] of DB_PAGES) {
  test(`${name} 的页头：标题和本页搜索框，宽屏并成一行，手机竖屏上下排`, async ({ page }) => {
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
  'crops.html': '#rules ul.check > li',
  'about.html': '#ab-license a',
};
// 截坏的值：“竹笋”编码后截掉最后 3 个字符
const BROKEN = '%E7%AB%B9%E7%AC';

for (const name of PAGES) {
  test(`${name} 带截坏的参数和 #item= 片段也能正常打开`, async ({ page }) => {
    const errors = watchErrors(page);
    // 每个页面读的参数都给一个截坏的值
    const qs = ['q', 'species', 'color', 'flower', 'section', 'region', 'island', 'item', 'hair'].map((k) => `${k}=${BROKEN}`).join('&');
    for (const u of [`${name}?${qs}`, `${name}#item=${BROKEN}`, `${name}#item=%`]) {
      await page.goto('about:blank'); // 只差片段时 goto 不重新加载页面
      await page.goto(u);
      await expect(page.locator(READY[name]).first()).toBeAttached();
      await expect(page.locator('.site-nav a')).toHaveCount(NAV_TEXT.length);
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
  for (const [name, file] of [['recipes.html', 'recipes'], ['flowers.html', 'flowers'], ['starsea.html', 'starsea'], ['dye.html', 'dye'], ['dye.html', 'flowers'], ...guidePages]) {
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
