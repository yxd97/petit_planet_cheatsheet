// 星海地图页：特产搜索、区域切换、笔记风 SVG 地图（星屿、整备点、星门、推荐顺序）、星屿详情、区域概览。
// 网址：?region=<区 id>&island=<编号 no> 定位星屿；?item=<物品 id> 按特产搜索。约定见 site/README.md。
// 页面内所有指向 starsea.html 的链接（区、星屿、星门、搜索结果、物品小卡里的星屿产出）都由 go() 接管，不整页刷新。

import { loadData, itemLink, icon, esc, pageHref, getParam, closeItem, norm, matchScore, aliasMap, onInput, scrollToEl, reveal, clearable, headBottom } from './site.js';

const $ = (s) => document.querySelector(s);
const el = {
  input: $('.ss-find input'), hits: $('.ss-hits'), region: $('.ss-region'), tabs: $('.ss-tabs'), limit: $('.ss-limit'), body: $('.ss-body'),
  map: $('.ss-map'), detail: $('.ss-detail'), list: $('.ss-list'), over: $('.ss-over'),
};

const [regions, items, names] = await Promise.all([loadData('starsea'), loadData('items'), loadData('names')]);
const itemById = new Map(items.map((it) => [it.id, it]));
const itemName = (id) => itemById.get(id)?.name ?? id;
const regionById = new Map(regions.map((r) => [r.id, r]));

const state = { region: regions[0], island: null, hit: null, numOnly: false };

// ---------- 数据小工具 ----------

/** 星屿某个产出的说明：{ qualifier }，没有时为空对象。 */
const outNote = (is, id) => (is.output_notes ?? []).find((n) => n.item === id) ?? {};

/** 星屿上 drift_stars 编号的那种东西（物品 id）。详情里那一栏用它的物品名做栏名。 */
const DRIFT_STAR = '旅行漂流星';

/** 推荐顺序的说法：1 首站、2 第 2 站、3 第 3 站。没有顺序时为 null。 */
const ORDER_TEXT = { 1: '首站', 2: '第 2 站', 3: '第 3 站' };
const orderText = (is) => ORDER_TEXT[is.order] ?? null;

/** 星门通向的区；图上没写通向哪里、或数据里没有这个区时为 null。 */
const gateTo = (g) => (g.to && regionById.get(g.to)) || null;

/**
 * 一个物品在星海的出处：[{ region, island }] 或 [{ region, label }]（指向区）。
 * - 是某区的“通用产出”：指向区，不逐个列星屿。
 * - 否则列出产出它的星屿；qualifier 给了时只列带这个限定词的。
 * - 某区没有星屿产出它、但区域概览里列了（如特产动物）：指向区，label 是概览里的栏名。
 * 指向区的那几条，doubt 为 true 表示它在那几栏里标了待确认（uncertain_items）。
 */
function placesOf(id, qualifier = null) {
  const out = [];
  for (const r of regions) {
    const doubtIn = (rows) => rows.some((o) => (o.uncertain_items ?? []).some((u) => u.item === id));
    const common = r.overview.filter((o) => o.label === '通用产出' && o.items.includes(id));
    if (!qualifier && common.length) {
      out.push({ region: r, label: '通用产出', doubt: doubtIn(common) });
      continue;
    }
    const isl = r.islands.filter((is) => is.outputs.includes(id) && (!qualifier || outNote(is, id).qualifier === qualifier));
    if (isl.length) {
      for (const is of isl) out.push({ region: r, island: is });
    } else if (!qualifier) {
      const rows = r.overview.filter((o) => o.items.includes(id));
      const labels = [...new Set(rows.map((o) => o.label))];
      if (labels.length) out.push({ region: r, label: labels.join('、'), doubt: doubtIn(rows) });
    }
  }
  return out;
}

// ---------- 特产搜索 ----------
// 匹配规则：忽略大小写和空白；物品名、id、物品别名、names.json 里的别名包含输入就算命中。
// 星屿产出带限定词的（如 紫罗兰 · 三色），“三色紫罗兰”这种写法也算，结果只列带这个限定词的星屿。
// 排序：完全相同 > 开头相同 > 包含，同档按名称长短。

