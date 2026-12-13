// 单测：染发页的查询（js/dye-lookup.js），对着正式数据 data/dye.json、data/flowers.json。
// 纯函数，不开浏览器页面；和视口无关，只在“电脑横屏”跑一次。
// 期望值用本文件里按 data/README.md“dye.json 染发”一节的机制另写的一份算（ref*，不用被测模块的函数），
// 再加几处写死的锚（橙色单色 15 种花、混色 7 个组合；黑色单色只有嫣紫小丽花；淡粉雏菊配白色 → 橙色；粉紫罗兰在紫色里），免得自己和自己比。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  PARAMS, ROUTES, EMPTY, dyeIndex, mixHair, portionOf, singleFor, mixFor, routeCounts, flowerInfo, mixTable, searchFlowers, readQuery, queryParams, needsBreeding,
} from '../../js/dye-lookup.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const dye = read('dye');
const flowers = read('flowers');
const idx = dyeIndex(dye, flowers);

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== '电脑横屏', '纯函数，和视口无关');
});

// ---------- 按机制另写的一份 ----------
const Q = ['普通', '蓝', '紫', '金'];
const quality = new Map(flowers.flatMap((s) => s.colors.map((c) => [c.name, c.quality])));
const entry = new Map(dye.by_flower.map((e) => [e.item, e]));
/** 混色表里的颜色：在 pairs 里出现过的，按 hair_colors 的顺序。 */
const COLORS = dye.hair_colors.filter((h) => dye.mixing.pairs.some((p) => p.colors.includes(h)));
const findPair = (a, b) => dye.mixing.pairs.find((p) => (p.colors[0] === a && p.colors[1] === b) || (p.colors[0] === b && p.colors[1] === a)) ?? null;
/** 一份 color：[[品质, 一份几朵, [花]]]，没有花的品质不要。 */
const refPortion = (color) => Q.map((q) => [q, dye.counts[q], dye.by_flower.filter((e) => e.color === color && quality.get(e.item) === q).map((e) => e.item)])
  .filter(([, , items]) => items.length);
const refPairs = (hair) => dye.mixing.pairs.filter((p) => p.hair === hair).map((p) => p.colors);
/** 一朵花配别的颜色：[[别的颜色, 发色]]，按表的顺序。 */
const refMix = (item) => COLORS.filter((c) => c !== entry.get(item).color && findPair(entry.get(item).color, c)).map((c) => [c, findPair(entry.get(item).color, c).hair]);
const shape = (groups) => groups.map((g) => [g.quality, g.count, g.items.map((r) => r.item)]);
const get = (o) => (k) => o[k] ?? null;

test('索引：10 种发色、9 种混色表的颜色；每个花色都认得；数据里的朵数等于这个品质一份的朵数', () => {
  expect(idx.hairs).toEqual(['白色', '红色', '粉色', '紫色', '蓝色', '青色', '绿色', '黄色', '橙色', '黑色']);
  expect(idx.colors).toEqual(idx.hairs.slice(0, 9));
  expect(idx.colors).toEqual(COLORS);
  expect(idx.counts).toEqual({ 普通: 30, 蓝: 3, 紫: 2, 金: 1 });
  expect(idx.flowerOf.size).toBe(93);
  expect(dye.by_flower).toHaveLength(93);
  for (const e of dye.by_flower) {
    expect(idx.flowerOf.has(e.item), e.item).toBe(true);
    expect(e.count, e.item).toBe(dye.counts[quality.get(e.item)]);
    expect(idx.hairs, e.item).toContain(e.color);
  }
});

test('单色：10 种发色都和另算的一致；93 朵花各出现在一种发色里，只出现一次', () => {
  const seen = [];
  for (const hair of idx.hairs) {
    const s = singleFor(idx, hair);
    expect(shape(s), hair).toEqual(refPortion(hair));
    expect(s, `${hair}：singleFor 就是一份这个颜色`).toEqual(portionOf(idx, hair));
    for (const g of s) {
      for (const r of g.items) {
        expect([r.quality, r.count, r.c.name], r.item).toEqual([g.quality, g.count, r.item]);
        seen.push(r.item);
      }
    }
  }
  expect(seen.sort()).toEqual([...entry.keys()].sort());
  expect(singleFor(idx, '金色')).toBeNull();
  expect(portionOf(idx, '金色')).toEqual([]);
});

