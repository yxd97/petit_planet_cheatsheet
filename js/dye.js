// 染发页（数据库页）。从上到下：
// 1. 页头：标题、查一朵花的搜索框、搜索结果（#dy-hits）、查一朵花的结果（#dy-flower）：
//    标题行“蓝品 放够 3 朵是一份 粉色”，下面是单色、混色（配哪种颜色混出什么，一行一个）、杂交（看路线）。里面的发色是链接，点了查那个发色。
// 2. 怎么算（#dy-how）：rules 里除“概率”外的几条（一份、单色、混色），打勾清单，“一份”那条下面是 counts 画的朵数标签。
// 3. 染什么颜色：10 个发色按钮（#dy-hairs，竖屏 5 × 2，横屏一行），选了发色出路线切换（#dy-seg）：“单色 N 种花 | 混色 M 种组合”，
//    某条路线是 0 时那一边禁用，写“没有”。
// 4. 结果（#dy-out）：单色是一份这个颜色能用的花，按品质分组（普通 30 朵、蓝品 3 朵……，没有花的组不画）；
//    混色先列全部组合，选了一个再分“第一份”“第二份”两块（横屏并排，竖屏上下排），每块和单色一样分组。
//    要杂交的花（不是普通）是按钮，点了在下面展开杂交路线图（第一次展开才画），路线图下面有这朵花的小卡和“配方与育种”；
//    普通花是链接，点了弹物品小卡。两条路线的结果下面都用小字写 rules 的“概率”一条。
// 5. 混色表（#dy-mix）：9 × 9，默认收起。查发色时这个发色的格子压马克笔；查花时这朵花的颜色那一行行头加粗。
// 查询逻辑在 js/dye-lookup.js（纯函数），这里只管控件和显示；系谱图的画法和花卉图鉴页共用 js/pedigree-view.js。
//
// 查询 q = { hair, route, pair, flower }，hair、flower 最多一个。网址参数（见 site/README.md）：?hair=橙色（单色）、
// ?hair=橙色&route=mix（混色，还没选组合）、?hair=橙色&route=mix&pair=白色+粉色、?flower=淡粉雏菊（也认别名）。不认识的值当作没有。
//
// 自动滚动：只在用指针（鼠标、手指）选了发色之后滚，把路线切换连同下面的结果尽量露出来（reveal，平滑滚动；
// 系统设了“减少动态效果”时直接到位）。指向某个发色的页内链接也算选发色。用键盘选的不滚，焦点留在按下的发色按钮上
// （从链接来的，按钮不在屏幕上时只滚到露出它）。带参数打开、后退前进、换路线、换组合都不滚。
//
// 浏览器历史：不管查了多少次，后退一次回到没有查询的染发页，再后退一次离开本页。
// - 从“空状态”（网址里没有 ?hair、?flower）做第一次查询：记一笔（pushState），这一笔的 history.state 写 { dyeFromEmpty: true }。
// - 之后再换查询（换发色、换路线、换组合、换花）：只替换（replaceState），state 照留。
// - 取消查询（再点一次按下的发色）：当前这一笔是从空状态记下的，就后退一步（history.back()）回到那个空状态，
//   不另记、不替换成空的，免得留下“后退了页面却没变”的一步；不是记下的（如直接带着 ?hair= 打开），就替换成空状态。
// - 直接带着参数打开时没有空状态可回：查询只替换，后退一次就离开本页。
// 标记放在 history.state 里，刷新后还在；物品小卡改 #item= 片段时也把 state 照留（js/itemcard.js）。
// 打开页面时把网址理成规范的写法（replaceState，state 照留）。
// 本页上指向本页的链接（物品小卡的“染发”、顶栏导航的“染发”、全站搜索的发色结果、查一朵花里的发色等）不整页跳转：点了拦下来走 go()，
// 不然每点一次浏览器就多记一笔不带标记的历史。带修饰键的点击、带 # 片段的、指向别的页面的照浏览器默认。