const nameAliases = aliasMap(names, '物品', '花卉', '花色');
const keysOf = (it) => [...new Set([it.name, it.id, ...it.aliases, ...(nameAliases.get(it.id) ?? []), ...(nameAliases.get(it.name) ?? [])])];

const entries = items.map((it) => ({ item: it, qualifier: null, keys: keysOf(it).map(norm) }));

/** 网址 ?item= 的值对应的物品：先按 id，再按名称，再按别名（物品的 aliases、names.json），和物品小卡、特产搜索一致。 */
function itemFor(v) {
  return itemById.get(v) ?? items.find((it) => it.name === v) ?? items.find((it) => keysOf(it).includes(v)) ?? null;
}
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

const MAX_HITS = 6;

/** 搜索：返回 { hits: [{ item, qualifier, places }], miss: 最接近的物品或 null }。 */
function search(q) {
  q = norm(q);
  const ranked = entries.map((e) => [matchScore(e.keys, q), e]).filter(([s]) => s >= 0)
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
    const { qualifier } = outNote(p.island, item.id);
    return `<li><a class="go" href="${esc(href)}">${p.region.has_map ? `<span class="n">${p.island.no}</span>` : ''}<span class="lnk">${esc(p.island.name)}</span></a>${
      qualifier ? `<span class="lab">${esc(qualifier)}</span>` : ''}</li>`;
  }
  // 区域概览里这一栏把它标了待确认：结果上也标（原因在区域概览里写，这里不重复）
  return `<li><a class="go" href="${esc(pageHref('starsea', { region: p.region.id }))}" data-hit="${esc(item.id)}">${icon('pin')}<span class="lnk">${esc(p.label)}</span></a>${
    p.doubt ? '<span class="tag warn">待确认</span>' : ''}</li>`;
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

const PAD = 26; // 只显示编号时星屿左右留的地方，44×44 的可点区域放得下（实际还要不小于 COAST_PAD）
const R = 14; // 星屿圆圈半径
const HIT = 48; // 可点区域边长（不小于 44）
const LINE_H = 20; // 地图上一行字的高度
const LABEL_H = 24; // 星屿标签（名字 + 推荐顺序）的高度，和推荐顺序的小标签一样高
const TAG_X = 8; // 推荐顺序小标签的左右内边距
const GAP = 4;
const LABEL_PAD = 80; // 显示名字时，星屿左右多留的地方
const COAST_PAD = 44; // 海岸线在岛群外面绕一圈（最远约 38px，曲线再鼓出一点）：星屿、整备点离画布边至少留这么多
const GATE_GAP = 52; // 星门（图标连同文字）离岛群和整备点的外框至少这么远：在海岸线外面
const LEGEND_H = 64; // 横屏时地图下面图例（一行）连同上下留白的高度
const MIN_STEP = 44; // 相邻两个点（星屿、整备点）在画布上至少相距这么多像素：屏幕再矮，地图也不缩到比这还小

let measureCtx = null;
/** 14px 字的宽度。weight 默认按选中时的粗体量，宽一点。 */
function textWidth(s, weight = 700) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  measureCtx.font = `${weight} 14px ${getComputedStyle(document.body).fontFamily}`;
  return Math.ceil(measureCtx.measureText(s).width);
}

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const grow = (b, d) => ({ x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d });

/**
 * 标签的候选位置：围着一个点（半宽 hw、半高 hh 的外接框）依次试。
 * first 为 'below' 时只试上下（整备点），否则先试右、左（星屿）。
 */
function candidates({ x, y, hw, hh, w, h, first }) {
  const right = x + hw + GAP;
  const left = x - hw - GAP - w;
  const below = [x - w / 2, y + hh + GAP];
  const above = [x - w / 2, y - hh - GAP - h];
  const sides = [[right, y - h / 2], [left, y - h / 2]];
  const corners = [[right, y - hh - h + 4], [right, y + hh - 4], [left, y - hh - h + 4], [left, y + hh - 4]];
  // 整备点的名字只放在星球上下（可以错开半个字宽），不放在左右：免得挨着某个星屿，看着像那个星屿的名字
  const shifted = [[x - w, below[1]], [x, below[1]], [x - w, above[1]], [x, above[1]]];
  const order = first === 'below' ? [below, above, ...shifted] : [...sides, below, above, ...corners];
  return order.map(([bx, by]) => ({ x: bx, y: by, w, h }));
}

