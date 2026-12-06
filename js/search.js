// 全站搜索：搜索框外壳 + 登记搜索内容的接口。
// 搜索内容由各数据的“来源”提供，用 registerSearchSource 登记（T16 接上），格式见 site/README.md。

import { icon } from './icons.js';
import { esc, itemHash } from './util.js';

const PER_GROUP = 8;
const sources = [];

/**
 * 登记一类搜索内容。结果按登记顺序分组显示。
 * source = { group: '菜谱', load: () => 条目数组或它的 Promise }
 * 条目 = { title, keys?: [别名…], sub?: '烤箱 · 主食', href?: 'recipes.html?q=…', item?: '物品 id' }
 * 有 item 的条目点了弹物品小卡；否则跳到 href。load 只在第一次搜索时调用一次。
 */
export function registerSearchSource(source) {
  sources.push({ ...source, entries: null });
}

const norm = (s) => String(s).toLowerCase().replace(/\s+/g, '');

// 越小越靠前：0 完全相同，1 开头相同，2 包含；-1 不匹配
function score(entry, q) {
  let best = -1;
  for (const k of [entry.title, ...(entry.keys ?? [])]) {
    const t = norm(k);
    const s = t === q ? 0 : t.startsWith(q) ? 1 : t.includes(q) ? 2 : -1;
    if (s >= 0 && (best < 0 || s < best)) best = s;
  }
  return best;
}

async function search(q) {
  const groups = await Promise.all(sources.map(async (src) => {
    src.entries ??= Promise.resolve(src.load());
    const hits = (await src.entries)
      .map((e) => [score(e, q), e])
      .filter(([s]) => s >= 0)
      .sort((a, b) => a[0] - b[0] || a[1].title.length - b[1].title.length)
      .slice(0, PER_GROUP)
      .map(([, e]) => e);
    return { group: src.group, hits };
  }));
  return groups.filter((g) => g.hits.length);
}

function resultHtml(e) {
  const attrs = e.item ? `href="${esc(itemHash(e.item))}" data-item="${esc(e.item)}"` : `href="${esc(e.href)}"`;
  const sub = e.sub ? `<span class="lab">${esc(e.sub)}</span>` : '';
  return `<li><a class="res" ${attrs}><span class="t">${esc(e.title)}</span>${sub}</a></li>`;
}

/** 在 container 里放一个搜索框。导航栏用了一个；首页要大搜索框时再调一次。返回搜索框里的 input。 */
export function createSearch(container, { placeholder = '菜名、食材、花色' } = {}) {
  container.innerHTML = `<form class="search-box" role="search">
    <label class="search">${icon('search')}<input type="search" name="q" autocomplete="off" enterkeyhint="search"
      placeholder="${esc(placeholder)}" aria-label="全站搜索"></label>
    <div class="results" hidden></div>
  </form>`;
  const form = container.querySelector('form');
  const input = form.querySelector('input');
  const box = form.querySelector('.results');

  async function update() {
    const q = norm(input.value);
    if (!q) { box.hidden = true; return; }
    const groups = await search(q);
    if (norm(input.value) !== q) return; // 等数据期间又输入了，以后一次为准
    box.innerHTML = groups.length
      ? groups.map((g) => `<section><h2>${esc(g.group)}</h2><ul>${g.hits.map(resultHtml).join('')}</ul></section>`).join('')
      : '<p class="none">没有找到</p>';
    box.hidden = false;
  }

  input.addEventListener('input', update);
  input.addEventListener('focus', update);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') box.hidden = true;
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    box.querySelector('.res')?.click();
  });
  form.addEventListener('focusout', (e) => {
    if (!form.contains(e.relatedTarget)) box.hidden = true;
  });
  box.addEventListener('click', (e) => {
    if (e.target.closest('.res')) box.hidden = true;
  });
  return input;
}
