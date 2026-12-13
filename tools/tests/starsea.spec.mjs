// 星海地图页：地图（数量、坐标换算、整备点、星门、推荐顺序、标签不重叠、可点区域）、星门跳转、限时的区、星屿详情、
// 区域概览的“待确认”、特产搜索、网址参数、物品小卡跳转、没有地图的区（用改过的数据模拟）。
// 期望值都从 data/*.json 读，不写死。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, expectNoHScroll, expectHitArea, params, startComposing, endComposing, expectFullyShown } from './helpers.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../../data/${f}.json`, import.meta.url), 'utf8'));
const regions = read('starsea');
const items = read('items');
const names = read('names');
const itemById = new Map(items.map((it) => [it.id, it]));
const regionById = new Map(regions.map((r) => [r.id, r]));

const mapRegions = regions.filter((r) => r.has_map);
const common = (id) => regions.some((r) => r.overview.some((o) => o.label === '通用产出' && o.items.includes(id)));
const islandsOf = (id) => regions.flatMap((r) => r.islands.filter((is) => is.outputs.includes(id)).map((is) => ({ r, is })));
const onStarsea = (id) => islandsOf(id).length > 0 || regions.some((r) => r.overview.some((o) => o.items.includes(id)));
const href = (r, is) => `starsea.html?region=${encodeURIComponent(r.id)}${is ? `&island=${is.no}` : ''}`;
const allIslands = regions.flatMap((r) => r.islands.map((is) => ({ r, is })));
const ORDER_TEXT = { 1: '首站', 2: '第 2 站', 3: '第 3 站' };
const linkedGates = mapRegions.flatMap((r) => (r.map.gates ?? []).filter((g) => regionById.has(g.to)).map((g) => ({ r, g })));

/** 断言当前选中的是这个星屿：网址、区标签、地图或清单的高亮、详情标题。 */
async function expectSelected(page, r, is, { url = true } = {}) {
  if (url) await expect.poll(() => params(page)).toMatchObject({ region: r.id, island: String(is.no) });
  await expect(page.locator('.ss-tabs a[aria-current] .t')).toHaveText(r.name);
  const sel = r.has_map ? `.ss-map a.isl[data-no="${is.no}"]` : `.ss-list a[data-no="${is.no}"]`;
  await expect(page.locator(sel)).toHaveAttribute('aria-current', '');
  await expect(page.locator('.ss-map a.isl[aria-current], .ss-list a[aria-current]')).toHaveCount(r.has_map ? 2 : 1);
  await expect(page.locator('#ss-detail-title')).toHaveText(is.name);
}

/** 页面读到的 starsea.json 先用 change(区数组) 改一下（模拟正式数据里没有的情况）。 */
function withStarsea(page, change) {
  return page.route('**/data/starsea.json', async (route) => {
    const list = await (await route.fetch()).json();
    change(list);
    await route.fulfill({ json: list });
  });
}

/** 把某个区改成没有地图（正式数据里三个区都有地图）。返回改过的区，期望值照它算。 */
async function withoutMap(page, id) {
  await withStarsea(page, (list) => {
    const r = list.find((x) => x.id === id);
    r.has_map = false;
    delete r.map;
    for (const is of r.islands) is.map_pos = null;
  });
  return { ...regionById.get(id), has_map: false };
}

/** SVG 的换算参数和画布位置。 */
async function mapFrame(page) {
  const t = await page.locator('.ss-svg').evaluate((s) => ({ ...s.dataset, box: (({ x, y }) => ({ x, y }))(s.getBoundingClientRect()) }));
  const [ox, oy, sx, sy] = [t.ox, t.oy, t.sx, t.sy].map(Number);
  /** 画布上的点换回原图的相对坐标。 */
  return { ox, oy, sx, sy, back: (px, py) => ({ x: (px - t.box.x - ox) / sx, y: (py - t.box.y - oy) / sy }) };
}

