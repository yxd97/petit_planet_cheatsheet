// 奇异作物布局器的算法（纯函数，不碰页面，测试可以直接引入）。
// 同时培育多种奇异作物：每种作物都不和同种相邻（斜角也算），内部植株周围 8 格的种类尽量多。
//
// 错位数 = 2（4 到 7 种）或 3（8 种及以上）。
// 长边方向的第 x 格、短边方向的第 y 排，种第 (错位数 * y + x) % 种类数 种作物。x、y、作物编号都从 0 开始，作物按点选的先后编号。
// 一定沿长边铺：沿短边铺时各种作物的株数会差很多（如 3×29 的地种 4 种，差到 15 株）。

export const MIN_KINDS = 4; // 任意 2×2 的四格都互相挨着，少于 4 种必有同种相邻
export const MAX_SIDE = 99; // 只为不让浏览器卡住，和游戏的耕地上限无关
export const DEFAULT_SIDE = 6;
export const PARAMS = { crops: 'crops', length: 'length', width: 'width' };

/** 错位数：4 到 7 种是 2，8 种及以上是 3。 */
export const shiftFor = (n) => (n >= 8 ? 3 : 2);

/** 长或宽的输入：1 到 99 的整数返回数字，别的返回 null。 */
export function readSide(s) {
  const t = String(s ?? '').trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= MAX_SIDE ? n : null;
}

/**
 * 铺一块地。kinds 是作物（按点选的先后），length 是横向格数（列），width 是纵向格数（行）。
 * 不到 4 种时返回 null。返回：
 *   cells   width 行 × length 列，每格是一种作物
 *   counts  [{ kind, n }]，按 kinds 的顺序
 *   missing 一株都没种进去的作物（按铺出来的结果判断：3×10 的地种 17 种，格数够也会漏 1 种）
 */
export function plantLayout(kinds, length, width) {
  const n = kinds.length;
  if (n < MIN_KINDS) return null;
  const shift = shiftFor(n);
  const across = length >= width; // 长边横着放
  const tally = new Array(n).fill(0);
  const cells = Array.from({ length: width }, (_, r) => Array.from({ length }, (_, c) => {
    const [x, y] = across ? [c, r] : [r, c];
    const k = (shift * y + x) % n;
    tally[k] += 1;
    return kinds[k];
  }));
  const counts = kinds.map((kind, i) => ({ kind, n: tally[i] }));
  return { cells, counts, missing: counts.filter((c) => c.n === 0).map((c) => c.kind) };
}

/**
 * 从网址参数读选择和长宽。get(名字) 返回参数值或 null（页面里传 getParam）。
 * 不认识的作物、重复的作物、不合法的长宽都忽略，长宽回到默认值。
 */
export function readQuery(get, allKinds) {
  const known = new Set(allKinds);
  const kinds = [...new Set((get(PARAMS.crops) ?? '').split(',').filter((k) => known.has(k)))];
  return {
    kinds,
    length: readSide(get(PARAMS.length)) ?? DEFAULT_SIDE,
    width: readSide(get(PARAMS.width)) ?? DEFAULT_SIDE,
  };
}

/** 选择和长宽写成网址参数（交给 pageHref）。没选、默认值、不合法的值写 null，不出现在网址里。 */
export function queryParams({ kinds, length, width }) {
  const side = (v) => (v == null || v === DEFAULT_SIDE ? null : v);
  return {
    [PARAMS.crops]: kinds.length ? kinds.join(',') : null,
    [PARAMS.length]: side(length),
    [PARAMS.width]: side(width),
  };
}
