// 冒烟测试：每页能打开、控制台没有报错、没有横向滚动、导航够得着且互通。
import { test, expect } from '@playwright/test';
import { PAGES, watchErrors, expectNoHScroll, expectHitArea } from './helpers.mjs';

const NAV_TEXT = ['菜谱', '花卉', '果王', '星海', '关于'];

for (const name of PAGES) {
  test(`${name} 能打开、无报错、无横向滚动`, async ({ page, request }) => {
    const errors = watchErrors(page);
    await page.goto(name);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    const nav = page.locator('.site-nav a');
    await expect(nav).toHaveText(NAV_TEXT);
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
    expect(hrefs).toHaveLength(6);
    for (const href of hrefs) {
      expect(new URL(href).pathname).toMatch(/^\/petit_planet_cheatsheet\/[a-z]+\.html$/);
      expect((await request.get(href)).status(), href).toBe(200);
    }

    expect(errors).toEqual([]);
  });
}

test('六个页面通过导航互相跳转', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('index.html');
  for (const [i, text] of NAV_TEXT.entries()) {
    await page.locator('.site-nav a', { hasText: text }).click();
    await expect(page).toHaveURL(new RegExp(`/petit_planet_cheatsheet/${PAGES[i + 1]}$`));
    await expect(page.locator('h1')).toBeVisible();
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
  await expect(page.locator('.site-nav a')).toHaveCount(5);
});

// ---------- 坏网址、数据读不到（G3 S18、S20） ----------

// 每页打开后一定有的内容（数据渲染出来的东西）
const READY = {
  'index.html': '.home-search input',
  'recipes.html': 'details.rcp',
  'flowers.html': '.pickers button[data-species]',
  'crops.html': 'section.cs',
  'starsea.html': '.ss-tabs a',
  'about.html': '#ab-refs-list li',
};
// 截坏的值：“竹笋”编码后截掉最后 3 个字符
const BROKEN = '%E7%AB%B9%E7%AC';

for (const name of PAGES) {
  test(`${name} 带截坏的参数和 #item= 片段也能正常打开`, async ({ page }) => {
    const errors = watchErrors(page);
    // 每个页面读的参数都给一个截坏的值
    const qs = ['q', 'species', 'color', 'flower', 'section', 'region', 'island', 'item'].map((k) => `${k}=${BROKEN}`).join('&');
    for (const u of [`${name}?${qs}`, `${name}#item=${BROKEN}`, `${name}#item=%`]) {
      await page.goto('about:blank'); // 只差片段时 goto 不重新加载页面
      await page.goto(u);
      await expect(page.locator(READY[name]).first()).toBeAttached();
      await expect(page.locator('.site-nav a')).toHaveCount(5);
      await expect(page.locator('dialog.itemcard[open]')).toHaveCount(0);
      // 截坏的参数当作没有：输入框里不出现乱码
      for (const input of await page.locator('input').all()) expect(await input.inputValue()).not.toContain('\uFFFD');
    }
    expect(errors).toEqual([]);
  });
}

test('数据文件读不到时，页面主体写一句提示', async ({ page }) => {
  for (const [name, file] of [['recipes.html', 'recipes'], ['flowers.html', 'flowers'], ['starsea.html', 'starsea'], ['crops.html', 'crops']]) {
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
