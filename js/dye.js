// 染发页（数据库页）：倒查（选一种发色，看单染、混染各用哪些花）、正查（搜一朵花，看它能染什么）、完整的混染表、规则（图上两条，另加一句“按花色推测”是什么意思）。
// 查询逻辑在 js/dye-lookup.js（纯函数），这里只管控件和显示；系谱图的画法和花卉图鉴页共用 js/pedigree-view.js。
// 网址参数（见 site/README.md）：?hair=粉色 倒查；?flower=淡粉雏菊 正查（也认别名）。不认识的值当作没有。
// 浏览器历史：不管查了多少次，后退一次回到没有查询的染发页，再后退一次离开本页。
// - 从“空状态”（网址里没有 ?hair、?flower）做第一次查询：记一笔（pushState），这一笔的 history.state 写 { dyeFromEmpty: true }。
// - 之后再换查询：只替换（replaceState），state 照留。
// - 取消查询（再点一次按下的发色）：当前这一笔是从空状态记下的，就后退一步（history.back()）回到那个空状态，
//   不另记、不替换成空的，免得留下“后退了页面却没变”的一步；不是记下的（如直接带着 ?hair= 打开），就替换成空状态。
// - 直接带着参数打开时没有空状态可回：查询只替换，后退一次就离开本页。
// 标记放在 history.state 里，刷新后还在；物品小卡改 #item= 片段时也把 state 照留（js/itemcard.js）。
// 打开页面时把网址理成规范的写法（replaceState，state 照留）。
// 本页上指向本页的链接（物品小卡的“染发”、顶栏导航的“染发”、全站搜索的发色结果等）不整页跳转：点了拦下来走 go()，
// 不然每点一次浏览器就多记一笔不带标记的历史。带修饰键的点击、带 # 片段的、指向别的页面的照浏览器默认。

import { loadData, itemLink, closeItem, icon, esc, getParam, pageHref, onInput, clearable, uncertainText, headBottom, scrollToEl } from './site.js';
import { alternatives, pedigree } from './breeding.js';
import { qText, WARN, why, flowerImg, treeHtml, stepsText } from './pedigree-view.js';
import { dyeIndex, singleFor, mixFor, flowerInfo, mixTable, searchFlowers, readQuery, queryParams, needsBreeding } from './dye-lookup.js';

const MAX_HITS = 12; // 本页搜索最多列这么多个；多出来的只写“还有 N 个”
const GOLD_TEXT = '金品花用来挑染，这里还没有收录';

const [dye, flowers] = await Promise.all([loadData('dye'), loadData('flowers')]);
const idx = dyeIndex(dye, flowers);
const rule = (id) => dye.rules.find((r) => r.id === id)?.text ?? '';

const main = document.getElementById('main');
const input = main.querySelector('#dy-q');
const hitsBox = main.querySelector('#dy-hits');
const chipsBox = main.querySelector('#dy-hairs');
const out = main.querySelector('#dy-out');
const mixBox = main.querySelector('#dy-mix');
const rulesBox = main.querySelector('#dy-rules');
clearable(input);

// ---------- 小部件 ----------

/** 发色的色块（颜色见 css/dye.css）。发色名另用文字写出来，色块只是辅助。 */
const hd = (hair) => `<i class="hd" data-hair="${esc(hair)}"></i>`;
/** 发色：色块 + 名字，点了倒查这种发色。 */
const hairLink = (hair) => `<a class="go dy-h" href="${esc(pageHref('dye', { hair }))}" data-hair="${esc(hair)}">${hd(hair)}<span class="lnk">${esc(hair)}</span></a>`;
const count = (n) => `<span class="tag">${esc(n)} 朵</span>`;
const PREFERRED = '<span class="tag key">优先</span>';
/** 待确认的花：标签 + 原因。 */
const doubt = (r) => (r.uncertain ? `${WARN}${why(r.note)}` : '');
/**
 * 单染的依据（single.basis），只写两种：按花色推测（推出来的，没逐个在游戏里试过；意思写在规则里）、游戏里确认。
 * 图上写明、同色互换不写：前者就是染发图，后者是规则里的“同色替换”。
 */
