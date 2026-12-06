// 声明页 about.html：工作计划第 9.4 节的每个要点各有一条断言；页面上的数字和 data/sources.json、data/items.json 一致。
// 期望的数字在这里按同一规则从数据重算，不写死。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, expectNoHScroll } from './helpers.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const sources = read('sources');
const items = read('items');

// 图标按 wiki 文件页对来路的写法分四类（和 js/about.js 的规则相同）
const iconClass = (a) => (a.wiki_says_datamined ? 'datamined'
  : a.note?.includes('图标（Texture2D/Sprite）') ? 'texture'
    : a.note?.includes('pid.im') ? 'pid' : 'other');
const wikiAssets = sources.assets.filter((a) => a.from === 'wiki');
const refsAssets = sources.assets.filter((a) => a.from === 'refs');
const count = (cls) => wikiAssets.filter((a) => iconClass(a) === cls).length;

const main = (page) => page.locator('main');
const num = (page, key) => page.locator(`[data-n="${key}"]`).first();

test.beforeEach(async ({ page }) => {
  await page.goto('about.html');
  await expect(page.locator('#ab-icons-list dd')).toHaveCount(4); // 数字填好了
});

test('第一屏：是什么站、数据哪来、许可', async ({ page }) => {
  for (const id of ['#ab-what', '#ab-from', '#ab-license']) await expect(page.locator(id)).toBeInViewport();
});

test('要点 1 数据来源：wiki 链接；玩家攻略图的作者；菜谱截图未署名', async ({ page }) => {
  await expect(page.locator('#ab-from a')).toHaveAttribute('href', encodeURI(sources.wiki.site));
  await expect(page.locator('#ab-from')).toContainText('B 站《星布谷地》wiki');
  await expect(num(page, 'pages')).toHaveText(String(sources.wiki.pages.length));
  const list = page.locator('#ab-refs-list');
  for (const author of new Set(sources.refs.map((r) => r.author).filter(Boolean))) await expect(list).toContainText(author);
  const unnamed = sources.refs.filter((r) => !r.author);
  expect(unnamed.every((r) => r.file.startsWith('cooking/'))).toBe(true);
  await expect(list.locator('li', { hasText: '未署名' })).toContainText(`菜谱 · ${unnamed.length} 张`);
  for (const [author, dir] of [['远行四刻', 'flowers'], ['星布谷地攻略组', 'plants'], ['猫冲冲', 'exploration']]) {
    const n = sources.refs.filter((r) => r.author === author && r.file.startsWith(`${dir}/`)).length;
    await expect(list.locator('li', { hasText: author })).toContainText(`${n} 张`);
  }
});

test('要点 2 数据是怎么来的：本站没有解包；wiki 标的上游出处照原话列；不替它们下结论', async ({ page }) => {
  await expect(page.locator('#ab-from')).toContainText('本站自己没有对游戏做解包');
  const text = page.locator('section', { has: page.locator('#ab-text') });
  for (const s of ['pid.im', 'GitHub 图鉴站', 'Petit Planet DB', '游侠网《星布谷地星屿产出物大全》（测试版本记录）']) await expect(text).toContainText(s);
  await expect(text).toContainText('本站不替它们下结论');
  // wiki 页面自述含解包的条目
  const dm = sources.wiki.pages.filter((p) => p.wiki_says_datamined).map((p) => p.title);
  await expect(num(page, 'dmPages')).toHaveText(dm.join('”“'));
  await expect(page.locator('#ab-dm-pages')).toContainText('客户端解包');
});

test('要点 2 图标：按 wiki 文件页的原话分类，数字和 sources.json 一致', async ({ page }) => {
  await expect(num(page, 'assets')).toHaveText(String(sources.assets.length));
  await expect(num(page, 'assetsWiki')).toHaveText(String(wikiAssets.length));
  await expect(num(page, 'assetsRefs')).toHaveText(String(refsAssets.length));
  const author = sources.refs.find((r) => r.file === refsAssets[0].refs_file).author;
  await expect(num(page, 'refsAssetAuthor')).toHaveText(author);
  expect(['datamined', 'texture', 'pid', 'other'].reduce((s, c) => s + count(c), 0)).toBe(wikiAssets.length);
  for (const [cls, words] of [['datamined', '客户端解包图标（Texture2D/Sprite）'], ['texture', '只写“图标（Texture2D/Sprite）”，没写来路'],
    ['pid', 'pid.im'], ['other', '没有说明']]) {
    const dd = page.locator(`#ab-icons-list dd[data-class="${cls}"]`);
    await expect(dd.locator('b')).toHaveText(String(count(cls)));
    await expect(dd).toContainText(words);
  }
  // 写着 pid.im 的那类，原话只有两种
  expect(wikiAssets.filter((a) => iconClass(a) === 'pid').every((a) => /(菜谱|生物)立绘（pid\.im 攻略百科）/.test(a.note))).toBe(true);
  // 菜品图标全在 pid.im 那一类
  const dishes = wikiAssets.filter((a) => a.path.startsWith('dishes/'));
  expect(dishes.every((a) => iconClass(a) === 'pid')).toBe(true);
  await expect(page.locator('#ab-icons-list dd[data-class="pid"]')).toContainText(`菜品 ${dishes.length}`);
  // 解包那类的物品分类数字加起来等于总数
  const parts = await page.locator('#ab-icons-list dd[data-class="datamined"] .lab').innerText();
  expect(parts.split('、').reduce((s, p) => s + Number(p.split(' ').pop()), 0)).toBe(count('datamined'));
});

