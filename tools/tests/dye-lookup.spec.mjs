// 单测：染发页的查询（js/dye-lookup.js），对着正式数据 data/dye.json、data/flowers.json。
// 纯函数，不开浏览器页面；和视口无关，只在“电脑横屏”跑一次。
// 期望值用本文件里按 data/README.md“dye.json 染发”一节的规则另写的一份算（reference），再加几条照染发图手查过的具体结果。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  PARAMS, dyeIndex, mixHair, singleFor, poolOf, mixFor, flowerInfo, mixTable, searchFlowers, readQuery, queryParams, needsBreeding,
} from '../../js/dye-lookup.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const dye = read('dye');
const flowers = read('flowers');
const idx = dyeIndex(dye, flowers);

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== '电脑横屏', '纯函数，和视口无关');
});

// ---------- 按规则另写的一份（不用被测模块的函数） ----------
const quality = new Map(flowers.flatMap((s) => s.colors.map((c) => [c.name, c.quality])));
const entry = new Map(dye.by_flower.map((e) => [e.item, e]));
/** 两种颜色混染的发色：在 pairs 里找，两种顺序都认。 */
const pairHair = (a, b) => dye.mixing.pairs.find((p) => (p.colors[0] === a && p.colors[1] === b) || (p.colors[0] === b && p.colors[1] === a))?.hair ?? null;
const COLORS = dye.mixing.base.map((b) => b.color);
/** 图上点了名、单用的花：by_hair 的 preferred（只有一项时）和 alternatives。 */
const NAMED = dye.by_hair.flatMap((h) => [...(h.preferred.length === 1 ? h.preferred : []), ...h.alternatives].map((x) => ({ hair: h.hair, ...x })));
/** 单染图上点了名的全部花（含“+”搭配里的）：22 种。 */
const ALL_NAMED = [...new Set(dye.by_hair.flatMap((h) => [...h.preferred, ...h.alternatives, ...h.more_combos.flat()].map((x) => x.item)))];
const flat = (s) => [...s.swaps.flatMap((g) => g.items), ...s.named];
const get = (o) => (k) => o[k] ?? null;

test('索引：10 种发色、9 种花的颜色；每个花色都认得', () => {
  expect(idx.hairs).toEqual(['白色', '红色', '粉色', '紫色', '蓝色', '青色', '绿色', '黄色', '橙色', '黑色']);
  expect(idx.colors).toEqual(idx.hairs.slice(0, 9));
  expect(idx.flowerOf.size).toBe(93);
  for (const e of dye.by_flower) expect(idx.flowerOf.has(e.item), e.item).toBe(true);
});

test('单染图点名的 22 种花都在数据里；单用的 20 种，单染的发色和朵数和图一致', () => {
  expect(ALL_NAMED).toHaveLength(22);
  for (const item of ALL_NAMED) expect(entry.has(item), item).toBe(true);
  expect(NAMED).toHaveLength(20);
  for (const n of NAMED) {
    expect(entry.get(n.item)?.single, n.item).toEqual(expect.objectContaining({ hair: n.hair, count: n.count }));
    // 倒查这个发色的单染名单里有它，朵数相同
    expect(flat(singleFor(idx, n.hair)).find((r) => r.item === n.item)?.count, `${n.hair}：${n.item}`).toBe(n.count);
  }
});

