// 花卉图鉴页（数据库页）：一个品种一张系谱图，亲本在左、产出在右；点花色只看它自己的系谱。
// 杂交的规则和种植布局不在这里，在花卉杂交攻略页（breeding.html）。
// 网址参数（见 site/README.md）：
//   ?species=<品种 id>&color=<花色 id>  定位到品种和花色；选的时候网址跟着改，能直接分享
//   ?flower=<物品 id>                  物品小卡用：花色全名定位到花色；品种物品 id 定位到品种
//   ?section=<旧的攻略节 id>            攻略搬走以前的链接：转到花卉杂交攻略页

import { loadData, itemLink, icon, esc, getParam, pageHref, uncertainText, norm, matchScore, onInput, clearable, headBottom, scrollToEl } from './site.js';
import { routeFor, alternatives, pedigree } from './breeding.js';

if (getParam('section')) location.replace(pageHref('breeding'));

const QUALITIES = ['普通', '蓝', '紫', '金'];
const qText = (q) => (q === '普通' ? '普通' : q ? `${q}品` : '品质待确认');
const qi = (c) => QUALITIES.indexOf(c.quality);
const WARN = '<span class="tag warn">待确认</span>';
/** “待确认”的原因：次要文字。 */
const why = (note) => `<span class="lab why">${esc(uncertainText(note))}</span>`;
const MAX_HITS = 12;
// “用途”表取自花卉原始攻略稿的这一节
const USES_SECTION = '攻略图-杂交花先留株，再摘花';

const flowers = await loadData('flowers');

const main = document.getElementById('main');
const bySpecies = new Map(flowers.map((s) => [s.id, s]));
const colorOf = (sp, id) => sp.colors.find((c) => c.id === id);
// 花色全名和别名（= 物品 id、旧名）→ [品种, 花色]
const byFullName = new Map(flowers.flatMap((s) => s.colors.flatMap((c) => [c.name, ...(c.aliases ?? [])].map((n) => [n, [s, c]]))));

const state = { sp: null, color: null };

// ---------- 小部件 ----------

const flowerImg = (c, size = 32) =>
  `<img src="assets/items/${encodeURIComponent(c.name)}.webp" alt="" width="${size}" height="${size}" loading="lazy">`;
const speciesImg = (s, size = 32) =>
  `<img src="assets/flowers/${encodeURIComponent(s.id)}.webp" alt="" width="${size}" height="${size}">`;
const pickAttrs = (sp, c) => `type="button" data-species="${esc(sp.id)}"${c ? ` data-color="${esc(c.id)}"` : ''}`;

/** 配方里的一个花色：图标 + 短名，点了看它的系谱。id 为 null 时是“待确认”。 */
function fl(sp, id) {
  if (id == null) return '<span class="fl none">待确认</span>';
  const c = colorOf(sp, id);
  return `<button class="fl" ${pickAttrs(sp, c)}>${flowerImg(c)}<span class="lnk">${esc(c.id)}</span></button>`;
}

/** 一条配方：亲本 + 亲本 → 产出（品质）。 */
function equation(sp, r) {
  return `<span class="eq">${fl(sp, r.parents[0])}+${fl(sp, r.parents[1])}${icon('arrow')}${fl(sp, r.child)}<span class="lab">${qText(colorOf(sp, r.child).quality)}</span>${r.uncertain ? WARN : ''}</span>`;
}

// ---------- 系谱图 ----------

