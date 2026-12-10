// 两个攻略页：花卉杂交 breeding.html、果王 crops.html，共用模板 js/guide.js，内容在 data/guides.json。
// （文件名沿用原来果王页的测试；breeding.spec.mjs 是育种路线和系谱树的单测，不是花卉杂交攻略页的测试。）
// 期望值都从 guides.json 读，不写死规则的条数和文字。四种视口都跑。设了 SHOTS_DIR 时另外截图（渲染验收用）。
// 攻略页讲通用机制，不和具体条目挂钩：没有配图、没有物品链接，文字里不出现具体的品种名；这条边界也在这里测。
// guides.json 是手写的整理稿：里面的说法另和数据核对（“高一档”对全部配方成立、退化的采摘次数和攻略稿的表一致）。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { watchErrors, expectNoHScroll, expectHitArea, brokenImages, params } from './helpers.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const guides = read('guides');
const flowers = read('flowers');
const flowerGuides = read('flower-guides');
const sources = read('sources');
const file = (g) => `${g.page}.html`;
const QUALITIES = ['普通', '蓝', '紫', '金'];
/** 一个对象里的全部文字（不含字段名）。 */
const stringsOf = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(stringsOf) : []);

/** 图例的条目：说明和样式都相同的代号并成一条（如 B、C、D 都是“别的作物”）。 */
function legendGroups(g) {
  const groups = [];
  for (const e of g.legend) {
    const hit = groups.find((x) => x.text === e.text && x.style === e.style);
    if (hit) hit.keys.push(e.key); else groups.push({ text: e.text, style: e.style, keys: [e.key] });
  }
  return groups;
}

test('guides.json 里有花卉杂交和果王两篇，各对应一个页面', () => {
  expect(guides.map((g) => [g.id, g.page])).toEqual([['杂交', 'breeding'], ['果王', 'crops']]);
});

test.describe('guides.json 的内容', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== '电脑横屏', '只看数据文件，和视口无关，只跑一次');
  });

  test('攻略不和具体条目挂钩：没有配图、物品清单；文字里不出现品种名、作者名', () => {
    for (const g of guides) {
      expect(g, `${g.title} 不带配图`).not.toHaveProperty('figure');
      expect(g, `${g.title} 不列物品`).not.toHaveProperty('items');
    }
    const texts = stringsOf(guides);
    expect(texts.length).toBeGreaterThan(40);
    // 品种名：flowers.json 的 14 个品种
    const species = flowers.map((s) => s.name);
    expect(species).toHaveLength(14);
    // 作者名：sources.json 里攻略图的署名
    const authors = [...new Set(sources.refs.map((r) => r.author).filter(Boolean))];
    expect(authors.length).toBeGreaterThan(0);
    for (const word of [...species, ...authors]) {
      expect(texts.filter((t) => t.includes(word)), `guides.json 里出现了“${word}”`).toEqual([]);
    }
  });

  test('花卉规则“子代比品质较高的亲本高一档”对 flowers.json 全部亲本已知的配方成立', () => {
    const rules = guides.find((g) => g.id === '杂交').rules;
    const rule = rules.filter((r) => (r.key + r.text).includes('高一档'));
    expect(rule, '有且只有一条讲“高一档”的规则').toHaveLength(1);
    // 规则里写的品质顺序就是数据里的四档
    expect(rule[0].key).toBe(QUALITIES.join(' → '));
    let checked = 0;
    for (const sp of flowers) {
      const qi = (id) => QUALITIES.indexOf(sp.colors.find((c) => c.id === id).quality);
      for (const r of sp.recipes) {
        if (r.parents.includes(null)) continue;
        checked += 1;
        expect(qi(r.child), `${sp.name}：${r.parents.join(' + ')} → ${r.child}`).toBe(Math.max(...r.parents.map(qi)) + 1);
      }
      // 配得出来的花色都不是普通；普通花色没有配方
      for (const r of sp.recipes) expect(qi(r.child), `${sp.name} 的 ${r.child}`).toBeGreaterThan(0);
    }
    expect(checked, '核对过的配方数').toBeGreaterThan(40);
  });

  test('花卉规则里的退化次数（蓝 7、紫 6、金 5）和攻略稿“退化机制”一节的表一致', () => {
    const table = flowerGuides.find((s) => s.id === '退化机制')?.tables?.[0];
    expect(table, 'flower-guides.json 里有“退化机制”的表').toBeTruthy();
    expect(table.rows.map((r) => r[0])).toEqual(QUALITIES.slice(1));
    const rules = guides.find((g) => g.id === '杂交').rules.filter((r) => (r.key + r.text).includes('退化'));
    expect(rules, '有且只有一条讲退化的规则').toHaveLength(1);
    const text = rules[0].key + rules[0].text;
    // 规则里每个“某品 N 次”都和表对得上，表里的每一行规则里都写了
    const said = [...text.matchAll(/(.)品\s*(\d+)\s*次/g)].map((m) => [m[1], m[2]]);
    expect(said).toEqual(table.rows.map(([q, n]) => [q, String(n)]));
    expect(said.map(([, n]) => n)).toEqual(['7', '6', '5']);
  });
});

