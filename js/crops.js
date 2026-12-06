// 果王攻略页。数据：data/crops.json。显示规则见 crops-config.js。
import { loadData, itemLink, icon, esc, getParam } from './site.js';
import {
  FIGURES, ITEM_LIST, visibleSections, visibleParas, visibleTables, hasHeader,
  noteShown, cleanLegend, cellKind, legendKeys, sourceTags,
} from './crops-config.js';

function layoutHtml(l) {
  const cols = l.cells[0].length;
  const cells = l.cells.flat().map((c) => `<span class="c ${cellKind(c)}">${c === null ? '' : esc(c)}</span>`).join('');
  const legend = legendKeys(l).map((k) => {
    const d = l.legend?.[k];
    return `<li><span class="c mini ${cellKind(k)}">${esc(k)}</span>${d ? `<span>${esc(cleanLegend(d))}</span>` : ''}</li>`;
  }).join('');
  return `<figure class="lay">
    <figcaption><h3>${esc(l.title)}</h3></figcaption>
    <div class="lay-grid" style="--n:${cols}" role="img" aria-label="${esc(l.title)}，${l.cells.length} 行 ${cols} 列">${cells}</div>
    <ul class="lg">${legend}</ul>
    ${noteShown(l.note) ? `<p class="lab">${esc(l.note)}</p>` : ''}
  </figure>`;
}

function tableHtml(t, solo) {
  const head = hasHeader(t) ? `<thead><tr>${t.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>` : '';
  const body = t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
  return `<div class="blk">${solo ? '' : `<h3>${esc(t.title)}</h3>`}<div class="table-wrap"><table class="table${head ? '' : ' nohead'}">${head}<tbody>${body}</tbody></table></div></div>`;
}

function figureHtml(f) {
  return `<figure class="fig"><img src="${f.src}" width="${f.width}" height="${f.height}" alt="${esc(f.alt)}">
    <figcaption class="lab">${esc(f.alt)} · 截自玩家攻略图（星布谷地攻略组）</figcaption></figure>`;
}

function sectionHtml(sec) {
  const layouts = sec.layouts ?? [];
  const fig = FIGURES[sec.id];
  const tables = visibleTables(sec);
  const paras = visibleParas(sec);
  const tags = sourceTags(sec).map((t) => (t.href
    ? `<a class="tag" href="${esc(t.href)}" target="_blank" rel="noopener">${esc(t.text)}</a>`
    : `<span class="tag">${esc(t.text)}</span>`)).join('');
  const vis = [
    layouts.length ? `<div class="lays">${layouts.map(layoutHtml).join('')}</div>` : '',
    fig ? figureHtml(fig) : '',
    ...tables.map((t) => tableHtml(t, tables.length === 1)),
  ].join('');
  const items = ITEM_LIST.includes(sec.id)
    ? `<ul class="items">${sec.related_items.map((id) => `<li>${itemLink(id, id)}</li>`).join('')}</ul>` : '';
  const txt = paras.map((p) => `<p>${esc(p)}</p>`).join('') + items;
  return `<section class="cs${layouts.length || fig ? ' side' : ''}" id="${esc(sec.id)}" aria-labelledby="h-${esc(sec.id)}">
    <div class="cs-head"><h2 id="h-${esc(sec.id)}">${esc(sec.title)}</h2>${tags}${sec.uncertain ? '<span class="tag warn">待确认</span>' : ''}</div>
    ${sec.summary ? `<p class="sum">${esc(sec.summary)}</p>` : ''}
    ${vis ? `<div class="vis">${vis}</div>` : ''}
    ${txt ? `<div class="txt">${txt}</div>` : ''}
  </section>`;
}

const secs = visibleSections(await loadData('crops'));
// 目录里标题重名的节（wiki 和玩家攻略各一节），在后面标出出处
const dup = (s) => secs.filter((x) => x.title === s.title).length > 1;
const tocName = (s) => `${esc(s.title)}${dup(s) ? `<span class="lab">${s.source.wiki ? 'wiki' : '玩家攻略'}</span>` : ''}`;
const main = document.getElementById('main');
main.innerHTML = `<h1><span class="hl">果王攻略</span></h1>
  <div class="cw">
    <nav class="toc" aria-label="本页目录"><details><summary>${icon('sprout')}目录</summary>
      <ol>${secs.map((s) => `<li><a href="?section=${encodeURIComponent(s.id)}" data-to="${esc(s.id)}">${tocName(s)}</a></li>`).join('')}</ol>
    </details></nav>
    <div class="cs-list">${secs.map(sectionHtml).join('')}</div>
  </div>`;

if (matchMedia('(min-width:1100px)').matches) main.querySelector('.toc details').open = true;

// 目录：页内滚动，网址同步成 ?section=
main.querySelector('.toc').addEventListener('click', (e) => {
  const a = e.target.closest('a[data-to]');
  if (!a) return;
  e.preventDefault();
  history.replaceState(null, '', a.getAttribute('href'));
  document.getElementById(a.dataset.to).scrollIntoView();
});

const want = getParam('section');
if (want) document.getElementById(want)?.scrollIntoView();
