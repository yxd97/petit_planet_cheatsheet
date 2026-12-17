// 果王培育页：丰硕、奇异、果王三章，一次只显示一章（标签切换，网址参数 ?section=<章名>）。
// 每章左边是规则（打勾清单），右边是插图：“种下 → 可能长出”，格子里是真实作物图片（画法在 js/crop-plot.js）。
// 内容在 data/guides.json 的“果王”一篇。规则里用 **…** 标出压马克笔的关键词。

import { loadData, icon, esc, pageHref, getParam } from './site.js';
import { plotHtml, cellHtml } from './crop-plot.js';
import { plantLayout } from './crop-layout.js';

const main = document.getElementById('main');
const guide = (await loadData('guides')).find((g) => g.id === main.dataset.guide);
const ids = guide.sections.map((s) => s.id);

const marked = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b class="hl">$1</b>');
const linkHtml = (l) => `<a class="go" href="${esc(pageHref(l.page))}">${icon('arrow')}<span class="lnk">${esc(l.text)}</span></a>`;

/** 一条规则：一句话，可带一个链接、几条小项。 */
function ruleBody(r) {
  return `<span>${marked(r.text)}</span>${r.link ? linkHtml(r.link) : ''}${
    r.sub ? `<ul class="cg-sub">${r.sub.map((s) => `<li>${ruleBody(s)}</li>`).join('')}</ul>` : ''}`;
}

/**
 * 一张插图：左边种下，右边可能长出。
 * auto 是“同时培育多种”：种下的那块用布局器的算法铺，每一格都可能长出奇异。
 */
function figureHtml(f) {
  let { plant, grow } = f;
  if (f.auto) {
    plant = plantLayout(f.auto.crops, f.auto.length, f.auto.width).cells;
    grow = plant.map((row) => row.map((k) => `奇异${k}`));
  }
  return `<figure class="cg-fig">
    <figcaption><h3>${esc(f.title)}</h3></figcaption>
    <div class="cg-pair">
      <div class="cg-side"><span class="lab">种下</span>${plotHtml(plant, { label: `${f.title}，种下` })}</div>
      <div class="cg-side"><span class="lab cg-to">${icon('arrow')}可能长出</span>${plotHtml(grow, { label: `${f.title}，可能长出` })}</div>
    </div>
  </figure>`;
}

const panelHtml = (s) => `<section class="cols cg-ch" role="tabpanel" id="ch-${esc(s.id)}" aria-labelledby="tab-${esc(s.id)}" tabindex="0">
  <ul class="check">${s.rules.map((r) => `<li>${icon('check')}<div class="cg-rule">${ruleBody(r)}</div></li>`).join('')}</ul>
  <div class="cg-figs">${s.figures.map(figureHtml).join('')}</div>
</section>`;

main.innerHTML = `<div class="cg-top">
  <h1><span class="hl">${esc(guide.title)}</span></h1>
  <div class="chips" role="tablist" aria-label="章节">${ids.map((id) =>
    `<button class="chip" type="button" role="tab" id="tab-${esc(id)}" aria-controls="ch-${esc(id)}"><span class="t">${esc(id)}</span></button>`).join('')}</div>
</div>
<div class="cg-legend">
  <ul class="legend">${guide.legend.map((e) => `<li>${cellHtml(e.cell)}<span>${esc(e.text)}</span></li>`).join('')}</ul>
  <p class="lab">${esc(guide.legend_note)}</p>
</div>
${guide.sections.map(panelHtml).join('')}`;

const tabs = [...main.querySelectorAll('[role="tab"]')];
const panels = [...main.querySelectorAll('[role="tabpanel"]')];

function show(i, { share = false, focus = false } = {}) {
  tabs.forEach((t, j) => {
    t.setAttribute('aria-selected', String(i === j));
    t.tabIndex = i === j ? 0 : -1;
  });
  panels.forEach((p, j) => { p.hidden = i !== j; });
  if (focus) tabs[i].focus();
  if (share) history.replaceState(history.state, '', pageHref('crops', { section: ids[i] }) + location.hash);
}

// 认不出的章名（含旧链接的值）照常打开，显示第一章
show(Math.max(0, ids.indexOf(getParam('section'))));

main.querySelector('[role="tablist"]').addEventListener('click', (e) => {
  const i = tabs.indexOf(e.target.closest('[role="tab"]'));
  if (i >= 0) show(i, { share: true });
});
// 键盘：左右键在标签间移动并切换，Home、End 到头尾
main.querySelector('[role="tablist"]').addEventListener('keydown', (e) => {
  const cur = tabs.indexOf(document.activeElement);
  const n = tabs.length;
  const to = { ArrowRight: cur + 1, ArrowLeft: cur - 1 + n, Home: 0, End: n - 1 }[e.key];
  if (cur < 0 || to == null) return;
  e.preventDefault();
  show(to % n, { share: true, focus: true });
});