/**
 * 给每个标签找一个位置：不出界、不压圆圈、星门和已放好的标签。
 * 有一个放不下：force 为 true 时放在第一个不出界的候选位置（宁可挨得近，也要显示）；否则整批返回 false。
 */
function placeLabels(reqs, W, H, obstacles, force = false) {
  const placed = [];
  for (const q of reqs) {
    const cands = candidates(q);
    const inside = (b) => b.x >= 2 && b.y >= 2 && b.x + b.w <= W - 2 && b.y + b.h <= H - 2;
    let ok = cands.find((b) => inside(b)
      && !obstacles.some((o) => overlap(grow(b, 2), o))
      && !placed.some((o) => overlap(grow(b, GAP), o)));
    if (!ok) {
      if (!force) return false;
      ok = cands.find(inside) ?? cands[0];
    }
    placed.push(ok);
    q.box = ok;
  }
  return true;
}

/** 海岸线示意：把星屿和整备点的凸包往外推一圈，再连成手画感的平滑闭合曲线。 */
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

/** 地图和详情左右并排（横屏）时为 true；竖屏时详情在地图下面。 */
const sideBySide = () => matchMedia('(orientation:landscape) and (min-width:720px)').matches;
/** 详情吸顶（矮的横屏，见 starsea.css）时为 true。 */
const stickyDetail = () => getComputedStyle(el.detail).position === 'sticky';

/**
 * 星门在画布上的样子：拱门图标在 (0,0)，下面一行字（图上的字），有 caption 时再一行小字。
 * 返回相对星门位置的外接框和各行文字的宽度。
 */
function gateShape(g) {
  const lw = textWidth(g.label, 500);
  const cw = g.caption ? textWidth(g.caption, 400) : 0;
  const lines = g.caption ? 2 : 1;
  const w = Math.max(HIT, lw + 8, cw + 8);
  return { lw, cw, w, top: -16, bottom: 10 + GAP + lines * LINE_H + 4 };
}

/**
 * 星门画在哪：星门只表示在岛群的哪一侧，不按远近画。原图位置超出“岛群和整备点的外框再往外 GATE_GAP”时，
 * 逐轴收到这条线上（方向不变）；没超出的轴照原图位置。x、y 是星门在原图的位置，frame 是外框 [左, 右, 上, 下]，都已乘过缩放。
 */
function gateSpot(x, y, shape, [x0, x1, y0, y1]) {
  const hw = shape.w / 2;
  return {
    x: Math.min(Math.max(x, x0 - GATE_GAP - hw), x1 + GATE_GAP + hw),
    y: Math.min(Math.max(y, y0 - GATE_GAP - shape.bottom), y1 + GATE_GAP - shape.top),
  };
}

/**
 * 算地图尺寸和各点的位置：px = ox + x·sx，py = oy + y·sy，sx = sy·aspect（map_pos 是相对原图地图框的坐标，
 * map.aspect 是这个框的宽高比，乘回去才是真实比例，不拉伸）。星门的位置见 gateSpot。
 * 缩放取三者中合适的：宽度放得下（必须）；高度放得下（星屿、详情尽量同屏）；相邻两点至少相距 MIN_STEP（太矮的屏幕上宁可让地图高过一屏）。
 * scale 大于 1 时在这个基础上再放大（标签放不下时用），宽度仍然要放得下。
 */
