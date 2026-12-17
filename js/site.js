// 每个页面都引入的入口：注入图标符号表、顶栏（站名 + 导航 + 全站搜索框）、页脚和物品小卡。
// 页面自己的脚本从这里取公共接口：import { loadData, itemLink, … } from './site.js';

import { SPRITE, icon } from './icons.js';
import { createSearch } from './search.js';
import { initItemCard } from './itemcard.js';
import './search-sources.js'; // 登记全站搜索的内容（数据要搜时才加载）

export { loadData } from './data.js';
export { icon } from './icons.js';
export { esc, pageHref, getParam, itemHash, norm, matchScore, aliasMap, shortNameKeys, onInput, uncertainText, headBottom, scrollToEl, reveal } from './util.js';
export { registerSearchSource, createSearch, clearable } from './search.js';
export { openItem, closeItem, itemLink, QUALITIES, qualityNeed } from './itemcard.js';

// 导航：数据库页（列出游戏里有什么）常驻；攻略页（讲一项通用机制、配套的工具）收进“攻略”菜单；“关于”在页脚
const NAV = [
  ['recipes.html', '菜谱', 'pot'],
  ['flowers.html', '花卉', 'flower'],
  ['starsea.html', '星海', 'map'],
  ['dye.html', '染发', 'palette'],
];
const GUIDES = [
  ['breeding.html', '花卉杂交', 'grid'],
  ['crops.html', '果王培育', 'sprout'],
  ['layout.html', '奇异作物布局器', 'layout'],
];

const here = location.pathname.split('/').pop() || 'index.html';
const cur = (href) => (href === here ? ' aria-current="page"' : '');
const inGuide = GUIDES.some(([href]) => href === here);

document.body.insertAdjacentHTML('afterbegin', `${SPRITE}
<header class="site-head">
  <div class="head-in">
    <a class="brand" href="index.html"${cur('index.html')}>星布谷地攻略</a>
    <nav class="site-nav" aria-label="主导航">${NAV.map(([href, text, ic]) =>
      `<a href="${href}"${cur(href)}>${icon(ic)}<span class="t">${text}</span></a>`).join('')}<div class="nav-g">
        <button class="nav-btn" type="button" aria-expanded="false" aria-controls="nav-menu"${inGuide ? ' aria-current="true"' : ''}>${icon('book')}<span class="t">攻略</span>${icon('down')}</button>
        <ul class="nav-menu" id="nav-menu" hidden>${GUIDES.map(([href, text, ic]) =>
          `<li><a href="${href}"${cur(href)}>${icon(ic)}<span class="t">${text}</span></a></li>`).join('')}</ul>
      </div></nav>
    <div class="site-search"></div>
  </div>
</header>`);
document.body.insertAdjacentHTML('beforeend', `<footer class="site-foot">
  <a class="go" href="about.html"${cur('about.html')}>${icon('info')}<span class="t">关于</span></a>
</footer>`);

/**
 * “攻略”菜单。点按钮开合（触屏、键盘的 Enter 和空格都走 click），Esc 收起（焦点原本在导航里，才送回按钮），点外面或焦点离开收起。
 * 鼠标悬停也能开合：停 OPEN_MS 才打开，离开 CLOSE_MS 才收起；离开按钮后朝菜单移动时（在“离开点 - 菜单靠近按钮那条边的两端”
 * 这个三角形里）不收起，免得斜着划过去时半路关掉。点过按钮的菜单不随鼠标离开收起，再点一次或点外面才收起。
 */
function initGuideMenu(box) {
  const OPEN_MS = 150;
  const CLOSE_MS = 300;
  const btn = box.querySelector('.nav-btn');
  const menu = box.querySelector('.nav-menu');
  const items = [...menu.querySelectorAll('a')];
  let timer = 0;
  let pinned = false; // 点开的（不是悬停打开的）
  let from = null; // 鼠标离开按钮时的位置，安全三角形的顶点

  const isOpen = () => !menu.hidden;
  function set(open) {
    clearTimeout(timer);
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (!open) { pinned = false; from = null; }
  }
  const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };

  btn.addEventListener('click', () => {
    if (isOpen() && pinned) set(false);
    else { set(true); pinned = true; } // 悬停打开的菜单，点一下改成点开的，不收起
  });
  btn.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown') return;
    e.preventDefault();
    set(true);
    pinned = true;
    items[0].focus();
  });
  menu.addEventListener('keydown', (e) => {
    const i = items.indexOf(document.activeElement);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
    if (i < 0 || to == null) return;
    e.preventDefault();
    items[(to + items.length) % items.length].focus();
  });
  // 挂在 document 上：悬停打开、焦点在别处时 Esc 也收起；焦点原本在导航里才送回按钮
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen()) return;
    const inside = box.contains(document.activeElement);
    set(false);
    if (inside) btn.focus();
  });
  box.addEventListener('focusout', (e) => {
    if (e.relatedTarget && !box.contains(e.relatedTarget)) set(false);
  });
  document.addEventListener('pointerdown', (e) => {
    if (isOpen() && !box.contains(e.target)) set(false);
  });

  // ---- 鼠标悬停 ----
  btn.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    from = null;
    if (!isOpen()) later(() => set(true), OPEN_MS);
    else clearTimeout(timer);
  });
  menu.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse') { from = null; clearTimeout(timer); }
  });
  btn.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (!isOpen()) { clearTimeout(timer); return; }
    if (pinned) return;
    from = [e.clientX, e.clientY];
    later(() => set(false), CLOSE_MS);
  });
  menu.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && !pinned && !box.matches(':hover')) later(() => set(false), CLOSE_MS);
  });
  // 离开按钮后：每动一下，还在三角形里就把收起往后推；出了三角形就不再推，到时收起
  document.addEventListener('pointermove', (e) => {
    if (!from || e.pointerType !== 'mouse' || pinned || !isOpen()) return;
    const m = menu.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    // 菜单靠近按钮的那条边：在按钮下面时是上边，在按钮上面（手机竖屏的底部导航）时是下边
    const y = m.top >= b.top ? m.top : m.bottom;
    if (inTriangle([e.clientX, e.clientY], from, [m.left, y], [m.right, y])) later(() => set(false), CLOSE_MS);
    else from = null;
  });
}

/** 点 p 在三角形 abc 里（含边上）。 */
function inTriangle(p, a, b, c) {
  const side = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
  const [d1, d2, d3] = [side(a, b, p), side(b, c, p), side(c, a, p)];
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

initGuideMenu(document.querySelector('.nav-g'));
createSearch(document.querySelector('.site-search'));
initItemCard();
