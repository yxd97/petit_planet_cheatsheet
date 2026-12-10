// 菜谱页：顶部搜索框即时过滤菜谱（菜名或别名包含输入就算），下面的筛选面板按食材（代码里叫素材，mat）、稀有度、难度、厨具、分类筛菜，两者叠加。
// 搜索框空着时按难度分节列出（筛选后只留命中的菜，空的节不显示）；有搜索词时按匹配程度排成一列。
// 每道菜默认是紧凑的一行（图标、菜名、厨具、体力），点开展开完整配方；搜到唯一一道或菜名完全相同时直接展开。
// 网址跟着页面状态走：?q= 是搜索词（点开一道菜时是它的菜名），筛选条件写在 mat、qual、mode、diff、ware、cat 里（见 js/recipe-filter.js）。

import { loadData, icon, esc, getParam, pageHref, itemHash, norm, matchScore, aliasMap, onInput, uncertainText, clearable, qualityNeed } from './site.js';
import { QUALITIES, MODES, filterIndex, readFilter, normalizeFilter, filterParams, filterRecipes, activeCount, emptyFilter } from './recipe-filter.js';

const SECTION_ORDER = ['简单', '招牌', '宴客'];

const input = document.getElementById('rcp-q');
clearable(input);
const out = document.getElementById('rcp-out');
const filterBox = document.getElementById('rcp-filter');

/** 分节：有难度按难度；没有难度的按菜谱类型（如“隐藏/秘制”）；都没有的归“其他”。 */
const sectionOf = (r) => r.difficulty ?? (r.recipe_type && r.recipe_type !== '常规' ? r.recipe_type : '其他');

const text = (v) => (v == null ? '<p class="none">暂无资料</p>' : `<p>${esc(v)}</p>`);

/** 稀有度的说法：“紫色”；普通就是“普通”。 */
const qualityText = (q) => (q === '普通' ? q : `${q}色`);

function summaryHtml(r) {
  const sub = [r.cookware, r.dish_category, sectionOf(r) === '其他' ? null : sectionOf(r)].filter(Boolean).join(' · ');
  const warn = r.uncertain ? ' <span class="tag warn">待确认</span>' : '';
  const why = r.uncertain ? `<span class="lab">${esc(uncertainText(r.uncertain_note))}</span>` : '';
  const power = r.stamina == null
    ? '<span class="tag power none">体力 暂无资料</span>'
    : `<span class="tag power">体力 ${esc(r.stamina)}</span>`;
  return `<summary class="head">
    <span class="dish"><img src="assets/dishes/${encodeURIComponent(r.id)}.webp" alt="" width="56" height="56" loading="lazy"></span>
    <span class="ttl"><h3><span class="nm">${esc(r.name)}</span>${warn}</h3><span class="lab">${esc(sub)}</span>${why}</span>
    ${power}
  </summary>`;
}

function slotHtml(s, names) {
  const quality = s.quality ? `<span class="lab">· ${esc(qualityNeed(s.quality))}</span>` : '';
  return `<li><a class="go" href="${esc(itemHash(s.group))}" data-item="${esc(s.group)}">${icon('box')}<span class="lnk">${
    esc(names.get(s.group) ?? s.need)}</span></a>${quality}${s.count > 1 ? `<span class="lab">×${esc(s.count)}</span>` : ''}</li>`;
}

// 备注里讲出处的话不显示：“体力值 / 难度取自玩家攻略图……”整条不显示；括号里交代出处的去掉括号
const notesShown = (notes) => notes.filter((n) => !/^(体力值|难度)取自玩家攻略图/.test(n))
  .map((n) => n.replace(/（玩家攻略图[^）]*）/, ''));

function detailHtml(r, names) {
  const notes = notesShown(r.notes);
  const paras = notes.length ? notes.map((n) => `<p>${esc(n)}</p>`).join('') : text(null);
  const rows = r.slots.length
    ? [['食材', `<ul class="slots">${r.slots.map((s) => slotHtml(s, names)).join('')}</ul>`]]
    : [['做法', paras]]; // 没有固定槽位的菜（奇迹盛宴、神秘菜肴）：做法写在 notes 里
  rows.push(['效果', text(r.effect)], ['解锁', text(r.unlock)]);
  if (r.slots.length && notes.length) rows.push(['备注', paras]);
  return `<dl class="rcp-body">${rows.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')}</dl>`;
}

const [recipes, items, nameTable] = await Promise.all([loadData('recipes'), loadData('items'), loadData('names')]);
const names = new Map(items.map((it) => [it.id, it.name]));
const extraAliases = aliasMap(nameTable, '菜谱');
const idx = filterIndex(items, recipes);
let state = readFilter(getParam, idx);