test('倒查单染：名单来自 by_flower（不只是 by_hair），普通花按颜色合成一组，要杂交的花各一行', () => {
  for (const hair of idx.hairs) {
    const s = singleFor(idx, hair);
    const want = dye.by_flower.filter((e) => e.single?.hair === hair);
    expect(flat(s).map((r) => r.item).sort(), hair).toEqual(want.map((e) => e.item).sort());
    for (const g of s.swaps) {
      for (const r of g.items) {
        const e = entry.get(r.item);
        expect(e.mix, `${r.item} 能和同色的花互换`).not.toBeNull();
        expect(e.flower_color).toBe(g.color);
        expect(quality.get(r.item)).toBe('普通');
        expect(r.count).toBe(g.count);
      }
    }
    for (const r of s.named) {
      expect(entry.get(r.item).mix, `${r.item} 没有混染资料，不和别的花合并`).toBeNull();
      expect(['蓝', '紫']).toContain(r.quality);
    }
    // 优先用的：by_hair 的 preferred 只有一项时就是它，排在组里第一个；两项的是搭配，不在单染里标
    const bh = dye.by_hair.find((h) => h.hair === hair);
    const pref = flat(s).filter((r) => r.preferred).map((r) => r.item);
    expect(pref, hair).toEqual(bh.preferred.length === 1 ? [bh.preferred[0].item] : []);
    if (pref.length) expect(s.swaps[0].items[0].item).toBe(pref[0]);
  }
});

test('倒查单染：几个发色按图手查', () => {
  const names = (s) => ({ swaps: s.swaps.map((g) => [g.color, g.count, g.items.map((r) => r.item)]), named: s.named.map((r) => [r.item, r.count]) });
  expect(names(singleFor(idx, '粉色'))).toEqual({ swaps: [['粉色', 30, ['粉月季']]], named: [['淡粉雏菊', 3]] });
  expect(names(singleFor(idx, '黑色'))).toEqual({ swaps: [], named: [['嫣紫小丽花', 2]] });
  expect(names(singleFor(idx, '橙色')).named).toEqual([['炽霞帝王花', 2]]);
  expect(names(singleFor(idx, '橙色')).swaps[0][2].sort()).toEqual(['橘朱顶红', '橙冰凌花', '橙小丽花', '橙美人蕉'].sort());
  // 橙色的“优先”是白雏菊 + 黄雏菊一起用，不是单染：两朵都不在橙色的单染名单里
  expect(flat(singleFor(idx, '橙色')).map((r) => r.item)).not.toContain('白雏菊');
  // 紫色：图上点名的两朵紫品各一行；粉紫罗兰在普通花那组里，带待确认
  const purple = singleFor(idx, '紫色');
  expect(purple.named.map((r) => r.item).sort()).toEqual(['黑绒月季', '黑绒百合']);
  expect(purple.swaps[0].items.find((r) => r.item === '粉紫罗兰')).toEqual(expect.objectContaining({ uncertain: true, note: entry.get('粉紫罗兰').uncertain_note }));
  expect(singleFor(idx, '金色')).toBeNull();
});

test('倒查混染：对数、点名的搭配挂到对应的一对上、每种颜色能用的花', () => {
  let total = 0;
  for (const hair of idx.hairs) {
    const m = mixFor(idx, hair);
    expect(m.count).toBe(30);
    const want = dye.mixing.pairs.filter((p) => p.hair === hair);
    expect(m.pairs.map((p) => p.colors)).toEqual(want.map((p) => p.colors));
    total += m.pairs.length;
    expect(m.unmatched, `${hair}：点名的搭配都对得上一对`).toEqual([]);
    // 每个例子的两朵花，颜色正好是这一对，而且和这一对颜色的顺序相同
    for (const p of m.pairs) {
      for (const eg of p.examples) expect(eg.items.map((x) => entry.get(x.item).flower_color)).toEqual(p.colors);
    }
    // 能用的花：这些对里出现的颜色，每种颜色 flower_color 相同、mix 不为 null 的条目；基础花排第一
    const used = COLORS.filter((c) => want.some((p) => p.colors.includes(c)));
    expect(m.pools.map((p) => p.color)).toEqual(used);
    for (const p of m.pools) {
      expect(p.items.map((r) => r.item).sort()).toEqual(dye.by_flower.filter((e) => e.flower_color === p.color && e.mix).map((e) => e.item).sort());
      expect(p.items[0].item).toBe(dye.mixing.base.find((b) => b.color === p.color).item);
    }
  }
  expect(total).toBe(36);
  // 按图手查：橙色的“优先”是白 + 黄；黑色优先紫帝王花 + 黄向日葵，也能紫帝王花 + 红帝王花
  const eg = (hair) => mixFor(idx, hair).pairs.filter((p) => p.examples.length).map((p) => [p.colors, p.examples.map((e) => [e.items.map((x) => x.item), e.preferred])]);
  expect(eg('橙色')).toEqual([[['白色', '黄色'], [[['白雏菊', '黄雏菊'], true]]]]);
  expect(eg('黑色')).toEqual([[['红色', '紫色'], [[['红帝王花', '紫帝王花'], false]]], [['紫色', '黄色'], [[['紫帝王花', '黄向日葵'], true]]]]);
  // 不改数据：by_hair 里图上的写法还是“紫帝王花 + 红帝王花”
  expect(dye.by_hair.find((h) => h.hair === '黑色').more_combos[0].map((x) => x.item)).toEqual(['紫帝王花', '红帝王花']);
  expect(mixFor(idx, '金色')).toBeNull();
});

