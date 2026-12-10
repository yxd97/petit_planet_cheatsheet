// 攻略页的统一模板：一篇攻略讲一项通用机制，左边是规则（打勾清单，一条一句），右边是几个推荐布局（图例只写一次）。
// 攻略不和具体条目挂钩：布局里只有代号，不画具体的花或作物，也不列物品。
// 花卉杂交（breeding.html）和果王（crops.html）共用；哪一篇由 <main data-guide="…"> 指定。内容在 data/guides.json。

import { loadData, icon, esc, pageHref } from './site.js';

const main = document.getElementById('main');
const guide = (await loadData('guides')).find((g) => g.id === main.dataset.guide);

const styleOf = new Map(guide.legend.map((e) => [e.key, e.style]));
const cell = (k) => (k == null ? '<span class="cell empty"></span>' : `<span class="cell s-${styleOf.get(k)}">${esc(k)}</span>`);

// 图例：说明相同的代号并成一条（如 B、C、D 都是“别的作物”）
function legendHtml() {
  const groups = [];
  for (const e of guide.legend) {
    const g = groups.find((x) => x.text === e.text && x.style === e.style);
    if (g) g.keys.push(e.key); else groups.push({ ...e, keys: [e.key] });
  }
  const rows = groups.map((g) => `<li>${g.keys.map(cell).join('')}<span>${esc(g.text)}</span></li>`);
  if (guide.empty) rows.push(`<li>${cell(null)}<span>${esc(guide.empty)}</span></li>`);
  return `<ul class="legend">${rows.join('')}</ul>`;
}

function layoutHtml(l) {
  const cols = l.cells[0].length;
  const name = [l.title, l.count].filter(Boolean).join(' ');
  // 给读屏软件念的：一行一行念格子里的代号
  const rows = l.cells.map((r, i) => `第 ${i + 1} 行 ${r.map((k) => k ?? '空').join('、')}`).join('；');
  return `<figure class="blk plot-fig">
    <figcaption><h3>${esc(l.title)}${l.count ? `<span class="lab">${esc(l.count)}</span>` : ''}</h3></figcaption>
    <div class="plot" style="--cols:${cols}" role="img" aria-label="${esc(`${name}：${l.cells.length} 行 ${cols} 列。${rows}`)}">${l.cells.flat().map(cell).join('')}</div>
    ${l.note ? `<p class="lab">${esc(l.note)}</p>` : ''}
  </figure>`;
}

main.innerHTML = `<h1><span class="hl">${esc(guide.title)}</span></h1>
<div class="cols guide">
  <section class="sec" id="rules" aria-labelledby="h-rules">
    <h2 id="h-rules"><span class="hl">规则</span></h2>
    <ul class="check">${guide.rules.map((r) => `<li>${icon('check')}<span><b class="hl">${esc(r.key)}</b>${esc(r.text)}</span></li>`).join('')}</ul>
  </section>
  <section class="sec" id="layouts" aria-labelledby="h-layouts">
    <h2 id="h-layouts"><span class="hl">布局</span></h2>
    ${legendHtml()}
    <div class="plots">${guide.layouts.map(layoutHtml).join('')}</div>
  </section>
</div>
${guide.links?.length ? `<nav class="rows wrap" aria-label="相关页面">${guide.links.map((l) =>
  `<a class="go" href="${esc(pageHref(l.page))}">${icon('arrow')}<span class="lnk">${esc(l.text)}</span></a>`).join('')}</nav>` : ''}`;