test('单色：几处写死的锚（橙色 15 种、黑色只有嫣紫小丽花、粉紫罗兰在紫色里）', () => {
  // 橙色：照 data/README.md 的例子
  expect(shape(singleFor(idx, '橙色')).map(([q, n, items]) => [q, n, [...items].sort()])).toEqual([
    ['普通', 30, ['橘朱顶红', '橙小丽花', '橙美人蕉', '橙冰凌花'].sort()],
    ['蓝', 3, ['炽橙向日葵', '炽橙大花马齿苋'].sort()],
    ['紫', 2, ['淡粉向日葵', '炽霞帝王花', '绯粉风铃草', '奶桃小丽花', '玉金美人蕉', '奶桃大花马齿苋'].sort()],
    ['金', 1, ['香槟美人蕉', '霞粉大花马齿苋', '绮霞大花马齿苋'].sort()],
  ]);
  expect(routeCounts(idx, '橙色')).toEqual({ single: 15, mix: 7 });
  expect(shape(singleFor(idx, '黑色'))).toEqual([['紫', 2, ['嫣紫小丽花']]]);
  expect(singleFor(idx, '紫色').find((g) => g.quality === '普通').items.map((r) => r.item)).toContain('粉紫罗兰');
  expect(singleFor(idx, '粉色').flatMap((g) => g.items).map((r) => r.item)).not.toContain('粉紫罗兰');
  // 淡粉雏菊：粉色的蓝品
  expect(singleFor(idx, '粉色').find((g) => g.quality === '蓝').items.map((r) => r.item)).toContain('淡粉雏菊');
});

test('混色：10 种发色的组合和另算的一致，合起来是 36 对；橙色 7 个组合', () => {
  let total = 0;
  for (const hair of idx.hairs) {
    const m = mixFor(idx, hair);
    expect(m, hair).toEqual(refPairs(hair));
    total += m.length;
    expect(routeCounts(idx, hair), hair).toEqual({ single: refPortion(hair).reduce((n, [, , items]) => n + items.length, 0), mix: m.length });
    // 数据如此：每种发色两条路线都有
    expect(routeCounts(idx, hair).single, hair).toBeGreaterThan(0);
    expect(routeCounts(idx, hair).mix, hair).toBeGreaterThan(0);
  }
  expect(total).toBe(36);
  expect(mixFor(idx, '橙色')).toEqual([['白色', '粉色'], ['白色', '黄色'], ['红色', '粉色'], ['红色', '绿色'], ['红色', '黄色'], ['粉色', '绿色'], ['粉色', '黄色']]);
  // 每一份都有花可用
  for (const c of COLORS) expect(portionOf(idx, c).length, c).toBeGreaterThan(0);
  // 两份的花：白色 + 粉色里第一份是白色的 9 种普通花
  expect(shape(portionOf(idx, '白色'))).toEqual([['普通', 30, ['白大花马齿苋', '白百子莲', '白冰凌花', '白风铃草', '白矮牵牛', '白百合', '白雏菊', '白帝王花', '白朱顶红']]]);
  expect(mixFor(idx, '金色')).toBeNull();
  expect(routeCounts(idx, '金色')).toEqual({ single: 0, mix: 0 });
});

test('同一种颜色的两份不推混色；表里没有黑色', () => {
  for (const c of COLORS) expect(mixHair(idx, c, c)).toBeNull();
  expect(mixHair(idx, '白色', '黑色')).toBeNull();
  expect(mixHair(idx, '白色', '粉色')).toBe('橙色');
  expect(mixHair(idx, '粉色', '白色')).toBe('橙色');
});

test('查一朵花：93 朵都和另算的一致', () => {
  for (const sp of flowers) {
    for (const c of sp.colors) {
      const f = flowerInfo(idx, c.name);
      const e = entry.get(c.name);
      expect([f.sp.id, f.c.name, f.quality], c.name).toEqual([sp.id, c.name, c.quality]);
      expect([f.color, f.count, f.uncertain], c.name).toEqual([e.color, e.count, false]);
      expect(f.mix.map((x) => [x.with, x.hair]), c.name).toEqual(refMix(c.name));
      // colors 是数据里这一对的写法（网址用）
      for (const x of f.mix) expect(x.colors, `${c.name} 配 ${x.with}`).toEqual(findPair(e.color, x.with).colors);
    }
  }
  expect(flowerInfo(idx, '不存在')).toBeNull();
});

test('查一朵花：几处写死的锚（淡粉雏菊、嫣紫小丽花、香槟美人蕉）', () => {
  const f = flowerInfo(idx, '淡粉雏菊');
  expect([f.color, f.count, f.quality]).toEqual(['粉色', 3, '蓝']);
  expect(Object.fromEntries(f.mix.map((x) => [x.with, x.hair]))).toEqual({ 白色: '橙色', 红色: '橙色', 紫色: '红色', 蓝色: '紫色', 青色: '紫色', 绿色: '橙色', 黄色: '橙色', 橙色: '红色' });
  expect(f.mix[0]).toEqual({ with: '白色', hair: '橙色', colors: ['白色', '粉色'] });
  // 黑色的花：混色表里没有黑色，没有搭配
  expect(flowerInfo(idx, '嫣紫小丽花')).toEqual(expect.objectContaining({ color: '黑色', count: 2, mix: [] }));
  expect(flowerInfo(idx, '香槟美人蕉')).toEqual(expect.objectContaining({ color: '橙色', count: 1, quality: '金' }));
});