test('同色的两种花不推混染结果', () => {
  for (const c of COLORS) expect(mixHair(idx, c, c)).toBeNull();
  expect(mixHair(idx, '白色', '黑色')).toBeNull(); // 没有黑色的花
});

test('正查：每个花色按规则（有条目、金品、暂无资料）', () => {
  for (const sp of flowers) {
    for (const c of sp.colors) {
      const f = flowerInfo(idx, c.name);
      const e = entry.get(c.name);
      expect(f.sp.id).toBe(sp.id);
      if (!e) {
        expect(f.status, c.name).toBe(c.quality === '金' ? 'gold' : 'none');
        expect(f.single).toBeNull();
        expect(f.mix).toBeNull();
        continue;
      }
      expect(f.status).toBe('entry');
      expect(f.single).toEqual(e.single);
      expect(f.uncertain).toBe(!!e.uncertain);
      if (!e.mix) {
        expect(f.mix, `${c.name}：没有混染资料`).toBeNull();
        continue;
      }
      // 和另外八种颜色各一对，结果查混染表
      expect(f.mix.map((x) => x.with)).toEqual(COLORS.filter((x) => x !== e.flower_color));
      for (const x of f.mix) expect(x.hair, `${c.name} + ${x.with}`).toBe(pairHair(e.flower_color, x.with));
    }
  }
  // 金品都没有条目；蓝品、紫品只有点了名的 10 朵
  expect(flowers.flatMap((s) => s.colors).filter((c) => c.quality === '金').every((c) => flowerInfo(idx, c.name).status === 'gold')).toBe(true);
  expect(dye.by_flower.filter((e) => quality.get(e.item) !== '普通')).toHaveLength(10);
  expect(flowerInfo(idx, '不存在')).toBeNull();
});

test('正查：几朵花按图手查', () => {
  const pick = (f) => ({ status: f.status, single: f.single && [f.single.hair, f.single.count], mix: f.mix && Object.fromEntries(f.mix.map((x) => [x.with, x.hair])) });
  expect(pick(flowerInfo(idx, '淡粉雏菊'))).toEqual({ status: 'entry', single: ['粉色', 3], mix: null });
  expect(pick(flowerInfo(idx, '白雏菊'))).toEqual({ status: 'entry', single: ['白色', 30],
    mix: { 红色: '粉色', 粉色: '橙色', 紫色: '粉色', 蓝色: '青色', 青色: '蓝色', 绿色: '青色', 黄色: '橙色', 橙色: '粉色' } });
  // 红帝王花：图上“同色替换”的例子，混染时等同于红朱顶红
  expect(pick(flowerInfo(idx, '红帝王花')).mix).toEqual(pick(flowerInfo(idx, '红朱顶红')).mix);
  expect(pick(flowerInfo(idx, '香槟美人蕉'))).toEqual({ status: 'gold', single: null, mix: null });
  expect(pick(flowerInfo(idx, '奶桃帝王花'))).toEqual({ status: 'none', single: null, mix: null });
  const pv = flowerInfo(idx, '粉紫罗兰');
  expect([pv.uncertain, pv.note, pv.flowerColor]).toEqual([true, 'flower_color：颜色还没在游戏里确认，可能是粉色', '紫色']);
});