for (const r of mapRegions) {
  test(`${r.id} 地图：星屿数、坐标换算、整备点、星门、推荐顺序`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(href(r));
    await expect(page.locator('.ss-map a.isl')).toHaveCount(r.islands.length);
    await expect(page.locator('.ss-map')).not.toContainText('暂无地图');
    const f = await mapFrame(page);
    expect(f.sx / f.sy, '横纵按原图地图框的比例缩放，不拉伸').toBeCloseTo(r.map.aspect, 3);
    for (const is of r.islands) {
      const b = await page.locator(`.ss-map a.isl[data-no="${is.no}"] .mk`).boundingBox();
      const p = f.back(b.x + b.width / 2, b.y + b.height / 2);
      expect(Math.abs(p.x - is.map_pos.x), `${is.name} x`).toBeLessThan(0.005);
      expect(Math.abs(p.y - is.map_pos.y), `${is.name} y`).toBeLessThan(0.005);
      await expect(page.locator(`.ss-map a.isl[data-no="${is.no}"] .no`)).toHaveText(String(is.no));
    }
    // 整备点画在 map.center，名字写在旁边
    const pb = await page.locator('.ss-map .planet circle').boundingBox();
    const pc = f.back(pb.x + pb.width / 2, pb.y + pb.height / 2);
    expect(Math.abs(pc.x - r.map.center.x), '整备点 x').toBeLessThan(0.005);
    expect(Math.abs(pc.y - r.map.center.y), '整备点 y').toBeLessThan(0.005);
    await expect(page.locator('.ss-map .clbl')).toHaveText(r.map.center.label);
    // 星门：只表示在岛群的哪一侧——在岛群（星屿和整备点）外框的哪一侧和原图一致，原图位置落在外框范围里的那一轴照原图画。
    // 图上的字和小字；通向别的区的是链接，没写通向哪里的只是文字
    const pts = [...r.islands.map((is) => is.map_pos), r.map.center];
    const range = { x: [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x))], y: [Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y))] };
    const side = (v, [lo, hi]) => (v < lo ? -1 : v > hi ? 1 : 0);
    const gates = r.map.gates ?? [];
    await expect(page.locator('.ss-map .gate')).toHaveCount(gates.length);
    for (const g of gates) {
      const gate = page.locator('.ss-map .gate', { has: page.locator('.glbl', { hasText: new RegExp(`^${g.label}$`) }) });
      await expect(gate).toHaveCount(1);
      const ab = await gate.locator('.arch').boundingBox(); // 拱门的底边在星门位置下面 10px，顶在上面 8px
      const gp = f.back(ab.x + ab.width / 2, ab.y + ab.height - 10);
      for (const axis of ['x', 'y']) {
        expect(side(gp[axis], range[axis]), `${g.label} 在岛群的哪一侧（${axis}）`).toBe(side(g[axis], range[axis]));
        if (side(g[axis], range[axis]) === 0) expect(Math.abs(gp[axis] - g[axis]), `${g.label} ${axis}`).toBeLessThan(0.005);
        // 收紧过的不比原图远
        else {
          const edge = range[axis][side(g[axis], range[axis]) > 0 ? 1 : 0];
          expect(Math.abs(gp[axis] - edge), `${g.label} ${axis} 离岛群不比原图远`).toBeLessThanOrEqual(Math.abs(g[axis] - edge) + 0.005);
          // 不按远近画：贴着海岸线外面，图标中心离岛群外框（最外面的圆心）不超过 120px
          const px = Math.abs(gp[axis] - edge) * (axis === 'x' ? f.sx : f.sy);
          expect(px, `${g.label} ${axis} 离岛群的像素`).toBeLessThanOrEqual(120);
        }
      }
      if (g.caption) await expect(gate.locator('.gcap')).toHaveText(g.caption);
      else await expect(gate.locator('.gcap')).toHaveCount(0);
      await expect(gate).toBeVisible();
      if (regionById.has(g.to)) {
        await expect(gate).toHaveAttribute('href', href(regionById.get(g.to)));
        await expect(gate).toHaveAttribute('aria-label', new RegExp(`^${g.label}：去${regionById.get(g.to).name}`));
      } else {
        expect(await gate.evaluate((x) => x.closest('a') === null), `${g.label} 不是链接`).toBe(true);
      }
    }
    // 阶段、推荐顺序：有顺序的星屿填马克笔黄，旁边的小标签写第几站
    for (const is of r.islands) {
      const a = page.locator(`.ss-map a.isl[data-no="${is.no}"]`);
      const cls = await a.getAttribute('class');
      expect(cls.includes('s2'), `${is.name} 阶段样式`).toBe(is.stage === '2阶段');
      expect(cls.includes('rec'), `${is.name} 推荐先去样式`).toBe(!!is.recommended);
      if (is.order) await expect(a.locator('.otxt')).toHaveText(ORDER_TEXT[is.order]);
      else await expect(a.locator('.otxt')).toHaveCount(0);
    }
    await expect(page.locator('.ss-legend li')).toHaveCount(3);
    expect(errors).toEqual([]);
  });

  test(`${r.id} 地图：可点区域、标签和星门不重叠、星门在海岸线外、海岸线不出画布、编号和名字对得上、无横向滚动`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(href(r));
    await page.waitForLoadState('networkidle');
    const isl = page.locator('.ss-map a.isl');
    await expect(isl).toHaveCount(r.islands.length);
    const hits = page.locator('.ss-svg .hits rect');
    await expect(hits).toHaveCount(r.islands.length);
    for (const h of await hits.all()) await expectHitArea(h);
    for (const g of await page.locator('.ss-map a.gate').all()) await expectHitArea(g);

    // 每个星屿圆圈的中心点，点到的是它自己（可点区域没被别的星屿盖住）
    const own = await page.evaluate(() => [...document.querySelectorAll('.ss-map a.isl')].map((a) => {
      a.querySelector('.mk').scrollIntoView({ block: 'center' }); // elementFromPoint 只认视口里的点
      const b = a.querySelector('.mk').getBoundingClientRect();
      return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('a.isl') === a;
    }));
    expect(own.every(Boolean), '圆圈中心被别的星屿盖住').toBe(true);

    // 名字、推荐顺序的小标签、星屿圆圈、整备点和它的名字、星门（图标和字）的外接框两两不相交
    const boxes = await page.evaluate(() => [...document.querySelectorAll(
      '.ss-svg .lbl, .ss-svg .otag, .ss-svg .mk, .ss-svg .planet, .ss-svg .clbl, .ss-svg .gate .arch, .ss-svg .gate .glbl, .ss-svg .gate .gcap',
    )].map((el) => { const b = el.getBoundingClientRect(); return { t: el.textContent || el.getAttribute('class'), x: b.x, y: b.y, w: b.width, h: b.height }; }));
    expect(boxes.length).toBeGreaterThanOrEqual(r.islands.length);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(hit, `重叠：${a.t} 和 ${b.t}`).toBe(false);
      }
    }
    // 都在地图里
    const svgBox = await page.locator('.ss-svg').boundingBox();
    for (const b of boxes) {
      expect(b.x, b.t).toBeGreaterThanOrEqual(svgBox.x - 0.5);
      expect(b.x + b.w, b.t).toBeLessThanOrEqual(svgBox.x + svgBox.width + 0.5);
      expect(b.y, b.t).toBeGreaterThanOrEqual(svgBox.y - 0.5);
      expect(b.y + b.h, b.t).toBeLessThanOrEqual(svgBox.y + svgBox.height + 0.5);
    }

    // 海岸线整条在画布里（不被画布边裁掉）；星门的图标和字都在海岸线的外接框外面
    const coast = await page.locator('.ss-svg .coast').boundingBox();
    expect(coast.x, '海岸线左').toBeGreaterThanOrEqual(svgBox.x - 0.5);
    expect(coast.y, '海岸线上').toBeGreaterThanOrEqual(svgBox.y - 0.5);
    expect(coast.x + coast.width, '海岸线右').toBeLessThanOrEqual(svgBox.x + svgBox.width + 0.5);
    expect(coast.y + coast.height, '海岸线下').toBeLessThanOrEqual(svgBox.y + svgBox.height + 0.5);
    const gateParts = await page.locator('.ss-svg .gate .arch, .ss-svg .gate .glbl, .ss-svg .gate .gcap').evaluateAll((els) => els.map((el) => {
      const b = el.getBoundingClientRect(); return { t: el.textContent || 'arch', x: b.x, y: b.y, w: b.width, h: b.height };
    }));
    expect(gateParts.length).toBeGreaterThanOrEqual((r.map.gates ?? []).length * 2);
    for (const b of gateParts) {
      const hit = b.x < coast.x + coast.width && coast.x < b.x + b.w && b.y < coast.y + coast.height && coast.y < b.y + b.h;
      expect(hit, `星门的 ${b.t} 压到海岸线`).toBe(false);
    }

    // 地图上没写名字时，清单里有编号 + 名字
    const labels = await page.locator('.ss-map .lbl').count();
    if (labels === 0) {
      const list = page.locator('.ss-list a');
      await expect(list).toHaveCount(r.islands.length);
      for (const is of r.islands) await expect(page.locator(`.ss-list a[data-no="${is.no}"]`)).toHaveText(`${is.no}${is.name}`);
      for (const a of await list.all()) await expectHitArea(a);
    } else {
      expect(labels).toBe(r.islands.length);
      for (const is of r.islands) await expect(page.locator(`.ss-map a.isl[data-no="${is.no}"] .lbl`)).toHaveText(is.name);
    }
    // 相邻星屿的圆心至少隔 44px：屏幕再矮，地图也不缩成一团
    const centers = await page.locator('.ss-map a.isl .mk').evaluateAll((cs) => cs.map((c) => {
      const b = c.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2];
    }));
    let step = Infinity;
    centers.forEach(([x1, y1], i) => centers.slice(i + 1).forEach(([x2, y2]) => { step = Math.min(step, Math.hypot(x1 - x2, y1 - y2)); }));
    expect(step).toBeGreaterThanOrEqual(43.5);
    await expectNoHScroll(page);
    expect(errors).toEqual([]);
  });
}

