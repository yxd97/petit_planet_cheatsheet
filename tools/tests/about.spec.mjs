// 声明页 about.html：声明页要写清楚的每个要点（数据来源、数据是怎么来的、许可、素材版权、性质）各有断言；
// 页面上的数字和 data/sources.json、data/items.json、data/recipes.json 一致，
// “wiki 页面上写的出处”一节和 data/wiki-statements.json 一致（README.md 的同一节也逐条核对）。
// 期望的数字在这里按同一规则从数据重算，不写死。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, expectNoHScroll, expectHitArea } from './helpers.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const sources = read('sources');
const items = read('items');
const recipes = read('recipes');
const stmts = read('wiki-statements');

// 一种写法前面的页数（和 js/about.js 的 howMany 规则相同）
const quoteNames = (names) => names.map((n) => `“${n}”`).join('');
const howMany = (n, total, ex) => (n === total && total > 1 ? `全部 ${n} 页`
  : n === 1 ? `${quoteNames(ex)}页` : n <= 3 ? `${n} 页（${quoteNames(ex)}）` : `${n} 页`);
// 体力值取自菜谱截图的菜
const staminaFromRefs = recipes.filter((r) => r.notes?.some((n) => n.startsWith('体力值取自玩家攻略图')));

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
  await expect(page.locator('#ab-quotes dt')).toHaveCount(stmts.categories.length);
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
  // 按“主题 | 作者 | 平台”分组，每组一行；平台照数据写，没写或写“未标明”的显示“平台未标明”
  const TOPIC = { cooking: '菜谱', flowers: '花卉', plants: '果王', exploration: '星海' };
  const groups = new Map();
  for (const r of sources.refs) {
    const key = `${TOPIC[r.file.split('/')[0]]}|${r.author ?? ''}|${r.platform ?? ''}`;
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const want = [...groups].map(([k, n]) => {
    const [topic, author, platform] = k.split('|');
    return `${author || '未署名'}${topic} · ${n} 张 · ${!platform || platform.includes('未标明') ? '平台未标明' : platform}`;
  });
  expect(await list.locator('li').evaluateAll((els) => els.map((e) => e.textContent))).toEqual(want);
  // 概括的句子里不写平台
  for (const id of ['#ab-from', 'section:has(#ab-refs) p']) {
    for (const t of await page.locator(id).allTextContents()) expect(t).not.toMatch(/小红书|平台/);
  }
  // 体力值取自未署名菜谱截图的菜：数字一致，而且这些菜引用的攻略图都是未署名的菜谱截图
  await expect(num(page, 'refsStamina')).toHaveText(String(staminaFromRefs.length));
  expect(staminaFromRefs.length).toBeGreaterThan(0);
  for (const r of staminaFromRefs) {
    const files = [r.source.refs ?? []].flat();
    expect(files.length, r.name).toBeGreaterThan(0);
    for (const f of files) expect(unnamed.some((u) => u.file === f), `${r.name} 的攻略图 ${f} 未署名`).toBe(true);
  }
  for (const [author, dir] of [['远行四刻', 'flowers'], ['星布谷地攻略组', 'plants'], ['猫冲冲', 'exploration']]) {
    const n = sources.refs.filter((r) => r.author === author && r.file.startsWith(`${dir}/`)).length;
    await expect(list.locator('li', { hasText: author })).toContainText(`${n} 张`);
  }
});

test('要点 2 数据是怎么来的：本站没有解包；不替 wiki 和它的上游下结论', async ({ page }) => {
  await expect(page.locator('#ab-from')).toContainText('本站自己没有对游戏做解包');
  const text = page.locator('section', { has: page.locator('#ab-text') });
  await expect(text).toContainText('这些资料怎么采集的，wiki 没有写明，本站不替它们下结论');
  // 没有依据的量词不出现
  for (const bad of ['多数', '大部分', '大多']) await expect(text).not.toContainText(bad);
});