/** 画一个节点和它的亲本。on 是选中的花色 id。 */
function ped(sp, n, on) {
  if (n == null) return '<div class="ped"><span class="pn"><span class="pc">?</span><span class="nm none">待确认</span></span></div>';
  const c = colorOf(sp, n.id);
  const me = `<button class="pn${n.ref ? ' ref' : ''}${c.id === on ? ' on' : ''}" ${pickAttrs(sp, c)} aria-label="${esc(`${c.name}，${qText(c.quality)}`)}"${c.id === on ? ' aria-current="true"' : ''}><span class="pc" data-q="${esc(c.quality ?? '')}">${flowerImg(c, 36)}</span><span class="nm">${esc(c.id)}</span></button>`;
  return n.kids ? `<div class="ped"><div class="kids">${n.kids.map((k) => ped(sp, k, on)).join('')}</div>${me}</div>` : `<div class="ped">${me}</div>`;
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
 */
function treeHtml(sp, root, { on = null, withWhy = false } = {}) {
  const notes = doubts(sp, root, !withWhy);
  return `<div class="tree">${ped(sp, root, on)}${notes.length ? `<p class="tw">${WARN}${withWhy ? notes.map(why).join('') : ''}</p>` : ''}</div>`;
}

/**
 * 一个品种的全部系谱：从“没再往下配”的花色画起，品质高的在前；前面的树展开过的花色，后面只画一个虚线圈。
 * 一个花色的其他配法各画一棵，排在后面；最后是没画进任何一棵树的花色。
 */
function speciesTrees(sp) {
  const bred = sp.colors.filter((c) => c.quality !== '普通');
  const used = new Set(bred.flatMap((c) => routeFor(sp, c.id).steps.find((s) => s.child === c.id)?.recipe.parents ?? []));
  const roots = bred.filter((c) => !used.has(c.id)).sort((a, b) => qi(b) - qi(a));
  const seen = new Set();
  const trees = roots.map((c) => pedigree(sp, c.id, { seen }));
  for (const c of bred) {
    for (const { recipe } of alternatives(sp, c.id).slice(1)) trees.push(pedigree(sp, c.id, { recipe, seen }));
  }
  // 图鉴要列全：没画进任何一棵树的花色（如矮牵牛的三个普通花色，配方的亲本还待确认）单独排在后面
  const drawn = new Set();
  const walk = (n) => { if (n) { drawn.add(n.id); n.kids?.forEach(walk); } };
  trees.forEach(walk);
  for (const c of sp.colors) if (!drawn.has(c.id)) trees.push({ id: c.id });
  return trees.map((t) => treeHtml(sp, t)).join('');
}

function chart(sp) {
  const sub = [sp.origin, sp.season].filter(Boolean).join(' · ');
  return `<article class="chart" aria-labelledby="${esc(`h-${sp.id}`)}">
    <h2 id="${esc(`h-${sp.id}`)}" tabindex="-1"><button ${pickAttrs(sp)}>${speciesImg(sp)}<span class="hl">${esc(sp.name)}</span></button>${
      sub ? `<span class="lab">${esc(sub)}</span>` : ''}${sp.uncertain ? `${WARN}${state.sp === sp ? why(sp.uncertain_note) : ''}` : ''}</h2>
    <div class="trees">${speciesTrees(sp)}</div>
  </article>`;
}

/** 给读屏软件念的步骤（系谱图是画出来的）。 */
const stepsText = (sp, route) => `<ol class="vh">${route.steps.map((s) =>
  `<li>${s.parents.map((p) => p ?? '待确认').join(' + ')} → ${esc(s.child)}（${qText(colorOf(sp, s.child).quality)}）</li>`).join('')}</ol>`;

/** 一个花色：标题、它的系谱（全部展开）、其他配法、它能配出什么。 */
function colorView(sp, c) {
  const sub = [sp.name, qText(c.quality), ...(c.aliases?.length ? [`又名 ${c.aliases.join('、')}`] : [])].join(' · ');
  const parts = [`<div class="head"><span class="dish">${flowerImg(c, 56)}</span>
    <div class="ttl"><h2 tabindex="-1"><span class="hl">${itemLink(c.name)}</span>${c.uncertain ? ` ${WARN}` : ''}</h2>
    <span class="lab">${esc(sub)}</span>${c.uncertain ? why(c.uncertain_note) : ''}</div></div>`];
  if (c.quality === '普通') {
    parts.push(`<div class="trees">${treeHtml(sp, { id: c.id }, { on: c.id })}</div>
      <p>普通花色，不用杂交${sp.origin ? `<span class="lab"> · ${esc(sp.origin)}</span>` : ''}</p>`);
  } else {
    const [first, ...rest] = alternatives(sp, c.id);
    if (!first || first.route.status === 'none') {
      parts.push('<p class="none">暂无资料</p>');
    } else {
      parts.push(`<div class="trees">${treeHtml(sp, pedigree(sp, c.id), { on: c.id, withWhy: true })}</div>${stepsText(sp, first.route)}`);
      for (const { recipe, route } of rest) {
        if (route.status === 'none') continue;
        parts.push(`<div class="blk"><h3>另一种配法</h3><div class="trees">${treeHtml(sp, pedigree(sp, c.id, { recipe }), { on: c.id, withWhy: true })}</div>${stepsText(sp, route)}</div>`);
      }
    }
  }
  const uses = sp.recipes.filter((r) => r.parents.includes(c.id));
  if (uses.length) parts.push(`<div class="blk"><h3>可配出</h3><ul class="steps">${uses.map((r) => `<li>${equation(sp, r)}</li>`).join('')}</ul></div>`);
  return `<div class="answer" id="answer">${parts.join('')}</div>`;
}

// ---------- 页面 ----------

const chips = () => `<ul class="chips" aria-label="品种">
  <li><button class="chip plain" type="button" data-all aria-pressed="${!state.sp}"><span class="t">全部</span></button></li>${flowers.map((s) =>
  `<li><button class="chip" ${pickAttrs(s)} aria-pressed="${s === state.sp}">${speciesImg(s)}<span class="t">${esc(s.name)}</span></button></li>`).join('')}</ul>`;

const LEGEND = `<div class="keys"><ul class="legend" aria-label="品质">${QUALITIES.map((q) =>
  `<li><span class="pc" data-q="${q}"></span><span>${qText(q)}</span></li>`).join('')}</ul>
  <a class="go" href="${esc(pageHref('breeding'))}">${icon('grid')}<span class="lnk">杂交规则和布局</span></a></div>`;

main.innerHTML = `
<section class="db-top">
  <h1><span class="hl">花卉图鉴</span></h1>
  <form class="db-find" role="search"><label class="search">${icon('search')}<input type="search" id="fl-q" autocomplete="off" enterkeyhint="search" placeholder="花色名，如 黑绒" aria-label="搜索花色"></label></form>
  <div class="db-hits" id="fl-hits" aria-live="polite" hidden></div>
</section>
<section class="sec" id="query" aria-label="系谱图">
  <div id="fl-chips"></div>
  ${LEGEND}
  <div id="fl-body"></div>
</section>
<section class="sec" id="uses" aria-labelledby="h-uses" hidden></section>`;
// “用途”讲的是花这一类东西能做什么，只放在全部品种的视图下面；看某个品种、某个花色时不显示
let usesReady = false;

const input = main.querySelector('#fl-q');
const hitsBox = main.querySelector('#fl-hits');
const chipsBox = main.querySelector('#fl-chips');
const body = main.querySelector('#fl-body');
clearable(input);

function render() {
  const { sp, color } = state;
  chipsBox.innerHTML = chips();
  body.innerHTML = sp && color ? colorView(sp, color)
    : `<div class="charts${sp ? '' : ' all'}">${(sp ? [sp] : flowers).map(chart).join('')}</div>`;
  main.querySelector('#uses').hidden = !usesReady || !!sp;
}

/**
 * 选品种、花色。share：把网址改成这次的选择。focus：选完把焦点放到新内容的标题上
 * （内容整块重画了，原来的按钮已经不在），读屏软件读出选中了什么。show：把内容滚到顶栏下面。
 */
function select(sp, color, { share = true, focus = false, show = false } = {}) {
  state.sp = sp;
  state.color = color;
  render();
  if (share) history.replaceState(null, '', pageHref('flowers', { species: sp?.id, color: color?.id }));
  if (focus) body.querySelector('h2')?.focus({ preventScroll: true });
  if (show) {
    const top = body.getBoundingClientRect().top;
    if (top < headBottom() || top > innerHeight * 0.5) scrollToEl(body);
  }
}

// ---------- 本页搜索：按花色名找 ----------

const entries = flowers.flatMap((sp) => sp.colors.map((c) => ({
  sp, c, keys: [c.name, ...(c.aliases ?? []), ...(sp.aliases ?? []).map((a) => c.id + a)],
})));

function search() {
  const q = norm(input.value);
  if (!q) { hitsBox.hidden = true; hitsBox.innerHTML = ''; return []; }
  const hits = entries.map((e) => [matchScore(e.keys, q), e]).filter(([s]) => s >= 0)
    .sort((a, b) => a[0] - b[0] || qi(a[1].c) - qi(b[1].c)).slice(0, MAX_HITS).map(([, e]) => e);
  hitsBox.innerHTML = hits.length
    ? `<ul class="chips">${hits.map(({ sp, c }) => `<li><button class="chip" ${pickAttrs(sp, c)}>${flowerImg(c)}<span class="t">${esc(c.name)}</span><span class="lab">${qText(c.quality)}</span></button></li>`).join('')}</ul>`
    : '<p class="none">没有找到</p>';
  hitsBox.hidden = false;
  return hits;
}
onInput(input, search);
main.querySelector('.db-find').addEventListener('submit', (e) => {
  e.preventDefault();
  const first = search()[0]; // 回车：选第一个
  if (first) pick(first.sp, first.c);
});

function pick(sp, color) {
  input.value = '';
  search();
  select(sp, color, { focus: true, show: true });
}

main.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-species],button[data-all]');
  if (!btn) return;
  const sp = btn.dataset.species ? bySpecies.get(btn.dataset.species) : null;
  const c = btn.dataset.color ? colorOf(sp, btn.dataset.color) : null;
  if (btn.closest('#fl-hits')) { pick(sp, c); return; }
  // 选完整块重画，按钮就不在文档里了：它原来在哪要先记下
  const fromChips = !!btn.closest('#fl-chips');
  // 在系谱树上再点一次选中的花色：回到整个品种
  const color = c && c === state.color && btn.classList.contains('pn') ? null : c;
  select(sp, color, { focus: !fromChips, show: !fromChips });
  if (fromChips) chipsBox.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
});

