// 花卉页：配方查询 + 育种路线 + 品质总表 + 花卉攻略。
// 网址参数（见 site/README.md）：
//   ?species=<品种 id>&color=<花色 id>  定位到品种和花色；选花色时网址跟着改，能直接分享
//   ?flower=<物品 id>                  物品小卡用：花色全名定位到花色；品种物品 id 定位到品种
//   ?section=<攻略节 id>                滚到花卉攻略的那一节

import { loadData, itemLink, icon, esc, getParam, pageHref, uncertainText, headBottom, scrollToEl, reveal } from './site.js';
import { routeFor, recipesOf, alternatives } from './breeding.js';

const QUALITIES = ['普通', '蓝', '紫', '金'];
const qText = (q) => (q === '普通' ? '普通' : q ? `${q}品` : '品质待确认');
const WARN = '<span class="tag warn">待确认</span>';
/** “待确认”的原因：次要文字，写在标签下面。 */
const why = (note) => `<span class="lab why">${esc(uncertainText(note))}</span>`;

// 攻略段落里写给数据维护者的话、描述原图版面的话，不显示（逐条列在下面）
const HIDDEN_PARAGRAPHS = new Set([
  '花色页“用途”一栏：白矮牵牛写“演出道具”，黑绒月季写“演出道具、杂交花”。',
  '14 种花 • 48 组配方',
  '每个花朵图标是一格的位置标记，要栽的是对应花色的整株小丽花。',
]);
// 布局说明里描述原图版面的话，不显示
const HIDDEN_NOTES = new Set(['左上角 2×2 用方框圈出；24 格播种，24 格留空']);

const [flowers, guides, sources] = await Promise.all([loadData('flowers'), loadData('flower-guides'), loadData('sources')]);

const main = document.getElementById('main');
const bySpecies = new Map(flowers.map((s) => [s.id, s]));
// 花色全名（= 物品 id）→ [品种, 花色]
const byFullName = new Map(flowers.flatMap((s) => s.colors.map((c) => [c.name, [s, c]])));

const state = { sp: null, color: null };

// ---------- 小部件 ----------

const flowerImg = (c, size = 32) =>
  `<img src="assets/items/${encodeURIComponent(c.name)}.webp" alt="" width="${size}" height="${size}" loading="lazy">`;
const speciesImg = (s, size = 32) =>
  `<img src="assets/flowers/${encodeURIComponent(s.id)}.webp" alt="" width="${size}" height="${size}">`;

/** 一个花色：图标 + 短名。id 为 null 时是“待确认”。 */
function fl(sp, id) {
  if (id == null) return '<span class="fl none">待确认</span>';
  const c = sp.colors.find((x) => x.id === id);
  return `<span class="fl">${flowerImg(c)}${esc(c.id)}</span>`;
}

/** 一条配方：亲本 + 亲本 → 产出（品质）。待确认的配方，原因写在下一行；育种路线里不重复写（上面“配方”那块写了）。 */
function equation(sp, r, { note = true } = {}) {
  const child = sp.colors.find((c) => c.id === r.child);
  return `<span class="eq">${fl(sp, r.parents[0])}+${fl(sp, r.parents[1])}${icon('arrow')}${fl(sp, r.child)}<span class="lab">${qText(child.quality)}</span>${
    r.uncertain ? `${WARN}${note ? why(r.uncertain_note) : ''}` : ''}</span>`;
}

function steps(sp, route) {
  return `<ol class="steps">${route.steps.map((s, i) =>
    `<li><span class="n">${i + 1}</span>${equation(sp, s.recipe, { note: false })}</li>`).join('')}</ol>`;
}

// ---------- 选择器 ----------

function renderPickers() {
  const sp = state.sp;
  const colors = sp ? [...sp.colors].sort((a, b) => QUALITIES.indexOf(a.quality) - QUALITIES.indexOf(b.quality)) : [];
  return `<ul class="chips" aria-label="品种">${flowers.map((s) =>
    `<li><button class="chip" type="button" data-species="${esc(s.id)}" aria-pressed="${s === sp}">${speciesImg(s)}<span class="t">${esc(s.name)}</span></button></li>`).join('')}</ul>
  ${sp ? `<ul class="chips colors" aria-label="花色">${colors.map((c) =>
    `<li><button class="chip" type="button" data-species="${esc(sp.id)}" data-color="${esc(c.id)}" aria-pressed="${c === state.color}">${flowerImg(c, 40)}<span class="t">${esc(c.id)}</span><span class="lab">${qText(c.quality)}</span></button></li>`).join('')}</ul>` : ''}`;
}

