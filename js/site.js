// 每个页面都引入的入口：注入图标符号表、顶栏（站名 + 导航 + 全站搜索框）和物品小卡。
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

// 导航分三组：数据库页（列出游戏里有什么）、攻略页（讲一项通用机制）、关于。每组第一项前面多留一点空（'g'）
const NAV = [
  ['recipes.html', '菜谱', 'pot'],
  ['flowers.html', '花卉', 'flower'],
  ['starsea.html', '星海', 'map'],
  ['dye.html', '染发', 'palette'],
  ['breeding.html', '杂交', 'grid', 'g'],
  ['crops.html', '果王', 'sprout'],
  ['about.html', '关于', 'info', 'g'],
];

const here = location.pathname.split('/').pop() || 'index.html';

document.body.insertAdjacentHTML('afterbegin', `${SPRITE}
<header class="site-head">
  <div class="head-in">
    <a class="brand" href="index.html"${here === 'index.html' ? ' aria-current="page"' : ''}>星布谷地攻略</a>
    <nav class="site-nav" aria-label="主导航">${NAV.map(([href, text, ic, cls]) =>
      `<a href="${href}"${cls ? ` class="${cls}"` : ''}${href === here ? ' aria-current="page"' : ''}>${icon(ic)}<span>${text}</span></a>`).join('')}</nav>
    <div class="site-search"></div>
  </div>
</header>`);

createSearch(document.querySelector('.site-search'));
initItemCard();