test('要点 2 wiki 页面上写的出处：每类、每种写法的页数和原话都和统计文件一致', async ({ page }) => {
  // 统计文件本身：页面数和 sources.json 一致，各类页数加起来等于总数，每种写法不多于这类的页数
  expect(stmts.pages_total).toBe(sources.wiki.pages.length);
  expect(stmts.categories.reduce((s, c) => s + c.pages, 0)).toBe(stmts.pages_total);
  await expect(num(page, 'pages')).toHaveText(String(stmts.pages_total));
  await expect(num(page, 'statDate')).toHaveText(stmts.generated_at);
  for (const c of stmts.categories) {
    expect(c.pages_without_source).toBeLessThanOrEqual(c.pages);
    await expect(page.locator(`#ab-quotes dt[data-cat="${c.id}"]`)).toHaveText(`${c.name}${c.pages} 页`);
    const lis = page.locator(`#ab-quotes dd[data-cat="${c.id}"] li`);
    const want = [];
    for (const s of c.statements.filter((x) => x.is_source)) {
      expect(s.pages).toBeLessThanOrEqual(c.pages);
      want.push(`${howMany(s.pages, c.pages, s.examples)}${s.text}`);
    }
    if (c.pages_without_source) want.push(`${howMany(c.pages_without_source, c.pages, c.without_source_examples)}没写出处`);
    for (const s of c.statements.filter((x) => !x.is_source)) {
      const h = howMany(s.pages, c.pages, s.examples);
      want.push(`其中${/^\d/.test(h) ? ' ' : ''}${h}末尾写${s.text}`);
    }
    // innerText 里 <q> 的引号不算文字，所以直接拼接比较
    const got = (await lis.evaluateAll((els) => els.map((e) => e.textContent))).map((t) => t.replace(/\s+/g, ''));
    expect(got).toEqual(want.map((t) => t.replace(/\s+/g, '')));
  }
  // 量词和数字对得上：写“全部 N 页”的，N 就是这类的页数
  for (const c of stmts.categories) {
    for (const t of await page.locator(`#ab-quotes dd[data-cat="${c.id}"] .ab-n`).allTextContents()) {
      const m = t.match(/全部 (\d+) 页/);
      if (m) expect(Number(m[1])).toBe(c.pages);
    }
  }
  // 自述“解包”的那句写在哪几页，和 sources.json 里标了 wiki_says_datamined 的页面一致
  const dm = stmts.categories.flatMap((c) => c.statements).filter((s) => s.text.includes('解包'));
  expect(dm).toHaveLength(1);
  const dmPages = sources.wiki.pages.filter((p) => p.wiki_says_datamined).map((p) => p.title);
  expect(dm[0].pages).toBe(dmPages.length);
  expect([...dm[0].examples].sort()).toEqual([...dmPages].sort());
});