// ---------- 星门、限时的区 ----------

test('点星门切到对面的区：不整页刷新，焦点到回来的那道星门，回车也能走', async ({ page }) => {
  const errors = watchErrors(page);
  // 两个区互相有星门（禾夏 H83 的沐雪季星门、H84 的回禾夏 H83）
  const { r, g } = linkedGates.find(({ r: a, g: x }) => (regionById.get(x.to).map.gates ?? []).some((y) => y.to === a.id));
  const t = regionById.get(g.to);
  await page.goto(href(r));
  await page.evaluate(() => { window.notReloaded = true; });
  await page.locator(`.ss-map a.gate[data-to="${t.id}"]`).click();
  await expect.poll(() => params(page)).toEqual({ region: t.id });
  await expect(page.locator('.ss-tabs a[aria-current] .t')).toHaveText(t.name);
  await expect(page.locator('.ss-map a.isl')).toHaveCount(t.islands.length);
  expect(await page.evaluate(() => window.notReloaded), '没有整页刷新').toBe(true);
  const back = page.locator(`.ss-map a.gate[data-to="${r.id}"]`);
  await expect(back).toBeFocused();
  await expect(page.locator('.ss-tabs')).toBeInViewport();
  // 键盘：焦点在回来的星门上，按回车回到原来的区，焦点又落在去那边的星门上
  await page.keyboard.press('Enter');
  await expect.poll(() => params(page)).toEqual({ region: r.id });
  await expect(page.locator(`.ss-map a.gate[data-to="${t.id}"]`)).toBeFocused();
  expect(await page.evaluate(() => window.notReloaded)).toBe(true);
  expect(errors).toEqual([]);
});

