// 截图（渲染验收用）。只在设了环境变量 SHOTS_DIR 时运行，图存到该目录：<视口>-<名字>.png。
// 例：SHOTS_DIR=<截图目录> npx playwright test screens
// 小卡截图用正式数据：作物、大类、生物、花色、花卉品种，以及途径很多（石块）、菜很多（小麦）的长小卡。
// 长小卡另截一张“滚到底”的，看小卡内部滚动后最后一行有没有被遮住。
// 按 2 倍像素密度截图，看高分屏上图标糊不糊。
import { test } from '@playwright/test';
import path from 'node:path';
import { PAGES } from './helpers.mjs';

const DIR = process.env.SHOTS_DIR;
test.use({ deviceScaleFactor: 2 });
const card = (id, page = 'index.html') => `${page}#item=${encodeURIComponent(id)}`;
const SHOTS = [
  ...PAGES.map((p) => [p.replace('.html', ''), p]),
  ['小卡-番茄', card('番茄')],
  ['小卡-瑰黄果王黄瓜', card('瑰黄果王黄瓜', 'recipes.html')],
  ['小卡-蔬菜', card('蔬菜', 'recipes.html')],
  ['小卡-海鲜', card('海鲜', 'recipes.html')],
  ['小卡-月亮鱼', card('月亮鱼', 'starsea.html')],
  ['小卡-黑绒月季', card('黑绒月季', 'flowers.html')],
  ['小卡-淡粉雏菊（染发）', card('淡粉雏菊', 'dye.html')],
  ['小卡-紫罗兰（品种）', card('紫罗兰（品种）', 'flowers.html')],
  ['小卡-石块', card('石块')],
  ['小卡-小麦', card('小麦')],
  ['小卡-苹果树', card('苹果树')], // 没有图标
  ['小卡-甜瓜（价格）', card('甜瓜')],
  ['小卡-暗雷龙（星级价）', card('暗雷龙')],
  ['小卡-蛋（买价）', card('蛋')],
  ['小卡-正直爱洁蟹（烹饪提示）', card('正直爱洁蟹')],
  ['部件样例', 'tools/parts.html'],
];
const SCROLLED = ['蔬菜', '石块', '小麦'];

for (const [label, url] of SHOTS) {
  test(`截图 ${label}`, async ({ page }, info) => {
    test.skip(!DIR, '没有设 SHOTS_DIR');
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    const isCard = url.includes('#item=');
    if (isCard) await page.locator('dialog.itemcard h2').waitFor();
    await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-${label}.png`), fullPage: !isCard });
    if (isCard && SCROLLED.some((id) => label === `小卡-${id}`)) {
      await page.locator('dialog.itemcard .note-body').evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-${label}-滚到底.png`) });
    }
  });
}

// 首页搜“紫罗兰”：看同名的结果（花色、花卉品种）分不分得清
test('截图 首页搜索结果', async ({ page }, info) => {
  test.skip(!DIR, '没有设 SHOTS_DIR');
  await page.goto('index.html');
  await page.getByRole('combobox', { name: '全站搜索' }).fill('紫罗兰');
  await page.locator('.home-search .res').first().waitFor();
  await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-首页搜索结果.png`) });
});

test('截图 声明页第一屏', async ({ page }, info) => {
  test.skip(!DIR, '没有设 SHOTS_DIR');
  await page.goto('about.html');
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-声明页第一屏.png`) });
});