const SHOWN_BASIS = new Set(['按花色推测', '游戏里确认']);
const basisLab = (basis) => (SHOWN_BASIS.has(basis) ? `<span class="lab dy-basis">${esc(basis)}</span>` : '');
const INFERRED_RULE = '蓝品花单染按花本身的颜色算：3 朵，染出同名的发色。标“按花色推测”的还没逐个在游戏里试过。';
const flowersLink = (item) => `<a class="go" href="${esc(pageHref('flowers', { flower: item }))}">${icon('flower')}<span class="lnk">配方与育种</span></a>`;

let uid = 0;

/** 杂交路线图：和花卉图鉴页单个花色的视图一样，取默认的那条配法。withLink：后面带去花卉图鉴的链接。 */
function routeHtml(item, withLink) {
  const { sp, c } = idx.flowerOf.get(item);
  const first = alternatives(sp, c.id)[0];
  const tree = !first || first.route.status === 'none'
    ? '<p class="none">暂无资料</p>'
    : `<div class="trees">${treeHtml(sp, pedigree(sp, c.id), { on: c.id, withWhy: true, pick: false })}</div>${stepsText(sp, first.route)}`;
  return tree + (withLink ? flowersLink(item) : '');
}

/** 展开、收起路线图的按钮和它管的区域。区域第一次展开时才画。 */
function routeToggle(item, label, withLink) {
  const id = `dy-r${uid++}`;
  return { button: `<button class="dy-tog" type="button" aria-expanded="false" aria-controls="${id}" data-route="${esc(item)}" data-link="${withLink ? 1 : ''}">${label}${icon('down')}</button>`,
    region: `<div class="dy-route" id="${id}" hidden></div>` };
}

// ---------- 倒查：一种发色 ----------

/** 能互换的普通花：一种时直接写花名；多种时写“X 色的普通花，任选一种”，下面列出有哪些。 */
function swapHtml(g) {
  if (g.items.length === 1) {
    const [r] = g.items;
    return `<li class="dy-swap"><p class="dy-line">${itemLink(r.item)}${count(g.count)}${r.preferred ? PREFERRED : ''}${doubt(r)}</p></li>`;
  }
  return `<li class="dy-swap"><p class="dy-line"><span class="dy-k">${esc(g.color)}的普通花</span><span class="lab">任选一种</span>${count(g.count)}</p>
    <ul class="rows wrap dy-names">${g.items.map((r) => `<li>${itemLink(r.item)}${r.preferred ? PREFERRED : ''}${doubt(r)}</li>`).join('')}</ul></li>`;
}

/** 要杂交的花：一朵一行，只写花名和朵数；点了展开它的杂交路线图。 */
function namedHtml(r) {
  const { c } = idx.flowerOf.get(r.item);
  const t = routeToggle(r.item, `<span class="pc" data-q="${esc(c.quality ?? '')}">${flowerImg(c, 32)}</span><span class="nm">${esc(r.item)}</span>${
    count(r.count)}<span class="lab">${esc(qText(r.quality))}</span>${r.preferred ? PREFERRED : ''}<span class="vh">，杂交路线</span>`, true);
  return `<li class="dy-named">${t.button}${basisLab(r.basis)}${doubt(r)}${t.region}</li>`;
}

function hairView(hair) {
  const s = singleFor(idx, hair);
  const m = mixFor(idx, hair);
  const single = s.swaps.length || s.named.length
    ? `<ul class="dy-list">${s.swaps.map(swapHtml).join('')}${s.named.map(namedHtml).join('')}</ul>` : '<p class="none">暂无资料</p>';
  const part = (color) => `<span class="dy-k">${esc(color)}的花</span>${count(m.count)}`;
  const pairs = m.pairs.map((p) => `<li><p class="dy-line">${part(p.colors[0])}<span class="dy-plus">+</span>${part(p.colors[1])}</p>${
    p.examples.map((eg) => `<p class="dy-eg"><span class="lab">如</span>${eg.items.map((x) => itemLink(x.item)).join('<span class="dy-plus">+</span>')}${eg.preferred ? PREFERRED : ''}</p>`).join('')}</li>`).join('');
  const pools = m.pools.map((p) => `<dt>${esc(p.color)}的花</dt><dd><ul class="rows wrap">${
    p.items.map((r) => `<li>${itemLink(r.item)}${doubt(r)}</li>`).join('')}</ul></dd>`).join('');
  const mix = m.pairs.length ? `<ul class="dy-list dy-pairs">${pairs}</ul><dl class="dy-dl dy-pools" aria-label="各颜色的花">${pools}</dl>` : '<p class="none">暂无资料</p>';
  return `<div class="dy-res" data-hair="${esc(hair)}">
    <div class="blk dy-single"><h2><span class="hl">单染</span></h2>${single}</div>
    <div class="blk dy-mixed"><h2><span class="hl">混染</span></h2>${mix}</div>
  </div>`;
}

