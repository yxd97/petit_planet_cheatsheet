// 星海地图页：地图（数量、坐标换算、标签不重叠、可点区域）、星屿详情、特产搜索、网址参数、物品小卡跳转、没有地图的区。
// 期望值都从 data/*.json 读，不写死。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, expectNoHScroll, expectHitArea, params, startComposing, endComposing, expectFullyShown } from './helpers.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../../data/${f}.json`, import.meta.url), 'utf8'));
const regions = read('starsea');
const items = read('items');
const names = read('names');
const itemById = new Map(items.map((it) => [it.id, it]));

const mapRegions = regions.filter((r) => r.has_map);
const noMapRegion = regions.find((r) => !r.has_map);
const common = (id) => regions.some((r) => r.overview.some((o) => o.label === '通用产出' && o.items.includes(id)));
const islandsOf = (id) => regions.flatMap((r) => r.islands.filter((is) => is.outputs.includes(id)).map((is) => ({ r, is })));
const onStarsea = (id) => islandsOf(id).length > 0 || regions.some((r) => r.overview.some((o) => o.items.includes(id)));
const href = (r, is) => `starsea.html?region=${encodeURIComponent(r.id)}${is ? `&island=${is.no}` : ''}`;

/** 断言当前选中的是这个星屿：网址、区标签、地图或清单的高亮、详情标题。 */
async function expectSelected(page, r, is, { url = true } = {}) {
  if (url) await expect.poll(() => params(page)).toMatchObject({ region: r.id, island: String(is.no) });
  await expect(page.locator('.ss-tabs a[aria-current]')).toHaveText(r.name);
  const sel = r.has_map ? `.ss-map a.isl[data-no="${is.no}"]` : `.ss-list a[data-no="${is.no}"]`;
  await expect(page.locator(sel)).toHaveAttribute('aria-current', '');
  await expect(page.locator('.ss-map a.isl[aria-current], .ss-list a[aria-current]')).toHaveCount(r.has_map ? 2 : 1);
  await expect(page.locator('#ss-detail-title')).toHaveText(is.name);
}

const box = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };

for (const r of mapRegions) {
  test(`${r.id} 地图：星屿数、坐标换算`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(href(r));
    const isl = page.locator('.ss-map a.isl');
    await expect(isl).toHaveCount(r.islands.length);
    const svg = page.locator('.ss-svg');
    const t = await svg.evaluate((s) => ({ ...s.dataset, box: (({ x, y }) => ({ x, y }))(s.getBoundingClientRect()) }));
    const [ox, oy, sx, sy] = [t.ox, t.oy, t.sx, t.sy].map(Number);
    expect(sx / sy, '横纵按原图地图框的比例缩放，不拉伸').toBeCloseTo(r.map.aspect, 3);
    for (const is of r.islands) {
      const b = await page.locator(`.ss-map a.isl[data-no="${is.no}"] .mk`).boundingBox();
      const cx = b.x + b.width / 2 - t.box.x;
      const cy = b.y + b.height / 2 - t.box.y;
      expect(Math.abs((cx - ox) / sx - is.map_pos.x), `${is.name} x`).toBeLessThan(0.005);
      expect(Math.abs((cy - oy) / sy - is.map_pos.y), `${is.name} y`).toBeLessThan(0.005);
      await expect(page.locator(`.ss-map a.isl[data-no="${is.no}"] .no`)).toHaveText(String(is.no));
    }
    // 中心星球画在 map.center
    const pb = await page.locator('.ss-map .planet circle').boundingBox();
    expect(Math.abs((pb.x + pb.width / 2 - t.box.x - ox) / sx - r.map.center.x), '星球 x').toBeLessThan(0.005);
    expect(Math.abs((pb.y + pb.height / 2 - t.box.y - oy) / sy - r.map.center.y), '星球 y').toBeLessThan(0.005);
    // 阶段、推荐先去的样式
    for (const is of r.islands) {
      const cls = await page.locator(`.ss-map a.isl[data-no="${is.no}"]`).getAttribute('class');
      expect(cls.includes('s2'), `${is.name} 阶段样式`).toBe(is.stage === '2阶段');
      expect(cls.includes('rec'), `${is.name} 推荐先去样式`).toBe(!!is.recommended);
    }
    await expect(page.locator('.ss-legend li')).toHaveCount(3);
    expect(errors).toEqual([]);
  });

  test(`${r.id} 地图：可点区域、标签不重叠、编号和名字对得上、无横向滚动`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(href(r));
    await page.waitForLoadState('networkidle');
    const isl = page.locator('.ss-map a.isl');
    await expect(isl).toHaveCount(r.islands.length);
    const hits = page.locator('.ss-svg .hits rect');
    await expect(hits).toHaveCount(r.islands.length);
    for (const h of await hits.all()) await expectHitArea(h);

    // 每个星屿圆圈的中心点，点到的是它自己（可点区域没被别的星屿盖住）
    const own = await page.evaluate(() => [...document.querySelectorAll('.ss-map a.isl')].map((a) => {
      a.querySelector('.mk').scrollIntoView({ block: 'center' }); // elementFromPoint 只认视口里的点
      const b = a.querySelector('.mk').getBoundingClientRect();
      return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('a.isl') === a;
    }));
    expect(own.every(Boolean), '圆圈中心被别的星屿盖住').toBe(true);

    // 标签（名字）、星屿圆圈、中心星球的外接框两两不相交
    const boxes = await page.evaluate(() => [...document.querySelectorAll('.ss-map .lbl, .ss-map .mk, .ss-map .planet')]
      .map((el) => { const b = el.getBoundingClientRect(); return { t: el.textContent || el.getAttribute('class'), x: b.x, y: b.y, w: b.width, h: b.height }; }));
    expect(boxes.length).toBeGreaterThanOrEqual(r.islands.length);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(hit, `重叠：${a.t} 和 ${b.t}`).toBe(false);
      }
    }
    // 标签都在地图里
    const svgBox = await page.locator('.ss-svg').boundingBox();
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(svgBox.x - 0.5);
      expect(b.x + b.w).toBeLessThanOrEqual(svgBox.x + svgBox.width + 0.5);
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
    await expectNoHScroll(page);
    expect(errors).toEqual([]);
  });
}