// ---------- 答案 ----------

function speciesHead(sp) {
  const sub = [sp.origin, sp.season].filter(Boolean).join(' · ');
  return `<div class="head"><span class="dish">${speciesImg(sp, 56)}</span>
    <div class="ttl"><h2 tabindex="-1"><span class="hl">${esc(sp.name)}</span>${sp.uncertain ? ` ${WARN}` : ''}</h2>${sub ? `<span class="lab">${esc(sub)}</span>` : ''}${
  sp.uncertain ? why(sp.uncertain_note) : ''}</div></div>`;
}

function renderSpecies(sp) {
  return `${speciesHead(sp)}
    <div class="blk"><h3>配方</h3><ul class="steps">${sp.recipes.map((r) => `<li>${equation(sp, r)}</li>`).join('')}</ul></div>`;
}

function renderColor(sp, c) {
  const own = recipesOf(sp, c.id);
  const uses = sp.recipes.filter((r) => r.parents.includes(c.id));
  const head = `<div class="head"><span class="dish">${flowerImg(c, 56)}</span>
    <div class="ttl"><h2 tabindex="-1"><span class="hl">${itemLink(c.name)}</span>${c.uncertain ? ` ${WARN}` : ''}</h2>
    <span class="lab">${esc(sp.name)} · ${qText(c.quality)}</span>${c.uncertain ? why(c.uncertain_note) : ''}</div></div>`;

  const parts = [head];
  const route = routeFor(sp, c.id);
  if (route.status === 'base') {
    parts.push(`<div class="blk"><h3>配方</h3><p>普通花色，不用杂交${sp.origin ? `<span class="lab"> · ${esc(sp.origin)}</span>` : ''}</p></div>`);
  } else {
    parts.push(`<div class="blk"><h3>配方</h3>${own.length
      ? `<ul class="steps">${own.map((r) => `<li>${equation(sp, r)}</li>`).join('')}</ul>` : '<p class="none">暂无资料</p>'}</div>`);
    // 路线里有待确认的步骤（亲本待确认，或配方本身待确认）：标题也标“待确认”
    parts.push(route.status === 'none'
      ? '<div class="blk route"><h3>育种路线</h3><p class="none">暂无资料</p></div>'
      : `<div class="blk route"><h3>育种路线 <span class="lab">${route.steps.length} 步</span>${route.status === 'uncertain' || route.steps.some((s) => s.recipe.uncertain) ? ` ${WARN}` : ''}</h3>${steps(sp, route)}</div>`);
    // 多条配方：上面是步数最少的那条，其余的折叠起来
    for (const { route: alt } of alternatives(sp, c.id).slice(1)) {
      parts.push(`<details class="blk alt"><summary><span class="lnk">另一种配法</span> <span class="lab">${alt.steps.length} 步</span></summary>${steps(sp, alt)}</details>`);
    }
  }
  if (uses.length) {
    parts.push(`<div class="blk"><h3>可配出</h3><ul class="steps">${uses.map((r) => `<li>${equation(sp, r)}</li>`).join('')}</ul></div>`);
  }
  return parts.join('');
}

function renderAnswer() {
  const { sp, color } = state;
  if (!sp) return '';
  return color ? renderColor(sp, color) : renderSpecies(sp);
}

// ---------- 品质总表 ----------

