// 花卉图鉴页和花卉杂交攻略页的截图（渲染验收用）。只在设了环境变量 SHOTS_DIR 时运行，图存到该目录：<视口>-花卉-<名字>.png。
// 例：SHOTS_DIR=<截图目录> npx playwright test flowers-screens
// 按 2 倍像素密度截图，看高分屏上图标糊不糊。整页长截图另存一张“全页”。
import { test } from '@playwright/test';
import path from 'node:path';
import { brokenImages } from './helpers.mjs';

const DIR = process.env.SHOTS_DIR;
test.use({ deviceScaleFactor: 2 });
const q = (p) => `flowers.html?${new URLSearchParams(p)}`;

// [名字, 网址, 要截的元素（不给就截当前视口）, 截图前要做的事]
// 花卉攻略（规则、种植布局）搬到了花卉杂交攻略页 breeding.html，原来截各节布局图的几条换成那一页的规则和布局。
// 花色挑名字稳定的：星什紫罗兰（四步）、星漫风铃草（两条配方）、浅紫矮牵牛（亲本待确认）、粉月季（普通）。
const SHOTS = [
  ['首屏', 'flowers.html', null],
  ['全部品种', 'flowers.html', '#query'],
  ['选品种', q({ species: '风铃草' }), null],
  ['待确认的品种', q({ species: '矮牵牛' }), '#query'],
  ['四步系谱', q({ species: '紫罗兰', color: '星什' }), '#query'],
  ['多条配方', q({ species: '风铃草', color: '星漫' }), '#query'],
  ['待确认', q({ species: '矮牵牛', color: '浅紫' }), '#query'],
  ['普通花色', q({ species: '月季', color: '粉' }), '#query'],
  ['本页搜索', 'flowers.html', '.db-top', (page) => page.locator('#fl-q').fill('黑绒')],
  ['本页搜索-没有找到', 'flowers.html', '.db-top', (page) => page.locator('#fl-q').fill('没有这种花呀')],
  ['用途', 'flowers.html', '#uses'],
  ['杂交攻略-首屏', 'breeding.html', null],
  ['杂交攻略-规则', 'breeding.html', '#rules'],
  ['杂交攻略-布局', 'breeding.html', '#layouts'],
];

for (const [label, url, sel, act] of SHOTS) {
  test(`截图 花卉-${label}`, async ({ page }, info) => {
    test.skip(!DIR, '没有设 SHOTS_DIR');
    await page.goto(url);
    // 花卉页等系谱图和“用途”表画出来，攻略页等规则画出来
    await page.locator(url.startsWith('flowers') ? '#fl-body > *' : '#rules ul.check > li').first().waitFor({ state: 'attached' });
    if (url.startsWith('flowers')) await page.locator('#uses table').waitFor({ state: 'attached' });
    if (act) await act(page);
    await page.waitForLoadState('networkidle');
    // 懒加载的图标：改成立即加载，等都有结果了再截（不然屏幕外的圆圈是空的）
    await brokenImages(page);
    const file = path.resolve(DIR, `${info.project.name}-花卉-${label}.png`);
    if (sel) {
      const el = page.locator(sel);
      await el.scrollIntoViewIfNeeded();
      await el.screenshot({ path: file });
    } else {
      await page.screenshot({ path: file });
    }
  });
}

// 整页长图：全部品种的系谱图（最长的一页）、一个花色
for (const [label, url] of [['全页', 'flowers.html'], ['全页-花色', q({ species: '月季', color: '黑绒' })]]) {
  test(`截图 花卉-${label}`, async ({ page }, info) => {
    test.skip(!DIR, '没有设 SHOTS_DIR');
    test.skip(info.project.name !== '手机竖屏' && info.project.name !== '电脑横屏', '长图只截两种');
    await page.goto(url);
    await page.locator('#uses table').waitFor({ state: 'attached' });
    await page.waitForLoadState('networkidle');
    // 懒加载的图标：改成立即加载，等都有结果了再截
    await brokenImages(page);
    await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-花卉-${label}.png`), fullPage: true });
  });
}