test('数据里没有这朵花、标了待确认（改数据模拟）：查一朵花和一份的名单照样给出', () => {
  const mod = structuredClone(dye);
  mod.by_flower = mod.by_flower.filter((e) => e.item !== '白雏菊');
  Object.assign(mod.by_flower.find((e) => e.item === '粉紫罗兰'), { uncertain: true, uncertain_note: 'color：测试用的原因' });
  const m = dyeIndex(mod, flowers);
  expect(flowerInfo(m, '白雏菊')).toEqual(expect.objectContaining({ color: null, count: null, mix: [], uncertain: false }));
  expect(portionOf(m, '白色').flatMap((g) => g.items).map((r) => r.item)).not.toContain('白雏菊');
  const pv = portionOf(m, '紫色').flatMap((g) => g.items).find((r) => r.item === '粉紫罗兰');
  expect([pv.uncertain, pv.note]).toEqual([true, 'color：测试用的原因']);
  expect([flowerInfo(m, '粉紫罗兰').uncertain, flowerInfo(m, '粉紫罗兰').note]).toEqual([true, 'color：测试用的原因']);
  // 正式数据里没有待确认的条目
  expect(idx.hairs.flatMap((h) => singleFor(idx, h)).flatMap((g) => g.items).filter((r) => r.uncertain)).toEqual([]);
});

test('混色表：9 × 9，对角线空着，两侧一致，36 对都和数据相同', () => {
  const t = mixTable(idx);
  expect(t).toHaveLength(9);
  const seen = new Set();
  for (const [i, a] of COLORS.entries()) {
    expect(t[i]).toHaveLength(9);
    for (const [j, b] of COLORS.entries()) {
      if (i === j) { expect(t[i][j]).toBeNull(); continue; }
      expect(t[i][j], `${a} × ${b}`).toBe(t[j][i]);
      expect(t[i][j]).toBe(findPair(a, b).hair);
      seen.add([a, b].sort().join());
    }
  }
  expect(seen.size).toBe(36);
});

test('网址参数：读写往返（发色 × 路线 × 组合、花）', () => {
  const back = (q) => readQuery(get(Object.fromEntries(Object.entries(queryParams(q)).filter(([, v]) => v != null))), idx);
  for (const hair of idx.hairs) {
    const single = { hair, route: 'single', pair: null, flower: null };
    expect(queryParams(single)).toEqual({ [PARAMS.hair]: hair, [PARAMS.route]: null, [PARAMS.pair]: null, [PARAMS.flower]: null });
    expect(back(single)).toEqual(single);
    expect(back({ hair, route: 'mix', pair: null, flower: null })).toEqual({ hair, route: 'mix', pair: null, flower: null });
    for (const p of refPairs(hair)) {
      const q = { hair, route: 'mix', pair: p, flower: null };
      expect(queryParams(q)).toEqual({ hair, route: 'mix', pair: p.join(' '), flower: null });
      expect(back(q)).toEqual(q);
    }
  }
  for (const e of idx.entries) expect(back({ ...EMPTY, flower: e.item })).toEqual({ ...EMPTY, flower: e.item });
  expect(back(EMPTY)).toEqual(EMPTY);
  expect(queryParams(EMPTY)).toEqual({ hair: null, route: null, pair: null, flower: null });
  // 有花时只写花
  expect(queryParams({ hair: '粉色', route: 'mix', pair: ['白色', '红色'], flower: '粉月季' })).toEqual({ hair: null, route: null, pair: null, flower: '粉月季' });
  expect(ROUTES).toEqual(['single', 'mix']);
});

