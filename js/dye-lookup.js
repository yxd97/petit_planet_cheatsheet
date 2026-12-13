// 染发页的查询：每种发色怎么染（单色、混色两条路线）、一朵花供什么颜色和谁混出什么、混色表、网址参数。
// 纯函数，不碰页面；页面代码（js/dye.js）只管控件和显示。测试直接引入本模块（tools/tests/dye-lookup.spec.mjs），所以不从 site.js 取接口。
//
// 数据和机制见 data/README.md 的“dye.json 染发”一节，要点：
// - 一份颜色 = 同一种花放够朵数（counts：普通 30、蓝 3、紫 2、金 1）。每种花只供一种颜色（by_flower[].color）。品质取 flowers.json。
// - 单色：一份目标颜色。能用的花 = 供这个颜色的花，按品质分组（portionOf）。
// - 混色：两份不同的颜色，mixing.pairs 里染出这个发色的每一对是一个组合；每一份能用的花同样用 portionOf。
// - 同一种颜色的两份不算混色，没有资料，不推。没有推荐用花：同一种颜色的花，哪一种都行。
//
// 结构：
// - dyeIndex：建索引，下面的函数都吃它。
// - portionOf：一份某种颜色能用哪些花。singleFor、mixFor、routeCounts：倒查一种发色。
// - flowerInfo：查一朵花。mixHair、mixTable：混色表。searchFlowers：本页搜索。
// - readQuery、queryParams：网址参数（?hair、?route、?pair、?flower）。

import { norm, matchScore } from './util.js';

export const QUALITIES = ['普通', '蓝', '紫', '金'];
/** 网址参数名。 */
export const PARAMS = { hair: 'hair', route: 'route', pair: 'pair', flower: 'flower' };
/** 两条路线：单色、混色。网址里只写 route=mix，单色是默认，不写。 */
export const ROUTES = ['single', 'mix'];
/** 没有查询（空状态）。 */
export const EMPTY = Object.freeze({ hair: null, route: null, pair: null, flower: null });

const pairKey = (a, b) => `${a}|${b}`;

/**
 * 从 dye.json 和 flowers.json 建索引。
 * - hairs：10 种发色（数据的顺序）；colors：混色表里的 9 种颜色（在 pairs 里出现过的，按 hairs 的顺序；没有黑色）。
 * - counts：每种品质一份几朵。
 * - flowerOf：花色全名 → { sp, c }（flowers.json 的品种和花色）。byItem：花色全名 → by_flower 的条目。
 * - resolve：网址、搜索框认的写法 → 花色全名：全名、花色的别名、花色短名 + 品种别名（如“白马齿苋”）。
 * - entries：本页搜索用的 [{ item, sp, c, keys }]，按 flowers.json 的顺序。
 * - pairs：两种颜色（两种顺序都登记）→ mixing.pairs 的那一对。
 */
export function dyeIndex(dye, flowers) {
  const flowerOf = new Map();
  const resolve = new Map();
  const entries = [];
  for (const sp of flowers) {
    for (const c of sp.colors) {
      flowerOf.set(c.name, { sp, c });
      entries.push({ item: c.name, sp, c, keys: [c.name, ...(c.aliases ?? []), ...(sp.aliases ?? []).map((a) => c.id + a)] });
    }
  }
  // 全名优先，其次别名，最后是“短名 + 品种别名”；先登记的不被后面的覆盖
  for (const e of entries) resolve.set(e.item, e.item);
  for (const e of entries) for (const k of e.keys.slice(1)) if (!resolve.has(k)) resolve.set(k, e.item);
  const pairs = new Map();
  for (const p of dye.mixing.pairs) {
    pairs.set(pairKey(...p.colors), p);
    pairs.set(pairKey(p.colors[1], p.colors[0]), p);
  }
  const used = new Set(dye.mixing.pairs.flatMap((p) => p.colors));
  return {
    dye,
    hairs: dye.hair_colors,
    colors: dye.hair_colors.filter((h) => used.has(h)),
    counts: dye.counts,
    flowerOf,
    byItem: new Map(dye.by_flower.map((e) => [e.item, e])),
    resolve,
    entries,
    pairs,
  };
}

/** 两份不同颜色混出的发色。同一种颜色、表里没有的颜色（如黑色）：null。 */
export function mixHair(idx, a, b) {
  return a === b ? null : idx.pairs.get(pairKey(a, b))?.hair ?? null;
}

const qualityOf = (idx, item) => idx.flowerOf.get(item)?.c.quality ?? null;
const qi = (q) => QUALITIES.indexOf(q);

/** 一朵花在名单里的写法：{ item, c, quality, count, uncertain, note }（c 是 flowers.json 的花色，画图标用）。 */
function row(idx, e) {
  return {
    item: e.item,
    c: idx.flowerOf.get(e.item).c,
    quality: qualityOf(idx, e.item),
    count: e.count,
    uncertain: !!e.uncertain,
    note: e.uncertain ? e.uncertain_note ?? null : null,
  };
}

/**
 * 一份 color 能用的花：by_flower 里供这种颜色的花，按品质分组。
 * 返回 [{ quality, count, items: [行] }]：组按品质从低到高，没有花的组不要；count 是这一档一份几朵（counts）；组里按数据的顺序。
 */
export function portionOf(idx, color) {
  const groups = QUALITIES.map((quality) => ({ quality, count: idx.counts[quality], items: [] }));
  for (const e of idx.dye.by_flower) {
    if (e.color === color) groups[qi(qualityOf(idx, e.item))]?.items.push(row(idx, e));
  }
  return groups.filter((g) => g.items.length);
}

