// 两个攻略页，内容都在 data/guides.json：
//   - 花卉杂交 breeding.html：单页攻略，模板 js/guide.js。讲通用机制，不和具体条目挂钩：没有配图、没有物品链接，文字里不出现具体的品种名；这条边界也在这里测。
//   - 果王培育 crops.html：分章攻略（丰硕、奇异、果王），模板 js/crops.js。一次显示一章，插图里是真实作物图片。
// （文件名沿用原来果王页的测试；breeding.spec.mjs 是育种路线和系谱树的单测，不是花卉杂交攻略页的测试。）
// 期望值都从 guides.json 读，不写死规则的条数和文字。
// guides.json 是手写的整理稿：里面的说法另和数据核对（“高一档”对全部配方成立、退化的采摘次数和攻略稿的表一致）。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, expectNoHScroll, expectHitArea, brokenImages } from './helpers.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const allGuides = read('guides');
const guides = allGuides.filter((g) => !g.sections); // 单页攻略（花卉杂交）
const chapters = allGuides.find((g) => g.sections); // 分章攻略（果王培育）
const flowers = read('flowers');
const flowerGuides = read('flower-guides');
const sources = read('sources');
const file = (g) => `${g.page}.html`;
const QUALITIES = ['普通', '蓝', '紫', '金'];
/** 一个对象里的全部文字（不含字段名）。 */
const stringsOf = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(stringsOf) : []);

