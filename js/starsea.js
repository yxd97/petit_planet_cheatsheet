// 星海地图页：特产搜索、区域切换、笔记风 SVG 地图、星屿详情、区域概览。
// 网址：?region=<区 id>&island=<编号 no> 定位星屿；?item=<物品 id> 按特产搜索。约定见 site/README.md。
// 页面内所有指向 starsea.html 的链接（区、星屿、搜索结果、物品小卡里的星屿产出）都由 go() 接管，不整页刷新。

import { loadData, itemLink, icon, esc, pageHref, closeItem } from './site.js';

const $ = (s) => document.querySelector(s);
const el = {
  input: $('.ss-find input'), hits: $('.ss-hits'), region: $('.ss-region'), tabs: $('.ss-tabs'), body: $('.ss-body'),
  map: $('.ss-map'), detail: $('.ss-detail'), list: $('.ss-list'), over: $('.ss-over'),
};

const [regions, items, names] = await Promise.all([loadData('starsea'), loadData('items'), loadData('names')]);
const itemById = new Map(items.map((it) => [it.id, it]));
const itemName = (id) => itemById.get(id)?.name ?? id;

const state = { region: regions[0], island: null, hit: null, numOnly: false };

// ---------- 数据小工具 ----------

/** 星屿某个产出的说明：{ qualifier, only_refs }，没有时为空对象。 */
const outNote = (is, id) => (is.output_notes ?? []).find((n) => n.item === id) ?? {};

// 星屿和区的 notes 里混有写给数据维护者的话。只显示下面这几种给玩家看的，其余不显示（原文列在 T15 汇报里）。
const ISLAND_NOTES = [/^玩家攻略图“特产”栏原文：/];
const REGION_NOTES = [/^wiki 自述数据来源：/];
const shown = (notes, keep) => (notes ?? []).filter((n) => keep.some((re) => re.test(n)));

// 中心星球的位置只写在区的 notes 里（图上没有文字，是推测的）：“图标中心约 (0.513, 0.409)”
function planetPos(region) {
  for (const n of region.notes ?? []) {
    const m = /图标中心约 \(([\d.]+), ([\d.]+)\)/.exec(n);
    if (m) return { x: Number(m[1]), y: Number(m[2]) };
  }
  return null;
}

/** 星屿的称呼。没有地图的区，编号是数据里按 wiki 表格顺序暂编的，不是游戏内编号，所以不显示。 */
const islandText = (r, is) => (r.has_map ? `${is.no} ${is.name}` : is.name);

/** 来源标注：wiki / 玩家攻略图。 */
function srcText(source) {
  const s = [];
  if (source?.wiki) s.push('wiki');
  if (source?.refs) s.push('玩家攻略图');
  return s.length ? `来自 ${s.join(' · ')}` : '';
}

/**
 * 一个物品在星海的出处：[{ region, island }] 或 [{ region, label }]（指向区）。
 * - 是某区的“通用产出”：指向区，不逐个列星屿。
 * - 否则列出产出它的星屿；qualifier 给了时只列带这个限定词的。
 * - 某区没有星屿产出它、但区域概览里列了（如特产动物）：指向区，label 是概览里的栏名。
 */
function placesOf(id, qualifier = null) {
  const out = [];
  for (const r of regions) {
    if (!qualifier && r.overview.some((o) => o.label === '通用产出' && o.items.includes(id))) {
      out.push({ region: r, label: '通用产出' });
      continue;
    }
    const isl = r.islands.filter((is) => is.outputs.includes(id) && (!qualifier || outNote(is, id).qualifier === qualifier));
    if (isl.length) {
      for (const is of isl) out.push({ region: r, island: is });
    } else if (!qualifier) {
      const labels = [...new Set(r.overview.filter((o) => o.items.includes(id)).map((o) => o.label))];
      if (labels.length) out.push({ region: r, label: labels.join('、') });
    }
  }
  return out;
}