/** 倒查单色：一份 hair 能用的花（同 portionOf）。不认识的发色返回 null。 */
export function singleFor(idx, hair) {
  return idx.hairs.includes(hair) ? portionOf(idx, hair) : null;
}

/** 倒查混色：染出 hair 的组合 [[颜色, 颜色], …]，按 mixing.pairs 的顺序，每对两种颜色照数据的顺序。不认识的发色返回 null。 */
export function mixFor(idx, hair) {
  if (!idx.hairs.includes(hair)) return null;
  return idx.dye.mixing.pairs.filter((p) => p.hair === hair).map((p) => [...p.colors]);
}

/** 两条路线各有多少：{ single: 几种花, mix: 几个组合 }。路线切换上写的数。 */
export function routeCounts(idx, hair) {
  return { single: (singleFor(idx, hair) ?? []).reduce((n, g) => n + g.items.length, 0), mix: (mixFor(idx, hair) ?? []).length };
}

/**
 * 查一朵花。item 是花色全名（先用 resolve 认别名）。flowers.json 里没有的返回 null。
 * 返回 { item, sp, c, quality, color, count, mix, uncertain, note }：
 * - color、count：这朵花供的颜色、一份几朵；by_flower 里没有这朵花时都是 null（页面写“暂无资料”）。
 * - mix：[{ with: 颜色, hair, colors }]，配另一份 with 颜色混出 hair，按混色表颜色的顺序；colors 是这一对在数据里的写法（网址用）。
 *   混色表里没有这种颜色（黑色）时是空数组。
 */
export function flowerInfo(idx, item) {
  const f = idx.flowerOf.get(item);
  if (!f) return null;
  const e = idx.byItem.get(item);
  const base = { item, sp: f.sp, c: f.c, quality: f.c.quality };
  if (!e) return { ...base, color: null, count: null, mix: [], uncertain: false, note: null };
  const mix = idx.colors.filter((c) => c !== e.color).map((w) => ({ w, p: idx.pairs.get(pairKey(e.color, w)) }))
    .filter(({ p }) => p).map(({ w, p }) => ({ with: w, hair: p.hair, colors: [...p.colors] }));
  return { ...base, color: e.color, count: e.count, mix, uncertain: !!e.uncertain, note: e.uncertain ? e.uncertain_note ?? null : null };
}

/** 完整的混色表：9 × 9，行列是 idx.colors，格子是发色，对角线是 null。 */
export function mixTable(idx) {
  return idx.colors.map((a) => idx.colors.map((b) => mixHair(idx, a, b)));
}

/** 本页搜索：花名（全名、别名、短名 + 品种别名）。按匹配档次、品质从低到高、数据的顺序。 */
export function searchFlowers(idx, q) {
  const n = norm(q);
  if (!n) return [];
  return idx.entries.map((e, i) => [matchScore(e.keys, n), qi(e.c.quality), i, e]).filter(([s]) => s >= 0)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map(([, , , e]) => e);
}

/**
 * 网址里的组合写法（如“白色 粉色”：网址里是 pair=白色+粉色，读出来加号是空格；也认“白色+粉色”）→ 染出 hair 的那一对，照数据的顺序；
 * 不是染出 hair 的组合时 null。
 */
function readPair(idx, hair, s) {
  const cs = String(s ?? '').split(/[\s+]+/).filter(Boolean);
  if (cs.length !== 2) return null;
  const p = idx.pairs.get(pairKey(cs[0], cs[1]));
  return p && p.hair === hair && cs[0] !== cs[1] ? [...p.colors] : null;
}

/**
 * 从网址参数读查询：{ hair, route, pair, flower }。get(名字) 返回参数值或 null（页面里传 getParam）。不认识的值当作没有：
 * - flower：认全名、别名、短名 + 品种别名，读出来是全名。认得时以它为准，别的参数都不要（查一朵花更具体）。
 * - hair：10 种发色之一，否则是空状态（route、pair 也不要）。
 * - route：'mix' 是混色，别的（含没有）是单色。这条路线是 0 种（数据里现在没有）时换成另一条。
 * - pair：只在混色时读，要是染出这个发色的一对（两种顺序都认），读出来是数据的写法 [颜色, 颜色]；否则 null（混色，还没选组合）。
 */
export function readQuery(get, idx) {
  const f = get(PARAMS.flower);
  const flower = f == null ? null : idx.resolve.get(f.trim()) ?? null;
  if (flower) return { ...EMPTY, flower };
  const hair = get(PARAMS.hair)?.trim();
  if (!idx.hairs.includes(hair)) return { ...EMPTY };
  const n = routeCounts(idx, hair);
  let route = get(PARAMS.route)?.trim() === 'mix' ? 'mix' : 'single';
  if (!n[route]) route = ROUTES.find((r) => n[r]) ?? 'single';
  return { hair, route, pair: route === 'mix' ? readPair(idx, hair, get(PARAMS.pair)) : null, flower: null };
}

/** 查询写成网址参数 { 参数名: 值或 null }，null 表示不写，交给 pageHref 拼网址。单色是默认，不写 route；组合写成“白色 粉色”（网址里是 白色+粉色）。 */
export function queryParams(q) {
  const hair = q.flower ? null : q.hair ?? null;
  const mix = hair && q.route === 'mix';
  return {
    [PARAMS.hair]: hair,
    [PARAMS.route]: mix ? 'mix' : null,
    [PARAMS.pair]: mix && q.pair ? q.pair.join(' ') : null,
    [PARAMS.flower]: q.flower ?? null,
  };
}

/** 要不要杂交：普通花是起点，不用杂交；蓝、紫、金品要杂交才有。 */
export const needsBreeding = (quality) => quality != null && quality !== '普通';
