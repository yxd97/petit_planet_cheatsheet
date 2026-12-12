// 染发页截图（渲染验收用）。只在设了 SHOTS_DIR 时运行，图存到该目录：<视口>-染发-<名字>.png。
// 名字带“首屏”的只截第一屏，“混染表”只截那一节，其余截整页。
// 例：SHOTS_DIR=<截图目录> npx playwright test dye-screens
import { test } from '@playwright/test';
import path from 'node:path';

const DIR = process.env.SHOTS_DIR;
test.use({ deviceScaleFactor: 2 });

const expand = (name) => async (page) => {
  await page.locator('button.dy-tog', { hasText: name }).first().click();
  await page.locator('.dy-route:not([hidden]) .tree').first().waitFor();
};

const SHOTS = [
  ['首屏', 'dye.html', null],
  ['粉色（待确认、按花色推测）', 'dye.html?hair=粉色', null],
  ['黄色', 'dye.html?hair=黄色', null],
  ['橙色', 'dye.html?hair=橙色', null],
  ['黑色', 'dye.html?hair=黑色', null],
  ['紫色（游戏里确认）', 'dye.html?hair=紫色', null],
  ['青色-展开堇紫雏菊', 'dye.html?hair=青色', expand('堇紫雏菊')],
  ['正查-红向日葵', 'dye.html?flower=红向日葵', null],
  ['正查-粉紫罗兰', 'dye.html?flower=粉紫罗兰', null],
  ['正查-淡粉雏菊-展开', 'dye.html?flower=淡粉雏菊', expand('杂交路线')],
  ['正查-香槟美人蕉（金品）', 'dye.html?flower=香槟美人蕉', null],
  ['正查-奶桃帝王花（按花色推测）', 'dye.html?flower=奶桃帝王花', null],
  ['正查-紫霞百合（游戏里确认）', 'dye.html?flower=紫霞百合', null],
  ['正查-奶桃大花马齿苋（暂无资料）', 'dye.html?flower=奶桃大花马齿苋', null],
  ['搜索-香槟-首屏', 'dye.html', async (page) => { await page.getByRole('searchbox', { name: '搜索花名' }).fill('香槟'); }],
  ['混染表', 'dye.html?hair=橙色', null],
  ['小卡-淡粉雏菊-首屏', 'dye.html#item=%E6%B7%A1%E7%B2%89%E9%9B%8F%E8%8F%8A', async (page) => { await page.locator('dialog.itemcard dt', { hasText: '染发' }).waitFor(); }],
  ['小卡-奶桃帝王花（按花色推测）-首屏', 'dye.html#item=%E5%A5%B6%E6%A1%83%E5%B8%9D%E7%8E%8B%E8%8A%B1', async (page) => { await page.locator('dialog.itemcard dt', { hasText: '染发' }).waitFor(); }],
  ['小卡-粉紫罗兰-首屏', 'index.html#item=%E7%B2%89%E7%B4%AB%E7%BD%97%E5%85%B0', async (page) => { await page.locator('dialog.itemcard dt', { hasText: '染发' }).waitFor(); }],
  ['导航-菜谱页-首屏', 'recipes.html', null],
  ['导航-染发页-首屏', 'dye.html?hair=粉色', null],
  ['首页-首屏', 'index.html', null],
];

for (const [label, url, act] of SHOTS) {
  test(`截图 染发 ${label}`, async ({ page }, info) => {
    test.skip(!DIR, '没有设 SHOTS_DIR');
    await page.goto(url);
    await page.locator('h1').first().waitFor();
    if (url.startsWith('dye.html')) await page.locator('#dy-hairs .chip').first().waitFor();
    if (act) await act(page);
    await page.waitForLoadState('networkidle');
    const file = path.resolve(DIR, `${info.project.name}-染发-${label}.png`);
    if (label === '混染表') await page.locator('#dy-mix').screenshot({ path: file });
    else {
      const full = !label.endsWith('首屏');
      // 手机竖屏的底部导航是固定的，整页截图时会压在页面中间：整页截图时先藏起来（导航另有“首屏”的图）
      if (full) await page.addStyleTag({ content: '@media (max-width:599px){.site-nav{visibility:hidden}}' });
      if (full) await page.evaluate(() => scrollTo(0, 0)); // 吸顶的顶栏才画在最上面
      await page.screenshot({ path: file, fullPage: full });
    }
  });
}
