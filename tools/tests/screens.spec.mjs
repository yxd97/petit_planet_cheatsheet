// 截图（渲染验收用）。只在设了环境变量 SHOTS_DIR 时运行（playwright.config.mjs 的 testIgnore），图存到该目录：<视口>-<名字>.png。
// 例：SHOTS_DIR=<截图目录> npx playwright test screens；只截一部分：加 -g 染发
// 默认截整页；带 #item= 的只截当前屏幕；截之前屏幕外的图标也加载好。按 2 倍像素密度截，看高分屏上图标糊不糊。
import { test } from '@playwright/test';
import path from 'node:path';
import { PAGES, brokenImages } from './helpers.mjs';

// 减少动态效果：不会截到转了一半的箭头、滚了一半的页面
test.use({ deviceScaleFactor: 2, reducedMotion: 'reduce' });

const url = (name, p) => `${name}.html?${new URLSearchParams(p)}`;
const card = (id, page = 'index.html') => `${page}#item=${encodeURIComponent(id)}`;
const FIRST = { full: false }; // 只截第一屏
const PHONE_PC = ['手机竖屏', '电脑横屏'];
const fill = (name, text) => (page) => page.getByRole('searchbox', { name }).fill(text);
const click = (sel) => (page) => page.locator(sel).first().click();
const toEnd = (page) => page.locator('dialog.itemcard .note-body').evaluate((el) => { el.scrollTop = el.scrollHeight; });
const openFilter = async (page) => { const t = page.locator('.flt-tog'); if ((await t.getAttribute('aria-expanded')) === 'false') await t.click(); };

