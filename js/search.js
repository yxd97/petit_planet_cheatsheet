// 全站搜索：搜索框 + 登记搜索内容的接口。
// 搜索内容用 registerSearchSource 登记（正式内容在 js/search-sources.js），格式见 site/README.md。
// 各来源的数据在搜索框第一次获得焦点或开始输入时才加载，不增加页面首次加载的体积。

import { icon } from './icons.js';
import { esc, itemHash, norm, matchScore, onInput } from './util.js';

const PER_GROUP = 5; // 每组先列这么多条，多出来的点“还有 N 条”再展开
const sources = [];

/**
 * 登记一类搜索内容。结果按登记顺序分组显示。
 * source = { group: '菜谱', load: () => 条目数组或它的 Promise }
 * 条目 = { title, keys?: [别名…], sub?: '烤箱 · 主食', href?: 'recipes.html?q=…', item?: '物品 id' }
 * 有 item 的条目点了弹物品小卡；否则跳到 href。load 只调用一次。
 */
export function registerSearchSource(source) {
  sources.push({ ...source, entries: null });
}

/** 开始加载各来源的数据（已经在加载的不重复加载）。 */
function warm() {
  for (const src of sources) src.entries ??= Promise.resolve().then(src.load);
  return Promise.all(sources.map((src) => src.entries));
}

// 越小越靠前：0 完全相同，1 开头相同，2 包含；-1 不匹配
const score = (entry, q) => matchScore([entry.title, ...(entry.keys ?? [])], q);

/** 搜索：[{ group, hits }]。有完全相同或开头相同的组排在前面，同档按登记顺序。 */
async function search(q) {
  const lists = await warm();
  return sources.map((src, i) => {
    const ranked = lists[i]
      .map((e) => [score(e, q), e])
      .filter(([s]) => s >= 0)
      .sort((a, b) => a[0] - b[0] || a[1].title.length - b[1].title.length);
    return { group: src.group, best: ranked[0]?.[0], hits: ranked.map(([, e]) => e) };
  }).filter((g) => g.hits.length).sort((a, b) => a.best - b.best);
}

function resultHtml(e) {
  const attrs = e.item ? `href="${esc(itemHash(e.item))}" data-item="${esc(e.item)}"` : `href="${esc(e.href)}"`;
  const sub = e.sub ? `<span class="lab">${esc(e.sub)}</span>` : '';
  return `<li role="presentation"><a class="res" role="option" aria-selected="false" ${attrs}><span class="t">${esc(e.title)}</span>${sub}</a></li>`;
}

/**
 * 给搜索框加一个清除按钮（全站搜索、菜谱页、星海特产搜索共用）。按钮放在输入框后面，框里有字时才显示（样式见 site.css）。
 * 点了清空、焦点回到输入框，再派发一次 input 事件，让各页照常按空输入过滤。
 */
export function clearable(input) {
  input.insertAdjacentHTML('afterend', `<button class="clear" type="button" aria-label="清空">${icon('x')}</button>`);
  input.nextElementSibling.addEventListener('click', () => {
    input.value = '';
    input.focus();
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

let uid = 0;

/** 在 container 里放一个搜索框。导航栏用了一个；首页的大搜索框再调一次。返回搜索框里的 input。 */
export function createSearch(container, { placeholder = '菜名、食材、花色' } = {}) {
  const id = `sr${uid++}`;
  container.innerHTML = `<form class="search-box" role="search">
    <label class="search">${icon('search')}<input type="search" name="q" autocomplete="off" enterkeyhint="search"
      placeholder="${esc(placeholder)}" aria-label="全站搜索" role="combobox" aria-expanded="false" aria-controls="${id}" aria-autocomplete="list"></label>
    <div class="results" id="${id}" role="listbox" aria-label="搜索结果" hidden></div>
  </form>`;
  const form = container.querySelector('form');
  const input = form.querySelector('input');
  const box = form.querySelector('.results');
  clearable(input);
  let groups = [];
  let open = new Set(); // 展开了的组
  let active = -1; // 键盘选中的结果序号，-1 是没选

  // 上下键走的选项：结果和“还有 N 条”，按页面上的先后
  const links = () => [...box.querySelectorAll('.res, .more')];

  /** 结果框展开、收起；读屏软件从 aria-expanded 知道它开着没有。收起时不再指着选中的那条。 */
  function show(on) {
    box.hidden = !on;
    input.setAttribute('aria-expanded', String(on));
    if (!on) setActive(-1);
  }

  /** 选中第 i 个选项；-1 是不选。 */
  function setActive(i) {
    const all = links();
    active = i;
    all.forEach((a, n) => {
      a.classList.toggle('on', n === active);
      a.setAttribute('aria-selected', String(n === active));
    });
    const cur = all[active];
    if (cur) {
      input.setAttribute('aria-activedescendant', cur.id);
      cur.scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  function draw() {
    box.innerHTML = groups.length
      ? groups.map((g, i) => {
        const shown = open.has(g.group) ? g.hits : g.hits.slice(0, PER_GROUP);
        const more = g.hits.length - shown.length;
        return `<section role="group" aria-labelledby="${id}-g${i}"><h2 id="${id}-g${i}">${esc(g.group)}</h2><ul role="presentation">${shown.map(resultHtml).join('')}</ul>${
          more ? `<button class="more" type="button" role="option" aria-selected="false" data-group="${esc(g.group)}">还有 ${more} 条</button>` : ''}</section>`;
      }).join('')
      : '<p class="none" role="option" aria-disabled="true" aria-selected="false">没有找到</p>';
    links().forEach((a, n) => { a.id = `${id}-${n}`; });
    show(true);
    setActive(-1);
  }

  async function update() {
    const q = norm(input.value);
    if (!q) { show(false); return; }
    const got = await search(q);
    if (norm(input.value) !== q) return; // 等数据期间又输入了，以后一次为准
    // 等的时候焦点离开了搜索框（如小卡关掉时焦点回到这里、紧接着页面又把焦点移走）：结果框只在 focusout 时收起，
    // 这时再展开就收不起来了，所以不画
    if (!form.contains(document.activeElement)) return;
    groups = got;
    open = new Set();
    draw();
  }

  onInput(input, update);
  input.addEventListener('focus', () => {
    warm();
    update();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      show(false);
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !box.hidden) {
      e.preventDefault();
      const n = links().length;
      if (n) setActive((active + (e.key === 'ArrowDown' ? 1 : active < 0 ? 0 : -1) + n) % n); // 首尾相接
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    (links()[active] ?? box.querySelector('.res'))?.click(); // 选中“还有 N 条”时回车就是展开
  });
  form.addEventListener('focusout', (e) => {
    if (!form.contains(e.relatedTarget)) show(false);
  });
  // 点结果框里的东西时焦点留在搜索框，结果框不收起
  box.addEventListener('mousedown', (e) => e.preventDefault());
  box.addEventListener('click', (e) => {
    const more = e.target.closest('.more');
    if (more) {
      const g = more.dataset.group;
      const first = more.parentElement.querySelectorAll('.res').length; // 这一组新露出来的第一条
      const before = links().indexOf(more.parentElement.querySelector('.res'));
      open.add(g);
      draw();
      input.focus();
      setActive(before + first);
      return;
    }
    if (e.target.closest('.res')) show(false);
  });
  return input;
}