import { loadData, itemLink, itemHash, closeItem, icon, esc, getParam, pageHref, onInput, clearable, uncertainText, headBottom, scrollToEl, reveal } from './site.js';
import { alternatives, pedigree } from './breeding.js';
import { qText, WARN, flowerImg, treeHtml, stepsText } from './pedigree-view.js';
import {
  QUALITIES, PARAMS, EMPTY, dyeIndex, portionOf, mixFor, routeCounts, flowerInfo, mixTable, searchFlowers, readQuery, queryParams, needsBreeding,
} from './dye-lookup.js';

const MAX_HITS = 12; // 本页搜索最多列这么多个；多出来的只写“还有 N 个”

const [dye, flowers] = await Promise.all([loadData('dye'), loadData('flowers')]);
const idx = dyeIndex(dye, flowers);
const rule = (id) => dye.rules.find((r) => r.id === id)?.text ?? '';
/** 选了发色以后，结果下面的补充小字：rules 的“概率”一条。 */
const NOTE = rule('概率') ? `<p class="lab dy-note">${esc(rule('概率'))}</p>` : '';

const main = document.getElementById('main');
const input = main.querySelector('#dy-q');
const hitsBox = main.querySelector('#dy-hits');
const flowerBox = main.querySelector('#dy-flower');
const howBox = main.querySelector('#dy-how');
const hairsBox = main.querySelector('#dy-hairs');
const segBox = main.querySelector('#dy-seg');
const out = main.querySelector('#dy-out');
const mixBox = main.querySelector('#dy-mix');
clearable(input);

// ---------- 小部件 ----------

/** 发色的色块（颜色见 css/dye.css）。发色名另用文字写出来，色块只是辅助。 */
const hd = (hair) => `<i class="hd" data-hair="${esc(hair)}"></i>`;
/** 色块 + 名字。 */
const hdName = (hair) => `${hd(hair)}<span>${esc(hair)}</span>`;
/** 发色链接：点了查这个发色。params 是网址参数（可带 route、pair）。 */
const hairLink = (params) => `<a class="go dy-h" href="${esc(pageHref('dye', params))}">${hd(params.hair)}<span class="lnk">${esc(params.hair)}</span></a>`;
/** 花的图标，圆圈底色是品质。 */
const pc = (c, size) => `<span class="pc" data-q="${esc(c.quality ?? '')}">${flowerImg(c, size)}</span>`;
const flowersLink = (item) => `<a class="go" href="${esc(pageHref('flowers', { flower: item }))}">${icon('flower')}<span class="lnk">配方与育种</span></a>`;
const cardLink = (item) => `<a class="go" href="${esc(itemHash(item))}" data-item="${esc(item)}">${icon('info')}<span class="lnk">${esc(item)}</span></a>`;

let uid = 0;

/** 杂交路线图：和花卉图鉴页单个花色的视图一样，取默认的那条配法。下面是去小卡（withCard 时）、去花卉图鉴的链接。 */
function routeHtml(item, withCard) {
  const { sp, c } = idx.flowerOf.get(item);
  const first = alternatives(sp, c.id)[0];
  const tree = !first || first.route.status === 'none'
    ? '<p class="none">暂无资料</p>'
    : `<div class="trees">${treeHtml(sp, pedigree(sp, c.id), { on: c.id, withWhy: true, pick: false })}</div>${stepsText(sp, first.route)}`;
  return `${tree}<p class="dy-links">${withCard ? cardLink(item) : ''}${flowersLink(item)}</p>`;
}

/** 展开、收起路线图的按钮属性和它管的区域。区域第一次展开时才画。 */
function routeToggle(item, withCard) {
  const id = `dy-r${uid++}`;
  return { attrs: `type="button" aria-expanded="false" aria-controls="${id}" data-tree="${esc(item)}"${withCard ? ' data-card="1"' : ''}`,
    region: `<div class="dy-route" id="${id}" hidden></div>` };
}

// ---------- 一份颜色能用的花 ----------

/** 一朵花：图标 + 名字。要杂交的是按钮（展开路线图），普通花是链接（弹物品小卡）。 */
function flowerItem(r) {
  const inner = `${pc(r.c, 32)}<span class="nm"><span class="lnk">${esc(r.item)}</span>${r.uncertain ? WARN : ''}</span>`;
  if (!needsBreeding(r.quality)) return `<a class="dy-fi" href="${esc(itemHash(r.item))}" data-item="${esc(r.item)}">${inner}</a>`;
  const t = routeToggle(r.item, true);
  return `<button class="dy-fi" ${t.attrs}>${inner}<span class="vh">，杂交路线</span></button>${t.region}`;
}