function setUrl(q) {
  history.replaceState(null, '', pageHref('recipes', { q: q || null, ...filterParams(state) }) + location.hash);
}

// ---------- 筛选面板 ----------

// 口径给玩家看的说法：内部的值（MODES、网址参数 mode=必需）不变，只换显示文字
const MODE_TEXT = { 可放: '能放的菜', 必需: '点名要的菜' };

/** 一组标签按钮。key 对应条件里的字段，data-v 是内部的值，text 给出显示文字（不给就显示值）；qual 的按钮前面画品质色点。 */
function chipsHtml(key, values, text = {}) {
  return `<div class="chips" role="group" aria-labelledby="flt-${key}" data-key="${key}">${values.map((v) =>
    `<button class="chip plain" type="button" data-v="${esc(v)}" aria-pressed="false">${
      key === 'qual' ? `<i class="qd" data-q="${esc(v)}"></i>` : ''}<span class="t">${esc(text[v] ?? v)}</span></button>`).join('')}</div>`;
}

function materialSelect() {
  const opts = (kind) => idx.materials.filter((m) => (m.kind === '大类') === kind)
    .map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
  return `<span class="search flt-sel"><select aria-labelledby="flt-mat"><option value="">不限</option>${
    `<optgroup label="食材大类">${opts(true)}</optgroup><optgroup label="食材">${opts(false)}</optgroup>`}</select>${icon('down')}</span>`;
}

const ROWS = [
  ['mat', '食材', materialSelect()], // 页面上叫“食材”，和下拉框分组、菜谱详情一致；代码里仍叫素材（mat）
  ['qual', '稀有度', chipsHtml('qual', QUALITIES)],
  ['mode', '范围', chipsHtml('mode', MODES, MODE_TEXT)],
  ['diff', '难度', chipsHtml('diff', idx.difficulties)],
  ['ware', '厨具', chipsHtml('ware', idx.wares)],
  ['cat', '分类', chipsHtml('cat', idx.cats)],
];

filterBox.innerHTML = `<div class="flt-bar">
    <button class="chip plain flt-tog" type="button" aria-controls="rcp-flt">${icon('funnel')}<span class="t">筛选</span><span class="n" aria-hidden="true" hidden></span><span class="vh"></span>${icon('down')}</button>
    <span class="flt-count" role="status"></span>
    <button class="chip plain flt-clear" type="button" hidden>${icon('x')}<span class="t">清空筛选</span></button>
  </div>
  <div class="flt" id="rcp-flt">${ROWS.map(([key, label, html]) =>
    `<span class="flt-k" id="flt-${key}" data-row="${key}">${label}</span><div class="flt-v" data-row="${key}">${html}</div>`).join('')}</div>`;

const toggle = filterBox.querySelector('.flt-tog');
const panel = filterBox.querySelector('.flt');
const badge = toggle.querySelector('.n');
const badgeText = toggle.querySelector('.vh');
const countEl = filterBox.querySelector('.flt-count');
const clearBtn = filterBox.querySelector('.flt-clear');
const select = filterBox.querySelector('select');

/** 展开、收起面板。默认：屏幕够大（宽、高都至少 600px）时展开；手机上收起，免得把菜谱挤出第一屏。 */
function setOpen(open) {
  panel.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
}
setOpen(matchMedia('(min-width: 600px) and (min-height: 600px)').matches);
toggle.addEventListener('click', () => setOpen(panel.hidden));

/** 控件跟着条件走：下拉框、按钮的按下状态；没选素材时不显示稀有度和范围（口径）；角标写生效的条件数。 */
function syncControls() {
  select.value = state.mat ?? '';
  for (const group of panel.querySelectorAll('[data-key]')) {
    const v = state[group.dataset.key];
    for (const b of group.querySelectorAll('button')) b.setAttribute('aria-pressed', String(Array.isArray(v) ? v.includes(b.dataset.v) : v === b.dataset.v));
  }
  for (const el of panel.querySelectorAll('[data-row="qual"], [data-row="mode"]')) el.hidden = !state.mat;
  const n = activeCount(state);
  badge.hidden = !n;
  badge.textContent = n || '';
  badgeText.textContent = n ? `，${n} 个条件` : '';
  clearBtn.hidden = !n;
}

function update() {
  state = normalizeFilter(state, idx);
  syncControls();
  apply();
  setUrl(input.value.trim());
}