// ---------- 特产搜索 ----------
// 匹配规则：忽略大小写和空白；物品名、id、物品别名、names.json 里的别名包含输入就算命中。
// 星屿产出带限定词的（如 紫罗兰 · 三色），“三色紫罗兰”这种写法也算，结果只列带这个限定词的星屿。
// 排序：完全相同 > 开头相同 > 包含，同档按名称长短。

const norm = (s) => String(s).toLowerCase().replace(/\s+/g, '');
const nameAliases = new Map();
for (const n of names) {
  if (!['物品', '花卉', '花色'].includes(n.type)) continue;
  nameAliases.set(n.name, [...(nameAliases.get(n.name) ?? []), ...n.aliases]);
}
const keysOf = (it) => [...new Set([it.name, it.id, ...it.aliases, ...(nameAliases.get(it.id) ?? []), ...(nameAliases.get(it.name) ?? [])])];

const entries = items.map((it) => ({ item: it, qualifier: null, keys: keysOf(it).map(norm) }));
const seenQ = new Set();
for (const r of regions) {
  for (const is of r.islands) {
    for (const n of is.output_notes ?? []) {
      const it = itemById.get(n.item);
      if (!n.qualifier || !it || seenQ.has(`${it.id}|${n.qualifier}`)) continue;
      seenQ.add(`${it.id}|${n.qualifier}`);
      entries.push({ item: it, qualifier: n.qualifier, keys: keysOf(it).map((k) => norm(n.qualifier + k)) });
    }
  }
}

function score(keys, q) {
  let best = -1;
  for (const k of keys) {
    const s = k === q ? 0 : k.startsWith(q) ? 1 : k.includes(q) ? 2 : -1;
    if (s >= 0 && (best < 0 || s < best)) best = s;
  }
  return best;
}

const MAX_HITS = 6;

/** 搜索：返回 { hits: [{ item, qualifier, places }], miss: 最接近的物品或 null }。 */
function search(q) {
  q = norm(q);
  const ranked = entries.map((e) => [score(e.keys, q), e]).filter(([s]) => s >= 0)
    .sort((a, b) => a[0] - b[0] || a[1].item.name.length - b[1].item.name.length)
    .map(([, e]) => e);
  const hits = [];
  const got = new Set();
  for (const e of ranked) {
    if (hits.length >= MAX_HITS) break;
    if (got.has(e.item.id)) continue; // 物品本身已经在结果里，不再列它的限定词版本
    const places = placesOf(e.item.id, e.qualifier);
    if (!places.length) continue;
    if (!e.qualifier) got.add(e.item.id);
    hits.push({ item: e.item, qualifier: e.qualifier, places });
  }
  return { hits, miss: hits.length ? null : ranked[0]?.item ?? null };
}

function placeLink(p, item) {
  if (p.island) {
    const href = pageHref('starsea', { region: p.region.id, island: p.island.no });
    const n = outNote(p.island, item.id);
    const extra = [n.qualifier, n.only_refs ? '玩家攻略记载' : null].filter(Boolean).join(' · ');
    return `<li><a class="go" href="${esc(href)}">${p.region.has_map ? `<span class="n">${p.island.no}</span>` : ''}<span class="lnk">${esc(p.island.name)}</span></a>${
      extra ? `<span class="lab">${esc(extra)}</span>` : ''}</li>`;
  }
  return `<li><a class="go" href="${esc(pageHref('starsea', { region: p.region.id }))}" data-hit="${esc(item.id)}">${icon('pin')}<span class="lnk">${esc(p.label)}</span></a></li>`;
}

function renderHits(result, q) {
  el.hits.hidden = false;
  if (!result.hits.length) {
    const it = result.miss;
    el.hits.innerHTML = it
      ? `<p><span class="ss-miss">没有星屿产出${esc(it.name)}</span>${it.obtain.length ? ` ${itemLink(it.id, '看看别的获取途径')}` : ''}</p>`
      : `<p class="ss-miss">没有找到“${esc(q)}”</p>`;
    return;
  }
  el.hits.innerHTML = `<ul class="ss-hit-list">${result.hits.map(({ item, qualifier, places }) => {
    const byRegion = regions.map((r) => [r, places.filter((p) => p.region === r)]).filter(([, ps]) => ps.length);
    return `<li class="ss-hit"><h2>${esc(item.name)}${qualifier ? ` · ${esc(qualifier)}` : ''}</h2>${byRegion.map(([r, ps]) =>
      `<div class="ss-hit-reg"><span class="lab">${esc(r.name)}</span><ul class="rows wrap">${ps.map((p) => placeLink(p, item)).join('')}</ul></div>`).join('')}</li>`;
  }).join('')}</ul>`;
  markHits();
}