/** 一份 color 能用的花，按品质分组。h 是组标题的级别。待确认的花在组下面用小字写原因。 */
function portionHtml(color, h) {
  const groups = portionOf(idx, color);
  if (!groups.length) return '<p class="none">暂无资料</p>';
  return `<div class="dy-grps">${groups.map((g) => `<div class="dy-grp" data-q="${esc(g.quality)}">
    <h${h} class="dy-qh"><span class="qd" data-q="${esc(g.quality)}"></span><span>${esc(qText(g.quality))}</span><span class="cnt">${esc(g.count)} 朵</span></h${h}>
    <div class="dy-fis">${g.items.map(flowerItem).join('')}</div>${
  g.items.filter((r) => r.uncertain).map((r) => `<p class="lab why" data-for="${esc(r.item)}">${esc(`${r.item} · ${uncertainText(r.note)}`)}</p>`).join('')}</div>`).join('')}</div>`;
}

// ---------- 查一种发色 ----------

/** 路线切换的两个按钮。某条路线是 0 时禁用，写“没有”。 */
function segHtml(hair) {
  const n = routeCounts(idx, hair);
  const one = (route, name, unit) => `<button class="chip" type="button" data-route="${route}" aria-pressed="${q.route === route}"${n[route] ? '' : ' disabled'}>
    <span class="t">${name}</span><span class="lab">${n[route] ? `${n[route]} ${unit}` : '没有'}</span></button>`;
  return one('single', '单色', '种花') + one('mix', '混色', '种组合');
}

function hairView() {
  const { hair, route, pair } = q;
  if (route === 'single') {
    return `<div class="dy-rh"><h2><span>放一份</span>${hdName(hair)}</h2><p class="lab">任选一种花，放够朵数</p></div>${portionHtml(hair, 3)}${NOTE}`;
  }
  const on = pair?.join(' ');
  const combos = mixFor(idx, hair).map((p) => `<button class="chip dy-combo" type="button" data-pair="${esc(p.join(' '))}" aria-pressed="${p.join(' ') === on}">
    <span class="dy-pair">${hd(p[0])}${hd(p[1])}</span><span class="t">${esc(p.join(' + '))}</span></button>`).join('');
  const parts = pair ? `<div class="dy-parts">${pair.map((c, i) => `<section class="dy-part" aria-label="${i ? '第二份' : '第一份'}">
    <h3><span>${i ? '第二份' : '第一份'}：</span>${hdName(c)}</h3>${portionHtml(c, 4)}</section>`).join('')}</div>` : '';
  return `<div class="dy-rh"><h2><span>两份颜色混出</span>${hdName(hair)}</h2><p class="lab">选一个组合，两种颜色各放一份</p></div>
    <div class="chips dy-combos" role="group" aria-label="颜色组合">${combos}</div>${parts}${NOTE}`;
}

// ---------- 查一朵花 ----------

/**
 * 标题下面“待确认”的原因，一条一行。有两种，分开写：
 * - flower：花色本身拿不准（flowers.json 的 uncertain，如名字），和花卉图鉴页标题处的一样；
 * - dye：染发资料拿不准（dye.json 的 uncertain，如供的颜色）。
 * 两种都有时标题旁只放一个“待确认”标签，原因各写一行。
 */
const reason = (note, of) => (note ? `<span class="lab why" data-of="${of}">${esc(uncertainText(note))}</span>` : '');

