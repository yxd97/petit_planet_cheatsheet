// 单测：奇异作物布局的算法（js/crop-layout.js），纯函数，不开页面。
// 期望值不照抄实现的公式，而是用下面几条性质另写的检查来算：
//   1. 同种从不相邻（斜角也算）
//   2. 周围有 8 格的植株，邻居的种类数到上限 min(8, 种类数 - 1)
//   3. 沿长边铺：各种作物的株数之差不超过短边的格数
//   4. 返回的株数和漏掉的种类，和铺出来的图一致
// 范围：1×1 到 30×30，4 到 17 种。再加几处写死的锚：手排的 3×4 图、3×10 的地种 17 种漏 1 种、不到 4 种返回 null。
import { test, expect } from '@playwright/test';
import { plantLayout, readSide } from '../../js/crop-layout.js';

const kindsOf = (n) => Array.from({ length: n }, (_, i) => `作物${i}`);
const NEIGHBOURS = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dy, dx])).filter(([dy, dx]) => dy || dx);

/** 一块地的各种问题，没有问题返回空数组。 */
function problems(n, length, width) {
  const kinds = kindsOf(n);
  const res = plantLayout(kinds, length, width);
  const bad = [];
  const { cells } = res;
  if (cells.length !== width || cells.some((r) => r.length !== length)) return [`${width} 行 ${length} 列的图大小不对`];
  const cap = Math.min(8, n - 1);
  const tally = new Map(kinds.map((k) => [k, 0]));
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < length; x++) {
      tally.set(cells[y][x], (tally.get(cells[y][x]) ?? 0) + 1);
      const around = NEIGHBOURS.map(([dy, dx]) => cells[y + dy]?.[x + dx]).filter((k) => k !== undefined);
      if (around.includes(cells[y][x])) bad.push(`(${x},${y}) 和同种相邻`);
      if (around.length === 8 && new Set(around).size !== cap) bad.push(`(${x},${y}) 周围 ${new Set(around).size} 种，应是 ${cap}`);
    }
  }
  const nums = [...tally.values()];
  if (Math.max(...nums) - Math.min(...nums) > Math.min(length, width)) bad.push(`株数相差 ${Math.max(...nums) - Math.min(...nums)}，超过短边 ${Math.min(length, width)}`);
  if (JSON.stringify(res.counts) !== JSON.stringify(kinds.map((kind) => ({ kind, n: tally.get(kind) })))) bad.push('counts 和图对不上');
  if (JSON.stringify(res.missing) !== JSON.stringify(kinds.filter((k) => tally.get(k) === 0))) bad.push('missing 和图对不上');
  return bad;
}

test('1×1 到 30×30、4 到 17 种：同种不相邻、内部植株的邻居种类到上限、株数差不超过短边、counts 和 missing 与图一致', () => {
  const failed = [];
  for (let n = 4; n <= 17; n++) {
    for (let length = 1; length <= 30; length++) {
      for (let width = 1; width <= 30; width++) {
        const p = problems(n, length, width);
        if (p.length) failed.push(`${n} 种 ${length}×${width}：${p[0]}`);
      }
    }
  }
  expect(failed.slice(0, 10), `共 ${failed.length} 种组合有问题`).toEqual([]);
});

test('沿长边铺：3×29 的地种 4 种，横放竖放结果一样，株数只差 3 以内（沿短边铺会差到 15）', () => {
  const kinds = kindsOf(4);
  const tall = plantLayout(kinds, 3, 29); // 3 列 29 行
  const wide = plantLayout(kinds, 29, 3);
  const spread = (r) => Math.max(...r.counts.map((c) => c.n)) - Math.min(...r.counts.map((c) => c.n));
  expect(spread(tall)).toBeLessThanOrEqual(3);
  expect(spread(wide)).toBeLessThanOrEqual(3);
  // 转个方向看是同一块地
  for (let r = 0; r < 29; r++) for (let c = 0; c < 3; c++) expect(tall.cells[r][c]).toBe(wide.cells[c][r]);
  expect(tall.counts).toEqual(wide.counts);
});

test('锚：手排的 3×4 图（4 种）；3×10 的地种 17 种格数够但漏 1 种；不到 4 种返回 null', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'];
  expect(plantLayout([a, b, c, d], 4, 3).cells).toEqual([
    [a, b, c, d],
    [c, d, a, b],
    [a, b, c, d],
  ]);
  const r = plantLayout(kindsOf(17), 10, 3);
  expect(r.missing).toHaveLength(1);
  expect(r.counts.reduce((s, x) => s + x.n, 0)).toBe(30);
  for (const n of [0, 1, 2, 3]) expect(plantLayout(kindsOf(n), 6, 6), `${n} 种`).toBeNull();
});

test('长宽的输入：1 到 99 的整数收，别的不收', () => {
  for (const [input, want] of [['1', 1], ['6', 6], ['99', 99], [' 12 ', 12], ['0', null], ['100', null], ['-3', null], ['1.5', null], ['', null], ['abc', null], [null, null]]) {
    expect(readSide(input), String(input)).toBe(want);
  }
});