test('Tab 能走到星门；没写通向哪里的星门只是文字，点了不切区', async ({ page }) => {
  const errors = watchErrors(page);
  const { r, g } = linkedGates[0];
  // 数据结构允许星门不写 to（图上没写通向哪里）：把这道星门的 to 去掉再打开
  await withStarsea(page, (list) => { delete list.find((x) => x.id === r.id).map.gates.find((y) => y.label === g.label).to; });
  await page.goto(href(r));
  const text = page.locator('.ss-map .gate', { has: page.locator('.glbl', { hasText: new RegExp(`^${g.label}$`) }) });
  await expect(text).toBeVisible();
  expect(await text.evaluate((x) => x.tagName.toLowerCase() === 'g' && x.closest('a') === null), '不是链接').toBe(true);
  await expect(text.locator('.gu')).toHaveCount(0); // 字下面没有链接的虚线
  await text.locator('.glbl').click();
  await expect(page.locator('.ss-tabs a[aria-current] .t')).toHaveText(r.name);
  expect(params(page)).toEqual({ region: r.id });
  await expect(page.locator('.ss-map .gate')).toHaveCount(r.map.gates.length);
  // 用正式数据：这道星门是链接，Tab 能聚焦
  await page.unrouteAll();
  await page.goto(href(r));
  const gate = page.locator(`.ss-map a.gate[data-to="${g.to}"]`);
  await gate.focus();
  await expect(gate).toBeFocused();
  await expectHitArea(gate);
  expect(errors).toEqual([]);
});

test('限时开放的区：区标签上标出限时，切过去时写怎么进去', async ({ page }) => {
  const limited = regions.filter((r) => r.limited);
  expect(limited.length).toBeGreaterThan(0);
  for (const r of regions) {
    await page.goto(href(r));
    for (const x of regions) {
      const tab = page.locator('.ss-tabs a', { has: page.locator('.t', { hasText: new RegExp(`^${x.name.replace(/[()（）]/g, '.')}$`) }) });
      await expect(tab).toHaveCount(1);
      if (x.limited) await expect(tab.locator('.tag')).toHaveText(x.limited.label);
      else await expect(tab.locator('.tag')).toHaveCount(0);
    }
    if (r.limited?.entry) await expect(page.locator('.ss-limit')).toHaveText(r.limited.entry);
    else await expect(page.locator('.ss-limit')).toBeHidden();
  }
});

// ---------- 星屿详情 ----------

/** drift_stars 编号的那种东西：物品“旅行漂流星”。详情里那一栏用它的物品名做栏名。 */
const DRIFT = itemById.get('旅行漂流星')?.name;
/** 详情的栏名：特产、生物、标签（有才写）、阶段、旅行漂流星（有才写）。 */
const detailRows = (is) => ['特产', '生物', ...(is.tags?.length ? ['标签'] : []), '阶段', ...(is.drift_stars?.length ? [DRIFT] : [])];

test('点星屿：详情列出特产（带限定词）、生物、标签、阶段，不显示旧名', async ({ page }) => {
  const errors = watchErrors(page);
  // 选一个既有限定词、又有标签、又有旧名的星屿
  const { r, is } = allIslands.find(({ r: x, is: y }) => x.has_map && y.tags?.length && y.aliases?.length
    && (y.output_notes ?? []).some((n) => n.qualifier));
  await page.goto(href(r));
  await page.locator(`.ss-map a.isl[data-no="${is.no}"]`).click();
  await expectSelected(page, r, is);
  const outs = page.locator('.ss-detail .ss-dl a[data-item]');
  expect(await outs.evaluateAll((as) => as.map((a) => a.dataset.item))).toEqual(is.outputs);
  for (const id of is.outputs) {
    const li = page.locator('.ss-detail .ss-dl li', { has: page.locator(`a[data-item="${id}"]`) });
    await expect(li.locator('a')).toHaveText(itemById.get(id).name);
    const n = (is.output_notes ?? []).find((x) => x.item === id) ?? {};
    if (n.qualifier) await expect(li).toContainText(`· ${n.qualifier}`);
    await expect(li.locator('.lab')).toHaveCount(0);
  }
  await expect(page.locator('.ss-detail .ss-dl dt')).toHaveText(detailRows(is));
  await expect(page.locator('.ss-detail')).toContainText(is.creatures.join('、'));
  await expect(page.locator('.ss-detail')).toContainText(is.stage);
  await expect(page.locator('.ss-detail .ss-tags .tag')).toHaveText(is.tags);
  for (const a of is.aliases) await expect(page.locator('main')).not.toContainText(a);

  // 点特产弹物品小卡
  await outs.first().click();
  await expect(page.locator('dialog.itemcard h2')).toContainText(itemById.get(is.outputs[0]).name);
  expect(errors).toEqual([]);
});

test('推荐顺序：详情标题行写第几站，没有顺序的不写', async ({ page }) => {
  for (const r of mapRegions) {
    const ordered = r.islands.filter((is) => is.order);
    expect(ordered.length, `${r.id} 有推荐顺序`).toBeGreaterThan(0);
    for (const is of [...ordered, r.islands.find((x) => !x.order)]) {
      await page.goto(href(r, is));
      await expect(page.locator('#ss-detail-title')).toHaveText(is.name);
      if (is.order) await expect(page.locator('.ss-detail .head .tag.key')).toHaveText(ORDER_TEXT[is.order]);
      else await expect(page.locator('.ss-detail .head .tag')).toHaveCount(0);
    }
  }
});

