// 染发页截图（渲染验收用）。只在设了 SHOTS_DIR 时运行，图存到该目录：<视口>-染发-<名字>.png。
// 名字带“首屏”的只截第一屏，“混色表”只截那一节，其余截整页。前六张是六个典型状态：刚打开、单色、混色选组合、选了组合（手机和电脑）、查一朵花。
// 例：SHOTS_DIR=<截图目录> npx playwright test dye-screens
import { test } from '@playwright/test';
import path from 'node:path';

const DIR = process.env.SHOTS_DIR;
test.skip(!DIR, '没有设 SHOTS_DIR'); // 写在文件开头：跳过时不开页面（写在用例里，每个跳过的用例都要先开一个页面）
test.use({ deviceScaleFactor: 2 });

const expand = (item) => async (page) => {
  await page.locator(`button[data-tree="${item}"]`).first().click();
  await page.locator('.dy-route:not([hidden]) .tree').first().waitFor();
};
const waitCard = async (page) => { await page.locator('dialog.itemcard dt', { hasText: '染发' }).waitFor(); };
const ORANGE_MIX = 'dye.html?hair=%E6%A9%99%E8%89%B2&route=mix';

const SHOTS = [
  ['1-刚打开-首屏', 'dye.html', null],
  ['1-刚打开-360x800-首屏', 'dye.html', async (page) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.reload();
    await page.locator('#dy-hairs .chip').first().waitFor();
  }],
  ['2-橙色单色-展开炽橙向日葵', 'dye.html?hair=%E6%A9%99%E8%89%B2', expand('炽橙向日葵')],
  ['3-橙色混色-选组合', ORANGE_MIX, null],
  ['4-橙色混色-白色加粉色', `${ORANGE_MIX}&pair=%E7%99%BD%E8%89%B2+%E7%B2%89%E8%89%B2`, null],
  ['5-橙色混色-白色加粉色-首屏', `${ORANGE_MIX}&pair=%E7%99%BD%E8%89%B2+%E7%B2%89%E8%89%B2`, null],
  ['6-查淡粉雏菊', 'dye.html?flower=%E6%B7%A1%E7%B2%89%E9%9B%8F%E8%8F%8A', null],
  ['选了橙色以后-首屏', 'dye.html', async (page) => {
    await page.locator('#dy-hairs .chip[data-hair="橙色"]').click();
    await page.waitForTimeout(1000); // 等平滑滚动停下
  }],
  ['黑色单色', 'dye.html?hair=%E9%BB%91%E8%89%B2', null],
  ['黑色混色-红色加紫色', 'dye.html?hair=%E9%BB%91%E8%89%B2&route=mix&pair=%E7%BA%A2%E8%89%B2+%E7%B4%AB%E8%89%B2', null],
  ['查嫣紫小丽花-展开', 'dye.html?flower=%E5%AB%A3%E7%B4%AB%E5%B0%8F%E4%B8%BD%E8%8A%B1', async (page) => {
    await page.locator('#dy-flower .dy-tog').click();
    await page.locator('#dy-flower .tree').waitFor();
  }],
  ['查香槟美人蕉（待确认）', 'dye.html?flower=%E9%A6%99%E6%A7%9F%E7%BE%8E%E4%BA%BA%E8%95%89', null],
  ['搜索-香槟-首屏', 'dye.html', async (page) => { await page.getByRole('searchbox', { name: '查一朵花' }).fill('香槟'); }],
  ['混色表', 'dye.html?hair=%E6%A9%99%E8%89%B2', async (page) => { await page.locator('.dy-mix-tog').click(); }],
  ['小卡-淡粉雏菊-首屏', 'dye.html#item=%E6%B7%A1%E7%B2%89%E9%9B%8F%E8%8F%8A', waitCard],
  ['小卡-嫣紫小丽花-首屏', 'index.html#item=%E5%AB%A3%E7%B4%AB%E5%B0%8F%E4%B8%BD%E8%8A%B1', waitCard],
  ['导航-染发页-首屏', 'dye.html?hair=%E7%B2%89%E8%89%B2', null],
  ['首页-首屏', 'index.html', null],
];

for (const [label, url, act] of SHOTS) {
  test(`截图 染发 ${label}`, async ({ page }, info) => {
    test.skip(label.includes('360x800') && info.project.name !== '手机竖屏', '360 宽的手机只在手机竖屏的模拟里截');
    await page.goto(url);
    await page.locator('h1').first().waitFor();
    if (url.startsWith('dye.html')) await page.locator('#dy-hairs .chip').first().waitFor();
    if (act) await act(page);
    // 懒加载的花图标在整页截图时还没进过屏幕，先改成立即加载，等它们都有结果
    await page.evaluate(() => Promise.all([...document.querySelectorAll('img[loading="lazy"]')].map((im) => {
      im.loading = 'eager';
      return im.complete ? null : new Promise((r) => { im.onload = r; im.onerror = r; setTimeout(r, 5000); });
    })));
    await page.waitForLoadState('networkidle');
    const file = path.resolve(DIR, `${info.project.name}-染发-${label}.png`);
    if (label === '混色表') await page.locator('#dy-mix').screenshot({ path: file });
    else {
      const full = !label.endsWith('首屏');
      // 手机竖屏的底部导航是固定的，整页截图时会压在页面中间：整页截图时先藏起来（导航另有“首屏”的图）
      if (full) await page.addStyleTag({ content: '@media (max-width:599px){.site-nav{visibility:hidden}}' });
      if (full) await page.evaluate(() => scrollTo(0, 0)); // 吸顶的顶栏才画在最上面
      await page.screenshot({ path: file, fullPage: full });
    }
  });
}
