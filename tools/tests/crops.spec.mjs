// 两个攻略页：花卉杂交 breeding.html、果王 crops.html，共用模板 js/guide.js，内容在 data/guides.json。
// （文件名沿用原来果王页的测试；breeding.spec.mjs 是育种路线和系谱树的单测，不是花卉杂交攻略页的测试。）
// 期望值都从 guides.json 读，不写死规则的条数和文字。
// 攻略页讲通用机制，不和具体条目挂钩：没有配图、没有物品链接，文字里不出现具体的品种名；这条边界也在这里测。
// guides.json 是手写的整理稿：里面的说法另和数据核对（“高一档”对全部配方成立、退化的采摘次数和攻略稿的表一致）。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, expectNoHScroll, expectHitArea, brokenImages } from './helpers.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const guides = read('guides');
const flowers = read('flowers');
const flowerGuides = read('flower-guides');
const sources = read('sources');
const file = (g) => `${g.page}.html`;
const QUALITIES = ['普通', '蓝', '紫', '金'];
/** 一个对象里的全部文字（不含字段名）。 */
const stringsOf = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(stringsOf) : []);

test.describe('guides.json 的内容', () => {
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

    test('布局：个数、每个布局的格子数和格子里的代号与数据一致；空格不写字；图例写全用到的代号', async ({ page }) => {
      await page.goto(file(g));
      const layouts = page.locator('#layouts');
      await expect(layouts.locator('h2')).toHaveText('布局');
      await expect(page.getByRole('region', { name: '布局' })).toHaveCount(1);
      // 图例：布局里用到的代号都有说明；有空格就写空格的含义
      const used = new Set(g.layouts.flatMap((l) => l.cells.flat()));
      expect(!!g.empty, '布局里有空格时要写空格的含义').toBe(used.delete(null));
      for (const k of used) expect(styleOf.has(k), `图例里没有 ${k}`).toBe(true);
      const legend = layouts.locator('ul.legend');
      await expect(legend.locator('.cell:not(.empty)')).toHaveText(g.legend.map((e) => e.key));
      for (const t of [...g.legend.map((e) => e.text), ...(g.empty ? [g.empty] : [])]) await expect(legend).toContainText(t);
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
      }
    });

    test('电脑横屏：规则和布局在一屏里看完', async ({ page }) => {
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

    test('横屏左规则、右布局，竖屏上下排；无横向滚动、无报错、图片都加载成功；布局图不超出屏幕', { tag: '@四种屏幕' }, async ({ page }, info) => {
      const errors = watchErrors(page);
      await page.goto(file(g));
      await expect(page.locator('#layouts .plot')).toHaveCount(g.layouts.length);
      expect(await brokenImages(page)).toEqual([]);
      const [r, l] = [await page.locator('#rules').boundingBox(), await page.locator('#layouts').boundingBox()];
      if (info.project.name.endsWith('横屏')) expect(l.x, '布局在规则右边').toBeGreaterThanOrEqual(r.x + r.width);
      else expect(l.y, '布局在规则下面').toBeGreaterThanOrEqual(r.y + r.height);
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
  });
}