test('旅行漂流星的编号：有的星屿多一栏，写全部编号', async ({ page }) => {
  expect(DRIFT, '物品里有旅行漂流星').toBeTruthy();
  const withStars = allIslands.filter(({ is }) => is.drift_stars?.length);
  expect(withStars.length).toBeGreaterThan(0);
  // 编号最多的一个（如 12～14 三颗），再加一个没有旅行漂流星的
  const { r, is } = [...withStars].sort((a, b) => b.is.drift_stars.length - a.is.drift_stars.length)[0];
  await page.goto(href(r, is));
  await expect(page.locator('.ss-detail .ss-dl dt')).toHaveText(detailRows(is));
  const dd = page.locator('.ss-detail .ss-dl dt', { hasText: DRIFT }).locator('xpath=following-sibling::dd[1]');
  await expect(dd).toHaveText(`${is.drift_stars.join('、')} 号`);
  const plain = allIslands.find((x) => !x.is.drift_stars?.length);
  await page.goto(href(plain.r, plain.is));
  await expect(page.locator('#ss-detail-title')).toHaveText(plain.is.name);
  await expect(page.locator('.ss-detail .ss-dl dt', { hasText: DRIFT })).toHaveCount(0);
});

test('键盘：Tab 聚焦星屿，回车选中', async ({ page }) => {
  const r = mapRegions[0];
  const is = r.islands[r.islands.length - 1];
  await page.goto(href(r));
  const a = page.locator(`.ss-map a.isl[data-no="${is.no}"]`);
  await a.focus();
  await expect(a).toBeFocused();
  await page.keyboard.press('Enter');
  await expectSelected(page, r, is);
  await expect(a).toBeFocused();
});

// ---------- 特产搜索 ----------

const search = (page) => page.getByRole('searchbox', { name: '特产搜索' });

test('搜只在一个星屿产出的特产：在别的区时自动切区，跳过去并高亮', async ({ page }) => {
  const errors = watchErrors(page);
  // 只有一个星屿产出、不是通用产出、名字不被别的物品包含的物品
  const id = [...new Set(regions.flatMap((r) => r.islands.flatMap((is) => is.outputs)))].find((x) =>
    islandsOf(x).length === 1 && !common(x) && items.filter((it) => it.name.includes(itemById.get(x).name)).length === 1);
  const { r, is } = islandsOf(id)[0];
  const other = regions.find((x) => x !== r);
  await page.goto(href(other));
  await search(page).fill(itemById.get(id).name);
  const res = page.locator('.ss-hits a.go');
  await expect(res).toHaveCount(1);
  await res.click();
  await expectSelected(page, r, is);
  await expect(res).toHaveAttribute('aria-current', '');
  await expect(page.locator('.ss-detail a[data-item]', { hasText: itemById.get(id).name })).toHaveCount(1);

  // 回车跳到第一条
  await page.goto(href(other));
  await search(page).fill(itemById.get(id).name);
  await search(page).press('Enter');
  await expectSelected(page, r, is);
  expect(errors).toEqual([]);
});

test('搜索认别名（物品别名和 names.json）', async ({ page }) => {
  const n = names.find((x) => ['物品', '花卉', '花色'].includes(x.type) && itemById.has(x.name) && islandsOf(x.name).length);
  const alias = n.aliases[0];
  await page.goto('starsea.html');
  await search(page).fill(alias);
  const hit = page.locator('.ss-hit', { has: page.locator('h2', { hasText: new RegExp(`^${itemById.get(n.name).name}$`) }) });
  await expect(hit).toHaveCount(1);
  await expect(hit.locator('a.go')).toHaveCount(islandsOf(n.name).length);
});

test('搜通用产出：结果指向区，点了切区并在区域概览里标出', async ({ page }) => {
  const errors = watchErrors(page);
  const r = regions[regions.length - 1];
  const id = r.overview.find((o) => o.label === '通用产出').items[0];
  const withIt = regions.filter((x) => x.overview.some((o) => o.label === '通用产出' && o.items.includes(id)));
  await page.goto(href(regions[0]));
  await search(page).fill(itemById.get(id).name);
  const hit = page.locator('.ss-hit').first();
  await expect(hit.locator('h2')).toHaveText(itemById.get(id).name);
  await expect(hit.locator('a.go')).toHaveCount(withIt.length);
  await expect(hit.locator('a.go').first()).toHaveText('通用产出');
  await hit.locator('a.go').last().click();
  await expect.poll(() => params(page)).toEqual({ region: withIt[withIt.length - 1].id });
  await expect(page.locator('.ss-map a.isl[aria-current], .ss-list a[aria-current]')).toHaveCount(0);
  await expect(page.locator('.ss-over li.hit a[data-item]')).toHaveText(itemById.get(id).name);
  expect(errors).toEqual([]);
});

test('搜带限定词的写法（如 三色+花名）：只列带这个限定词的星屿', async ({ page }) => {
  const all = regions.flatMap((r) => r.islands.flatMap((is) => (is.output_notes ?? []).filter((n) => n.qualifier).map((n) => ({ r, is, n }))));
  const { n } = all[0];
  const name = itemById.get(n.item).name;
  const want = all.filter((x) => x.n.item === n.item && x.n.qualifier === n.qualifier);
  await page.goto('starsea.html');
  await search(page).fill(n.qualifier + name);
  const hit = page.locator('.ss-hit', { has: page.locator('h2', { hasText: `${name} · ${n.qualifier}` }) });
  await expect(hit.locator('a.go')).toHaveCount(want.length);
});

test('搜不到：说明没有星屿产出，有别的获取途径时能打开物品小卡', async ({ page }) => {
  const errors = watchErrors(page);
  const it = items.find((x) => x.kind === '物品' && x.obtain.length && !onStarsea(x.id)
    && !items.some((y) => y !== x && onStarsea(y.id) && y.name.includes(x.name)));
  await page.goto('starsea.html');
  await search(page).fill(it.name);
  await expect(page.locator('.ss-hits')).toContainText(`没有星屿产出${it.name}`);
  await page.locator(`.ss-hits a[data-item="${it.id}"]`).click();
  await expect(page.locator('dialog.itemcard h2')).toContainText(it.name);

  await page.locator('dialog.itemcard [data-close]').click();
  await search(page).fill('不存在的东西');
  await expect(page.locator('.ss-hits')).toContainText('没有找到');
  expect(errors).toEqual([]);
});