/** 搜索结果里和当前选中一致的那条标成当前。 */
function markHits() {
  for (const a of el.hits.querySelectorAll('a.go')) {
    const u = new URL(a.href);
    const on = u.searchParams.get('region') === state.region.id
      && (u.searchParams.get('island') ? Number(u.searchParams.get('island')) === state.island?.no : !state.island && a.dataset.hit === state.hit);
    a.toggleAttribute('aria-current', on);
  }
}

// ---------- 地图 ----------

const PAD = 26; // 星屿圆心离地图边的最小距离，44×44 的可点区域放得下
const R = 14; // 星屿圆圈半径
const HIT = 48; // 可点区域边长（不小于 44）
const LABEL_H = 20;
const GAP = 4;

let measureCtx = null;
function textWidth(s) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  measureCtx.font = `700 14px ${getComputedStyle(document.body).fontFamily}`; // 按选中时的粗体量，宽一点
  return Math.ceil(measureCtx.measureText(s).width);
}

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const grow = (b, d) => ({ x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d });

/**
 * 给每个星屿的名字找一个位置：依次试右、左、下、上和四个斜角，不出界、不压别的圆圈、星球和已放好的名字。
 * 有一个放不下就返回 null（整张图改成只显示编号，名字放到下面的清单里）。
 */
function placeLabels(pts, W, H, obstacles) {
  const placed = [];
  for (const p of pts) {
    const w = textWidth(p.is.name);
    const h = LABEL_H;
    const right = p.x + R + GAP;
    const left = p.x - R - GAP - w;
    const mid = p.y - h / 2;
    const cands = [
      [right, mid], [left, mid], [p.x - w / 2, p.y + R + GAP], [p.x - w / 2, p.y - R - GAP - h],
      [right, p.y - R - h + 4], [right, p.y + R - 4], [left, p.y - R - h + 4], [left, p.y + R - 4],
    ];
    const ok = cands.map(([x, y]) => ({ x, y, w, h })).find((b) =>
      b.x >= 2 && b.y >= 2 && b.x + b.w <= W - 2 && b.y + b.h <= H - 2
      && !obstacles.some((o) => overlap(grow(b, 2), o))
      && !placed.some((o) => overlap(grow(b, GAP), o)));
    if (!ok) return null;
    placed.push(ok);
    p.label = ok;
  }
  return pts;
}

/** 海岸线示意：把星屿和星球的凸包往外推一圈，再连成手画感的平滑闭合曲线。 */
function coastPath(points) {
  const ps = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list) => {
    const h = [];
    for (const p of list) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  const hull = [...half(ps), ...half([...ps].reverse())];
  const cx = hull.reduce((s, p) => s + p.x, 0) / hull.length;
  const cy = hull.reduce((s, p) => s + p.y, 0) / hull.length;
  const push = (x, y, d) => {
    const len = Math.hypot(x - cx, y - cy) || 1;
    return { x: x + ((x - cx) / len) * d, y: y + ((y - cy) / len) * d };
  };
  const ring = [];
  hull.forEach((p, i) => {
    const q = hull[(i + 1) % hull.length];
    ring.push(push(p.x, p.y, 30));
    for (const t of [1 / 3, 2 / 3]) {
      ring.push(push(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, 30 + 8 * Math.sin(i * 2.3 + t * 7))); // 固定的起伏，每次画都一样
    }
  });
  const n = ring.length;
  const f = (v) => v.toFixed(1);
  let d = `M${f(ring[0].x)},${f(ring[0].y)}`;
  for (let i = 0; i < n; i++) { // Catmull-Rom 转三次贝塞尔
    const p0 = ring[(i - 1 + n) % n]; const p1 = ring[i]; const p2 = ring[(i + 1) % n]; const p3 = ring[(i + 2) % n];
    d += `C${f(p1.x + (p2.x - p0.x) / 6)},${f(p1.y + (p2.y - p0.y) / 6)} ${f(p2.x - (p3.x - p1.x) / 6)},${f(p2.y - (p3.y - p1.y) / 6)} ${f(p2.x)},${f(p2.y)}`;
  }
  return `${d}Z`;
}