// ---------- 正查：一朵花 ----------

/**
 * 标题下面“待确认”的原因，一条一行。有两种，分开写：
 * - flower：花色本身拿不准（flowers.json 的 uncertain，如名字），和花卉图鉴页标题处的一样；
 * - dye：染发资料拿不准（dye.json 的 uncertain，如花的颜色）。
 * 两种都有时标题旁只放一个“待确认”标签，原因各写一行。
 */
const reason = (note, of) => (note ? `<span class="lab why" data-of="${of}">${esc(uncertainText(note))}</span>` : '');

function flowerView(item) {
  const f = flowerInfo(idx, item);
  const { sp, c } = f;
  const sub = [sp.name, qText(c.quality), ...(c.aliases?.length ? [`又名 ${c.aliases.join('、')}`] : [])].join(' · ');
  const rows = [];
  if (f.status === 'entry') {
    rows.push(['单染', f.single ? `<ul class="rows"><li>${hairLink(f.single.hair)}${count(f.single.count)}${basisLab(f.single.basis)}</li></ul>` : '<span class="none">暂无资料</span>']);
    rows.push(['混染', f.mix ? `<ul class="rows dy-with">${f.mix.map((x) => `<li><span>和${esc(x.with)}的花</span><span class="tag">各 ${esc(dye.mixing.count_each)} 朵</span>${
      icon('arrow')}${x.hair ? hairLink(x.hair) : '<span class="none">暂无资料</span>'}</li>`).join('')}</ul>` : '<span class="none">暂无资料</span>']);
  } else {
    rows.push(['染发', `<span class="none">${f.status === 'gold' ? GOLD_TEXT : '暂无资料'}</span>`]);
  }
  if (needsBreeding(c.quality)) {
    const t = routeToggle(item, `${icon('grid')}<span class="lnk">杂交路线</span>`, false);
    rows.push(['杂交', `${t.button}${t.region}`]);
  }
  rows.push(['花卉', flowersLink(item)]);
  return `<div class="dy-res dy-flower" data-flower="${esc(item)}">
    <div class="head"><span class="dish">${flowerImg(c, 56)}</span>
      <div class="ttl"><h2 tabindex="-1"><span class="hl">${itemLink(c.name)}</span>${c.uncertain || f.uncertain ? ` ${WARN}` : ''}</h2>
      <span class="lab">${esc(sub)}</span>${reason(c.uncertain && c.uncertain_note, 'flower')}${reason(f.uncertain && f.note, 'dye')}</div></div>
    <dl class="dy-dl">${rows.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')}</dl>
  </div>`;
}

// ---------- 混染表、规则 ----------

