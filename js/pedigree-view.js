// 系谱图的画法：花卉图鉴页和染发页共用。推导在 js/breeding.js（纯函数），这里只把推导结果画成 HTML。
// 一棵树：亲本在左、产出在右；节点是圆圈（底色是品质），下面写花色短名。样式在 css/pedigree.css。
// 不从 site.js 取接口（site.js 一引入就改页面），直接引入公共模块。

import { esc, uncertainText } from './util.js';

export const QUALITIES = ['普通', '蓝', '紫', '金'];
/** 品质的说法：普通、蓝品、紫品、金品；没有品质资料时写“品质待确认”。 */
export const qText = (q) => (q === '普通' ? '普通' : q ? `${q}品` : '品质待确认');
export const WARN = '<span class="tag warn">待确认</span>';
/** “待确认”的原因：次要文字。 */
export const why = (note) => `<span class="lab why">${esc(uncertainText(note))}</span>`;

const colorOf = (sp, id) => sp.colors.find((c) => c.id === id);

/** 花色图标（物品图标）。 */
export const flowerImg = (c, size = 32) =>
  `<img src="assets/items/${encodeURIComponent(c.name)}.webp" alt="" width="${size}" height="${size}" loading="lazy">`;

/** 选品种、花色的按钮属性（花卉图鉴页靠它们认出点的是谁）。 */
export const pickAttrs = (sp, c) => `type="button" data-species="${esc(sp.id)}"${c ? ` data-color="${esc(c.id)}"` : ''}`;

/**
 * 画一个节点和它的亲本。on 是选中的花色 id。
 * pick 为 true 时节点是按钮（花卉图鉴页：点了看这个花色）；为 false 时只是图（染发页）。
 */
function ped(sp, n, on, pick) {
  if (n == null) return '<div class="ped"><span class="pn"><span class="pc">?</span><span class="nm none">待确认</span></span></div>';
  const c = colorOf(sp, n.id);
  const cls = `pn${n.ref ? ' ref' : ''}${c.id === on ? ' on' : ''}`;
  const inner = `<span class="pc" data-q="${esc(c.quality ?? '')}">${flowerImg(c, 36)}</span><span class="nm">${esc(c.id)}</span>`;
  const me = pick
    ? `<button class="${cls}" ${pickAttrs(sp, c)} aria-label="${esc(`${c.name}，${qText(c.quality)}`)}"${c.id === on ? ' aria-current="true"' : ''}>${inner}</button>`
    : `<span class="${cls}">${inner}</span>`;
  return n.kids ? `<div class="ped"><div class="kids">${n.kids.map((k) => ped(sp, k, on, pick)).join('')}</div>${me}</div>` : `<div class="ped">${me}</div>`;
}

/** 树里要标“待确认”的原因：哪一步的配方待确认（亲本本身待确认的不算，节点上已经写了）；colors 为 true 时，花色本身待确认的也算。 */
function doubts(sp, root, colors) {
  const notes = [];
  (function walk(n) {
    if (!n) return;
    n.kids?.forEach(walk);
    if (n.recipe?.uncertain && !n.recipe.parents.includes(null)) notes.push(n.recipe.uncertain_note);
    if (colors && colorOf(sp, n.id).uncertain) notes.push(colorOf(sp, n.id).uncertain_note);
  })(root);
  return [...new Set(notes)];
}

/**
 * 一棵树。树里有待确认的东西时在树下面标出来。
 * withWhy：单花色视图，把原因也写出来；花色本身待确认的写在标题下面，这里不重复。
 * pick：节点是不是按钮（见 ped）。不是按钮时整棵树对读屏软件隐藏，另用 stepsText 给出步骤。
 */
export function treeHtml(sp, root, { on = null, withWhy = false, pick = true } = {}) {
  const notes = doubts(sp, root, !withWhy);
  const tree = ped(sp, root, on, pick);
  return `<div class="tree">${pick ? tree : tree.replace('<div class="ped">', '<div class="ped" aria-hidden="true">')}${
    notes.length ? `<p class="tw">${WARN}${withWhy ? notes.map(why).join('') : ''}</p>` : ''}</div>`;
}

/** 给读屏软件念的步骤（系谱图是画出来的）。 */
export const stepsText = (sp, route) => `<ol class="vh">${route.steps.map((s) =>
  `<li>${s.parents.map((p) => p ?? '待确认').join(' + ')} → ${esc(s.child)}（${qText(colorOf(sp, s.child).quality)}）</li>`).join('')}</ol>`;