// [名字, 网址, { full: 截整页, sel: 只截这个元素, act: 截图前做的事, only: 只在这几种视口截 }]
const SHOTS = [
  ...PAGES.map((p) => [p.replace('.html', ''), p]),
  ...PAGES.map((p) => [`${p.replace('.html', '')}-第一屏`, p, FIRST]),
  ['部件样例', 'tools/parts.html'],
  // 首页搜“紫罗兰”：看同名的结果（花色、花卉品种）分不分得清
  ['首页搜索结果', 'index.html', { ...FIRST, act: (page) => page.getByRole('combobox', { name: '全站搜索' }).fill('紫罗兰') }],

  ['小卡-番茄', card('番茄')],
  ['小卡-瑰黄果王黄瓜', card('瑰黄果王黄瓜', 'recipes.html')],
  ['小卡-蔬菜', card('蔬菜', 'recipes.html')],
  ['小卡-蔬菜-滚到底', card('蔬菜', 'recipes.html'), { act: toEnd }],
  ['小卡-海鲜', card('海鲜', 'recipes.html')],
  ['小卡-月亮鱼', card('月亮鱼', 'starsea.html')],
  ['小卡-黑绒月季', card('黑绒月季', 'flowers.html')],
  ['小卡-淡粉雏菊（染发）', card('淡粉雏菊', 'dye.html')],
  ['小卡-紫罗兰（品种）', card('紫罗兰（品种）', 'flowers.html')],
  ['小卡-石块', card('石块')],
  ['小卡-小麦', card('小麦')],
  ['小卡-小麦-滚到底', card('小麦'), { act: toEnd }],
  ['小卡-苹果树', card('苹果树')], // 没有图标
  ['小卡-甜瓜（价格）', card('甜瓜')],
  ['小卡-暗雷龙（星级价）', card('暗雷龙')],
  ['小卡-蛋（买价）', card('蛋')],
  ['小卡-正直爱洁蟹（烹饪提示）', card('正直爱洁蟹')],

  ['果王培育-奇异', url('crops', { section: '奇异' })],
  ['果王培育-果王', url('crops', { section: '果王' })],
  ['布局器-4种6x6', url('layout', { crops: '番茄,玉米,茄子,胡萝卜' })],
  ['布局器-宽地', url('layout', { crops: '番茄,玉米,茄子,胡萝卜,草莓,土豆', length: '60', width: '4' }), FIRST],
  ['布局器-不到4种', url('layout', { crops: '番茄,玉米' }), FIRST],
  ['布局器-长填错', url('layout', { crops: '番茄,玉米,茄子,胡萝卜', length: '0' }), FIRST],
  ['“攻略”菜单-展开', 'recipes.html', { ...FIRST, act: click('.nav-btn') }],

  ['菜谱-带品质', url('recipes', { q: '三色果米糕' }), FIRST],
  ['菜谱-没有固定槽位', url('recipes', { q: '奇迹盛宴丰年饭' }), FIRST],
  ['菜谱-待确认', url('recipes', { q: '梦幻蒜蓉海鲜咖' }), FIRST],
  ['菜谱-搜索结果', url('recipes', { q: '三' }), FIRST],
  ['筛选-海鱼紫可放', url('recipes', { mat: '海鱼', qual: '紫' }), { ...FIRST, act: openFilter, only: PHONE_PC }],
  ['筛选-海鱼紫必需', url('recipes', { mat: '海鱼', qual: '紫', mode: '必需' }), { ...FIRST, act: openFilter, only: PHONE_PC }],
  ['筛选-暂无资料', url('recipes', { mat: '蘑菇', qual: '紫' }), { ...FIRST, act: openFilter, only: PHONE_PC }],

  ['花卉-选品种', url('flowers', { species: '风铃草' }), FIRST],
  ['花卉-待确认的品种', url('flowers', { species: '矮牵牛' }), { sel: '#query' }],
  ['花卉-四步系谱', url('flowers', { species: '紫罗兰', color: '星什' }), { sel: '#query' }],
  ['花卉-多条配方', url('flowers', { species: '风铃草', color: '星漫' }), { sel: '#query' }],
  ['花卉-待确认', url('flowers', { species: '矮牵牛', color: '浅紫' }), { sel: '#query' }],
  ['花卉-普通花色', url('flowers', { species: '月季', color: '粉' }), { sel: '#query' }],
  ['花卉-本页搜索', 'flowers.html', { sel: '.db-top', act: fill('搜索花色', '黑绒') }],
  ['花卉-本页搜索-没有找到', 'flowers.html', { sel: '.db-top', act: fill('搜索花色', '没有这种花呀') }],

  ['星海-T31', url('starsea', { region: 'T31' }), FIRST],
  ['星海-H83', url('starsea', { region: 'H83' }), FIRST],
  ['星海-H84', url('starsea', { region: 'H84' }), FIRST],
  ['星海-H84-选中12', url('starsea', { region: 'H84', island: '12' }), FIRST], // 有 3 颗旅行漂流星
  ['星海-H83-点星门', url('starsea', { region: 'H83' }), { ...FIRST, act: click('.ss-map a.gate[data-to="H84"]') }],
  ['星海-T31-选中矿谷屿', url('starsea', { region: 'T31', island: '8' })],
  ['星海-搜索-苹果', url('starsea', { region: 'T31' }), { act: fill('特产搜索', '苹果') }],
  ['星海-搜索-没有', 'starsea.html', { act: fill('特产搜索', '番茄') }],
  ['星海-特产动物展开', url('starsea', { region: 'H84' }), { act: click('.ss-fold summary') }],

  ['染发-刚打开-360x800', 'dye.html', { ...FIRST, only: ['手机竖屏'], act: (page) => page.setViewportSize({ width: 360, height: 800 }) }],
  ['染发-橙色单色-展开炽橙向日葵', url('dye', { hair: '橙色' }), { act: click('button[data-tree="炽橙向日葵"]') }],
  ['染发-橙色混色-选组合', url('dye', { hair: '橙色', route: 'mix' })],
  ['染发-橙色混色-白色加粉色', url('dye', { hair: '橙色', route: 'mix', pair: '白色 粉色' })],
  ['染发-黑色单色', url('dye', { hair: '黑色' })],
  ['染发-选了橙色以后', 'dye.html', { ...FIRST, act: click('#dy-hairs .chip[data-hair="橙色"]') }],
  ['染发-查淡粉雏菊', url('dye', { flower: '淡粉雏菊' })],
  ['染发-查嫣紫小丽花-展开', url('dye', { flower: '嫣紫小丽花' }), { act: click('#dy-flower .dy-tog') }],
  ['染发-查香槟美人蕉（待确认）', url('dye', { flower: '香槟美人蕉' })],
  ['染发-搜索-香槟', 'dye.html', { ...FIRST, act: fill('查一朵花', '香槟') }],
  ['染发-混色表', url('dye', { hair: '橙色' }), { sel: '#dy-mix', act: click('.dy-mix-tog') }],
];

for (const [label, href, { full = !href.includes('#item='), sel, act, only } = {}] of SHOTS) {
  test(`截图 ${label}`, { tag: '@四种屏幕' }, async ({ page }, info) => {
    test.skip(!!only && !only.includes(info.project.name), '这张不在这种屏幕上截');
    await page.goto(href);
    await page.waitForLoadState('networkidle');
    if (act) await act(page);
    await brokenImages(page);
    await page.waitForLoadState('networkidle');
    const file = { path: path.resolve(process.env.SHOTS_DIR, `${info.project.name}-${label}.png`) };
    // 截整页、截一个元素时，手机竖屏固定在底部的导航会压在内容上：先藏起来
    if (full || sel) await page.addStyleTag({ content: '@media (max-width:599px){.site-nav{visibility:hidden}}' });
    if (sel) return page.locator(sel).screenshot(file);
    if (full) await page.evaluate(() => scrollTo(0, 0)); // 回到页顶，吸顶的顶栏才画在最上面
    return page.screenshot({ ...file, fullPage: full });
  });
}
