// 染发页的查询：倒查（一种发色用哪些花）、正查（一朵花能染什么）、混染表、网址参数。纯函数，不碰页面；
// 页面代码（js/dye.js）只管控件和显示。测试直接引入本模块（tools/tests/dye-lookup.spec.mjs），所以不从 site.js 取接口。
//
// 数据的用法见 data/README.md 的“dye.json 染发”一节，要点：
// - 倒查单染：名单从 by_flower[].single 取（不是 by_hair，它没有按同色互换推出来的普通花）。
// - 普通花（mix 不为 null）同色可以互换：按花的颜色和朵数合成一组。蓝品、紫品（mix 为 null）各自一行。
// - by_hair 的 preferred 只有一项时，那朵花是“优先用的”；有两项时和 more_combos 一样，是两种花一起用的搭配，
//   不算单染，挂到混染表里对应的那一对上当例子。
// - 混染：mixing.pairs 里的一对颜色；每种颜色能用的花是 flower_color 为这个颜色、mix 不为 null 的条目。
//   同一种颜色的两种花一起放没有资料，不推。
// - by_flower 里没有条目的花色：金品是挑染用的（本站暂未收录），其余是暂无资料。

import { norm, matchScore } from './util.js';

export const QUALITIES = ['普通', '蓝', '紫', '金'];
/** 网址参数名：?hair=粉色（倒查）、?flower=淡粉雏菊（正查）。 */
export const PARAMS = { hair: 'hair', flower: 'flower' };

const pairKey = (a, b) => `${a}|${b}`;

/**
 * 从 dye.json 和 flowers.json 建索引。
 * - hairs：10 种发色（按数据的顺序）；colors：混染表的 9 种花的颜色（按表的顺序）。
 * - flowerOf：花色全名 → { sp, c }（flowers.json 的品种和花色）。
 * - byItem：花色全名 → by_flower 的条目。
 * - resolve：网址、搜索框认的写法 → 花色全名：全名、花色的别名、花色短名 + 品种别名（如“白马齿苋”）。
 * - entries：本页搜索用的 [{ item, sp, c, keys }]，按 flowers.json 的顺序。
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
    pairs.set(pairKey(...p.colors), p.hair);
    pairs.set(pairKey(p.colors[1], p.colors[0]), p.hair);
  }
  return {
    dye,
    hairs: dye.hair_colors,
    colors: dye.mixing.base.map((b) => b.color),
    flowerOf,
    byItem: new Map(dye.by_flower.map((e) => [e.item, e])),
    resolve,
    entries,
    pairs,
  };
}

/** 两种颜色的花各放 count_each 朵，染出的发色。同一种颜色、不认识的颜色：null。 */
export function mixHair(idx, a, b) {
  return a === b ? null : idx.pairs.get(pairKey(a, b)) ?? null;
}

const qualityOf = (idx, item) => idx.flowerOf.get(item)?.c.quality ?? null;
const qi = (q) => QUALITIES.indexOf(q);
/** 依据是不是推出来的（按花色推测）：1 是，0 不是。倒查时这种排在同一品质的后面。 */
const inferred = (r) => Number(r.basis === '按花色推测');

/** 一朵花在名单里的写法。 */
function row(idx, e, preferred) {
  return {
    item: e.item,
    count: e.single?.count ?? null,
    quality: qualityOf(idx, e.item),
    preferred,
    basis: e.single?.basis ?? null,
    uncertain: !!e.uncertain,
    note: e.uncertain ? e.uncertain_note ?? null : null,
  };
}

/**
 * 倒查单染：能单独染出 hair 的花。返回 { swaps, named }：
 * - swaps：能互换的普通花，按（花的颜色，朵数）分组：[{ color, count, items: [行] }]。优先用的排在组里最前，其余按数据的顺序。
 * - named：要杂交才有的花（蓝品、紫品），一朵一行：[行]。优先用的在前，再按品质从低到高；同一品质里依据是“按花色推测”的排在后面
 *   （图上写明、游戏里确认的在前），其余按数据的顺序。
 * 行：{ item, count, quality, preferred, basis, uncertain, note }（basis 是单染的依据，见 data/README.md）。
 * 不认识的发色返回 null。
 */