function fitMap(r, W, padX, scale = 1) {
  const a = r.map.aspect;
  const gates = (r.map.gates ?? []).map((g) => ({ g, shape: gateShape(g) }));
  const pts = [...r.islands.map((is) => is.map_pos), r.map.center];
  // 岛群和整备点的外框（原图坐标）
  const frame = [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y))];
  const frameAt = (k) => [frame[0] * a * k, frame[1] * a * k, frame[2] * k, frame[3] * k];
  /** 缩放为 k 时各样东西在画布上占的框（还没加偏移）：星屿和整备点四周留出海岸线和标签的地方，星门是图标连同文字。 */
  const boxes = (k) => {
    const side = Math.max(padX, COAST_PAD);
    const own = pts.map((p) => [p.x * a * k - side, p.y * k - COAST_PAD, p.x * a * k + side, p.y * k + COAST_PAD]);
    const fk = frameAt(k);
    const gs = gates.map(({ g, shape }) => {
      const q = gateSpot(g.x * a * k, g.y * k, shape, fk);
      return [q.x - shape.w / 2 - 2, q.y + shape.top - 2, q.x + shape.w / 2 + 2, q.y + shape.bottom + 2];
    });
    return [...own, ...gs];
  };
  const extent = (k) => {
    const bs = boxes(k);
    const [x0, y0] = [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1]))];
    return { x0, y0, w: Math.max(...bs.map((b) => b[2])) - x0, h: Math.max(...bs.map((b) => b[3])) - y0 };
  };
  /** 满足条件的最大缩放（二分）。 */
  const largest = (fits) => {
    let [lo, hi] = [0, 4000];
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid; else hi = mid;
    }
    return lo;
  };
  // 高度上限。横屏（详情在右边）：打开页面的第一屏就能看到整张地图和下面的图例，地图顶边的位置不算特产搜索的结果
  // （结果展开时重画，地图大小不跟着变）。竖屏（详情在地图下面）：滚到地图顶边时，下面还露得出详情的标题和第一栏
  const view = (getComputedStyle($('.site-nav')).position === 'fixed' ? $('.site-nav').getBoundingClientRect().top : innerHeight) - headBottom();
  const hits = el.hits.hidden ? 0 : el.hits.getBoundingClientRect().height + parseFloat(getComputedStyle(el.hits.parentElement).rowGap || 0);
  const mapTop = el.map.getBoundingClientRect().top + scrollY - hits;
  const maxH = Math.max(280, sideBySide() ? innerHeight - mapTop - LEGEND_H : view - 240);
  let step = Infinity;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) step = Math.min(step, Math.hypot((pts[i].x - pts[j].x) * a, pts[i].y - pts[j].y));
  }
  const kW = largest((k) => extent(k).w <= W);
  const kH = largest((k) => extent(k).h <= maxH);
  const k = Math.min(kW, Math.max(kH, MIN_STEP / step) * scale);
  const e = extent(k);
  const H = Math.ceil(e.h);
  const sy = k;
  const sx = k * a;
  const ox = (W - e.w) / 2 - e.x0;
  const oy = -e.y0;
  const at = (pos) => ({ x: ox + pos.x * sx, y: oy + pos.y * sy });
  const isl = r.islands.map((is) => ({ is, ...at(is.map_pos) }));
  const planet = at(r.map.center);
  const obstacles = isl.map((p) => grow({ x: p.x - R, y: p.y - R, w: 2 * R, h: 2 * R }, 2));
  // 整备点（带一圈星环的星球）的大小：不碰到最近的星屿圆圈，最大环宽 56
  const near = Math.min(...isl.map((p) => Math.max(Math.abs(p.x - planet.x), Math.abs(p.y - planet.y))));
  planet.rx = Math.max(12, Math.min(28, near - R - 6));
  planet.r = Math.round(planet.rx / 2);
  obstacles.push({ x: planet.x - planet.rx - 2, y: planet.y - planet.r - 2, w: 2 * planet.rx + 4, h: 2 * planet.r + 4 });
  const fk = frameAt(k);
  const gatePts = gates.map(({ g, shape }) => {
    const q = gateSpot(g.x * sx, g.y * sy, shape, fk);
    const p = { g, shape, x: ox + q.x, y: oy + q.y };
    p.box = { x: p.x - shape.w / 2, y: p.y + shape.top, w: shape.w, h: shape.bottom - shape.top };
    obstacles.push(p.box);
    return p;
  });
  return { W, H, isl, planet, gates: gatePts, obstacles, ox, oy, sx, sy, full: k >= kW };
}

/**
 * 地图上要放的标签：星屿的标签是名字加推荐顺序的小标签（只显示编号时只有小标签）；整备点的名字（放在星球下面最好）。
 * 先放有推荐顺序的星屿，再放整备点的名字（它周围空，哪边都行），最后放别的星屿的名字。
 */
