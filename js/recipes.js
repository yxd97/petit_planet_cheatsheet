// 菜谱页：顶部搜索框即时过滤菜谱（菜名或别名包含输入就算）。搜索框空着时按难度分节列出全部菜谱。
// 每道菜默认是紧凑的一行（图标、菜名、厨具、体力），点开展开完整配方；搜到唯一一道或菜名完全相同时直接展开。
// 网址 ?q= 跟着页面状态走：输入时是搜索词，点开一道菜时是它的菜名，复制网址就能分享这道菜。

import { loadData, icon, esc, getParam, pageHref, itemHash } from './site.js';

const SECTION_ORDER = ['简单', '招牌', '宴客'];
// notes 里引用玩家攻略截图编号和行号的（如“215124_320 第 6 行右”）是写给数据维护者的，不显示
const MAINTAINER_NOTE = /\d+_\d+ 第 \d+ 行/;

const norm = (s) => String(s).toLowerCase().replace(/\s+/g, '');
const input = document.getElementById('rcp-q');
const out = document.getElementById('rcp-out');

/** 分节：有难度按难度；没有难度的按菜谱类型（如“隐藏/秘制”）；都没有的归“其他”。 */
const sectionOf = (r) => r.difficulty ?? (r.recipe_type && r.recipe_type !== '常规' ? r.recipe_type : '其他');

const text = (v) => (v == null ? '<p class="none">暂无资料</p>' : `<p>${esc(v)}</p>`);

function summaryHtml(r) {
  const sub = [r.cookware, r.dish_category, sectionOf(r) === '其他' ? null : sectionOf(r)].filter(Boolean).join(' · ');
  const warn = r.uncertain ? ` <span class="tag warn" title="${esc(r.uncertain_note)}">待确认</span>` : '';
  const power = r.stamina == null
    ? '<span class="tag power none">体力 暂无资料</span>'
    : `<span class="tag power">体力 ${esc(r.stamina)}</span>`;
  return `<summary class="head">
    <span class="dish"><img src="assets/dishes/${encodeURIComponent(r.id)}.webp" alt="" width="56" height="56" loading="lazy"></span>
    <span class="ttl"><h3><span class="nm">${esc(r.name)}</span>${warn}</h3><span class="lab">${esc(sub)}</span></span>
    ${power}
  </summary>`;
}

function slotHtml(s, names) {
  const quality = s.quality ? `<span class="lab">· 需${esc(s.quality)}色</span>` : '';
  return `<li><a class="go" href="${esc(itemHash(s.group))}" data-item="${esc(s.group)}">${icon('box')}<span class="lnk">${
    esc(names.get(s.group) ?? s.need)}</span></a>${quality}<span class="lab">×${esc(s.count)}</span></li>`;
}

function detailHtml(r, names) {
  const notes = r.notes.filter((n) => !MAINTAINER_NOTE.test(n));
  const paras = notes.length ? notes.map((n) => `<p>${esc(n)}</p>`).join('') : text(null);
  const rows = r.slots.length
    ? [['食材', `<ul class="slots">${r.slots.map((s) => slotHtml(s, names)).join('')}</ul>`]]
    : [['做法', paras]]; // 没有固定槽位的菜（奇迹盛宴、神秘菜肴）：做法写在 notes 里
  rows.push(['效果', text(r.effect)], ['解锁', text(r.unlock)]);
  if (r.slots.length && notes.length) rows.push(['备注', paras]);
  return `<dl class="rcp-body">${rows.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')}</dl>`;
}

/** 越小越靠前：0 完全相同，1 开头相同，2 包含；-1 不匹配。 */
function score(keys, q) {
  let best = -1;
  for (const k of keys) {
    const t = norm(k);
    const s = t === q ? 0 : t.startsWith(q) ? 1 : t.includes(q) ? 2 : -1;
    if (s >= 0 && (best < 0 || s < best)) best = s;
  }
  return best;
}

function setUrl(q) {
  history.replaceState(null, '', pageHref('recipes', { q: q || null }) + location.hash);
}

const [recipes, items, nameTable] = await Promise.all([loadData('recipes'), loadData('items'), loadData('names')]);
const names = new Map(items.map((it) => [it.id, it.name]));
const extraAliases = new Map(nameTable.filter((n) => n.type === '菜谱').map((n) => [n.name, n.aliases]));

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

function apply(raw) {
  const q = norm(raw);
  for (const c of cards) c.el.open = false;
  if (!q) {
    for (const c of cards) lists.get(c.section).append(c.el);
    secs.hidden = false;
    hitsBox.hidden = true;
    empty.hidden = true;
    return;
  }
  const hits = cards.map((c) => [score(c.keys, q), c]).filter(([s]) => s >= 0)
    .sort((a, b) => a[0] - b[0] || a[1].r.name.length - b[1].r.name.length);
  hitsBox.replaceChildren(...hits.map(([, c]) => c.el));
  secs.hidden = true;
  hitsBox.hidden = !hits.length;
  empty.hidden = hits.length > 0;
  // 只搜到一道，或菜名完全相同（分享的网址就是这样）：直接展开
  if (hits.length === 1 || hits[0]?.[0] === 0) expand(hits[0][1]);
}

input.addEventListener('input', () => {
  apply(input.value);
  setUrl(input.value.trim());
});

const q0 = getParam('q');
if (q0) input.value = q0;
apply(input.value);