test('点星屿：详情列出全部产出，带限定词；只见于玩家攻略的产出当普通产出显示，不标出处', async ({ page }) => {
  const errors = watchErrors(page);
  // 选一个既有限定词、又有只见于玩家攻略的产出的星屿
  const pick = mapRegions.flatMap((r) => r.islands.map((is) => ({ r, is })))
    .find(({ is }) => (is.output_notes ?? []).some((n) => n.only_refs) && (is.output_notes ?? []).some((n) => n.qualifier));
  const { r, is } = pick;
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
  await expect(page.locator('.ss-detail')).not.toContainText('玩家攻略');
  await expect(page.locator('.ss-detail .ss-dl dt')).toHaveText(['产出', '生物', '阶段']);
  await expect(page.locator('.ss-detail')).toContainText(is.creatures.join('、'));
  await expect(page.locator('.ss-detail')).toContainText(is.stage);
  await expect(page.locator('.ss-detail .tag.key')).toHaveCount(is.recommended ? 1 : 0);

  // 点产出弹物品小卡
  await outs.first().click();
  await expect(page.locator('dialog.itemcard h2')).toContainText(itemById.get(is.outputs[0]).name);
  expect(errors).toEqual([]);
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
  await expect(hit).not.toContainText('玩家攻略');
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
  await expect(page.locator('.ss-tabs a[aria-current]')).toHaveText(islandsOf(many.id)[0].r.name);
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

// ---------- 没有地图的区、区域概览 ----------

test(`${noMapRegion.id} 只显示清单和“暂无地图”`, async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(href(noMapRegion));
  await expect(page.locator('.ss-map')).toHaveText('暂无地图');
  await expect(page.locator('.ss-svg')).toHaveCount(0);
  const list = page.locator('.ss-list a');
  await expect(list).toHaveText(noMapRegion.islands.map((is) => is.name));
  for (const a of await list.all()) await expectHitArea(a);
  const is = noMapRegion.islands[1];
  await list.nth(1).click();
  await expectSelected(page, noMapRegion, is);
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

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
  // 没有地图的区：高亮在清单里
  const is = noMapRegion.islands[noMapRegion.islands.length - 1];
  await page.goto(href(noMapRegion));
  await page.locator(`.ss-list a[data-no="${is.no}"]`).click();
  await expectSelected(page, noMapRegion, is);
  await eventually(page, noMapRegion);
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

// ---------- 其他：输入法组字、可点区域等 ----------

test(`${noMapRegion.id} 的“暂无地图”和页面其他内容左对齐`, async ({ page }) => {
  await page.goto(href(noMapRegion));
  const left = (sel) => page.locator(sel).first().evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().left;
  });
  expect(Math.abs(await left('.ss-nomap') - await left('.ss-tabs a'))).toBeLessThanOrEqual(1);
});

test('特产搜索：输入法组字期间不过滤，组字结束后再过滤', async ({ page }) => {
  const id = regions[0].islands[0].outputs[0];
  await page.goto('starsea.html');
  await startComposing(search(page), 'zhuzi');
  await expect(page.locator('.ss-hits')).toBeHidden();
  await endComposing(search(page), itemById.get(id).name);
  await expect(page.locator('.ss-hits .ss-hit').first()).toBeVisible();
  await expect(page.locator('.ss-miss')).toHaveCount(0);
});

test('详情的产出、区域概览里的物品链接：可点区域不小于 44×44', async ({ page }) => {
  for (const r of regions) {
    await page.goto(href(r, r.islands[0]));
    const links = page.locator('.ss-detail .rows li > a, .ss-over .ss-ov-row:not(.ss-fold) .rows li > a');
    // 星海页的数据是打开后才读的：等详情和概览画出来再数（等待式断言，不用固定等待）
    await expect(page.locator('#ss-detail-title')).toHaveText(r.islands[0].name);
    await expect(links.first()).toBeVisible();
    for (const a of await links.all()) await expectHitArea(a);
  }
});