export function singleFor(idx, hair) {
  const bh = idx.dye.by_hair.find((h) => h.hair === hair);
  if (!bh) return null;
  const preferred = new Set(bh.preferred.length === 1 ? [bh.preferred[0].item] : []);
  const swaps = [];
  const named = [];
  for (const e of idx.dye.by_flower) {
    if (e.single?.hair !== hair) continue;
    const r = row(idx, e, preferred.has(e.item));
    if (e.mix && e.flower_color) {
      let g = swaps.find((s) => s.color === e.flower_color && s.count === r.count);
      if (!g) swaps.push(g = { color: e.flower_color, count: r.count, items: [] });
      g.items.push(r);
    } else {
      named.push(r);
    }
  }
  for (const g of swaps) g.items.sort((a, b) => Number(b.preferred) - Number(a.preferred));
  named.sort((a, b) => Number(b.preferred) - Number(a.preferred) || qi(a.quality) - qi(b.quality) || inferred(a) - inferred(b));
  // 有优先用的花的组排在前面
  swaps.sort((a, b) => Number(b.items[0].preferred) - Number(a.items[0].preferred));
  return { swaps, named };
}

/**
 * 某种颜色的花里能参加混染的：flower_color 是这个颜色、mix 不为 null 的条目。混染表里这个颜色的基础花排第一，其余按数据的顺序。
 * 返回 [行]（count 是单染的朵数，混染时用不到）。
 */
export function poolOf(idx, color) {
  const base = idx.dye.mixing.base.find((b) => b.color === color)?.item;
  return idx.dye.by_flower.filter((e) => e.flower_color === color && e.mix)
    .sort((a, b) => Number(b.item === base) - Number(a.item === base)).map((e) => row(idx, e, false));
}

/**
 * 倒查混染：染出 hair 的颜色搭配。返回 { count, pairs, pools, unmatched }：
 * - count：每种花放几朵（mixing.count_each）。
 * - pairs：[{ colors: [颜色, 颜色], examples: [{ items: [{ item, count }], preferred }] }]，按混染表的顺序。
 *   examples 是 by_hair 点名的搭配（preferred 两项的那一组 preferred 为 true；more_combos 为 false），按两朵花的颜色挂到对应的一对上，
 *   两朵花按这一对颜色的顺序排。
 * - pools：这些对里出现的每种颜色能用的花：[{ color, items: [行] }]，按混染表颜色的顺序。
 * - unmatched：点名的搭配里对不上任何一对的（数据正常时为空）。
 * 不认识的发色返回 null。
 */
export function mixFor(idx, hair) {
  const bh = idx.dye.by_hair.find((h) => h.hair === hair);
  if (!bh) return null;
  const pairs = idx.dye.mixing.pairs.filter((p) => p.hair === hair).map((p) => ({ colors: [...p.colors], examples: [] }));
  const combos = [
    ...(bh.preferred.length === 2 ? [{ items: bh.preferred, preferred: true }] : []),
    ...bh.more_combos.map((items) => ({ items, preferred: false })),
  ];
  const unmatched = [];
  for (const combo of combos) {
    const cs = combo.items.map((x) => idx.byItem.get(x.item)?.flower_color ?? null);
    const p = pairs.find((q) => cs[0] && cs[1] && ((q.colors[0] === cs[0] && q.colors[1] === cs[1]) || (q.colors[0] === cs[1] && q.colors[1] === cs[0])));
    // 例子里两朵花的顺序跟着这一对颜色的顺序（如“红色 + 紫色”下面写“红帝王花 + 紫帝王花”）
    if (p) p.examples.push({ ...combo, items: [...combo.items].sort((x, y) => p.colors.indexOf(idx.byItem.get(x.item).flower_color) - p.colors.indexOf(idx.byItem.get(y.item).flower_color)) });
    else unmatched.push(combo);
  }
  const used = new Set(pairs.flatMap((p) => p.colors));
  const pools = idx.colors.filter((c) => used.has(c)).map((color) => ({ color, items: poolOf(idx, color) }));
  return { count: idx.dye.mixing.count_each, pairs, pools, unmatched };
}