function flowerView(item) {
  const f = flowerInfo(idx, item);
  const { c } = f;
  const rows = [];
  if (f.color) {
    rows.push(['单色', hairLink({ hair: f.color })]);
    rows.push(['混色', f.mix.length
      ? `<ul class="dy-mx">${f.mix.map((x) => `<li><span class="lab">配</span><span class="dy-pt">${hdName(x.with)}</span>${icon('arrow')}${
        hairLink({ hair: x.hair, route: 'mix', pair: x.colors.join(' ') })}</li>`).join('')}</ul>`
      : `<p class="none">${esc(f.color)}的花没有混色搭配</p>`]);
  } else {
    rows.push(['染发', '<p class="none">暂无资料</p>']);
  }
  if (needsBreeding(c.quality)) {
    const t = routeToggle(item, false);
    rows.push(['杂交', `<button class="go dy-tog" ${t.attrs}><span class="lnk">看路线</span>${icon('down')}</button>${t.region}`]);
  }
  const sum = f.color
    ? `<p class="dy-sum"><span>${esc(qText(c.quality))}</span><span>放够</span><b class="hl">${esc(f.count)} 朵</b><span>是一份</span><span class="dy-cl">${hdName(f.color)}</span></p>`
    : `<p class="lab">${esc(qText(c.quality))}</p>`;
  return `<div class="head">${pc(c, 44)}
      <div class="ttl"><h2 tabindex="-1">${itemLink(c.name)}${c.uncertain || f.uncertain ? WARN : ''}</h2>${sum}${
  reason(c.uncertain && c.uncertain_note, 'flower')}${reason(f.uncertain && f.note, 'dye')}</div></div>
    <dl class="dy-dl">${rows.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')}</dl>`;
}

// ---------- 怎么算、发色按钮、混色表（打开页面时画一次） ----------

/** 一条规则：开头的词（“：”或“=”前面的）压马克笔。“一份”那条后面跟 counts 画的朵数标签。 */
function ruleHtml(r) {
  const m = r.text.match(/^(.+?)(\s*=\s*|：)/);
  const body = m ? `<b class="hl">${esc(m[1])}</b>${esc(r.text.slice(m[1].length))}` : esc(r.text);
  // 四个标签是一组：句子后面放得下就跟在同一行，放不下整组另起一行；一行放不下四个时两个一对折成 2 + 2
  const tag = (x) => `<span class="tag"><span class="qd" data-q="${esc(x)}"></span>${esc(`${qText(x)} ${dye.counts[x]} 朵`)}</span>`;
  const qs = QUALITIES.filter((x) => x in dye.counts);
  const tags = r.id === '一份' ? `<span class="dy-qs">${[qs.slice(0, 2), qs.slice(2)].filter((p) => p.length)
    .map((p) => `<span class="dy-qp">${p.map(tag).join('')}</span>`).join('')}</span>` : '';
  return `<li data-rule="${esc(r.id)}">${icon('check')}<p><span class="dy-rt">${body}</span>${tags}</p></li>`;
}