function tableHtml() {
  const t = mixTable(idx);
  return `<div class="table-wrap"><table class="table dy-table">
    <thead><tr><td></td>${idx.colors.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
    <tbody>${idx.colors.map((a, i) => `<tr data-color="${esc(a)}"><th scope="row">${esc(a)}</th>${t[i].map((h) => (h
      ? `<td data-hair="${esc(h)}"><span class="dy-cell">${hd(h)}<span class="dy-cn">${esc(h)}</span></span></td>`
      : '<td class="dy-self"></td>')).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

chipsBox.innerHTML = idx.hairs.map((h) =>
  `<li><button class="chip" type="button" data-hair="${esc(h)}" aria-pressed="false">${hd(h)}<span class="t">${esc(h)}</span></button></li>`).join('');
mixBox.innerHTML = `<h2 id="h-mix"><span class="hl">混染表</span></h2><p class="lab">${esc(rule('混染'))}</p>${tableHtml()}`;
// 规则：图上的两条原文照写；有“按花色推测”的花时，再加一句本站写的：这种依据是什么意思
const rules = ['概率', '同色替换'].map((id) => [id, rule(id)]);
if (dye.by_flower.some((e) => e.single?.basis === '按花色推测')) rules.push(['按花色推测', INFERRED_RULE]);
rulesBox.innerHTML = `<h2 id="h-rules"><span class="hl">规则</span></h2><ul class="check">${rules.map(([id, text]) =>
  `<li data-rule="${id}">${icon('check')}<span>${esc(text)}</span></li>`).join('')}</ul>`;
mixBox.hidden = false;
rulesBox.hidden = false;

// ---------- 状态和网址 ----------

let q = readQuery(getParam, idx);

function render() {
  for (const b of chipsBox.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.hair === q.hair));
  out.innerHTML = q.hair ? hairView(q.hair) : q.flower ? flowerView(q.flower) : '';
  // 混染表里标出这次查的：发色的格子；花的颜色那一行
  const fc = q.flower ? idx.byItem.get(q.flower)?.flower_color : null;
  for (const td of mixBox.querySelectorAll('td[data-hair]')) td.classList.toggle('on', td.dataset.hair === q.hair);
  for (const tr of mixBox.querySelectorAll('tr[data-color]')) tr.classList.toggle('on', tr.dataset.color === fc);
}

const sameQuery = (a, b) => a.hair === b.hair && a.flower === b.flower;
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

/** 结果的上沿不在屏幕上时，滚到顶栏下面。 */
function show(el) {
  const top = el.getBoundingClientRect().top;
  if (top < headBottom() || top > innerHeight * 0.75) scrollToEl(el);
}

function pickFlower(item) {
  input.value = '';
  search();
  go({ hair: null, flower: item });
  out.querySelector('h2')?.focus({ preventScroll: true });
  show(out);
}

function pickHair(hair, fromChip) {
  go(q.hair === hair && fromChip ? { hair: null, flower: null } : { hair, flower: null }); // 再点一次按下的发色：取消
  if (!fromChip) {
    const chip = chipsBox.querySelector(`[data-hair="${CSS.escape(hair)}"]`);
    chip.focus({ preventScroll: true });
    show(chipsBox);
  }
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

main.addEventListener('click', (e) => {
  const flower = e.target.closest('button[data-flower]');
  if (flower) { pickFlower(flower.dataset.flower); return; }
  const chip = e.target.closest('#dy-hairs button[data-hair]');
  if (chip) { pickHair(chip.dataset.hair, true); return; }
  const link = e.target.closest('a[data-hair]');
  if (link && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    pickHair(link.dataset.hair, false);
    return;
  }
  const tog = e.target.closest('button.dy-tog');
  if (tog) {
    const region = document.getElementById(tog.getAttribute('aria-controls'));
    const open = tog.getAttribute('aria-expanded') !== 'true';
    if (open && !region.childElementCount) region.innerHTML = routeHtml(tog.dataset.route, !!tog.dataset.link);
    region.hidden = !open;
    tog.setAttribute('aria-expanded', String(open));
  }
});

/**
 * 链接指向本页的某个查询（同一路径，只带 ?hair、?flower，没有 # 片段，不开新窗口）时，返回整页跳过去后会显示的查询；否则 null。
 * 参数照打开页面时的读法（readQuery），不认识的值当作没有，所以指向空状态的也算。
 */
function hereQuery(a) {
  const url = new URL(a.href, location.href);
  if (a.target || url.origin !== location.origin || url.pathname !== location.pathname || url.hash) return null;
  if ([...url.searchParams.keys()].some((k) => k !== 'hair' && k !== 'flower')) return null;
  return readQuery((k) => url.searchParams.get(k), idx);
}

// 拦下指向本页的整页跳转（见文件开头）。main 里的发色链接上面已经处理过（defaultPrevented）。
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
  else if (next.hair) pickHair(next.hair, false);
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