/**
 * 正查：一朵花能染什么。item 是花色全名（先用 resolve 认别名）。flowers.json 里没有的返回 null。
 * 返回 { item, sp, c, quality, status, flowerColor, single, mix, uncertain, note }：
 * - status：'entry' 有资料；'gold' 金品（挑染用，本站暂未收录）；'none' 暂无资料。
 * - single：by_flower 的 single（{ hair, count, basis }）或 null。
 * - mix：[{ with: 颜色, hair }]，它和另外八种颜色的花各 count_each 朵染出什么，按混染表的顺序；没有混染资料时 null。
 */
export function flowerInfo(idx, item) {
  const f = idx.flowerOf.get(item);
  if (!f) return null;
  const e = idx.byItem.get(item);
  const base = { item, sp: f.sp, c: f.c, quality: f.c.quality };
  if (!e) return { ...base, status: f.c.quality === '金' ? 'gold' : 'none', flowerColor: null, single: null, mix: null, uncertain: false, note: null };
  const mix = e.mix && e.flower_color
    ? idx.colors.filter((c) => c !== e.flower_color).map((c) => ({ with: c, hair: mixHair(idx, e.flower_color, c) }))
    : null;
  return { ...base, status: 'entry', flowerColor: e.flower_color, single: e.single ?? null, mix, uncertain: !!e.uncertain, note: e.uncertain ? e.uncertain_note ?? null : null };
}

/** 完整的混染表：9 × 9，行列是花的颜色（idx.colors 的顺序），格子是发色，对角线是 null。 */
export function mixTable(idx) {
  return idx.colors.map((a) => idx.colors.map((b) => mixHair(idx, a, b)));
}

/** 本页搜索：花名（全名、别名、短名 + 品种别名）。q 先 norm。按匹配档次、品质从低到高、数据的顺序。 */
export function searchFlowers(idx, q) {
  const n = norm(q);
  if (!n) return [];
  return idx.entries.map((e, i) => [matchScore(e.keys, n), qi(e.c.quality), i, e]).filter(([s]) => s >= 0)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map(([, , , e]) => e);
}

/**
 * 从网址参数读查询：{ hair, flower }，最多一项不为 null。get(名字) 返回参数值或 null（页面里传 getParam）。
 * - flower：认全名、别名、短名 + 品种别名，读出来是全名；不认识的当作没有。
 * - hair：10 种发色之一，否则当作没有。
 * - 两个都给了而且都认识时，以 flower 为准（正查更具体）。
 */
export function readQuery(get, idx) {
  const f = get(PARAMS.flower);
  const flower = f == null ? null : idx.resolve.get(f.trim()) ?? null;
  if (flower) return { hair: null, flower };
  const h = get(PARAMS.hair);
  return { hair: h != null && idx.hairs.includes(h.trim()) ? h.trim() : null, flower: null };
}

/** 查询写成网址参数：{ hair, flower }，null 表示不写。交给 pageHref 拼网址。 */
export function queryParams(q) {
  return { [PARAMS.hair]: q.flower ? null : q.hair ?? null, [PARAMS.flower]: q.flower ?? null };
}

/** 要不要杂交：普通花是起点，不用杂交；蓝、紫、金品要杂交才有。 */
export const needsBreeding = (quality) => quality != null && quality !== '普通';
