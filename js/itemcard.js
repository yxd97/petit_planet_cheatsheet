// 物品小卡：任何页面上带 data-item="<物品 id>" 的元素，点一下就弹出小卡。
// 网址带 #item=<id> 时打开页面就弹出。小卡要用的 items、recipes、starsea 三个数据文件，第一次打开小卡时才加载；
// 染发一栏要用的 dye.json，第一次打开花的小卡时才加载。

import { loadData } from './data.js';
import { icon } from './icons.js';
import { esc, pageHref, itemHash, readItemHash, uncertainText } from './util.js';

let dialog = null;
let opener = null;
let current = null; // 小卡上现在是哪个物品（id）
let indexPromise = null;
// 打开小卡要先等数据。等的时候又打开了别的物品、或者用 closeItem 关掉了（如按了后退），先前那次就不再弹出：每次 openItem、closeItem 都换一个号。
// 不在 dialog 的 close 事件里换号：close 事件是排队后才派发的，会误伤紧接着打开的下一张。
let seq = 0;

/** 物品链接的 HTML。text 不给时显示 id（id 就是 wiki 正名）。 */
export function itemLink(id, text = id) {
  return `<a class="lnk" href="${esc(itemHash(id))}" data-item="${esc(id)}">${esc(text)}</a>`;
}

function buildIndex() {
  indexPromise ??= Promise.all([loadData('items'), loadData('recipes'), loadData('starsea')])
    .then(([items, recipes, starsea]) => {
      const byId = new Map(items.map((it) => [it.id, it]));
      // 改过名的物品：旧 id 现在是别名，旧的分享链接靠它找到
      const byAlias = new Map(items.flatMap((it) => (it.aliases ?? []).map((a) => [a, it])));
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
      return { byId, byAlias, members, regions, islands, recipes };
    });
  return indexPromise;
}

/** 品质从低到高。槽位要求某个品质时，这一档和更高的档都能放。 */
export const QUALITIES = ['普通', '蓝', '紫', '金'];

/** 品质 a 不低于 b。没有品质（null）或不认识的写法一律算“不够”。 */
export function qualityAtLeast(a, b) {
  const [i, j] = [QUALITIES.indexOf(a), QUALITIES.indexOf(b)];
  return i >= 0 && j >= 0 && i >= j;
}

/** 品质要求的短写法：“至少紫色”；最高一档没有“至少”可言，写“需金色”。 */
export function qualityNeed(q) {
  const text = q === '普通' ? '普通' : `${q}色`;
  return q === QUALITIES.at(-1) ? `需${text}` : `至少${text}`;
}

/**
 * 物品能不能放进这个槽位。纯函数，不碰页面。
 * - 槽位的 options 里点名了它：能放（不看品质）。
 * - 槽位的 group 是它本身或它所属的大类：槽位没有品质要求时能放；有品质要求时，它的品质要等于或高于要求
 *   （普通 < 蓝 < 紫 < 金，金色物品能放进要求紫色的槽位）。没有品质资料的物品放不进有品质要求的槽位。
 * - 例外：大类本身没有品质。大类的小卡列的是“用到这一类的菜”，所以槽位的 group 就是这个大类时不看品质。
 */
export function fitsSlot(item, slot) {
  if (slot.options.includes(item.id)) return true;
  if (slot.group !== item.id && !item.groups.includes(slot.group)) return false;
  if (!slot.quality || (item.kind === '大类' && slot.group === item.id)) return true;
  return qualityAtLeast(item.quality, slot.quality);
}

/**
 * 能做的菜：[{ recipe, quality }]，按 recipes 的顺序。纯函数，不碰页面。
 * quality 是这道菜对“放这个物品的槽位”的品质要求，不是物品自己的品质：
 * - 它能放进的槽位里有一个不要求品质：null（不用标）。
 * - 能放进的槽位都有要求：取其中最低的那档。物品放得进，说明它的品质已经达到这一档；
 *   小卡上写成“至少紫色”，所以金色物品对上要求紫色的槽位时，标“至少紫色”不会被读成“只能放紫色”。
 *   大类的小卡不看品质，这时的意思是“这一类要达到这一档才能放”。
 */
export function recipesUsing(item, recipes) {
  const out = [];
  for (const recipe of recipes) {
    const hits = recipe.slots.filter((s) => fitsSlot(item, s));
    if (!hits.length) continue;
    const quality = hits.every((s) => s.quality)
      ? hits.map((s) => s.quality).reduce((a, b) => (qualityAtLeast(a, b) ? b : a))
      : null;
    out.push({ recipe, quality });
  }
  return out;
}

const FLOWER_CATEGORIES = new Set(['花', '花卉品种']);
// 大类的 notes 里只有这种句子是给玩家看的（成员没列全）；其余是数据维护说明，不显示。
// 开头的“wiki 自述”讲的是出处，去掉，显示成“共 17 种，这里列出 14 种”
const PARTIAL_NOTE = /^wiki 自述(共 \d+ 种)/;