function labelRequests(r, m, withNames) {
  const reqs = [];
  const { planet } = m;
  if (r.map.center.label) {
    reqs.push({ kind: 'center', text: r.map.center.label, x: planet.x, y: planet.y, hw: planet.rx, hh: planet.r,
      w: textWidth(r.map.center.label, 500), h: LINE_H, first: 'below' });
  }
  for (const p of m.isl) {
    const tag = orderText(p.is);
    if (!tag && !withNames) continue;
    const nw = withNames ? textWidth(p.is.name) : 0;
    const tw = tag ? textWidth(tag, 600) + 2 * TAG_X : 0;
    reqs.push({ kind: 'island', p, tag, nw, tw, x: p.x, y: p.y, hw: R, hh: R, w: nw + (nw && tw ? 8 : 0) + tw, h: LABEL_H });
  }
  const rank = (q) => (q.tag ? 0 : q.kind === 'center' ? 1 : 2);
  return reqs.sort((a, b) => rank(a) - rank(b));
}

/** 拱门图标（星门），底边中点在 (x, y + 10)。 */
const archPath = (x, y) => `M${x - 11},${y + 10}H${x + 11}M${x - 8},${y + 10}V${y}a8,8 0 0 1 16,0V${y + 10}M${x - 4},${y + 10}V${y + 1}a4,4 0 0 1 8,0V${y + 10}`;

function gateSvg(p) {
  const { g, shape, x, y, box } = p;
  const to = gateTo(g);
  const ly = y + 10 + GAP;
  const inner = `<rect class="ghit" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="8"/>`
    + `<path class="arch" d="${archPath(x, y)}"/>`
    + `<text class="glbl" x="${x}" y="${ly + LINE_H / 2}">${esc(g.label)}</text>`
    + (to ? `<path class="gu" d="M${x - shape.lw / 2},${ly + LINE_H}H${x + shape.lw / 2}"/>` : '')
    + (g.caption ? `<text class="gcap" x="${x}" y="${ly + LINE_H * 1.5}">${esc(g.caption)}</text>` : '');
  if (!to) return `<g class="gate">${inner}</g>`;
  const href = pageHref('starsea', { region: to.id });
  const label = [`${g.label}：去${to.name}`, g.caption].filter(Boolean).join('，');
  return `<a class="gate" href="${esc(href)}" data-to="${esc(to.id)}" aria-label="${esc(label)}">${inner}</a>`;
}