const LEGEND = `<ul class="ss-legend">
  <li><svg viewBox="0 0 24 24" aria-hidden="true"><circle class="mk" cx="12" cy="12" r="9"/></svg><span>基础星屿</span></li>
  <li><svg viewBox="0 0 24 24" aria-hidden="true"><circle class="mk s2" cx="12" cy="12" r="9"/></svg><span>2阶段星屿 · 基础星屿全部探索完后解锁</span></li>
  <li><svg viewBox="0 0 24 24" aria-hidden="true"><circle class="mk rec" cx="12" cy="12" r="9"/></svg><span>推荐先去</span></li>
</ul>`;

let mapWidth = 0;

// map_pos 是相对原图地图框的坐标，框的宽高比约 1.92（玩家攻略图上量的：H83 1240×646 像素，T31 1237×644 像素）。
// 乘上这个比例换回真实比例，再按星屿和中心星球的范围等比缩放到画布里，不拉伸。
const FRAME_ASPECT = 1.92;
const LABEL_PAD = 80;

/** 算地图尺寸和每个星屿的位置：px = ox + x·sx，py = oy + y·sy，sx = sy·FRAME_ASPECT。 */
function fitMap(r, pp, W, padX) {
  const all = [...r.islands.map((is) => is.map_pos), ...(pp ? [pp] : [])];
  const xs = all.map((p) => p.x * FRAME_ASPECT);
  const ys = all.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // 高度上限：连同图例一屏放得下（减去顶栏）
  const head = document.querySelector('.site-head').getBoundingClientRect().height;
  const maxH = Math.max(280, window.innerHeight - head - 96);
  const k = Math.min((W - 2 * padX) / (x1 - x0), (maxH - 2 * PAD) / (y1 - y0));
  const H = Math.round((y1 - y0) * k + 2 * PAD);
  const sy = k;
  const sx = k * FRAME_ASPECT;
  const ox = (W - (x1 - x0) * k) / 2 - x0 * k;
  const oy = PAD - y0 * k;
  const at = (pos) => ({ x: ox + pos.x * sx, y: oy + pos.y * sy });
  const pts = r.islands.map((is) => ({ is, ...at(is.map_pos) }));
  const planet = pp && at(pp);
  const obstacles = pts.map((p) => grow({ x: p.x - R, y: p.y - R, w: 2 * R, h: 2 * R }, 2));
  if (planet) {
    // 星球（带一圈星环）的大小：不碰到最近的星屿圆圈，最大环宽 56
    const near = Math.min(...pts.map((p) => Math.max(Math.abs(p.x - planet.x), Math.abs(p.y - planet.y))));
    planet.rx = Math.max(12, Math.min(28, near - R - 6));
    planet.r = Math.round(planet.rx / 2);
    obstacles.push({ x: planet.x - planet.rx - 2, y: planet.y - planet.r - 2, w: 2 * planet.rx + 4, h: 2 * planet.r + 4 });
  }
  return { W, H, pts, planet, obstacles, ox, oy, sx, sy };
}