panel.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-v]');
  if (!b) return;
  const key = b.closest('[data-key]').dataset.key;
  const v = b.dataset.v;
  if (key === 'qual') state.qual = state.qual === v ? null : v; // 再点一次取消
  else if (key === 'mode') state.mode = v;
  else state[key] = state[key].includes(v) ? state[key].filter((x) => x !== v) : [...state[key], v];
  update();
});
select.addEventListener('change', () => {
  state.mat = select.value || null;
  update();
});
clearBtn.addEventListener('click', () => {
  state = emptyFilter();
  update();
  toggle.focus(); // 清空按钮随即隐藏，焦点交给“筛选”按钮
});

// ---------- 菜谱列表 ----------

const cards = recipes.map((r) => {
  const el = document.createElement('details');
  el.className = 'rcp';
  el.dataset.id = r.id;
  el.innerHTML = summaryHtml(r);
  const keys = [...new Set([r.name, ...r.aliases, ...(extraAliases.get(r.name) ?? [])])];
  return { r, el, keys, section: sectionOf(r) };
});

/** 展开一道菜：完整配方第一次展开时才生成。 */
function expand(card) {
  if (!card.el.querySelector('.rcp-body')) card.el.insertAdjacentHTML('beforeend', detailHtml(card.r, names));
  card.el.open = true;
}

// 用户点开、收起：网址跟着变
for (const card of cards) {
  card.el.querySelector('summary').addEventListener('click', (e) => {
    e.preventDefault(); // 展开、收起由这里管，不用 details 的默认切换
    if (card.el.open) {
      card.el.open = false;
      setUrl(input.value.trim());
    } else {
      expand(card);
      setUrl(card.r.name);
    }
  });
}

const sectionTitles = [...SECTION_ORDER, ...new Set(cards.map((c) => c.section).filter((s) => !SECTION_ORDER.includes(s)))];
out.innerHTML = `<div class="rcp-secs">${sectionTitles.map((t) =>
  `<section class="sec"><h2><span class="hl">${esc(t)}</span></h2><div class="rcp-list" data-sec="${esc(t)}"></div></section>`).join('')}</div>
  <div class="rcp-list rcp-hits" hidden></div><p class="none rcp-empty" hidden>没有找到</p>`;
const secs = out.querySelector('.rcp-secs');
const hitsBox = out.querySelector('.rcp-hits');
const empty = out.querySelector('.rcp-empty');
const lists = new Map([...out.querySelectorAll('[data-sec]')].map((el) => [el.dataset.sec, el]));
for (const c of cards) lists.get(c.section).append(c.el);

function apply() {
  const q = norm(input.value);
  const { ids, gap } = filterRecipes(recipes, idx, state);
  for (const c of cards) {
    c.el.open = false;
    c.el.hidden = Boolean(ids) && !ids.has(c.r.id);
  }
  let shown;
  if (gap) {
    secs.hidden = true;
    hitsBox.hidden = true;
    empty.hidden = true;
  } else if (!q) {
    for (const c of cards) lists.get(c.section).append(c.el);
    for (const list of lists.values()) list.parentElement.hidden = !list.querySelector('.rcp:not([hidden])');
    shown = cards.filter((c) => !c.el.hidden).length;
    secs.hidden = !shown;
    hitsBox.hidden = true;
    empty.hidden = shown > 0;
  } else {
    const hits = cards.filter((c) => !c.el.hidden).map((c) => [matchScore(c.keys, q), c]).filter(([s]) => s >= 0)
      .sort((a, b) => a[0] - b[0] || a[1].r.name.length - b[1].r.name.length);
    hitsBox.replaceChildren(...hits.map(([, c]) => c.el));
    shown = hits.length;
    secs.hidden = true;
    hitsBox.hidden = !hits.length;
    empty.hidden = hits.length > 0;
    // 只搜到一道，或菜名完全相同（分享的网址就是这样）：直接展开
    if (hits.length === 1 || hits[0]?.[0] === 0) expand(hits[0][1]);
  }
  // 第一行的命中数是一直在的实时区域（role="status"）：结果变了读屏就会读，面板展开时也在第一屏。
  // 选了稀有度，而素材的候选里没有这一档：只在这里写“资料里没有紫色的蘑菇”，列表区空着，不显示成“0 道菜”。
  // 数据分不出“游戏里本来没有这一档”和“缺资料”，这句话两种情况都说得通
  countEl.textContent = gap ? `资料里没有${qualityText(state.qual)}的${names.get(state.mat)}`
    : shown != null && (q || activeCount(state)) ? `共 ${shown} 道` : '';
}

onInput(input, () => {
  apply();
  setUrl(input.value.trim());
});

const q0 = getParam('q');
if (q0) input.value = q0;
syncControls();
apply();