/** 星屿的标签：名字（选中时压马克笔）和推荐顺序的小标签。 */
function islandLabel(q) {
  if (!q) return '';
  const { box: b, nw, tw, tag, p } = q;
  const cy = b.y + LABEL_H / 2;
  let s = `<rect class="lhit" x="${b.x - 2}" y="${b.y - 4}" width="${b.w + 4}" height="${LABEL_H + 8}"/>`;
  if (nw) {
    s += `<rect class="hlr" x="${b.x - 2}" y="${cy}" width="${nw + 4}" height="10"/>`
      + `<text class="lbl" x="${b.x}" y="${cy}">${esc(p.is.name)}</text>`;
  }
  if (tag) {
    const tx = b.x + b.w - tw;
    s += `<rect class="otag" x="${tx}" y="${b.y}" width="${tw}" height="${LABEL_H}" rx="8"/>`
      + `<text class="otxt" x="${tx + tw / 2}" y="${cy}">${esc(tag)}</text>`;
  }
  return s;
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
  // 显示名字时左右多留地方放标签；放不下就改成只显示编号，左右只留可点区域的空。
  // 只显示编号时，推荐顺序的小标签和整备点的名字还放不下，就把地图一点点放大（宽度放得下为止），再不行就挨着放
  let m = W >= 420 ? fitMap(r, W, LABEL_PAD) : null;
  let reqs = m && labelRequests(r, m, true);
  state.numOnly = !m || !placeLabels(reqs, m.W, m.H, m.obstacles);
  for (let scale = 1; state.numOnly; scale *= 1.1) {
    m = fitMap(r, W, PAD, scale);
    reqs = labelRequests(r, m, false);
    if (placeLabels(reqs, m.W, m.H, m.obstacles, m.full) || m.full) break;
  }
  const { H, isl, planet } = m;
  const center = reqs.find((q) => q.kind === 'center');
  const labelOf = new Map(reqs.filter((q) => q.kind === 'island').map((q) => [q.p, q]));

  const islSvg = isl.map((p) => {
    const { is } = p;
    const cls = ['isl', is.stage === '2阶段' ? 's2' : '', is.recommended ? 'rec' : ''].filter(Boolean).join(' ');
    const href = pageHref('starsea', { region: r.id, island: is.no });
    const order = orderText(is);
    return `<a class="${cls}" href="${esc(href)}" data-no="${is.no}" aria-label="${is.no} 号 ${esc(is.name)}${order ? `，${order}` : ''}">`
      + `<circle class="ring" cx="${p.x}" cy="${p.y}" r="${R + 5}"/>`
      + `<circle class="mk" cx="${p.x}" cy="${p.y}" r="${R}"/>`
      + `<text class="no" x="${p.x}" y="${p.y}">${is.no}</text>${islandLabel(labelOf.get(p))}</a>`;
  }).join('');

  // 48×48 的可点方块单独放在最底层：相邻星屿的方块可能交叠，但盖不住别的星屿的圆圈和名字
  const hits = `<g class="hits">${isl.map((p) =>
    `<rect data-no="${p.is.no}" x="${p.x - HIT / 2}" y="${p.y - HIT / 2}" width="${HIT}" height="${HIT}"/>`).join('')}</g>`;
  const planetSvg = `<g class="planet" aria-hidden="true">
      <ellipse cx="${planet.x}" cy="${planet.y}" rx="${planet.rx}" ry="${planet.rx / 3}" transform="rotate(-18 ${planet.x} ${planet.y})"/>
      <circle cx="${planet.x}" cy="${planet.y}" r="${planet.r}"/></g>`
    + (center ? `<text class="clbl" x="${center.box.x + center.box.w / 2}" y="${center.box.y + LINE_H / 2}">${esc(center.text)}</text>` : '');
  const coast = coastPath([...isl, planet]);

  el.map.innerHTML = `<svg class="ss-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-ox="${m.ox}" data-oy="${m.oy}" data-sx="${m.sx}" data-sy="${m.sy}" role="group" aria-label="${esc(r.name)}地图">
    <path class="coast" d="${coast}"/>${planetSvg}${hits}${m.gates.map(gateSvg).join('')}${islSvg}</svg>${LEGEND}`;
}

// ---------- 星屿清单、详情 ----------

function renderList() {
  const r = state.region;
  el.list.innerHTML = r.islands.map((is) => `<li><a class="go" href="${esc(pageHref('starsea', { region: r.id, island: is.no }))}" data-no="${is.no}">${
    r.has_map ? `<span class="n">${is.no}</span>` : ''}<span class="lnk">${esc(is.name)}</span></a></li>`).join('');
}

function outputRow(is, id) {
  const n = outNote(is, id);
  return `<li>${itemLink(id, itemName(id))}${n.qualifier ? `<span>· ${esc(n.qualifier)}</span>` : ''}</li>`;
}

const none = '<span class="none">暂无资料</span>';

function renderDetail() {
  const r = state.region;
  const is = state.island;
  el.detail.hidden = !is;
  if (!is) { el.detail.innerHTML = ''; return; }
  const order = orderText(is);
  const rows = [
    ['特产', is.outputs.length ? `<ul class="rows wrap">${is.outputs.map((id) => outputRow(is, id)).join('')}</ul>` : none],
    ['生物', is.creatures?.length ? `<span>${esc(is.creatures.join('、'))}</span>` : none],
    ...(is.tags?.length ? [['标签', `<ul class="ss-tags">${is.tags.map((t) => `<li class="tag">${esc(t)}</li>`).join('')}</ul>`]] : []),
    ['阶段', is.stage ? `<span>${esc(is.stage)}</span>` : none],
    ...(is.drift_stars?.length ? [[esc(itemName(DRIFT_STAR)), `<span>${esc(is.drift_stars.join('、'))} 号</span>`]] : []),
  ];
  el.detail.innerHTML = `<div class="head">${r.has_map ? `<span class="n ss-no">${is.no}</span>` : ''}
      <div class="ttl"><h2 id="ss-detail-title"><span class="hl">${esc(is.name)}</span></h2><span class="lab">${esc(r.name)}</span></div>
      ${order ? `<span class="tag key">${order}</span>` : ''}</div>
    <dl class="ss-dl">${rows.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')}</dl>`;
}