test('混染表：9 × 9，对角线空着，两侧一致，36 对都和数据相同', () => {
  const t = mixTable(idx);
  expect(t).toHaveLength(9);
  const seen = new Set();
  for (const [i, a] of COLORS.entries()) {
    expect(t[i]).toHaveLength(9);
    for (const [j, b] of COLORS.entries()) {
      if (i === j) { expect(t[i][j]).toBeNull(); continue; }
      expect(t[i][j], `${a} × ${b}`).toBe(t[j][i]);
      expect(t[i][j]).toBe(pairHair(a, b));
      expect(idx.hairs).toContain(t[i][j]);
      seen.add([a, b].sort().join());
    }
  }
  expect(seen.size).toBe(36);
});

test('网址参数：读写往返、别名、不合法的值', () => {
  for (const hair of idx.hairs) {
    expect(queryParams({ hair, flower: null })).toEqual({ [PARAMS.hair]: hair, [PARAMS.flower]: null });
    expect(readQuery(get(queryParams({ hair, flower: null })), idx)).toEqual({ hair, flower: null });
  }
  for (const e of idx.entries) expect(readQuery(get(queryParams({ hair: null, flower: e.item })), idx)).toEqual({ hair: null, flower: e.item });
  // 别名、短名 + 品种别名、前后空白
  expect(readQuery(get({ flower: '香槟雏菊' }), idx)).toEqual({ hair: null, flower: '淡粉雏菊' });
  expect(readQuery(get({ flower: '白马齿苋' }), idx)).toEqual({ hair: null, flower: '白大花马齿苋' });
  expect(readQuery(get({ flower: ' 粉月季 ', hair: null }), idx)).toEqual({ hair: null, flower: '粉月季' });
  // 两个都给：以花为准；花不认识时看发色
  expect(readQuery(get({ flower: '粉月季', hair: '黑色' }), idx)).toEqual({ hair: null, flower: '粉月季' });
  expect(readQuery(get({ flower: '不存在', hair: '黑色' }), idx)).toEqual({ hair: '黑色', flower: null });
  // 不认识的当作没有
  for (const bad of [{}, { hair: '粉' }, { hair: '金色' }, { hair: '' }, { flower: '' }, { flower: '月季' }, { flower: '紫罗兰（品种）' }]) {
    expect(readQuery(get(bad), idx), JSON.stringify(bad)).toEqual({ hair: null, flower: null });
  }
  expect(queryParams({ hair: null, flower: null })).toEqual({ hair: null, flower: null });
  expect(queryParams({ hair: '粉色', flower: '粉月季' })).toEqual({ hair: null, flower: '粉月季' });
});

test('本页搜索：认别名，按匹配档次、品质排', () => {
  const s = (q) => searchFlowers(idx, q).map((e) => e.item);
  expect(s('')).toEqual([]);
  expect(s('  ')).toEqual([]);
  expect(s('香槟雏菊')).toEqual(['淡粉雏菊']);
  expect(s('香槟')).toEqual(['淡粉雏菊', '香槟美人蕉']); // 都是开头相同，蓝品在金品前面
  expect(s('白马齿苋')).toEqual(['白大花马齿苋']);
  expect(s('粉月季')[0]).toBe('粉月季');
  expect(s('不存在的花')).toEqual([]);
});

test('要不要杂交：普通花不用', () => {
  expect([needsBreeding('普通'), needsBreeding('蓝'), needsBreeding('紫'), needsBreeding('金'), needsBreeding(null)]).toEqual([false, true, true, true, false]);
});

test('poolOf：没有花的颜色（黑色）是空的', () => {
  expect(poolOf(idx, '黑色')).toEqual([]);
});