function tableHtml() {
  const t = mixTable(idx);
  return `<div class="table-wrap"><table class="table dy-table">
    <thead><tr><td></td>${idx.colors.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
    <tbody>${idx.colors.map((a, i) => `<tr data-color="${esc(a)}"><th scope="row">${esc(a)}</th>${t[i].map((h) => (h
      ? `<td data-hair="${esc(h)}"><span class="dy-cell">${hd(h)}<span class="dy-cn">${esc(h)}</span></span></td>`
      : '<td class="dy-self"></td>')).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

howBox.innerHTML = `<h2 id="h-how">怎么算</h2><ul class="check dy-rules">${dye.rules.filter((r) => r.id !== '概率').map(ruleHtml).join('')}</ul>`;
hairsBox.innerHTML = idx.hairs.map((h) =>
  `<button class="chip dy-hc" type="button" data-hair="${esc(h)}" aria-pressed="false">${hd(h)}<span class="t">${esc(h)}</span></button>`).join('');
mixBox.innerHTML = `<button class="go dy-mix-tog" type="button" aria-expanded="false" aria-controls="dy-table">${icon('grid')}<span>混色表</span>${icon('down')}</button>
  <div id="dy-table" hidden>${tableHtml()}</div>`;
howBox.hidden = false;
mixBox.hidden = false;

// ---------- 状态和网址 ----------

let q = readQuery(getParam, idx);

/** 重画会换掉路线切换和组合的按钮：焦点在被换掉的按钮上时，挪到新画出来的同一个按钮上（只用键盘的人不丢焦点）。 */
function render() {
  const a = document.activeElement;
  const again = a?.dataset?.route ? `#dy-seg [data-route="${a.dataset.route}"]` : a?.dataset?.pair ? `#dy-out [data-pair="${CSS.escape(a.dataset.pair)}"]` : null;
  for (const b of hairsBox.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.hair === q.hair));
  segBox.innerHTML = q.hair ? segHtml(q.hair) : '';
  segBox.hidden = !q.hair;
  out.innerHTML = q.hair ? hairView() : '';
  out.hidden = !q.hair;
  flowerBox.innerHTML = q.flower ? flowerView(q.flower) : '';
  flowerBox.hidden = !q.flower;
  // 混色表里标出这次查的：发色的格子；花的颜色那一行
  const fc = q.flower ? idx.byItem.get(q.flower)?.color : null;
  for (const td of mixBox.querySelectorAll('td[data-hair]')) td.classList.toggle('on', td.dataset.hair === q.hair);
  for (const tr of mixBox.querySelectorAll('tr[data-color]')) tr.classList.toggle('on', tr.dataset.color === fc);
  if (again && !a.isConnected) main.querySelector(again)?.focus({ preventScroll: true });
}

const sameQuery = (a, b) => a.hair === b.hair && a.route === b.route && a.pair?.join() === b.pair?.join() && a.flower === b.flower;
const isEmpty = (x) => !x.hair && !x.flower;
const href = () => pageHref('dye', queryParams(q));
/** 当前这一笔历史是不是从空状态查询时记下的（见文件开头）。 */
const fromEmpty = () => history.state?.dyeFromEmpty === true;

/** 换查询：画出来，改网址。历史怎么记见文件开头。 */
function go(next) {
  if (sameQuery(next, q)) return;
  const wasEmpty = isEmpty(q);
  q = next;
  render();
  if (isEmpty(q) && fromEmpty()) history.back();
  else if (wasEmpty && !fromEmpty()) history.pushState({ ...history.state, dyeFromEmpty: true }, '', href());
  else history.replaceState(history.state, '', href());
}

/** 某个发色、某条路线的查询（按 readQuery 的规矩理过：路线是 0 时换另一条）。 */
const hairQuery = (hair, route) => readQuery((k) => ({ [PARAMS.hair]: hair, [PARAMS.route]: route })[k] ?? null, idx);

/** 结果的上沿不在屏幕上时，滚到顶栏下面。 */
function show(el) {
  const top = el.getBoundingClientRect().top;
  if (top < headBottom() || top > innerHeight * 0.75) scrollToEl(el);
}

/** 键盘触发的 click 没有点击次数（detail 为 0）；鼠标、手指点的至少是 1。 */
const byKeyboard = (e) => e.detail === 0;

/** 选了发色以后的滚动（见文件开头）。focus：焦点挪到了哪个发色按钮上（从链接来的），键盘时只滚到露出它。 */
function afterHair(e, focus) {
  if (!byKeyboard(e)) reveal([[segBox, out]], { smooth: true });
  else if (focus) reveal([[focus, focus]]);
}

/** 发色按钮：选这个发色；再点一次按下的发色是取消。路线沿用现在的（从空状态、从查一朵花来的是单色），组合不留。 */
function pickHair(hair, e) {
  if (q.hair === hair) { go(EMPTY); return; }
  go(hairQuery(hair, q.hair ? q.route : 'single'));
  afterHair(e, null);
}

/** 页内链接指向某个发色的查询：点的链接随旧结果一起没了，焦点放到按下的发色按钮上。 */
function toHair(next, e) {
  go(next);
  const chip = hairsBox.querySelector(`[data-hair="${CSS.escape(next.hair)}"]`);
  chip.focus({ preventScroll: true });
  afterHair(e, chip);
}

function pickFlower(item) {
  input.value = '';
  search();
  go({ ...EMPTY, flower: item });
  flowerBox.querySelector('h2')?.focus({ preventScroll: true });
  show(flowerBox);
}

window.addEventListener('popstate', () => {
  const next = readQuery(getParam, idx);
  if (sameQuery(next, q)) return; // 只是 #item= 片段变了
  q = next;
  render();
});

// ---------- 本页搜索：按花名找 ----------

function search() {
  const hits = searchFlowers(idx, input.value);
  if (!input.value.trim()) { hitsBox.hidden = true; hitsBox.innerHTML = ''; return []; }
  hitsBox.innerHTML = hits.length
    ? `<ul class="chips">${hits.slice(0, MAX_HITS).map(({ item, c }) => `<li><button class="chip" type="button" data-flower="${esc(item)}">${flowerImg(c)}<span class="t">${esc(item)}</span><span class="lab">${esc(qText(c.quality))}</span></button></li>`).join('')}</ul>${
      hits.length > MAX_HITS ? `<p class="lab dy-more">还有 ${hits.length - MAX_HITS} 个，再多打几个字</p>` : ''}`
    : '<p class="none">没有找到</p>';
  hitsBox.hidden = false;
  return hits;
}
onInput(input, search);
main.querySelector('.db-find').addEventListener('submit', (e) => {
  e.preventDefault();
  const first = search()[0]; // 回车：选第一个
  if (first) pickFlower(first.item);
});

// ---------- 点击 ----------

/** 展开、收起一个折叠区（路线图、混色表）。 */
function toggle(btn, fill) {
  const region = document.getElementById(btn.getAttribute('aria-controls'));
  const open = btn.getAttribute('aria-expanded') !== 'true';
  if (open && fill && !region.childElementCount) region.innerHTML = fill();
  region.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
}

main.addEventListener('click', (e) => {
  const t = e.target;
  const flower = t.closest('button[data-flower]');
  if (flower) { pickFlower(flower.dataset.flower); return; }
  const chip = t.closest('#dy-hairs button[data-hair]');
  if (chip) { pickHair(chip.dataset.hair, e); return; }
  const route = t.closest('#dy-seg button[data-route]');
  if (route) { go({ ...q, route: route.dataset.route, pair: null }); return; }
  const combo = t.closest('button[data-pair]');
  if (combo) { go({ ...q, pair: combo.getAttribute('aria-pressed') === 'true' ? null : combo.dataset.pair.split(' ') }); return; } // 再点按下的组合：收起两份
  const tree = t.closest('button[data-tree]');
  if (tree) { toggle(tree, () => routeHtml(tree.dataset.tree, !!tree.dataset.card)); return; }
  const mix = t.closest('.dy-mix-tog');
  if (mix) toggle(mix);
});

/**
 * 链接指向本页的某个查询（同一路径，只带本页的参数，没有 # 片段，不开新窗口）时，返回整页跳过去后会显示的查询；否则 null。
 * 参数照打开页面时的读法（readQuery），不认识的值当作没有，所以指向空状态的也算。
 */
function hereQuery(a) {
  const url = new URL(a.href, location.href);
  if (a.target || url.origin !== location.origin || url.pathname !== location.pathname || url.hash) return null;
  const ours = Object.values(PARAMS);
  if ([...url.searchParams.keys()].some((k) => !ours.includes(k))) return null;
  return readQuery((k) => url.searchParams.get(k), idx);
}

// 拦下指向本页的整页跳转（见文件开头）。
// 小卡开着时先关掉，并且马上把当前这一笔网址里的 #item= 去掉（小卡自己是等 close 事件派发后才去，那时可能已经换了一笔历史：
// 从空状态查询要记新的一笔，旧的那笔留着片段，后退回去小卡又会弹出来）。去掉以后，晚到的 close 事件看片段不是这张小卡，什么都不做；
// opener 随旧结果一起被换掉了，也不会抢焦点。
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest('a[href]');
  const next = a && hereQuery(a);
  if (!next) return;
  e.preventDefault();
  closeItem();
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
  if (next.flower) pickFlower(next.flower);
  else if (next.hair) toHair(next, e);
  else {
    input.value = '';
    search();
    go(next);
  }
});

// ---------- 打开页面 ----------

render();
// 网址理成规范的写法：别名换成全名，不认识的参数去掉；#item= 片段留着（物品小卡用）
if (location.search !== new URL(href(), location.href).search) history.replaceState(history.state, '', href() + location.hash);