// ---------- 区域概览 ----------

const FOLD = 12; // 超过这么多项的栏（特产动物）默认收起

function renderOverview() {
  const r = state.region;
  const links = (o) => {
    const doubt = new Map((o.uncertain_items ?? []).map((u) => [u.item, u.note]));
    return `<ul class="rows wrap">${o.items.map((id) => {
      const why = doubt.has(id) ? `<span class="tag warn">待确认</span>${doubt.get(id) ? `<span class="lab">${esc(doubt.get(id))}</span>` : ''}` : '';
      return `<li${id === state.hit ? ' class="hit"' : ''}>${itemLink(id, itemName(id))}${why}</li>`;
    }).join('')}</ul>`;
  };
  const rows = [];
  if (r.neighbors?.length) rows.push(`<div class="ss-ov-row"><h3>分布友邻</h3><p>${esc(r.neighbors.join('、'))}</p></div>`);
  for (const o of r.overview) {
    const head = `<h3>${esc(o.label)}</h3>`;
    if (o.items.length > FOLD) {
      const open = o.items.includes(state.hit) ? ' open' : '';
      rows.push(`<details class="ss-ov-row ss-fold"${open}><summary>${head}<span class="lab">${o.items.length} 种</span><span class="ss-chev">${icon('arrow')}</span></summary>${links(o)}</details>`);
    } else {
      rows.push(`<div class="ss-ov-row">${head}${links(o)}</div>`);
    }
  }
  el.over.innerHTML = `<h2 id="ss-over-title"><span class="hl">区域概览</span> <span class="lab">${esc(r.name)}</span></h2>
    <div class="ss-ov">${rows.join('')}</div>`;
}

// ---------- 状态切换 ----------

function renderTabs() {
  el.tabs.innerHTML = regions.map((r) => `<a href="${esc(pageHref('starsea', { region: r.id }))}"${
    r === state.region ? ' aria-current="true"' : ''}><span class="t">${esc(r.name)}</span>${
    r.limited ? `<span class="tag">${esc(r.limited.label)}</span>` : ''}</a>`).join('');
  // 限时开放的区：切过去时在区名下面写怎么进去
  const entry = state.region.limited?.entry;
  el.limit.hidden = !entry;
  el.limit.textContent = entry ?? '';
}

function markIsland() {
  for (const a of document.querySelectorAll('.ss-map a.isl, .ss-list a')) {
    a.toggleAttribute('aria-current', Number(a.dataset.no) === state.island?.no);
  }
  // 地图上能看到名字时，选中后清单让位给详情（详情吸顶的矮横屏除外：清单在地图下面，不和详情抢地方）
  el.list.hidden = state.region.has_map && !state.numOnly && !!state.island && !stickyDetail();
}