// ---------- 网址参数 ----------

test('?region=&island= 定位到星屿；选中后网址跟着变', async ({ page }) => {
  for (const r of regions) {
    const is = r.islands[Math.floor(r.islands.length / 2)];
    await page.goto(href(r, is));
    await expectSelected(page, r, is);
  }
  const r = mapRegions[0];
  await page.goto(href(r));
  await page.locator('.ss-tabs a', { hasText: mapRegions[1].name }).click();
  await expect.poll(() => params(page)).toEqual({ region: mapRegions[1].id });
});

test('改名前的网址照旧能用：编号没变，?region=H83&island=3 还是原来那座岛', async ({ page }) => {
  // 原来叫“识蒜之屿”的岛，现在是它的旧名
  const r = regionById.get('H83');
  const is = r.islands.find((x) => x.aliases?.includes('识蒜之屿'));
  expect(is.no).toBe(3);
  await page.goto('starsea.html?region=H83&island=3');
  await expectSelected(page, r, is, { url: false });
});

test('?item= 相当于搜这个特产：只有一处时直接定位，多处时列出结果', async ({ page }) => {
  const one = items.find((it) => islandsOf(it.id).length === 1 && !common(it.id));
  const { r, is } = islandsOf(one.id)[0];
  await page.goto(`starsea.html?item=${encodeURIComponent(one.id)}`);
  await expect(search(page)).toHaveValue(one.name);
  await expectSelected(page, r, is, { url: false }); // 打开页面时不改网址，?item= 原样保留

  const many = items.find((it) => islandsOf(it.id).length > 1 && !common(it.id));
  await page.goto(`starsea.html?item=${encodeURIComponent(many.id)}`);
  await expect(page.locator('.ss-hit')).toHaveCount(1);
  await expect(page.locator('.ss-hit a.go')).toHaveCount(islandsOf(many.id).length);
  await expect(page.locator('.ss-tabs a[aria-current] .t')).toHaveText(islandsOf(many.id)[0].r.name);
});

test('?item= 也认别名：物品自己的旧名、names.json 的别名都落到正名的物品', async ({ page }) => {
  const errors = watchErrors(page);
  // [别名, 物品]：旅行漂流星的两个旧名；names.json 里的“香槟雏菊”；再找一个只记在 names.json、物品自己没记的别名
  const cases = [...itemById.get('旅行漂流星').aliases.map((a) => [a, itemById.get('旅行漂流星')])];
  const n = names.find((x) => x.aliases.includes('香槟雏菊'));
  cases.push(['香槟雏菊', items.find((it) => it.id === n.name || it.name === n.name)]);
  // 两朵金品改了正名：旧名落到新名，新名直接也认
  for (const [old, now] of [['黑绒紫罗兰', '雾绒紫罗兰'], ['炽霞大花马齿苋', '绮霞大花马齿苋']]) {
    expect(itemById.has(old), `${old} 不再是物品 id`).toBe(false);
    cases.push([old, itemById.get(now)], [now, itemById.get(now)]);
  }
  const onlyNames = names.filter((x) => ['物品', '花卉', '花色'].includes(x.type)).flatMap((x) => {
    const it = items.find((y) => y.id === x.name || y.name === x.name);
    return it ? x.aliases.filter((a) => !it.aliases.includes(a) && !items.some((y) => y.id === a || y.name === a)).map((a) => [a, it]) : [];
  })[0];
  if (onlyNames) cases.push(onlyNames);
  expect(cases.length).toBeGreaterThanOrEqual(3);
  for (const [alias, it] of cases) {
    expect(it, alias).toBeTruthy();
    await page.goto(`starsea.html?item=${encodeURIComponent(alias)}`);
    await expect(search(page), alias).toHaveValue(it.name);
    if (onStarsea(it.id)) {
      await expect(page.locator('.ss-hit h2')).toHaveText([it.name]);
    } else {
      await expect(page.locator('.ss-hits')).toContainText(`没有星屿产出${it.name}`);
    }
    await expect(page.locator('.ss-hits')).not.toContainText('没有找到');
  }
  expect(errors).toEqual([]);
});

