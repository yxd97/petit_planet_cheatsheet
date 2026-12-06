// 花卉页截图（渲染验收用）。只在设了环境变量 SHOTS_DIR 时运行，图存到该目录：<视口>-花卉-<名字>.png。
// 例：SHOTS_DIR=../../work/logs/T13_screens npx playwright test flowers-screens
// 按 2 倍像素密度截图，看高分屏上图标糊不糊。整页长截图另存一张“全页”。
import { test } from '@playwright/test';
import path from 'node:path';

const DIR = process.env.SHOTS_DIR;
test.use({ deviceScaleFactor: 2 });
const q = (p) => `flowers.html?${new URLSearchParams(p)}`;

// [名字, 网址, 要截的元素（不给就截当前视口）]
const SHOTS = [
  ['首屏', 'flowers.html', null],
  ['选品种', q({ species: '风铃草' }), null],
  ['四步路线', q({ species: '紫罗兰', color: '星什' }), '#query'],
  ['多条配方', q({ species: '风铃草', color: '星漫' }), '#query'],
  ['待确认', q({ species: '矮牵牛', color: '浅紫' }), '#query'],
  ['普通花色', q({ species: '月季', color: '粉' }), '#query'],
  ['品质总表', 'flowers.html', '#quality'],
  ['布局-三种摆法', q({ section: '攻略图-杂交花圃的三种摆法' }), '[data-section="攻略图-杂交花圃的三种摆法"]'],
  ['布局-两排错开种', q({ section: '攻略图-种子多时，两排错开种' }), '[data-section="攻略图-种子多时，两排错开种"]'],
  ['布局-扩种分区', q({ section: '攻略图-花圃扩种与分区摆法' }), '[data-section="攻略图-花圃扩种与分区摆法"]'],
  ['表格-品质一图流', q({ section: '攻略图-14种花的花色品质一图流' }), '[data-section="攻略图-14种花的花色品质一图流"]'],
  ['表格-留株摘花', q({ section: '攻略图-杂交花先留株，再摘花' }), '[data-section="攻略图-杂交花先留株，再摘花"]'],
  ['攻略开头', q({ section: '杂交方式' }), null],
];

for (const [label, url, sel] of SHOTS) {
  test(`截图 花卉-${label}`, async ({ page }, info) => {
    test.skip(!DIR, '没有设 SHOTS_DIR');
    await page.goto(url);
    await page.locator('#answer').waitFor({ state: 'attached' });
    await page.waitForLoadState('networkidle');
    const file = path.resolve(DIR, `${info.project.name}-花卉-${label}.png`);
    if (sel) {
      const el = page.locator(sel);
      await el.scrollIntoViewIfNeeded();
      await page.waitForLoadState('networkidle');
      await el.screenshot({ path: file });
    } else {
      await page.screenshot({ path: file });
    }
  });
}

test('截图 花卉-全页', async ({ page }, info) => {
  test.skip(!DIR, '没有设 SHOTS_DIR');
  test.skip(info.project.name !== '手机竖屏' && info.project.name !== '电脑横屏', '长图只截两种');
  await page.goto(q({ species: '月季', color: '黑绒' }));
  await page.waitForLoadState('networkidle');
  // 懒加载的图标：滚一遍再截
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); }
    scrollTo(0, 0);
  });
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-花卉-全页.png`), fullPage: true });
});