function renderTable() {
  return `<div class="table-wrap"><table class="table qt">
    <thead><tr><th scope="col">品种</th>${QUALITIES.map((q) => `<th scope="col">${qText(q)}</th>`).join('')}</tr></thead>
    <tbody>${flowers.map((s) => `<tr><th scope="row"><span class="qsp">${speciesImg(s)}<span>${esc(s.name)}</span></span></th>${
      QUALITIES.map((q) => {
        const cs = s.colors.filter((c) => c.quality === q);
        return `<td data-quality="${q}">${cs.length ? cs.map((c) =>
          `<button class="qc" type="button" data-species="${esc(s.id)}" data-color="${esc(c.id)}">${flowerImg(c, 24)}<span>${esc(c.id)}</span></button>`).join('')
          : '<span class="none">—</span>'}</td>`;
      }).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

// ---------- 攻略 ----------

const authorOf = new Map(sources.refs.map((r) => [r.file, r.author]));
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

function credit(src) {
  const who = [];
  if (src.wiki) who.push('B 站星布谷地 wiki');
  for (const a of new Set(list(src.refs).map((f) => authorOf.get(f) ?? null))) {
    who.push(a ? `${a}（玩家攻略图）` : '玩家攻略图（未署名）');
  }
  return `<p class="lab">出处：${esc(who.join('、'))}</p>`;
}

function table(t) {
  const head = t.headers.some((h) => h !== '')
    ? `<thead><tr>${t.headers.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>` : '';
  return `<figure class="blk">${t.title ? `<figcaption><h4>${esc(t.title)}</h4></figcaption>` : ''}
    <div class="table-wrap"><table class="table">${head}<tbody>${t.rows.map((r) =>
      `<tr>${r.map((v) => `<td${v.length > 8 ? ' class="long"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></figure>`;
}

function layout(l) {
  const keys = Object.keys(l.legend ?? {});
  for (const row of l.cells) for (const k of row) if (k != null && !keys.includes(k)) keys.push(k);
  // 图例写的是某个花色全名时，格子里画这个花色的图标
  const flowerOf = (k) => byFullName.get(l.legend?.[k])?.[1];
  const cell = (k) => {
    if (k == null) return '<span class="cell empty"></span>';
    const c = flowerOf(k);
    return `<span class="cell k${keys.indexOf(k) % 3}" title="${esc(l.legend?.[k] ?? k)}">${c ? flowerImg(c, 28) : esc(k)}</span>`;
  };
  const cols = Math.max(...l.cells.map((r) => r.length));
  const hasEmpty = l.cells.some((r) => r.includes(null));
  // 图例：代号已经写在说明里（如“黄”→“黄小丽花”、“A”→“花色 A”）就不重复写代号
  const legend = keys.map((k) => {
    const text = l.legend?.[k] ?? k;
    return `<li>${cell(k)}<span>${text.includes(k) ? '' : `${esc(k)}：`}${esc(text)}</span></li>`;
  });
  if (hasEmpty) legend.push(`<li>${cell(null)}<span>留空</span></li>`);
  return `<figure class="blk plot-fig">${l.title ? `<figcaption><h4>${esc(l.title)}</h4></figcaption>` : ''}
    <div class="plot" style="--cols:${cols}" role="img" aria-label="${esc(`${l.title ?? '布局'}：${l.cells.length} 行 ${cols} 列`)}">${
      l.cells.map((r) => r.map(cell).join('')).join('')}</div>
    <ul class="legend">${legend.join('')}</ul>
    ${l.note && !HIDDEN_NOTES.has(l.note) ? `<p class="lab">${esc(l.note)}</p>` : ''}</figure>`;
}

function guide(g) {
  const paras = (g.paragraphs ?? []).filter((p) => p !== g.summary && !HIDDEN_PARAGRAPHS.has(p));
  return `<article class="guide sec" id="${esc(`g-${g.id}`)}" data-section="${esc(g.id)}">
    <h3><span class="hl">${esc(g.title)}</span>${g.uncertain ? ` ${WARN}` : ''}</h3>
    ${g.uncertain ? `<p class="lab">${esc(uncertainText(g.uncertain_note))}</p>` : ''}
    ${g.summary ? `<p class="sum">${esc(g.summary)}</p>` : ''}
    ${paras.length ? `<div class="prose">${paras.map((p) => `<p>${esc(p)}</p>`).join('')}</div>` : ''}
    ${(g.tables ?? []).map(table).join('')}
    ${g.layouts?.length ? `<div class="plots">${g.layouts.map(layout).join('')}</div>` : ''}
    ${credit(g.source)}
  </article>`;
}

// ---------- 页面 ----------

main.innerHTML = `
<section class="sec" id="query">
  <h1><span class="hl">花卉</span></h1>
  <div class="cols">
    <div class="col pickers"></div>
    <div class="col answer" id="answer" aria-live="polite"></div>
  </div>
</section>
<section class="sec" id="quality">
  <h2><span class="hl">品质总表</span></h2>
  ${renderTable()}
</section>
<section class="sec" id="guides">
  <h2><span class="hl">花卉攻略</span></h2>
  <ul class="rows wrap toc">${guides.map((g) =>
    `<li><a class="go" href="${esc(pageHref('flowers', { section: g.id }))}" data-goto="${esc(g.id)}"><span class="lnk">${esc(g.title)}</span></a></li>`).join('')}</ul>
  ${guides.map(guide).join('')}
</section>`;

const pickers = main.querySelector('.pickers');
const answer = main.querySelector('#answer');

function render() {
  pickers.innerHTML = renderPickers();
  answer.innerHTML = renderAnswer();
}

/**
 * 选品种、花色。show：把答案滚进屏幕。focus：焦点放到哪（选择器整块重画了，原来的按钮已经不在）：
 * 'answer' 是答案的标题（读屏软件读出选中了什么），'picker' 是重画后的同一个按钮。
 */
function select(sp, color, { share = true, show = false, focus = null } = {}) {
  state.sp = sp;
  state.color = color;
  render();
  if (share) {
    history.replaceState(null, '', pageHref('flowers', { species: sp?.id, color: color?.id }));
  }
  if (focus === 'answer') answer.querySelector('h2')?.focus({ preventScroll: true });
  if (focus === 'picker') {
    pickers.querySelector(`.chips:not(.colors) [data-species="${CSS.escape(sp.id)}"]`)?.focus({ preventScroll: true });
  }
  if (show) showAnswer();
}

/**
 * 答案的标题不在屏幕上半截（手机竖屏时它在选择器下面，从品质总表点过来时在上面）：滚过去。
 * 再看育种路线：第一步没露出来（手机横屏屏幕矮）就往下滚，但“配方”那块不滚出顶栏。
 */
function showAnswer() {
  const top = answer.getBoundingClientRect().top;
  if (top < headBottom() || top > innerHeight * 0.5) scrollToEl(answer);
  const route = answer.querySelector('.route');
  if (route) {
    const recipeBlk = answer.querySelector('.blk');
    reveal([[recipeBlk, route.querySelector('.steps li, p') ?? route], [answer, answer.querySelector('.head')]]);
  }
}

main.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-species]');
  if (btn) {
    const sp = bySpecies.get(btn.dataset.species);
    const color = btn.dataset.color ? sp.colors.find((c) => c.id === btn.dataset.color) : null;
    select(sp, color, { show: !!color, focus: color ? 'answer' : 'picker' });
    return;
  }
  const go = e.target.closest('[data-goto]');
  if (go) {
    e.preventDefault();
    goSection(go.dataset.goto);
  }
});

function goSection(id) {
  const el = main.querySelector(`[data-section="${CSS.escape(id)}"]`);
  if (!el) return;
  history.replaceState(null, '', pageHref('flowers', { section: id }));
  scrollToEl(el);
}

/** ?flower= 的值：花色全名 → [品种, 花色]；品种 id 或品种物品 id（如“紫罗兰（品种）”）→ [品种, null]。 */
function resolveFlower(v) {
  if (byFullName.has(v)) return byFullName.get(v);
  const sp = bySpecies.get(v) ?? bySpecies.get(v.replace(/（品种）$/, ''));
  return sp ? [sp, null] : [null, null];
}

// 网址定位
{
  let sp = bySpecies.get(getParam('species') ?? '') ?? null;
  let color = sp?.colors.find((c) => c.id === getParam('color')) ?? null;
  if (!sp && getParam('flower')) [sp, color] = resolveFlower(getParam('flower'));
  const section = getParam('section');
  select(sp, color, { share: false, show: !!color && !section });
  if (section) goSection(section);
}