function renderMap() {
  const r = state.region;
  if (!r.has_map) {
    state.numOnly = false;
    el.map.innerHTML = '<p class="none ss-nomap">暂无地图</p>';
    return;
  }
  const W = Math.floor(el.map.clientWidth);
  mapWidth = W;
  const pp = planetPos(r);
  // 显示名字时左右多留地方放标签；放不下就改成只显示编号，左右只留可点区域的空
  const fit = (padX) => fitMap(r, pp, W, padX);
  let m = W >= 420 ? fit(LABEL_PAD) : null;
  state.numOnly = !m || !placeLabels(m.pts, m.W, m.H, m.obstacles);
  if (state.numOnly) m = fit(PAD);
  const { H, pts, planet } = m;

  const isl = pts.map((p) => {
    const { is } = p;
    const cls = ['isl', is.stage === '2阶段' ? 's2' : '', is.recommended ? 'rec' : ''].filter(Boolean).join(' ');
    const href = pageHref('starsea', { region: r.id, island: is.no });
    const label = state.numOnly ? '' : `<rect class="hlr" x="${p.label.x - 2}" y="${p.label.y + 10}" width="${p.label.w + 4}" height="10"/>`
      + `<rect class="lhit" x="${p.label.x - 2}" y="${p.label.y - 4}" width="${p.label.w + 4}" height="${LABEL_H + 8}"/>`
      + `<text class="lbl" x="${p.label.x}" y="${p.label.y + LABEL_H / 2}">${esc(is.name)}</text>`;
    return `<a class="${cls}" href="${esc(href)}" data-no="${is.no}" aria-label="${is.no} 号 ${esc(is.name)}">`
      + `<circle class="ring" cx="${p.x}" cy="${p.y}" r="${R + 5}"/>`
      + `<circle class="mk" cx="${p.x}" cy="${p.y}" r="${R}"/>`
      + `<text class="no" x="${p.x}" y="${p.y}">${is.no}</text>${label}</a>`;
  }).join('');

  // 48×48 的可点方块单独放在最底层：相邻星屿的方块可能交叠，但盖不住别的星屿的圆圈和名字
  const hits = `<g class="hits">${pts.map((p) =>
    `<rect data-no="${p.is.no}" x="${p.x - HIT / 2}" y="${p.y - HIT / 2}" width="${HIT}" height="${HIT}"/>`).join('')}</g>`;
  const planetSvg = planet ? `<g class="planet" aria-hidden="true">
      <ellipse cx="${planet.x}" cy="${planet.y}" rx="${planet.rx}" ry="${planet.rx / 3}" transform="rotate(-18 ${planet.x} ${planet.y})"/>
      <circle cx="${planet.x}" cy="${planet.y}" r="${planet.r}"/></g>` : '';
  const coast = coastPath([...pts, ...(planet ? [planet] : [])]);

  el.map.innerHTML = `<svg class="ss-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-ox="${m.ox}" data-oy="${m.oy}" data-sx="${m.sx}" data-sy="${m.sy}" role="group" aria-label="${esc(r.name)}地图">
    <path class="coast" d="${coast}"/>${planetSvg}${hits}${isl}</svg>${LEGEND}`;
}

// ---------- 星屿清单、详情 ----------

function renderList() {
  const r = state.region;
  el.list.innerHTML = r.islands.map((is) => `<li><a class="go" href="${esc(pageHref('starsea', { region: r.id, island: is.no }))}" data-no="${is.no}">${
    r.has_map ? `<span class="n">${is.no}</span>` : ''}<span class="lnk">${esc(is.name)}</span></a></li>`).join('');
}

function outputRow(is, id) {
  const n = outNote(is, id);
  return `<li>${itemLink(id, itemName(id))}${n.qualifier ? `<span>· ${esc(n.qualifier)}</span>` : ''}${
    n.only_refs ? '<span class="lab">玩家攻略记载</span>' : ''}</li>`;
}

const none = '<span class="none">暂无资料</span>';

