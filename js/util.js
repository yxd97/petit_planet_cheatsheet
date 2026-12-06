// 小工具：HTML 转义、页面间跳转的网址。网址约定见 site/README.md。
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

/** 读当前页面网址里的参数（已解码）。没有时返回 null。 */
export function getParam(name) {
  return new URLSearchParams(location.search).get(name);
}

/** 物品小卡的网址片段：'#item=<编码后的 id>'。 */
export function itemHash(id) {
  return `#item=${encodeURIComponent(id)}`;
}

/** 读当前网址的 #item=<id>，没有时返回 null。 */
export function readItemHash() {
  return location.hash.startsWith('#item=') ? decodeURIComponent(location.hash.slice(6)) : null;
}
