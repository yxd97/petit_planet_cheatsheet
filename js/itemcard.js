// 物品小卡：任何页面上带 data-item="<物品 id>" 的元素，点一下就弹出小卡。
// 网址带 #item=<id> 时打开页面就弹出。小卡要用的 items、recipes、starsea 三个数据文件，第一次打开小卡时才加载。

import { loadData } from './data.js';
import { icon } from './icons.js';
import { esc, pageHref, itemHash, readItemHash } from './util.js';

let dialog = null;
let opener = null;
let indexPromise = null;

/** 物品链接的 HTML。text 不给时显示 id（id 就是 wiki 正名）。 */
export function itemLink(id, text = id) {
  return `<a class="lnk" href="${esc(itemHash(id))}" data-item="${esc(id)}">${esc(text)}</a>`;
}

function buildIndex() {
  indexPromise ??= Promise.all([loadData('items'), loadData('recipes'), loadData('starsea')])
    .then(([items, recipes, starsea]) => {
      const byId = new Map(items.map((it) => [it.id, it]));
      const members = new Map();
      for (const it of items) {
        for (const g of it.groups) {
          if (!members.has(g)) members.set(g, []);
          members.get(g).push(it);
        }
      }
      const regions = new Map();
      const islands = new Map();
      for (const r of starsea) {
        regions.set(r.id, r);
        for (const is of r.islands) islands.set(is.id, { island: is, region: r });
      }
      return { byId, members, regions, islands, recipes };
    });
  return indexPromise;
}

// 能做的菜：槽位的可选食材里有它，或者槽位要的大类就是它、或是它所属的大类。
function recipesUsing(item, recipes) {
  const keys = new Set([item.id, ...item.groups]);
  return recipes.filter((r) => r.slots.some((s) => s.options.includes(item.id) || keys.has(s.group)));
}

function obtainRow(o, idx) {
  const note = o.note ? ` <span class="lab">${esc(o.note)}</span>` : '';
  const hit = o.island && idx.islands.get(o.island);
  if (hit) {
    const href = pageHref('starsea', { region: hit.region.id, island: hit.island.no });
    return `<li><a class="go" href="${esc(href)}">${icon('pin')}<span class="lnk">${esc(`${hit.region.name} · ${hit.island.name}`)}</span></a>${note}</li>`;
  }
  const region = o.region && idx.regions.get(o.region);
  if (region) {
    return `<li><a class="go" href="${esc(pageHref('starsea', { region: region.id }))}">${icon('pin')}<span class="lnk">${esc(region.name)}</span></a>${note}</li>`;
  }
  return `<li><span>${esc(o.type)}</span>${note}</li>`;
}

function list(rows, cls = 'rows') {
  return rows.length ? `<ul class="${cls}">${rows.join('')}</ul>` : '<span class="none">暂无资料</span>';
}

function render(item, idx) {
  const id = item.id;
  const members = idx.members.get(id) ?? [];
  const thumb = item.has_icon
    ? `<span class="thumb"><img src="assets/items/${encodeURIComponent(id)}.webp" alt="" width="56" height="56"></span>`
    : `<span class="thumb empty">${icon('box')}</span>`;
  const sub = [item.category, item.quality].filter(Boolean).join(' · ');
  const warn = item.uncertain ? ` <span class="tag warn" title="${esc(item.uncertain_note)}">待确认</span>` : '';

  const rows = [];
  if (item.kind !== '大类') rows.push(['从哪获得', list(item.obtain.map((o) => obtainRow(o, idx)))]);
  if (item.kind === '大类' || members.length) {
    rows.push(['包括', list(members.map((m) =>
      `<li><a class="go" href="${esc(itemHash(m.id))}" data-item="${esc(m.id)}"><span class="lnk">${esc(m.name)}</span></a></li>`), 'rows wrap')]);
  }
  rows.push(['能做的菜', list(recipesUsing(item, idx.recipes).map((r) =>
    `<li><a class="go" href="${esc(pageHref('recipes', { q: r.name }))}">${icon('pot')}<span class="lnk">${esc(r.name)}</span></a></li>`), 'rows wrap')]);

  return `<article class="note">
    <div class="head">${thumb}
      <div class="ttl"><h2 id="itemcard-title">${esc(item.name)}${warn}</h2>${sub ? `<span class="lab">${esc(sub)}</span>` : ''}</div>
      <button class="btn-icon" type="button" data-close aria-label="关闭">${icon('x')}</button>
    </div>
    <div class="note-body"><dl>${rows.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')}</dl></div>
  </article>`;
}

/** 打开某个物品的小卡。from 是触发它的元素，关闭后焦点回到它。小卡已经开着时直接换内容。 */
export async function openItem(id, from = document.activeElement) {
  const idx = await buildIndex();
  const item = idx.byId.get(id);
  if (!item) return; // 数据里没有这个物品（如过期的分享链接）：不弹小卡
  if (!dialog.open) opener = from;
  dialog.innerHTML = render(item, idx);
  history.replaceState(null, '', location.pathname + location.search + itemHash(id));
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('[data-close]').focus();
}

export function closeItem() {
  if (dialog.open) dialog.close();
}

export function initItemCard() {
  dialog = document.createElement('dialog');
  dialog.className = 'itemcard';
  dialog.setAttribute('aria-labelledby', 'itemcard-title');
  document.body.append(dialog);

  dialog.addEventListener('click', (e) => {
    // 点到便签外面（遮罩）或关闭按钮
    if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
  });
  dialog.addEventListener('close', () => {
    history.replaceState(null, '', location.pathname + location.search);
    if (opener?.isConnected) opener.focus();
    opener = null;
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-item]');
    if (!el || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openItem(el.dataset.item, el);
  });
  window.addEventListener('hashchange', () => {
    const id = readItemHash();
    if (id) openItem(id);
  });

  const id = readItemHash();
  if (id) openItem(id, null);
}