function renderDetail() {
  const r = state.region;
  const is = state.island;
  el.detail.hidden = !is;
  if (!is) { el.detail.innerHTML = ''; return; }
  const sub = [r.name, ...(is.aliases?.length ? [`玩家攻略写作 ${is.aliases.join('、')}`] : [])].join(' · ');
  const notes = shown(is.notes, ISLAND_NOTES);
  const rows = [
    ['产出', is.outputs.length ? `<ul class="rows wrap">${is.outputs.map((id) => outputRow(is, id)).join('')}</ul>` : none],
    ['生物', is.creatures?.length ? `<span>${esc(is.creatures.join('、'))}</span>` : none],
    ['阶段', is.stage ? `<span>${esc(is.stage)}</span>` : none],
  ];
  if (notes.length) rows.push(['备注', notes.map((n) => `<p>${esc(n)}</p>`).join('')]);
  el.detail.innerHTML = `<div class="head">${r.has_map ? `<span class="n ss-no">${is.no}</span>` : ''}
      <div class="ttl"><h2 id="ss-detail-title"><span class="hl">${esc(is.name)}</span></h2><span class="lab">${esc(sub)}</span></div>
      ${is.recommended ? '<span class="tag key">推荐先去</span>' : ''}</div>
    <dl class="ss-dl">${rows.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')}</dl>`;
}

// ---------- 区域概览 ----------

const FOLD = 12; // 超过这么多项的栏（特产动物）默认收起

function renderOverview() {
  const r = state.region;
  const links = (ids) => `<ul class="rows wrap">${ids.map((id) =>
    `<li${id === state.hit ? ' class="hit"' : ''}>${itemLink(id, itemName(id))}</li>`).join('')}</ul>`;
  const rows = [];
  if (r.neighbors?.length) rows.push(`<div class="ss-ov-row"><h3>分布友邻</h3><p>${esc(r.neighbors.join('、'))}</p></div>`);
  for (const o of r.overview) {
    const src = srcText(o.source);
    const note = o.note ? `<p class="lab">${esc(o.note)}</p>` : '';
    const head = `<h3>${esc(o.label)}</h3><span class="lab">${o.items.length > FOLD ? `${o.items.length} 种 · ` : ''}${esc(src)}</span>`;
    if (o.items.length > FOLD) {
      const open = o.items.includes(state.hit) ? ' open' : '';
      rows.push(`<details class="ss-ov-row ss-fold"${open}><summary>${head}<span class="ss-chev">${icon('arrow')}</span></summary>${links(o.items)}${note}</details>`);
    } else {
      rows.push(`<div class="ss-ov-row"><div class="ss-ov-head">${head}</div>${links(o.items)}${note}</div>`);
    }
  }
  const notes = shown(r.notes, REGION_NOTES);
  el.over.innerHTML = `<h2 id="ss-over-title"><span class="hl">区域概览</span> <span class="lab">${esc(r.name)}</span></h2>
    <div class="ss-ov">${rows.join('')}</div>${notes.map((n) => `<p class="lab">${esc(n)}</p>`).join('')}`;
}

// ---------- 状态切换 ----------

function renderTabs() {
  el.tabs.innerHTML = regions.map((r) => `<a href="${esc(pageHref('starsea', { region: r.id }))}"${
    r === state.region ? ' aria-current="true"' : ''}><span>${esc(r.name)}</span></a>`).join('');
}

function markIsland() {
  for (const a of document.querySelectorAll('.ss-map a.isl, .ss-list a')) {
    a.toggleAttribute('aria-current', Number(a.dataset.no) === state.island?.no);
  }
  // 地图上能看到名字时，选中后清单让位给详情
  el.list.hidden = state.region.has_map && !state.numOnly && !!state.island;
}

function render(regionChanged) {
  if (regionChanged) {
    renderTabs();
    el.body.classList.toggle('nomap', !state.region.has_map);
    renderMap();
    renderList();
  }
  renderDetail();
  renderOverview();
  markIsland();
  markHits();
}

function syncUrl() {
  const p = { region: state.region.id, island: state.island?.no };
  history.replaceState(null, '', pageHref('starsea', p) + location.hash);
}

/** 按网址参数定位。hit 是要在区域概览里标出的物品（搜索结果指向区时）。 */
function apply(params, hit = null) {
  const r = regions.find((x) => x.id === params.get('region')) ?? state.region;
  const changed = r !== state.region;
  state.region = r;
  const no = Number(params.get('island'));
  state.island = r.islands.find((is) => is.no === no) ?? null;
  state.hit = hit;
  render(changed);
  syncUrl();
}