test('要点 2 标记：待确认、玩家攻略记载、钓鱼赶海捕虫的归类、没有图标的物品数', async ({ page }) => {
  const marks = page.locator('.ab-marks');
  await expect(marks.locator('dt').filter({ hasText: '待确认' })).toHaveCount(1);
  await expect(marks).toContainText('玩家攻略图上有、wiki 没列的');
  await expect(marks).toContainText('按 wiki 图鉴的分类归的，wiki 页面上没有明说');
  for (const w of ['钓鱼', '赶海', '捕虫']) {
    await expect(marks).toContainText(w);
    expect(items.some((it) => it.obtain.some((o) => o.type === w)), `数据里有“${w}”`).toBe(true);
  }
  await expect(num(page, 'noIcon')).toHaveText(String(items.filter((it) => it.has_icon !== true).length));
});

test('要点 3 许可：CC BY-SA 4.0 和协议链接；转载要求', async ({ page }) => {
  const lic = page.locator('#ab-license');
  await expect(lic).toContainText(sources.wiki.license);
  await expect(lic.locator('a')).toHaveAttribute('href', sources.wiki.license_url);
  await expect(lic).toContainText('转载请注明出处，并沿用同一协议');
  await expect(main(page)).toContainText('CC BY-NC-SA 3.0'); // wiki 另一处说法也照实写
});

test('要点 4、5：素材版权；非官方、可能有错、以游戏内为准、测试版本', async ({ page }) => {
  await expect(page.locator('#ab-art')).toContainText('版权归游戏官方所有');
  await expect(page.locator('#ab-what')).toContainText('非官方');
  await expect(page.locator('#ab-what')).toContainText('以游戏内为准');
  await expect(main(page)).toContainText('测试版本');
  await expect(main(page).locator('a[href="https://github.com/yxd97/petit_planet_cheatsheet"]')).toHaveCount(1);
});

test('不写越界的话，没有个人信息；无报错、无横向滚动', async ({ page }) => {
  const errors = watchErrors(page);
  await page.reload();
  await expect(page.locator('#ab-icons-list dd')).toHaveCount(4);
  const text = await main(page).innerText();
  for (const bad of ['不含解包', '实测', '全部图标', '多数图标']) expect(text).not.toContain(bad);
  expect(text).not.toMatch(/[\w.]+@[\w.]+/);
  await page.waitForLoadState('networkidle');
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

// README 的“数据来源和许可”一节也要有第 9.4 节的要点（和声明页同一套说法）；它唯一写死的数字是 refs 配图的张数
test('README 有第 9.4 节的要点', () => {
  test.skip(test.info().project.name !== '电脑横屏', '和视口无关，只跑一次');
  const md = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
  for (const s of ['非官方', '以游戏内为准', '测试版本', 'B 站《星布谷地》wiki', '本站自己没有对游戏做解包',
    '客户端解包图标（Texture2D/Sprite）', '只写“图标（Texture2D/Sprite）”', 'pid.im', '远行四刻', '星布谷地攻略组', '猫冲冲', '未署名',
    'CC BY-SA 4.0', sources.wiki.license_url, '转载请注明出处，并沿用同一协议', '版权归游戏官方所有',
    '待确认', '玩家攻略记载', '钓鱼、赶海、捕虫', '没有图标', 'license_note', 'wiki_says_datamined']) expect(md, s).toContain(s);
  expect(md).toContain(`另有 ${refsAssets.length} 张果王配图截自玩家攻略图`);
  for (const bad of ['不含解包', '实测']) expect(md).not.toContain(bad);
});