test('网址参数：别名、组合的几种写法、不合法的值回落到默认', () => {
  const r = (o) => readQuery(get(o), idx);
  const H = (hair, route = 'single', pair = null) => ({ hair, route, pair, flower: null });
  // 花：别名、短名 + 品种别名、前后空白；以花为准；花不认识时看发色
  expect(r({ flower: '香槟雏菊' })).toEqual({ ...EMPTY, flower: '淡粉雏菊' });
  expect(r({ flower: '白马齿苋' })).toEqual({ ...EMPTY, flower: '白大花马齿苋' });
  // 改了正名的两朵金品：旧名、旧短名 + 品种别名都落到新名；新名照旧
  for (const [q, want] of [['黑绒紫罗兰', '雾绒紫罗兰'], ['雾绒紫罗兰', '雾绒紫罗兰'], ['炽霞大花马齿苋', '绮霞大花马齿苋'],
    ['炽霞马齿苋', '绮霞大花马齿苋'], ['绮霞马齿苋', '绮霞大花马齿苋'], ['绮霞大花马齿苋', '绮霞大花马齿苋']]) {
    expect(r({ flower: q }), q).toEqual({ ...EMPTY, flower: want });
  }
  expect(r({ flower: ' 粉月季 ' })).toEqual({ ...EMPTY, flower: '粉月季' });
  expect(r({ flower: '粉月季', hair: '黑色', route: 'mix' })).toEqual({ ...EMPTY, flower: '粉月季' });
  expect(r({ flower: '不存在', hair: '黑色' })).toEqual(H('黑色'));
  // 组合：网址里的加号读出来是空格；也认 %2B 的加号、反过来的顺序；读出来是数据的顺序
  expect(r({ hair: '橙色', route: 'mix', pair: '白色 粉色' })).toEqual(H('橙色', 'mix', ['白色', '粉色']));
  expect(r({ hair: '橙色', route: 'mix', pair: '白色+粉色' })).toEqual(H('橙色', 'mix', ['白色', '粉色']));
  expect(r({ hair: '橙色', route: 'mix', pair: '粉色 白色' })).toEqual(H('橙色', 'mix', ['白色', '粉色']));
  // 不合法的组合：混色、还没选组合
  for (const pair of ['白色 红色', '白色', '白色 白色', '白色 粉色 黄色', '金色 粉色', '', '+']) {
    expect(r({ hair: '橙色', route: 'mix', pair }), pair).toEqual(H('橙色', 'mix'));
  }
  // 路线：只认 mix；没写、乱写的是单色；单色时不读组合
  for (const route of [null, '', 'single', 'MIX', '混色', 'x']) {
    expect(r({ hair: '橙色', route, pair: '白色 粉色' }), String(route)).toEqual(H('橙色'));
  }
  expect(r({ hair: ' 橙色 ', route: ' mix ' })).toEqual(H('橙色', 'mix'));
  // 发色不认识：空状态，路线和组合都不要
  for (const bad of [{}, { hair: '粉' }, { hair: '金色' }, { hair: '' }, { flower: '' }, { flower: '月季' }, { flower: '紫罗兰（品种）' }, { route: 'mix', pair: '白色 粉色' }]) {
    expect(r(bad), JSON.stringify(bad)).toEqual(EMPTY);
  }
});

test('网址参数：某条路线是 0 种时换另一条（改数据模拟）', () => {
  const noMix = structuredClone(dye);
  noMix.mixing.pairs = noMix.mixing.pairs.filter((p) => p.hair !== '橙色');
  const m = dyeIndex(noMix, flowers);
  expect(routeCounts(m, '橙色')).toEqual({ single: 15, mix: 0 });
  expect(readQuery(get({ hair: '橙色', route: 'mix', pair: '白色 粉色' }), m)).toEqual({ hair: '橙色', route: 'single', pair: null, flower: null });
  const noSingle = structuredClone(dye);
  noSingle.by_flower = noSingle.by_flower.filter((e) => e.color !== '黑色');
  const n = dyeIndex(noSingle, flowers);
  expect(routeCounts(n, '黑色').single).toBe(0);
  expect(readQuery(get({ hair: '黑色' }), n)).toEqual({ hair: '黑色', route: 'mix', pair: null, flower: null });
});

test('本页搜索：认别名，按匹配档次、品质排', () => {
  const s = (q) => searchFlowers(idx, q).map((e) => e.item);
  expect(s('')).toEqual([]);
  expect(s('  ')).toEqual([]);
  expect(s('香槟雏菊')).toEqual(['淡粉雏菊']);
  expect(s('香槟')).toEqual(['淡粉雏菊', '香槟美人蕉']); // 都是开头相同，蓝品在金品前面
  expect(s('白马齿苋')).toEqual(['白大花马齿苋']);
  // 改了正名的两朵金品：搜旧名、旧短名 + 品种别名得到新名，新名直接也搜得到
  expect(s('黑绒紫罗兰')).toEqual(['雾绒紫罗兰']);
  expect(s('雾绒紫罗兰')).toEqual(['雾绒紫罗兰']);
  expect(s('炽霞大花马齿苋')).toEqual(['绮霞大花马齿苋']);
  expect(s('炽霞马齿苋')).toEqual(['绮霞大花马齿苋']);
  expect(s('绮霞大花马齿苋')).toEqual(['绮霞大花马齿苋']);
  expect(s('粉月季')[0]).toBe('粉月季');
  expect(s('不存在的花')).toEqual([]);
});

test('要不要杂交：普通花不用', () => {
  expect([needsBreeding('普通'), needsBreeding('蓝'), needsBreeding('紫'), needsBreeding('金'), needsBreeding(null)]).toEqual([false, true, true, true, false]);
});