function scrollToEl(target) {
  const head = document.querySelector('.site-head').getBoundingClientRect().height;
  window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - head - 16 });
}

/** 页面内跳转：区、星屿、搜索结果、小卡里的星屿产出。a 不是指向本页某个区的链接时返回 false。 */
function follow(a) {
  const u = new URL(a.href.baseVal ?? a.href, location.href); // SVG 里的 <a> 的 href 是 SVGAnimatedString
  if (u.pathname !== location.pathname || u.hash || !u.searchParams.has('region')) return false;
  const fromCard = !!a.closest('dialog');
  if (fromCard) closeItem();
  apply(u.searchParams, a.dataset.hit ?? null);
  if (fromCard || a.closest('.ss-hits')) {
    // 从搜索结果、小卡跳过来：滚到地图；指向区的结果滚到区域概览
    scrollToEl(state.hit && !state.island ? el.over : el.region);
  } else if (a.closest('.ss-list') && !el.detail.hidden) {
    const top = el.detail.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight - 120) scrollToEl(el.detail);
  }
  if (a.closest('.ss-map, .ss-list')) {
    document.querySelector(`${a.closest('.ss-map') ? '.ss-map a.isl' : '.ss-list a'}[data-no="${state.island?.no}"]`)?.focus();
  }
  return true;
}

document.addEventListener('click', (e) => {
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  // 地图上星屿的可点方块在底层（免得盖住别的星屿的圆圈），点到它等于点它的星屿
  const hit = e.target.closest('.ss-map .hits rect');
  const a = hit ? el.map.querySelector(`a.isl[data-no="${hit.dataset.no}"]`) : e.target.closest('a[href]');
  if (a && follow(a)) e.preventDefault();
});
// SVG 里的 <a> 按回车时浏览器直接整页跳转（不理会 click 里的 preventDefault），所以回车自己处理
el.map.addEventListener('keydown', (e) => {
  const a = e.target.closest('a.isl');
  if (a && e.key === 'Enter' && follow(a)) e.preventDefault();
});

el.input.addEventListener('input', () => {
  const q = el.input.value;
  if (!norm(q)) { el.hits.hidden = true; el.hits.innerHTML = ''; return; }
  renderHits(search(q), q.trim());
});
el.input.form.addEventListener('submit', (e) => {
  e.preventDefault();
  el.hits.querySelector('a.go')?.click();
});

// 宽度变了重画地图（标签位置、只显示编号与否都和宽度有关）
new ResizeObserver(() => {
  if (!state.region.has_map || Math.floor(el.map.clientWidth) === mapWidth) return;
  const focused = document.activeElement?.closest?.('.ss-map a.isl')?.dataset.no;
  renderMap();
  markIsland();
  if (focused) el.map.querySelector(`a.isl[data-no="${focused}"]`)?.focus();
}).observe(el.map);

// ---------- 初始状态 ----------
// 打开页面时不改网址：?item= 的分享链接原样保留，用户点了星屿或区才改。

const params = new URLSearchParams(location.search);
const itemParam = params.get('item');
let initHits = null;
if (itemParam) {
  // ?item=<物品 id>：相当于搜这个特产。没给区时，只有一处就直接定位过去，多处就切到第一处所在的区
  const it = itemById.get(itemParam);
  const places = it ? placesOf(it.id) : [];
  el.input.value = it?.name ?? itemParam;
  initHits = places.length ? { hits: [{ item: it, qualifier: null, places }], miss: null } : { hits: [], miss: it ?? null };
  if (!params.get('region') && places.length) {
    params.set('region', places[0].region.id);
    if (places.length === 1 && places[0].island) params.set('island', places[0].island.no);
  }
}
state.region = regions.find((x) => x.id === params.get('region')) ?? regions[0];
state.island = state.region.islands.find((is) => is.no === Number(params.get('island'))) ?? null;
if (itemParam && !state.island && placesOf(itemParam).some((p) => p.region === state.region && !p.island)) state.hit = itemParam;
render(true);
if (initHits) renderHits(initHits, el.input.value);