// ---------- 用途 ----------

loadData('flower-guides').then((guides) => {
  const t = guides.find((g) => g.id === USES_SECTION)?.tables?.[0];
  if (!t) return;
  const box = main.querySelector('#uses');
  box.innerHTML = `<h2 id="h-uses"><span class="hl">用途</span></h2>
    <div class="table-wrap"><table class="table uses"><tbody>${t.rows.map(([k, v]) =>
      `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>`;
  usesReady = true;
  box.hidden = !!state.sp;
});

// ---------- 网址定位 ----------

/** ?flower= 的值：花色全名或别名 → [品种, 花色]；品种 id 或品种物品 id（如“紫罗兰（品种）”）→ [品种, null]。 */
function resolveFlower(v) {
  if (byFullName.has(v)) return byFullName.get(v);
  const sp = bySpecies.get(v) ?? bySpecies.get(v.replace(/（品种）$/, ''));
  return sp ? [sp, null] : [null, null];
}

{
  let sp = bySpecies.get(getParam('species') ?? '') ?? null;
  const cid = getParam('color');
  // 花色 id 改过名的（如雏菊“香槟”→“淡粉”）：旧 id 加品种名是它的别名
  let color = (sp && cid && (colorOf(sp, cid) ?? byFullName.get(cid + sp.name)?.[1])) || null;
  if (!sp && getParam('flower')) [sp, color] = resolveFlower(getParam('flower'));
  select(sp, color, { share: false, show: !!color });
}
