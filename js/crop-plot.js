// 作物种植网格的画法：果王培育页的插图和奇异作物布局器共用。样式在 css/crop-plot.css。
// 一格写一个物品 id，格子里放真实作物图片（assets/items/<id>.webp）。
// 物品 id 的前缀决定角标和底色：丰硕（+，淡紫）、奇异（*，淡紫）、梦幻果王（五角星，金色，四格合成一块）。
// 幼苗写成“<作物>幼苗”，画成幼苗图标。
// 不从 site.js 取接口（site.js 一引入就改页面），直接引入公共模块。

import { esc } from './util.js';
import { icon } from './icons.js';

// 角标（Lucide 的 plus、asterisk、star）
const SVG = (paths, fill) => `<svg viewBox="0 0 24 24" aria-hidden="true"${fill ? ' class="fill"' : ''}>${paths}</svg>`;
const MARKS = {
  big: SVG('<path d="M5 12h14"/><path d="M12 5v14"/>'),
  odd: SVG('<path d="M12 6v12"/><path d="M17.196 9 6.804 15"/><path d="m6.804 9 10.392 6"/>'),
  king: SVG('<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>', true),
};

/** 一格是什么： plain（普通）、big（丰硕）、odd（奇异）、king（果王）、sprout（幼苗）。 */
function kindOf(id) {
  if (id.startsWith('梦幻果王')) return 'king';
  if (id.startsWith('丰硕')) return 'big';
  if (id.startsWith('奇异')) return 'odd';
  if (id.endsWith('幼苗')) return 'sprout';
  return 'plain';
}

export const cropImg = (id) => `<img src="assets/items/${encodeURIComponent(id)}.webp" alt="" decoding="async">`;
const markHtml = (kind) => (MARKS[kind] ? `<i class="cp-mark">${MARKS[kind]}</i>` : '');

/** 一格的 HTML。style 用来给果王块定位。 */
export function cellHtml(id, style = '') {
  const kind = kindOf(id);
  const body = kind === 'sprout' ? icon('sprout') : cropImg(id);
  return `<span class="cp-cell k-${kind}"${style ? ` style="${style}"` : ''}>${body}${markHtml(kind)}</span>`;
}

/** 给读屏软件念的：一行一句，念出这一行每格是什么。 */
export const rowLines = (cells) => cells.map((r, i) => `第 ${i + 1} 行 ${r.join('、')}`);

/**
 * 一块地。cells 是行的数组，每行是物品 id 的数组。
 * 果王占 2×2：同一个果王 id 在四格里各写一次，画成一块（只在左上角那格画，按网格位置放），其余格子按顺序自动排。
 * label 是这块地的名字（如“种下”），和格子内容一起念给读屏软件。
 * 不给 label 时整块对读屏软件隐藏，由调用方另写按行念的文字（布局器的地可以很大，不宜写成一个 aria-label）。
 * cls 可另加类名（布局器用 fluid）。
 */
export function plotHtml(cells, { label = '', cls = '' } = {}) {
  const cols = cells[0].length;
  const html = [];
  cells.forEach((row, r) => row.forEach((id, c) => {
    if (kindOf(id) !== 'king') { html.push(cellHtml(id)); return; }
    if (cells[r - 1]?.[c] === id || row[c - 1] === id) return; // 不是左上角
    html.push(cellHtml(id, `grid-area:${r + 1}/${c + 1}/span 2/span 2`));
  }));
  const a11y = label
    ? `role="img" aria-label="${esc(`${label}：${cells.length} 行 ${cols} 列。${rowLines(cells).join('；')}`)}"`
    : 'aria-hidden="true"';
  return `<div class="cp-plot${cls ? ` ${cls}` : ''}" style="--cols:${cols}" ${a11y}>${html.join('')}</div>`;
}