test('要点 2 原话里点名的站外来源一个不漏', async ({ page }) => {
  const up = page.locator('#ab-upstream');
  await expect(up).toContainText(`原话里点名的站外来源有 ${stmts.upstream.length} 个`);
  const all = stmts.categories.flatMap((c) => c.statements).map((s) => s.text).join('\n');
  for (const u of stmts.upstream) {
    expect(all, `原话里有“${u.name}”`).toContain(u.name);
    await expect(up).toContainText(`${u.name}（${u.pages === 1 ? `${quoteNames(u.examples)}页` : `${u.pages} 页`}）`);
  }
  for (const u of stmts.unnamed) await expect(up).toContainText(`写的是“${u.text}”，没写是哪几站`);
  // 统计文件里列了的这几个名字，必须都在上游清单里（防止漏列）
  for (const name of ['pid.im', 'GitHub 图鉴站', 'The Petit Planet Wiki', 'Petit Planet DB', '游侠网']) {
    expect(stmts.upstream.some((u) => u.name.includes(name)), name).toBe(true);
  }
  // 统计文件能从页面上打开
  const href = await page.locator('a[href="data/wiki-statements.json"]').getAttribute('href');
  const res = await page.request.get(new URL(href, page.url()).href);
  expect(res.ok()).toBe(true);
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

test('不写越界的话，没有个人信息；不写文件名和字段名；无报错、无横向滚动', async ({ page }) => {
  const errors = watchErrors(page);
  await page.reload();
  await expect(page.locator('#ab-icons-list dd')).toHaveCount(4);
  await expect(page.locator('#ab-quotes dt')).toHaveCount(stmts.categories.length);
  const text = await main(page).innerText();
  for (const bad of ['不含解包', '实测', '全部图标', '多数图标', '多数页面']) expect(text).not.toContain(bad);
  expect(text).not.toMatch(/[\w.]+@[\w.]+/);
  // 文件名、字段名写成中文说法，文件做成链接
  for (const bad of ['sources.json', 'license_note', 'assets', '.json']) expect(text).not.toContain(bad);
  await expect(main(page).locator('a[href="data/sources.json"]')).toHaveCount(2);
  await expect(main(page).locator('a[href="data/wiki-statements.json"]')).toHaveCount(1);
  await page.waitForLoadState('networkidle');
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('行内链接的可点区域不小于 44×44', async ({ page }) => {
  const links = main(page).locator('a');
  await expect(links.first()).toBeVisible(); // 等页面画出来再数
  for (const a of await links.all()) await expectHitArea(a);
});

// README 的“数据来源和许可”一节也要有声明页的要点（和声明页同一套说法）。
// 写死的数字：refs 配图张数、体力取自菜谱截图的菜数，以及“wiki 页面上写的出处”整节（逐条和统计文件对）。
test('README 有声明页的要点，出处一节和统计文件逐条一致', () => {
  test.skip(test.info().project.name !== '电脑横屏', '和视口无关，只跑一次');
  const md = readFileSync(new URL('../../README.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // 工作区里可能是 CRLF
  for (const s of ['非官方', '以游戏内为准', '测试版本', 'B 站《星布谷地》wiki', '本站自己没有对游戏做解包',
    '客户端解包图标（Texture2D/Sprite）', '只写“图标（Texture2D/Sprite）”', 'pid.im', '远行四刻', '星布谷地攻略组', '猫冲冲', '未署名',
    'CC BY-SA 4.0', sources.wiki.license_url, '转载请注明出处，并沿用同一协议', '版权归游戏官方所有',
    '待确认', '玩家攻略记载', '钓鱼、赶海、捕虫', '没有图标', 'license_note', 'wiki_says_datamined',
    '这些资料怎么采集的，wiki 没有写明，本站不替它们下结论', 'pip install jsonschema']) expect(md, s).toContain(s);
  expect(md).toContain(`另有 ${refsAssets.length} 张果王配图截自玩家攻略图`);
  expect(md).toContain(`其中 ${staminaFromRefs.length} 道菜的体力值 wiki 暂无`);
  for (const bad of ['不含解包', '实测', '多数页面']) expect(md).not.toContain(bad);
  // 出处一节：每类一行、每种写法一行，和声明页同一规则
  expect(md).toContain(`wiki](https://wiki.biligame.com/xbgd/%E9%A6%96%E9%A1%B5) 的 ${stmts.pages_total} 个页面`);
  expect(md).toContain(`${stmts.generated_at} 逐页统计`);
  for (const c of stmts.categories) {
    const lines = [`  - ${c.name}（${c.pages} 页）：`];
    for (const s of c.statements.filter((x) => x.is_source)) lines.push(`    - ${howMany(s.pages, c.pages, s.examples)}：“${s.text}”`);
    if (c.pages_without_source) lines.push(`    - ${howMany(c.pages_without_source, c.pages, c.without_source_examples)}没写出处。`);
    for (const s of c.statements.filter((x) => !x.is_source)) {
      const h = howMany(s.pages, c.pages, s.examples);
      lines.push(`    - 其中${/^\d/.test(h) ? ' ' : ''}${h}末尾写：“${s.text}”`);
    }
    expect(md, c.name).toContain(lines.join('\n'));
  }
  const up = stmts.upstream.map((u) => `${u.name}（${u.pages === 1 ? `${quoteNames(u.examples)}页` : `${u.pages} 页`}）`).join('、');
  expect(md).toContain(`原话里点名的站外来源有 ${stmts.upstream.length} 个：${up}。`);
  for (const u of stmts.unnamed) expect(md).toContain(`${quoteNames(u.examples)}页写的是“${u.text}”，没写是哪几站。`);
});