test.describe('guides.json 的内容', () => {
  test('单页攻略不和具体条目挂钩：没有配图、物品清单；文字里不出现品种名、作者名', () => {
    for (const g of guides) {
      expect(g, `${g.title} 不带配图`).not.toHaveProperty('figure');
      expect(g, `${g.title} 不列物品`).not.toHaveProperty('items');
    }
    const texts = stringsOf(guides);
    expect(texts.length).toBeGreaterThan(20);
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


// ---------- 果王培育：分章攻略 ----------

const SECTIONS = chapters.sections.map((s) => s.id);
const plain = (t) => t.replace(/\*\*/g, '');
const bolds = (t) => [...t.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]);
const tabOf = (page, id) => page.getByRole('tab', { name: id, exact: true });
/** 当前显示的那一章：只有一个面板可见，标签选中的就是它。 */
async function expectChapter(page, id) {
  for (const t of SECTIONS) await expect(tabOf(page, t), `标签“${t}”`).toHaveAttribute('aria-selected', String(t === id));
  await expect(page.locator('[role="tabpanel"]')).toHaveCount(SECTIONS.length);
  await expect(page.locator('[role="tabpanel"]:not([hidden])')).toHaveCount(1);
  await expect(page.locator(`#ch-${id}`)).toBeVisible();
}

// 记号表：id 的前缀 → 底色变量、角标（用 svg 里第一条路径的开头认）
const MARKS = [
  { prefix: '丰硕', cls: 'k-big', bg: '--q-purple', mark: 'M5 12h14' }, // +
  { prefix: '奇异', cls: 'k-odd', bg: '--q-purple', mark: 'M12 6v12' }, // *
  { prefix: '梦幻果王', cls: 'k-king', bg: '--mark', mark: 'M11.525' }, // 五角星
];
const markOf = (id) => MARKS.find((m) => id.startsWith(m.prefix));
const imgName = (el) => decodeURIComponent(el.querySelector('img').src.split('/').pop().replace(/\.webp$/, ''));

test.describe(`${chapters.title}（${chapters.page}.html）`, () => {
  test('三个标签一次显示一章：默认第一章，点哪个显示哪个，网址跟着变；?section= 能定位，认不出的值显示第一章', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('crops.html');
    await expect(page.locator('main h1')).toHaveText(chapters.title);
    await expect(page.getByRole('tablist')).toHaveCount(1);
    await expect(page.getByRole('tab')).toHaveText(SECTIONS);
    await expectChapter(page, SECTIONS[0]);
    for (const id of SECTIONS) {
      await tabOf(page, id).click();
      await expectChapter(page, id);
      expect(new URL(page.url()).searchParams.get('section')).toBe(id);
    }
    for (const id of SECTIONS) {
      await page.goto(`crops.html?section=${encodeURIComponent(id)}`);
      await expectChapter(page, id);
    }
    // 认不出的值（旧链接、截坏、空）：照常打开，显示第一章
    for (const v of ['不存在的章', '', '%E4%B8%B0']) {
      await page.goto(`crops.html?section=${v}`);
      await expectChapter(page, SECTIONS[0]);
    }
    expect(errors).toEqual([]);
  });

  test('每章的规则：条数、文字和 guides.json 一致，关键词压马克笔；小项、链接都在', async ({ page }) => {
    await page.goto('crops.html');
    for (const s of chapters.sections) {
      await tabOf(page, s.id).click();
      const lis = page.locator(`#ch-${s.id} ul.check > li`);
      await expect(lis).toHaveCount(s.rules.length);
      for (const [i, r] of s.rules.entries()) {
        const li = lis.nth(i);
        await expect(li.locator('.cg-rule > span'), `${s.id} 第 ${i + 1} 条`).toHaveText(plain(r.text));
        await expect(li.locator('.cg-rule > span b.hl')).toHaveText(bolds(r.text));
        await expect(li.locator('.cg-sub > li > .cg-rule > span, .cg-sub > li > span')).toHaveText((r.sub ?? []).map((x) => plain(x.text)));
        const link = li.locator('a.go');
        await expect(link).toHaveCount((r.link ? 1 : 0) + (r.sub?.filter((x) => x.link).length ?? 0));
        if (r.link) {
          await expect(link.first()).toHaveText(r.link.text);
          await expect(link.first()).toHaveAttribute('href', `${r.link.page}.html`);
        }
      }
    }
  });

  test('图例只写一次：三种记号 + 幼苗，另有“可能变，不是一定会变”的说明', async ({ page }) => {
    await page.goto('crops.html');
    const legend = page.locator('.cg-legend');
    await expect(legend).toHaveCount(1);
    const lis = legend.locator('.legend > li');
    await expect(lis).toHaveText(chapters.legend.map((e) => e.text));
    for (const [i, e] of chapters.legend.entries()) {
      const cell = lis.nth(i).locator('.cp-cell');
      const m = markOf(e.cell);
      await expect(cell).toHaveClass(m ? new RegExp(m.cls) : /k-sprout/);
      await expect(cell.locator('.cp-mark')).toHaveCount(m ? 1 : 0);
    }
    await expect(legend.locator('p.lab')).toHaveText(chapters.legend_note);
    expect(chapters.legend_note).toContain('不是一定会变');
    // 换章，图例不跟着重复、仍然看得见
    await tabOf(page, SECTIONS[2]).click();
    await expect(legend).toBeVisible();
  });

  test('插图：每格是真实作物图片，角标和底色对得上记号表；右图的格子和“可能长出”的数据一致', async ({ page }) => {
    await page.goto('crops.html');
    expect(await brokenImages(page)).toEqual([]);
    const bgOf = (page, v) => page.evaluate((name) => {
      const probe = document.createElement('i');
      probe.style.background = `var(${name})`;
      document.body.append(probe);
      const c = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return c;
    }, v);
    const white = await bgOf(page, '--white');
    for (const s of chapters.sections) {
      await tabOf(page, s.id).click();
      const figs = page.locator(`#ch-${s.id} figure.cg-fig`);
      await expect(figs).toHaveCount(s.figures.length);
      for (const [i, f] of s.figures.entries()) {
        const fig = figs.nth(i);
        await expect(fig.locator('h3')).toHaveText(f.title);
        const sides = fig.locator('.cg-side .cp-plot');
        await expect(sides).toHaveCount(2);
        const [plant, grow] = f.auto
          ? [null, Array.from({ length: f.auto.width }, () => Array(f.auto.length).fill(null))]
          : [f.plant, f.grow];
        for (const [n, cells] of [[0, plant ?? grow], [1, grow]]) {
          const rows = cells.length;
          const cols = cells[0].length;
          const flat = cells.flat();
          const side = sides.nth(n);
          const info = await side.evaluate((el) => ({
            cols: getComputedStyle(el).getPropertyValue('--cols').trim(),
            cells: [...el.children].map((c) => {
              const b = c.getBoundingClientRect();
              const mk = c.querySelector('.cp-mark svg path');
              return { cls: c.className, bg: getComputedStyle(c).backgroundColor, img: c.querySelector('img') ? decodeURIComponent(c.querySelector('img').src.split('/').pop().replace(/\.webp$/, '')) : null,
                text: c.textContent.trim(), mark: mk ? mk.getAttribute('d') : null, w: b.width, h: b.height, area: c.style.gridArea };
            }),
          }));
          expect(info.cols, `${f.title}：列数`).toBe(String(cols));
          const kings = flat.filter((id) => id?.startsWith('梦幻果王'));
          // 果王四格合成一块，其余每格一个
          expect(info.cells, `${s.id}/${f.title}：格子数`).toHaveLength(flat.length - (kings.length / 4) * 3);
          for (const c of info.cells) expect(c.text, '格子里不写代号').toBe('');
          if (f.auto) continue;
          let k = 0;
          let kingSeen = 0;
          for (const id of flat) {
            const m = markOf(id);
            if (m?.cls === 'k-king' && kingSeen++ % 4) continue; // 四格同一个果王，只看每块的第一格
            const c = info.cells[k++];
            if (id.endsWith('幼苗')) { expect(c.cls).toContain('k-sprout'); expect(c.img).toBeNull(); expect(c.mark).toBeNull(); continue; }
            expect(c.img, `${f.title}：图片`).toBe(id);
            if (m) {
              expect(c.cls).toContain(m.cls);
              expect(c.mark, `${id} 的角标`).toContain(m.mark);
              expect(c.bg, `${id} 的底色`).toBe(await bgOf(page, m.bg));
            } else {
              expect(c.mark, `${id} 没有角标`).toBeNull();
              expect(c.bg, `${id} 的底色`).toBe(white);
            }
          }
        }
        if (f.auto) {
          // 同时培育多种：右图每格都是左图那格作物的奇异形态
          const [a, b] = await sides.evaluateAll((els) => els.map((el) => [...el.children].map((c) => decodeURIComponent(c.querySelector('img').src.split('/').pop().replace(/\.webp$/, '')))));
          expect(b).toEqual(a.map((n) => `奇异${n}`));
          expect(a.length).toBe(f.auto.length * f.auto.width);
        }
      }
    }
  });

  test('果王是占 2×2 的一块：“可能长出”里只有一个果王格，大小是两格加一道缝，金色底、一个五角星角标', async ({ page }) => {
    await page.goto(`crops.html?section=果王`);
    const sides = page.locator('#ch-果王 figure.cg-fig .cg-side .cp-plot');
    await expect(sides).toHaveCount(2);
    const [plant, grow] = [sides.nth(0), sides.nth(1)];
    const cs = (await plant.locator('.cp-cell').first().boundingBox()).width;
    await expect(grow.locator('.cp-cell')).toHaveCount(1);
    const king = grow.locator('.cp-cell');
    await expect(king).toHaveClass(/k-king/);
    await expect(king.locator('.cp-mark')).toHaveCount(1);
    const b = await king.boundingBox();
    const gap = await plant.evaluate((el) => parseFloat(getComputedStyle(el).columnGap));
    expect(Math.abs(b.width - (2 * cs + gap)), '宽是两格加一道缝').toBeLessThan(1.5);
    expect(Math.abs(b.height - b.width), '正方形').toBeLessThan(1.5);
    // 左边也是 2×2：四格，丰硕和奇异各一株
    await expect(plant.locator('.cp-cell')).toHaveCount(4);
    await expect(plant.locator('.k-big')).toHaveCount(1);
    await expect(plant.locator('.k-odd')).toHaveCount(1);
  });

  test('读屏：每块地的名字念出行列数和每一行的格子', async ({ page }) => {
    await page.goto('crops.html');
    for (const s of chapters.sections) {
      await tabOf(page, s.id).click();
      for (const [i, f] of s.figures.entries()) {
        if (f.auto) continue;
        const plots = page.locator(`#ch-${s.id} figure.cg-fig`).nth(i).locator('.cp-plot');
        for (const [n, [side, cells]] of [['种下', f.plant], ['可能长出', f.grow]].entries()) {
          const label = await plots.nth(n).getAttribute('aria-label');
          expect(label).toContain(`${f.title}，${side}：${cells.length} 行 ${cells[0].length} 列`);
          for (const [r, row] of cells.entries()) expect(label).toContain(`第 ${r + 1} 行 ${row.join('、')}`);
        }
      }
    }
  });

  test('横屏左规则、右插图，竖屏上下排；每章都无横向滚动、无报错、图片都加载成功、标签可点区域不小于 44×44', { tag: '@四种屏幕' }, async ({ page }, info) => {
    const errors = watchErrors(page);
    await page.goto('crops.html');
    for (const id of SECTIONS) {
      await tabOf(page, id).click();
      await expectChapter(page, id);
      await expectHitArea(tabOf(page, id));
      const panel = page.locator(`#ch-${id}`);
      const [r, f] = [await panel.locator('ul.check').boundingBox(), await panel.locator('.cg-figs').boundingBox()];
      if (info.project.name.endsWith('横屏')) expect(f.x, `${id}：插图在规则右边`).toBeGreaterThanOrEqual(r.x + r.width - 1);
      else expect(f.y, `${id}：插图在规则下面`).toBeGreaterThanOrEqual(r.y + r.height - 1);
      const vw = page.viewportSize().width;
      for (const b of await panel.locator('.cp-plot').evaluateAll((ps) => ps.map((p) => { const b = p.getBoundingClientRect(); return [b.left, b.right]; }))) {
        expect(b[0], `${id}：插图的左边`).toBeGreaterThanOrEqual(0);
        expect(b[1], `${id}：插图的右边`).toBeLessThanOrEqual(vw);
      }
      await expectNoHScroll(page);
    }
    expect(await brokenImages(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