// 途径说明里“；待确认：原因”这一段（写法见 data/README.md）：“待确认”用标签标出来，和别处一样；原因照写
const DOUBT = '；待确认：';

function obtainRow(o, idx) {
  const [text, why] = (o.note ?? '').split(DOUBT);
  const note = (text ? ` <span class="lab">${esc(text)}</span>` : '')
    + (why !== undefined ? ` <span class="tag warn">待确认</span>${why ? ` <span class="lab">${esc(why)}</span>` : ''}` : '');
  const hit = o.island && idx.islands.get(o.island);
  if (hit) {
    const href = pageHref('starsea', { region: hit.region.id, island: hit.island.no });
    return `<li><a class="go" href="${esc(href)}">${icon('pin')}<span class="lnk">${esc(`${hit.region.name} · ${hit.island.name}`)}</span></a>${note}</li>`;
  }
  const region = o.region && idx.regions.get(o.region);
  if (region) {
    // 只写了区的途径（钓鱼、赶海、捕虫等）：途径类型写在区名前面；星屿产出看链接就知道，不重复写
    const type = o.type === '星屿产出' ? '' : `<span>${esc(o.type)}</span>`;
    return `<li>${type}<a class="go" href="${esc(pageHref('starsea', { region: region.id }))}">${icon('pin')}<span class="lnk">${esc(region.name)}</span></a>${note}</li>`;
  }
  return `<li><span>${esc(o.type)}</span>${note}</li>`;
}

function list(rows, cls = 'rows') {
  return rows.length ? `<ul class="${cls}">${rows.join('')}</ul>` : '<span class="none">暂无资料</span>';
}

/**
 * 价格栏的几行：[{ text, note? }]。纯函数，不碰页面。没有 price 时返回空数组（这一栏不显示）。
 * - 生物（sell_stars）：卖价写三个数，note 标明是 1、2、3 星。
 * - 买价：买的是种子写“种子 2 碎钱”，买的是本体写“买价 10 碎钱”。和卖价放在同一栏。
 */
export function priceLines(price) {
  if (!price) return [];
  const lines = [];
  if (price.sell_stars) lines.push({ text: `卖价 ${price.sell_stars.join(' / ')} 碎钱`, note: '1 / 2 / 3 星' });
  else if (price.sell != null) lines.push({ text: `卖价 ${price.sell} 碎钱` });
  if (price.buy != null) lines.push({ text: `${price.buy_what === '种子' ? '种子' : '买价'} ${price.buy} 碎钱` });
  return lines;
}

/** 染发的依据里要写出来的两种（js/dye.js 的染发页也只写这两种）。 */
const DYE_BASIS_SHOWN = new Set(['按花色推测', '游戏里确认']);

/** 花能染什么：dye.json 里这朵花的条目，没有时 null。只在打开花的小卡时才加载 dye.json；读不到时当作没有这一栏，不在页面上写“数据没有加载出来”（小卡别的栏照常）。 */
function dyeOf(item) {
  if (item.category !== '花') return Promise.resolve(null);
  return loadData('dye', { quiet: true }).then((d) => d.by_flower.find((e) => e.item === item.id) ?? null, () => null);
}