for (const g of guides) {
  const styleOf = new Map(g.legend.map((e) => [e.key, e.style]));

  test.describe(`${g.title}（${file(g)}）`, () => {
    test('标题和规则：条数、文字和 guides.json 一致，关键词压马克笔', async ({ page }) => {
      await page.goto(file(g));
      await expect(page.locator('main')).toHaveAttribute('data-guide', g.id);
      await expect(page.locator('main h1')).toHaveCount(1);
      await expect(page.locator('main h1')).toHaveText(g.title);
      const rules = page.locator('#rules');
      await expect(rules.locator('h2')).toHaveText('规则');
      // 一节用它的标题当名字
      await expect(page.getByRole('region', { name: '规则' })).toHaveCount(1);
      const lis = rules.locator('ul.check > li');
      expect(g.rules.length).toBeGreaterThan(0);
      await expect(lis).toHaveCount(g.rules.length);
      await expect(lis).toHaveText(g.rules.map((r) => r.key + r.text));
      await expect(rules.locator('ul.check > li b.hl')).toHaveText(g.rules.map((r) => r.key));
      // 每条前面一个打勾图标
      await expect(rules.locator('ul.check > li svg use[href="#i-check"]')).toHaveCount(g.rules.length);
      // 两栏的容器
      await expect(page.locator('.cols.guide > section')).toHaveCount(2);
    });

    test('布局：个数、每个布局的格子数和格子里的代号与数据一致；空格不写字', async ({ page }) => {
      await page.goto(file(g));
      const layouts = page.locator('#layouts');
      await expect(layouts.locator('h2')).toHaveText('布局');
      await expect(page.getByRole('region', { name: '布局' })).toHaveCount(1);
      const figs = layouts.locator('.plots > figure.plot-fig');
      expect(g.layouts.length).toBeGreaterThan(0);
      await expect(figs).toHaveCount(g.layouts.length);
      for (const [i, l] of g.layouts.entries()) {
        const fig = figs.nth(i);
        const [rows, cols] = [l.cells.length, l.cells[0].length];
        const flat = l.cells.flat();
        expect(flat, `${l.title}：每行的格子数一样`).toHaveLength(rows * cols);
        // 标题、数量、说明
        await expect(fig.locator('figcaption h3')).toHaveText(l.title + (l.count ?? ''));
        await expect(fig.locator('figcaption h3 .lab')).toHaveText(l.count ? [l.count] : []);
        await expect(fig.locator(':scope > p.lab')).toHaveText(l.note ? [l.note] : []);
        // 格子
        const plot = fig.locator('.plot');
        await expect(plot.locator('> .cell')).toHaveCount(rows * cols);
        await expect(plot.locator('> .cell')).toHaveText(flat.map((k) => k ?? ''));
        await expect(plot.locator('> .cell.empty')).toHaveCount(flat.filter((k) => k == null).length);
        // 每格的样式类和图例里这个代号的样式一致；空格只有 empty
        const classes = await plot.locator('> .cell').evaluateAll((cs) => cs.map((c) => [...c.classList].filter((x) => x !== 'cell').join(' ')));
        expect(classes, l.title).toEqual(flat.map((k) => (k == null ? 'empty' : `s-${styleOf.get(k)}`)));
        // 真的排成 rows 行 cols 列，格子是正方形、不重叠
        const boxes = await plot.locator('> .cell').evaluateAll((cs) => cs.map((c) => {
          const b = c.getBoundingClientRect();
          return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) };
        }));
        expect([...new Set(boxes.map((b) => b.x))], `${l.title}：列数`).toHaveLength(cols);
        expect([...new Set(boxes.map((b) => b.y))], `${l.title}：行数`).toHaveLength(rows);
        for (const [n, b] of boxes.entries()) {
          expect(b.w, `${l.title} 第 ${n + 1} 格的宽`).toBe(b.h);
          // 按行排：同一行的格子上沿相同，下一格在右边
          if (n % cols) {
            expect(b.y).toBe(boxes[n - 1].y);
            expect(b.x).toBeGreaterThanOrEqual(boxes[n - 1].x + boxes[n - 1].w);
          }
        }
        // 网格是画出来的：给读屏软件念的名字里有标题、行列数，再一行一行念格子里的代号（空格念“空”）
        await expect(plot).toHaveAttribute('role', 'img');
        const spoken = l.cells.map((r, n) => `第 ${n + 1} 行 ${r.map((k) => k ?? '空').join('、')}`).join('；');
        await expect(plot).toHaveAttribute('aria-label', `${[l.title, l.count].filter(Boolean).join(' ')}：${rows} 行 ${cols} 列。${spoken}`);
        // 念出来的代号个数和格子数一样，顺序就是格子的顺序
        const label = await plot.getAttribute('aria-label');
        expect(label.slice(label.indexOf('。') + 1).split('；').flatMap((row) => row.replace(/^第 \d+ 行 /, '').split('、'))).toEqual(flat.map((k) => k ?? '空'));
        await expect(page.getByRole('img', { name: label, exact: true })).toHaveCount(1);
      }
    });

    test('图例：只写一次，说明相同的代号并成一条；有空格的攻略写出空格的含义', async ({ page }) => {
      await page.goto(file(g));
      const legend = page.locator('#layouts ul.legend');
      await expect(legend).toHaveCount(1);
      // 图例在布局图前面
      expect(await legend.evaluate((el) => !!(el.compareDocumentPosition(document.querySelector('#layouts .plots')) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
      const groups = legendGroups(g);
      const hasEmpty = g.layouts.some((l) => l.cells.flat().includes(null));
      // 数据自洽：布局里用到的代号图例里都有；有空格就要写空格的含义
      for (const k of new Set(g.layouts.flatMap((l) => l.cells.flat()).filter((x) => x != null))) expect(styleOf.has(k), `图例里没有 ${k}`).toBe(true);
      expect(!!g.empty, '布局里有空格时要写空格的含义').toBe(hasEmpty);
      const lis = legend.locator('> li');
      await expect(lis).toHaveCount(groups.length + (g.empty ? 1 : 0));
      for (const [i, grp] of groups.entries()) {
        const li = lis.nth(i);
        await expect(li.locator('.cell')).toHaveText(grp.keys);
        await expect(li.locator('.cell')).toHaveClass(grp.keys.map(() => `cell s-${grp.style}`));
        await expect(li.locator('> span:not(.cell)')).toHaveText(grp.text);
        await expect(li.locator('.cell').first()).toBeVisible();
      }
      if (g.empty) {
        const last = lis.last();
        await expect(last.locator('.cell.empty')).toHaveCount(1);
        await expect(last.locator('.cell.empty')).toHaveText('');
        await expect(last.locator('> span:not(.cell)')).toHaveText(g.empty);
      } else {
        await expect(legend.locator('.cell.empty')).toHaveCount(0);
        await expect(page.locator('#layouts .plot .cell.empty')).toHaveCount(0);
      }
      // 图例里的样子和布局图里同一个代号的样子一样（底色、边框）
      for (const e of g.legend) {
        const look = (loc) => loc.evaluate((el) => { const s = getComputedStyle(el); return [s.backgroundColor, s.borderTopStyle, s.borderTopColor, s.color].join('|'); });
        const inPlot = page.locator(`#layouts .plot .cell.s-${e.style}`, { hasText: new RegExp(`^${e.key}$`) }).first();
        if (!await inPlot.count()) continue; // 图例里有、布局里没用到的代号
        const inLegend = legend.locator('.cell', { hasText: new RegExp(`^${e.key}$`) });
        expect(await look(inLegend), e.key).toBe(await look(inPlot));
      }
    });

    test('攻略页的边界：没有配图、没有相关物品和物品链接，布局图里只有代号、没有图片', async ({ page }) => {
      const errors = watchErrors(page);
      await page.goto(file(g));
      await expect(page.locator('#rules ul.check > li')).toHaveCount(g.rules.length);
      await expect(page.locator('#layouts .plot')).toHaveCount(g.layouts.length);
      await page.waitForLoadState('networkidle');
      for (const sel of ['#items', 'figure.fig', 'main [data-item]', 'main a[href*="#item="]', '.plot img', 'main img', 'main picture', 'main svg image']) {
        await expect(page.locator(sel), sel).toHaveCount(0);
      }
      // 没有图片请求（图标是内联的 SVG）
      expect(await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /\.(webp|png|jpe?g|gif)(\?|$)/.test(e.name)).map((e) => decodeURIComponent(e.name)))).toEqual([]);
      // 页面上的链接只有“相关页面”
      const links = await page.locator('main a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      expect(links).toEqual((g.links ?? []).map((l) => `${l.page}.html`));
      // 也不是数据库页：没有本页搜索框、品种选择器、系谱树
      for (const sel of ['.db-top', '.db-find', 'main input', '.chips', '.tree', '.pn']) await expect(page.locator(sel), sel).toHaveCount(0);
      await expect(page.locator('dialog.itemcard[open]')).toHaveCount(0);
      expect(errors).toEqual([]);
    });

    test('电脑横屏：规则和布局在一屏里看完', async ({ page }, info) => {
      test.skip(info.project.name !== '电脑横屏', '只要求电脑横屏（1280×800）一屏看完');
      await page.goto(file(g));
      await expect(page.locator('#layouts .plot')).toHaveCount(g.layouts.length);
      await page.waitForLoadState('networkidle');
      expect(await page.evaluate(() => scrollY)).toBe(0);
      const vh = page.viewportSize().height;
      const box = await page.locator('.cols.guide').boundingBox();
      expect(box.y + box.height, `.guide 的底边（视口高 ${vh}px）`).toBeLessThanOrEqual(vh);
      // 两栏各自的最后一样东西（最后一条规则、最后一个布局图连同它的说明）也都在这一屏里
      for (const sel of ['#rules ul.check > li:last-child', '#layouts .plots > figure.plot-fig:last-child']) {
        const b = await page.locator(sel).boundingBox();
        expect(b.y + b.height, sel).toBeLessThanOrEqual(vh);
      }
      // 标题没有被顶栏挡住
      const [head, h1] = [await page.locator('.site-head').boundingBox(), await page.locator('main h1').boundingBox()];
      expect(h1.y).toBeGreaterThanOrEqual(head.y + head.height);
    });

    test('相关页面：有就给链接，点了过去；没有就不画', async ({ page }) => {
      const errors = watchErrors(page);
      await page.goto(file(g));
      const nav = page.locator('main nav[aria-label="相关页面"]');
      if (!g.links?.length) { await expect(nav).toHaveCount(0); return; }
      const links = nav.locator('a');
      await expect(links).toHaveCount(g.links.length);
      await expect(links).toHaveText(g.links.map((l) => l.text));
      for (const [i, l] of g.links.entries()) {
        await page.goto(file(g));
        const a = links.nth(i);
        await expect(a).toHaveAttribute('href', `${l.page}.html`);
        await a.scrollIntoViewIfNeeded();
        await expectHitArea(a);
        await a.click();
        await expect(page).toHaveURL(new RegExp(`/petit_planet_cheatsheet/${l.page}\\.html$`));
        await expect(page.locator('main h1')).toBeVisible();
      }
      expect(errors).toEqual([]);
    });

    test('横屏左规则、右布局；竖屏上下排', async ({ page }, info) => {
      await page.goto(file(g));
      const [r, l] = [await page.locator('#rules').boundingBox(), await page.locator('#layouts').boundingBox()];
      if (info.project.name.endsWith('横屏')) {
        expect(l.x, '布局在规则右边').toBeGreaterThanOrEqual(r.x + r.width);
        expect(Math.round(l.y)).toBe(Math.round(r.y));
      } else {
        expect(Math.round(l.x)).toBe(Math.round(r.x));
        expect(l.y, '布局在规则下面').toBeGreaterThanOrEqual(r.y + r.height);
      }
    });

    test('只加载 guides.json；带旧的 ?section= 也照常打开、不报错、不改网址', async ({ page }) => {
      const errors = watchErrors(page);
      const data = [];
      page.on('request', (r) => { if (r.url().includes('/data/')) data.push(decodeURIComponent(r.url()).split('/').pop()); });
      await page.goto(file(g));
      await expect(page.locator('#rules ul.check > li')).toHaveCount(g.rules.length);
      await page.waitForLoadState('networkidle');
      expect(data, '页面打开时只读 guides.json').toEqual(['guides.json']);
      // 搬走以前的节链接（目录、全站搜索给过这种网址）：现在不认这个参数，页面照常显示
      for (const section of ['丰硕作物', '攻略图-种植果王', '杂交方式', 'xxx']) {
        await page.goto(`${file(g)}?section=${encodeURIComponent(section)}`);
        await expect(page.locator('main h1')).toHaveText(g.title);
        await expect(page.locator('#rules ul.check > li')).toHaveCount(g.rules.length);
        await expect(page.locator('#layouts .plots > figure.plot-fig')).toHaveCount(g.layouts.length);
        await expect(page).toHaveURL(new RegExp(`/${g.page}\\.html\\?section=`));
        expect(params(page)).toEqual({ section });
        await expect(page.locator('main .load-fail')).toHaveCount(0);
        await page.waitForLoadState('networkidle');
        expect(await page.evaluate(() => scrollY), '不再滚到某一节').toBe(0);
      }
      expect(errors).toEqual([]);
    });

    test('无横向滚动、控制台无报错、图片都加载成功；布局图不超出屏幕', async ({ page }) => {
      const errors = watchErrors(page);
      await page.goto(file(g));
      await page.waitForLoadState('networkidle');
      await expectNoHScroll(page);
      expect(await brokenImages(page)).toEqual([]);
      // 每个布局图整个在页面宽度以内（不靠横向滚动）
      const vw = page.viewportSize().width;
      const plots = await page.locator('#layouts .plot').evaluateAll((ps) => ps.map((p) => { const b = p.getBoundingClientRect(); return [b.left, b.right]; }));
      for (const [i, [left, right]] of plots.entries()) {
        expect(left, `第 ${i + 1} 个布局的左边`).toBeGreaterThanOrEqual(0);
        expect(right, `第 ${i + 1} 个布局的右边`).toBeLessThanOrEqual(vw);
      }
      // 规则的字不被挤出屏幕
      const rules = await page.locator('#rules ul.check > li').evaluateAll((ls) => ls.map((l) => l.getBoundingClientRect().right));
      for (const right of rules) expect(right).toBeLessThanOrEqual(vw);
      await expectNoHScroll(page);
      expect(errors).toEqual([]);
    });

    const DIR = process.env.SHOTS_DIR;
    test('截图', async ({ page }, info) => {
      test.skip(!DIR, '没有设 SHOTS_DIR');
      const out = (n) => path.resolve(DIR, `${info.project.name}-${g.page}-${n}.png`);
      await page.goto(file(g));
      await page.waitForLoadState('networkidle');
      await page.screenshot({ path: out('第一屏') });
      for (const [sel, n] of [['#rules', '规则'], ['#layouts', '布局']]) {
        const el = page.locator(sel);
        await el.scrollIntoViewIfNeeded();
        await page.waitForLoadState('networkidle');
        await el.screenshot({ path: out(n) });
      }
      await page.screenshot({ path: out('整页'), fullPage: true });
    });
  });
}
