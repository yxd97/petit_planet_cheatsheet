// 小工具：HTML 转义、页面间跳转的网址、搜索匹配、输入框、滚动定位、“待确认”的原因。网址约定见 site/README.md。
// 所有页面都在站点根目录，所以链接都写成相对路径，如 recipes.html?q=…

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** 把数据里的文字转义后再拼进 innerHTML。 */
export function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ESC[c]);
}

/** 拼页面网址。pageHref('starsea', { region: 'H83', island: 11 }) → 'starsea.html?region=H83&island=11'。值为 null 或 undefined 的参数不写。 */
export function pageHref(page, params = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null) qs.set(k, v);
  const s = qs.toString();
  return `${page}.html${s ? `?${s}` : ''}`;
}

/**
 * 读当前页面网址里的参数（已解码）。没有时返回 null。
 * 网址被截坏（如 %E7%AC）时 URLSearchParams 不报错，而是把坏掉的字节换成 U+FFFD：这种值当成没有这个参数。
 */
export function getParam(name) {
  const v = new URLSearchParams(location.search).get(name);
  return v?.includes('\uFFFD') ? null : v;
}

/** 物品小卡的网址片段：'#item=<编码后的 id>'。 */
export function itemHash(id) {
  return `#item=${encodeURIComponent(id)}`;
}

/** 读当前网址的 #item=<id>，没有时返回 null。片段被截坏、解码失败时也返回 null。 */
export function readItemHash() {
  if (!location.hash.startsWith('#item=')) return null;
  try {
    return decodeURIComponent(location.hash.slice(6));
  } catch {
    return null;
  }
}

// ---------- 搜索匹配（全站搜索、菜谱页、花卉图鉴页、星海特产搜索共用） ----------

/** 匹配用的写法：忽略大小写和空白。 */
export const norm = (s) => String(s).toLowerCase().replace(/\s+/g, '');

/** 名称和别名 keys 对输入 q（已 norm）的匹配档次，越小越靠前：0 完全相同，1 开头相同，2 包含；-1 不匹配。 */
export function matchScore(keys, q) {
  let best = -1;
  for (const k of keys) {
    const t = norm(k);
    const s = t === q ? 0 : t.startsWith(q) ? 1 : t.includes(q) ? 2 : -1;
    if (s >= 0 && (best < 0 || s < best)) best = s;
  }
  return best;
}

/** names.json 里某几类的别名：正名 → [别名…]。 */
export function aliasMap(names, ...types) {
  const map = new Map();
  for (const n of names) {
    if (types.includes(n.type)) map.set(n.name, [...(map.get(n.name) ?? []), ...n.aliases]);
  }
  return map;
}

/**
 * 花色的“短名 + 品种别名”写法（如“白马齿苋”）。spAliases 默认是品种自己的 aliases。
 * 短名是花色 id；花色改过名时也带改名前的短名（花色别名里形如“<旧短名><品种名>”的，如“炽霞大花马齿苋”→“炽霞”），
 * 所以“炽霞马齿苋”这样的旧写法也认。全站搜索、花卉图鉴页、染发页共用。
 */
export function shortNameKeys(sp, c, spAliases = sp.aliases ?? []) {
  const shorts = new Set([c.id]);
  for (const a of c.aliases ?? []) if (a.length > sp.name.length && a.endsWith(sp.name)) shorts.add(a.slice(0, -sp.name.length));
  return [...shorts].flatMap((s) => spAliases.map((a) => s + a));
}

/**
 * 输入框的文字变了就调 fn。输入法组字期间（compositionstart 到 compositionend）不调，
 * 免得拼音还没上屏就按拼音过滤、闪出“没有找到”；组字结束后调一次。
 */
export function onInput(input, fn) {
  let composing = false;
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; fn(); });
  input.addEventListener('input', (e) => { if (!composing && !e.isComposing) fn(); });
}

// ---------- 滚动定位（花卉页、星海页共用） ----------

/** 吸顶顶栏的底边（平板竖屏时顶栏有两行）。 */
export const headBottom = () => document.querySelector('.site-head').getBoundingClientRect().bottom;

/** 屏幕上能看到内容的底边：手机竖屏时底部导航固定在屏幕底部，要减掉。 */
function viewBottom() {
  const nav = document.querySelector('.site-nav');
  return nav && getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().top : innerHeight;
}

/** 把元素滚到顶栏下面，留 gap。 */
export function scrollToEl(el, gap = 24) {
  scrollTo(0, el.getBoundingClientRect().top + scrollY - headBottom() - gap);
}

/**
 * 让几段内容露在顶栏和屏幕底边之间，尽量少滚。spans 是 [[上沿元素, 下沿元素], …]，按重要性排：
 * 第一段一定照顾到（比一屏还高时把它的上沿放到顶栏下面）；后面的段和前面的能同时放下才照顾。
 * smooth 为 true 时平滑滚动；系统设置了“减少动态效果”时直接跳过去。
 */
export function reveal(spans, { smooth = false } = {}) {
  const top = headBottom() + 16;
  const bottom = viewBottom() - 16;
  // 每段能露全时 scrollY 的取值范围 [lo, hi]
  const range = ([a, b]) => [b.getBoundingClientRect().bottom + scrollY - bottom, a.getBoundingClientRect().top + scrollY - top];
  let [lo, hi] = range(spans[0]);
  if (lo > hi) lo = hi;
  for (const s of spans.slice(1)) {
    const [l, h] = range(s);
    if (Math.max(lo, l) <= Math.min(hi, h)) [lo, hi] = [Math.max(lo, l), Math.min(hi, h)];
  }
  const y = Math.min(Math.max(scrollY, lo), hi);
  if (Math.abs(y - scrollY) < 1) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  scrollTo({ top: y, behavior: smooth && !still ? 'smooth' : 'instant' });
}

// ---------- “待确认”的原因 ----------

// 数据里 uncertain_note 的写法是“字段名：原因”，多个字段用“；”隔开（见 data/README.md）。
// 显示给玩家时把字段名换成中文，映射只写在这里。
const FIELD_NAMES = {
  recipes: '配方', origin: '来源', parents: '亲本', paragraphs: '段落', stamina: '体力', quality: '品质', name: '名称',
  color: '颜色',
};

/** uncertain_note 显示用的文字：开头和“；”后面的字段名换成中文。 */
export function uncertainText(note) {
  return String(note ?? '').replace(/(^|；)([a-z_]+)：/g, (m, pre, f) => `${pre}${FIELD_NAMES[f] ?? f}：`);
}