/** 详情吸顶时贴在顶栏下面 16px。 */
function stickDetail() {
  el.detail.style.top = `${headBottom() + 16}px`;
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

/**
 * 选中星屿后，把详情和它在地图上的高亮一起露出来（手机竖屏详情在地图下面，横屏地图可能比一屏高）。
 * 先保证详情的标题和第一栏的栏名；再照顾高亮的星屿（只有清单、没有地图时是清单里那一项）；还放得下就把第一栏整栏露出来。
 * 详情吸顶时，详情只要不在屏幕下面就一直看得到，所以先照顾高亮的星屿。
 */
function revealIsland(smooth) {
  if (!state.island) return;
  const spot = el.map.querySelector('a.isl[aria-current] .mk') ?? el.list.querySelector('a[aria-current]');
  if (stickyDetail() && spot) {
    stickDetail();
    // 详情的本来位置（不吸顶时）和地图顶边对齐：滚到这一段的下沿露出来以后，它就贴在顶栏下面了
    const top = headBottom() + 16;
    const bottom = innerHeight - 16;
    const dt = el.detail.querySelector('dt');
    const need = el.body.getBoundingClientRect().top + (dt.getBoundingClientRect().bottom - el.detail.getBoundingClientRect().top) + scrollY - bottom;
    const s = spot.getBoundingClientRect();
    const [lo, hi] = [Math.max(need, s.bottom + scrollY - bottom), s.top + scrollY - top];
    const y = Math.min(Math.max(scrollY, lo), hi);
    if (Math.abs(y - scrollY) >= 1) {
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      scrollTo({ top: y, behavior: smooth && !still ? 'smooth' : 'instant' });
    }
    return;
  }
  const spans = [[el.detail, el.detail.querySelector('dt')], ...(spot ? [[spot, spot]] : []), [el.detail, el.detail.querySelector('dd')]];
  reveal(spans, { smooth });
}

/** 页面内跳转：区、星屿、星门、搜索结果、小卡里的星屿产出。a 不是指向本页某个区的链接时返回 false。 */
function follow(a) {
  const u = new URL(a.href.baseVal ?? a.href, location.href); // SVG 里的 <a> 的 href 是 SVGAnimatedString
  if (u.pathname !== location.pathname || u.hash || !u.searchParams.has('region')) return false;
  const fromCard = !!a.closest('dialog');
  const gate = a.matches('.ss-map a.gate');
  const from = state.region.id;
  if (fromCard) closeItem();
  apply(u.searchParams, a.dataset.hit ?? null);
  if (gate) {
    // 走星门：焦点放到对面回来的那道星门（没有就放到区标签），区标签和这道星门尽量都露出来
    const back = el.map.querySelector(`a.gate[data-to="${from}"]`);
    const tab = el.tabs.querySelector('a[aria-current]');
    (back ?? tab).focus({ preventScroll: true });
    reveal([[el.tabs, el.limit.hidden ? el.tabs : el.limit], ...(back ? [[back, back]] : [])], { smooth: true });
    return true;
  }
  if (a.closest('.ss-map, .ss-list')) {
    document.querySelector(`${a.closest('.ss-map') ? '.ss-map a.isl' : '.ss-list a'}[data-no="${state.island?.no}"]`)?.focus({ preventScroll: true });
  }
  if (state.island) {
    revealIsland(true);
  } else if (fromCard || a.closest('.ss-hits')) {
    // 从搜索结果、小卡跳到区：滚到区；指向区的搜索结果滚到区域概览
    scrollToEl(state.hit ? el.over : el.region, 16);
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
  const a = e.target.closest('a.isl, a.gate');
  if (a && e.key === 'Enter' && follow(a)) e.preventDefault();
});

clearable(el.input);
onInput(el.input, () => {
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
  stickDetail();
  if (!state.region.has_map || Math.floor(el.map.clientWidth) === mapWidth) return;
  const focused = document.activeElement?.closest?.('.ss-map a.isl, .ss-map a.gate');
  const sel = focused && (focused.matches('.isl') ? `a.isl[data-no="${focused.dataset.no}"]` : `a.gate[data-to="${focused.dataset.to}"]`);
  renderMap();
  markIsland();
  if (sel) el.map.querySelector(sel)?.focus();
}).observe(el.map);

// ---------- 初始状态 ----------
// 打开页面时不改网址：?item= 的分享链接原样保留，用户点了星屿或区才改。

const itemParam = getParam('item');
let regionId = getParam('region');
let islandNo = Number(getParam('island'));
let initHits = null;
if (itemParam) {
  // ?item=<物品 id 或别名>：相当于搜这个特产。没给区时，只有一处就直接定位过去，多处就切到第一处所在的区
  const it = itemFor(itemParam);
  const places = it ? placesOf(it.id) : [];
  el.input.value = it?.name ?? itemParam;
  initHits = places.length ? { hits: [{ item: it, qualifier: null, places }], miss: null } : { hits: [], miss: it ?? null };
  if (!regionId && places.length) {
    regionId = places[0].region.id;
    if (places.length === 1 && places[0].island) islandNo = places[0].island.no;
  }
}
state.region = regions.find((x) => x.id === regionId) ?? regions[0];
state.island = state.region.islands.find((is) => is.no === islandNo) ?? null;
const hitItem = itemParam && itemFor(itemParam);
if (hitItem && !state.island && placesOf(hitItem.id).some((p) => p.region === state.region && !p.island)) state.hit = hitItem.id;
stickDetail();
render(true);
if (initHits) renderHits(initHits, el.input.value);
revealIsland(false);