test('特产搜索：结果指向区的概览栏、而那一栏把它标了待确认时，结果上也标“待确认”', async ({ page }) => {
  const errors = watchErrors(page);
  // 照页面的规则算：通用产出指向区；有星屿产出就列星屿；否则指向列了它的概览栏
  const doubtOf = (id) => regions.map((r) => {
    const rows = r.overview.filter((o) => o.items.includes(id));
    const common = rows.filter((o) => o.label === '通用产出');
    const use = common.length ? common : r.islands.some((is) => is.outputs.includes(id)) ? [] : rows;
    return use.length ? { r, doubt: use.some((o) => (o.uncertain_items ?? []).some((u) => u.item === id)) } : null;
  }).filter(Boolean);
  const ids = [...new Set(regions.flatMap((r) => r.overview.flatMap((o) => (o.uncertain_items ?? []).map((u) => u.item))))];
  const id = ids.find((x) => doubtOf(x).some((d) => d.doubt));
  expect(id, '数据里有标了待确认、又没有星屿产出的条目').toBeTruthy();
  await page.goto(`starsea.html?item=${encodeURIComponent(id)}`);
  await expect(page.locator('.ss-hit')).toHaveCount(1);
  for (const { r, doubt } of doubtOf(id)) {
    const reg = page.locator('.ss-hit-reg').filter({ hasText: r.name }); // 三个区名互不包含
    await expect(reg.locator('a.go[data-hit]'), r.id).toHaveCount(1);
    await expect(reg.locator('.tag.warn'), r.id).toHaveCount(doubt ? 1 : 0);
    if (doubt) await expect(reg.locator('.tag.warn')).toHaveText('待确认');
  }
  // 没有待确认的物品，结果上不标
  const plain = items.find((it) => doubtOf(it.id).length && doubtOf(it.id).every((d) => !d.doubt));
  await page.goto(`starsea.html?item=${encodeURIComponent(plain.id)}`);
  await expect(page.locator('.ss-hit')).toHaveCount(1);
  await expect(page.locator('.ss-hits .tag.warn')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('从物品小卡的“星屿产出”链接跳过来能对上（别的页面、本页）', async ({ page }) => {
  const errors = watchErrors(page);
  const it = items.find((x) => x.obtain.some((o) => o.island) && x.obtain.filter((o) => o.island).length >= 2);
  const targets = it.obtain.filter((o) => o.island);
  const target = targets[targets.length - 1];
  const { r, is } = islandsOf(it.id).find((x) => x.is.id === target.island);

  // 从菜谱页的小卡跳过来
  await page.goto(`recipes.html#item=${encodeURIComponent(it.id)}`);
  const link = page.locator('dialog.itemcard a.go', { hasText: is.name });
  await expect(link).toHaveAttribute('href', href(r, is));
  await link.click();
  await expectSelected(page, r, is);

  // 在星海页本页打开小卡再点
  await page.goto(`starsea.html?region=${regions[0].id}#item=${encodeURIComponent(it.id)}`);
  await page.locator('dialog.itemcard a.go', { hasText: is.name }).click();
  await expect(page.locator('dialog.itemcard')).not.toBeVisible();
  await expectSelected(page, r, is);
  expect(errors).toEqual([]);
});

// ---------- 区域概览、页面文字 ----------

test('区域概览：各栏都在、不标出处，长清单默认收起、展开后能点开小卡', async ({ page }) => {
  const errors = watchErrors(page);
  for (const r of regions) {
    await page.goto(href(r));
    const rows = page.locator('.ss-ov > .ss-ov-row');
    await expect(rows).toHaveCount(r.overview.length + (r.neighbors?.length ? 1 : 0));
    for (const o of r.overview) {
      const row = rows.filter({ has: page.locator('h3', { hasText: new RegExp(`^${o.label}$`) }) });
      await expect(row).toHaveCount(r.overview.filter((x) => x.label === o.label).length);
    }
    for (const w of ['wiki', '玩家攻略', '来自', '原文']) await expect(page.locator('.ss-over')).not.toContainText(w);
    const long = r.overview.find((o) => o.items.length > 12);
    if (!long) continue;
    const fold = page.locator('details.ss-fold');
    await expect(fold).not.toHaveAttribute('open', '');
    await expect(fold.locator('a[data-item]').first()).not.toBeVisible();
    await fold.locator('summary').click();
    await expect(fold.locator('a[data-item]')).toHaveCount(long.items.length);
    await expectHitArea(fold.locator('summary'));
    await fold.locator('a[data-item]').last().click();
    await expect(page.locator('dialog.itemcard h2')).toContainText(itemById.get(long.items[long.items.length - 1]).name);
    await page.keyboard.press('Escape');
  }
  expect(errors).toEqual([]);
});

test('区域概览：待确认的条目标“待确认”，原因照写，别的条目不标', async ({ page }) => {
  const withDoubt = regions.filter((r) => r.overview.some((o) => o.uncertain_items?.length));
  expect(withDoubt.length).toBeGreaterThan(0);
  for (const r of regions) {
    await page.goto(href(r));
    await expect(page.locator('#ss-over-title')).toBeVisible();
    const doubts = r.overview.flatMap((o) => (o.uncertain_items ?? []).map((u) => ({ o, u })));
    await expect(page.locator('.ss-over .tag.warn')).toHaveCount(doubts.length);
    for (const { o, u } of doubts) {
      const row = page.locator('.ss-ov-row', { has: page.locator('h3', { hasText: new RegExp(`^${o.label}$`) }) });
      const li = row.locator('li', { has: page.locator(`a[data-item="${u.item}"]`) });
      await expect(li.locator('.tag.warn')).toHaveText('待确认');
      await expect(li.locator('.lab')).toHaveText(u.note);
    }
  }
});

for (const r of regions) {
  test(`${r.id} 页面文字不讲出处、不用旧说法、不显示旧岛名`, async ({ page }) => {
    const BAD = /wiki|攻略图|出处|玩家攻略|玩家星球|解包/i;
    for (const is of r.islands) {
      await page.goto(href(r, is));
      await expect(page.locator('#ss-detail-title')).toHaveText(is.name);
      const text = await page.locator('main').innerText();
      expect(text, `${is.name}`).not.toMatch(BAD);
      for (const a of is.aliases ?? []) expect(text.includes(a), `${is.name} 的旧名“${a}”`).toBe(false);
    }
  });
}

// ---------- 选中星屿后，详情和高亮的星屿都露在屏幕上 ----------

/** 详情的标题和第一栏的栏名、地图上高亮的星屿（没有地图时是清单里那一项）都在顶栏和屏幕底边之间。 */
async function expectIslandShown(page, r) {
  await expectFullyShown(page, page.locator('.ss-detail .head'), '详情标题');
  await expectFullyShown(page, page.locator('.ss-detail dt').first(), '详情第一栏');
  const spot = r.has_map ? page.locator('.ss-map a.isl[aria-current] .mk') : page.locator('.ss-list a[aria-current]');
  await expectFullyShown(page, spot, '高亮的星屿');
}
/** 平滑滚动要一点时间。 */
const eventually = (page, r) => expect(() => expectIslandShown(page, r)).toPass({ timeout: 5000 });

// 地图上最靠上和最靠下的星屿（离详情最远、最近）
const edgeIslands = (r) => {
  const ys = [...r.islands].sort((a, b) => a.map_pos.y - b.map_pos.y);
  return [ys[0], ys[ys.length - 1]];
};

for (const r of mapRegions) {
  test(`${r.id} 点地图上的星屿：详情和高亮的星屿都露出来`, async ({ page }) => {
    const errors = watchErrors(page);
    for (const is of edgeIslands(r)) {
      await page.goto(href(r));
      await page.locator(`.ss-map a.isl[data-no="${is.no}"] .mk`).click();
      await expectSelected(page, r, is);
      await eventually(page, r);
    }
    expect(errors).toEqual([]);
  });

  test(`${r.id} 带 island 参数打开：详情和高亮的星屿都在屏幕上`, async ({ page }) => {
    for (const is of r.islands) {
      await page.goto(href(r, is));
      await expectSelected(page, r, is, { url: false });
      await eventually(page, r);
    }
  });
}

test('从清单选中星屿：详情和高亮都露出来', async ({ page }) => {
  // 有地图的区：清单在没选星屿时显示
  const r = mapRegions[0];
  const low = edgeIslands(r)[0];
  await page.goto(href(r));
  await page.locator(`.ss-list a[data-no="${low.no}"]`).click();
  await expectSelected(page, r, low);
  await eventually(page, r);
});

test('从特产搜索结果选中星屿：详情和高亮都露出来', async ({ page }) => {
  const id = [...new Set(regions.flatMap((r) => r.islands.flatMap((is) => is.outputs)))].find((x) =>
    islandsOf(x).length === 1 && !common(x) && items.filter((it) => it.name.includes(itemById.get(x).name)).length === 1);
  const { r, is } = islandsOf(id)[0];
  await page.goto(href(regions.find((x) => x !== r)));
  await search(page).fill(itemById.get(id).name);
  await page.locator('.ss-hits a.go').click();
  await expectSelected(page, r, is);
  await eventually(page, r);
});

test('系统设置了“减少动态效果”时直接跳到详情，不做平滑滚动', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const r = mapRegions[0];
  const is = edgeIslands(r)[0];
  await page.goto(href(r));
  await page.locator(`.ss-map a.isl[data-no="${is.no}"] .mk`).click();
  await expectSelected(page, r, is);
  await expectIslandShown(page, r); // 不等：点完马上就在
});

// ---------- 没有地图的区（正式数据里没有，改数据模拟） ----------

test('没有地图的区：只显示清单和“暂无地图”，和页面其他内容左对齐；从清单选中后详情和高亮都露出来', async ({ page }) => {
  const errors = watchErrors(page);
  const r = await withoutMap(page, regions[regions.length - 1].id);
  await page.goto(href(r));
  await expect(page.locator('.ss-map')).toHaveText('暂无地图');
  await expect(page.locator('.ss-svg')).toHaveCount(0);
  const left = (sel) => page.locator(sel).first().evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().left;
  });
  expect(Math.abs(await left('.ss-nomap') - await left('.ss-tabs a'))).toBeLessThanOrEqual(1);
  const list = page.locator('.ss-list a');
  await expect(list).toHaveText(r.islands.map((is) => is.name));
  for (const a of await list.all()) await expectHitArea(a);
  const is = r.islands[r.islands.length - 1];
  await page.locator(`.ss-list a[data-no="${is.no}"]`).click();
  await expectSelected(page, r, is);
  await eventually(page, r);
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

// ---------- 其他：输入法组字、可点区域等 ----------

test('特产搜索：输入法组字期间不过滤，组字结束后再过滤', async ({ page }) => {
  const id = regions[0].islands[0].outputs[0];
  await page.goto('starsea.html');
  await startComposing(search(page), 'zhuzi');
  await expect(page.locator('.ss-hits')).toBeHidden();
  await endComposing(search(page), itemById.get(id).name);
  await expect(page.locator('.ss-hits .ss-hit').first()).toBeVisible();
  await expect(page.locator('.ss-miss')).toHaveCount(0);
});

test('详情的特产、区域概览里的物品链接：可点区域不小于 44×44', async ({ page }) => {
  for (const r of regions) {
    await page.goto(href(r, r.islands[0]));
    const links = page.locator('.ss-detail .rows li > a, .ss-over .ss-ov-row:not(.ss-fold) .rows li > a');
    // 星海页的数据是打开后才读的：等详情和概览画出来再数（等待式断言，不用固定等待）
    await expect(page.locator('#ss-detail-title')).toHaveText(r.islands[0].name);
    await expect(links.first()).toBeVisible();
    for (const a of await links.all()) await expectHitArea(a);
  }
});