function render(item, idx, dye) {
  const id = item.id;
  const members = idx.members.get(id) ?? [];
  const thumb = item.has_icon
    ? `<span class="thumb"><img src="assets/items/${encodeURIComponent(id)}.webp" alt="" width="56" height="56"></span>`
    : `<span class="thumb empty">${icon('box')}</span>`;
  const sub = [item.category, item.quality].filter(Boolean).join(' · ');
  const warn = item.uncertain ? ' <span class="tag warn">待确认</span>' : '';
  const why = item.uncertain ? `<span class="lab">${esc(uncertainText(item.uncertain_note))}</span>` : '';

  const rows = [];
  // 花色和花卉品种：去花卉页，由花卉页把 id 解析成品种和花色
  if (FLOWER_CATEGORIES.has(item.category)) {
    rows.push(['花卉', `<a class="go" href="${esc(pageHref('flowers', { flower: id }))}">${icon('flower')}<span class="lnk">配方与育种</span></a>`]);
  }
  // 染发：单染的发色和朵数，去染发页看这朵花能染什么。没有资料的花（含金品）不显示这一栏。
  // 依据是“按花色推测”“游戏里确认”的照字面用次要文字写在后面（和染发页一样）；“图上写明”“同色互换”不写
  if (dye?.single) {
    const basis = DYE_BASIS_SHOWN.has(dye.single.basis) ? ` <span class="lab dye-basis">${esc(dye.single.basis)}</span>` : '';
    const doubt = dye.uncertain ? ` <span class="tag warn">待确认</span> <span class="lab">${esc(uncertainText(dye.uncertain_note))}</span>` : '';
    rows.push(['染发', `<ul class="rows"><li><a class="go" href="${esc(pageHref('dye', { flower: id }))}">${icon('palette')}<span class="lnk">${
      esc(`${dye.single.hair} · ${dye.single.count} 朵`)}</span></a>${basis}${doubt}</li></ul>`]);
  }
  if (item.kind !== '大类') rows.push(['从哪获得', list(item.obtain.map((o) => obtainRow(o, idx)))]);
  const price = priceLines(item.price);
  if (item.kind !== '大类' && price.length) {
    rows.push(['价格', list(price.map((l) => `<li><span>${esc(l.text)}</span>${l.note ? `<span class="lab">${esc(l.note)}</span>` : ''}</li>`))]);
  }
  if (item.kind === '大类' || members.length) {
    const partial = item.kind === '大类' ? (item.notes ?? []).filter((n) => PARTIAL_NOTE.test(n)).map((n) => n.replace(PARTIAL_NOTE, '$1')) : [];
    rows.push(['包括', list(members.map((m) =>
      `<li><a class="go" href="${esc(itemHash(m.id))}" data-item="${esc(m.id)}"><span class="lnk">${esc(m.name)}</span></a></li>`), 'rows wrap')
      + partial.map((n) => `<p class="lab">${esc(n)}</p>`).join('')]);
  }
  // 不能做菜的物品（有 cook_warning）：提示显示在标题下面，不再列“能做的菜”（不是没资料，是不能做）
  if (!item.cook_warning) rows.push(['能做的菜', list(recipesUsing(item, idx.recipes).map(({ recipe: r, quality }) =>
    `<li><a class="go" href="${esc(pageHref('recipes', { q: r.name }))}">${icon('pot')}<span class="lnk">${esc(r.name)}</span></a>${
      quality ? `<span class="lab">${esc(qualityNeed(quality))}</span>` : ''}</li>`), 'rows wrap')]);
  const cook = item.cook_warning ? `<p class="cook"><span class="tag warn">${esc(item.cook_warning)}</span></p>` : '';

  return `<article class="note">
    <div class="head">${thumb}
      <div class="ttl"><h2 id="itemcard-title">${esc(item.name)}${warn}</h2>${sub ? `<span class="lab">${esc(sub)}</span>` : ''}${why}</div>
      <button class="btn-icon" type="button" data-close aria-label="关闭">${icon('x')}</button>
    </div>
    ${cook}
    <div class="note-body"><dl>${rows.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')}</dl></div>
  </article>`;
}

/** 打开某个物品的小卡。from 是触发它的元素，关闭后焦点回到它。小卡已经开着时直接换内容。 */
export async function openItem(id, from = document.activeElement) {
  const my = ++seq;
  const idx = await buildIndex();
  const item = idx.byId.get(id) ?? idx.byAlias.get(id);
  if (!item) return; // 数据里没有这个物品（如过期的分享链接）：不弹小卡
  const dye = await dyeOf(item);
  if (my !== seq) return; // 等数据的时候又开了别的、或关掉了
  if (!dialog.open) opener = from;
  current = item.id;
  dialog.innerHTML = render(item, idx, dye);
  // state 照留：染发页在 history.state 里记着这一笔是怎么来的（见 js/dye.js 开头），改片段不能把它冲掉
  history.replaceState(history.state, '', location.pathname + location.search + itemHash(item.id));
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('[data-close]').focus();
}

export function closeItem() {
  seq++; // 还在等数据的那次打开不再弹出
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
    // close 事件是排队后才派发的（晚 1～100ms 不等）。到的时候小卡要是又开着了（关了马上又开：后退后马上前进、
    // 关掉的同一刻改了片段、代码里关了又开），这是上一次关闭晚到的事件：小卡、网址、焦点都已经归新开的那次管，什么都不做
    if (dialog.open) return;
    // 清掉网址里这张小卡的 #item=。这期间网址要是已经换成了别的物品（新的那次还在等数据），就不动它
    if (readItemHash() === current) history.replaceState(history.state, '', location.pathname + location.search);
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
  // 浏览器的后退、前进（染发页从空状态查询时会记一笔）：小卡跟着网址走。网址里没有 #item= 就关掉；
  // 有 #item= 而小卡没开着这个物品，就打开它。浏览器只在前后两个网址只差 # 片段时才另派发 hashchange，
  // 查询参数也变了（如 ?hair=粉色 → ?hair=红色#item=…）时只有 popstate，所以这里要自己打开。
  // 两个事件都来时会各调一次 openItem：后一次换了号，前一次等完数据就不再弹出（见 seq），不会弹两次
  window.addEventListener('popstate', () => {
    const id = readItemHash();
    if (!id) closeItem();
    else if (!dialog.open || id !== current) openItem(id, null);
  });

  const id = readItemHash();
  if (id) openItem(id, null);
}
