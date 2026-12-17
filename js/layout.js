// 奇异作物布局器：点作物图片选种类、填地的长宽，选够 4 种就出图（没有“生成”按钮，改了马上重画）。
// 算法在 js/crop-layout.js（纯函数），画格子在 js/crop-plot.js。
// 作物名单取 data/crops.json “作物图鉴”一节的 related_items。选择和长宽写进网址参数（?crops=番茄,玉米&length=10&width=6）。
// 读屏：图本身对读屏软件隐藏，旁边另写一行一句的文字；提示和出图结果写进一个只给读屏软件的 role="status"，不重念整块地。

import { loadData, esc, getParam, pageHref } from './site.js';
import { plotHtml, cropImg, rowLines } from './crop-plot.js';
import { plantLayout, readSide, readQuery, queryParams, MIN_KINDS, MAX_SIDE } from './crop-layout.js';

const main = document.getElementById('main');
const all = (await loadData('crops')).find((s) => s.id === '作物图鉴').related_items;
const state = readQuery(getParam, all); // length、width 为 null 表示输入框里填的不合法

const sideHtml = (key, text) => `<div class="ly-side">
  <label class="lab" for="ly-${key}">${text}</label>
  <span class="search ly-num"><input id="ly-${key}" type="number" inputmode="numeric" min="1" max="${MAX_SIDE}" step="1" value="${state[key]}" aria-describedby="ly-${key}-err"></span>
  <span class="lab ly-err" id="ly-${key}-err"></span>
</div>`;

main.innerHTML = `<h1><span class="hl">奇异作物布局器</span></h1>
<section class="sec" aria-labelledby="ly-h-pick">
  <h2 id="ly-h-pick">作物<span class="lab" id="ly-n"></span></h2>
  <ul class="chips ly-pick">${all.map((k) =>
    `<li><button class="chip" type="button" data-crop="${esc(k)}">${cropImg(k)}<span class="t">${esc(k)}</span></button></li>`).join('')}</ul>
</section>
<section class="sec" aria-labelledby="ly-h-size">
  <h2 id="ly-h-size">地</h2>
  <div class="ly-size">${sideHtml('length', '长')}${sideHtml('width', '宽')}</div>
</section>
<section class="sec" aria-labelledby="ly-h-out">
  <h2 id="ly-h-out">布局</h2>
  <p class="vh" id="ly-say" role="status"></p>
  <p id="ly-msg" aria-hidden="true"></p>
  <div class="ly-wrap" id="ly-plot" role="group"></div>
  <ul class="ly-counts" id="ly-counts"></ul>
</section>`;

const $ = (sel) => main.querySelector(sel);
const chips = [...main.querySelectorAll('[data-crop]')];

function render() {
  for (const b of chips) b.setAttribute('aria-pressed', String(state.kinds.includes(b.dataset.crop)));
  $('#ly-n').textContent = `已选 ${state.kinds.length} 种`;
  const bad = [];
  for (const [key, name] of [['length', '长'], ['width', '宽']]) {
    const err = state[key] == null ? `填 1 到 ${MAX_SIDE} 的整数` : '';
    if (err) $(`#ly-${key}`).setAttribute('aria-invalid', 'true'); else $(`#ly-${key}`).removeAttribute('aria-invalid');
    $(`#ly-${key}-err`).textContent = err;
    if (err) bad.push(`${name}：${err}`);
  }
  history.replaceState(history.state, '', pageHref('layout', queryParams(state)) + location.hash);

  const res = state.length && state.width ? plantLayout(state.kinds, state.length, state.width) : null;
  const msg = state.kinds.length < MIN_KINDS
    ? `至少选 ${MIN_KINDS} 种：任意 2×2 的四格都互相挨着。`
    : res?.missing.length ? `没种进去：${res.missing.join('、')}。把地加大，或少选几种。` : '';
  $('#ly-msg').textContent = msg;
  const size = res ? `布局图 ${state.width} 行 ${state.length} 列` : '';
  $('#ly-say').textContent = [...bad, msg, res ? `${size}，${state.kinds.length} 种作物。` : ''].filter(Boolean).join(' ');
  const plot = $('#ly-plot');
  plot.innerHTML = res ? `${plotHtml(res.cells, { cls: 'fluid' })}<ol class="vh">${rowLines(res.cells).map((t) => `<li>${esc(t)}</li>`).join('')}</ol>` : '';
  plot.tabIndex = res ? 0 : -1; // 地很宽时要在图里左右滑动，键盘也要能滚
  if (res) plot.setAttribute('aria-label', size); else plot.removeAttribute('aria-label');
  edges();
  $('#ly-counts').innerHTML = res ? res.counts.map((c) =>
    `<li><span class="ly-ic">${cropImg(c.kind)}</span><span>${esc(c.kind)}</span><span class="lab">${c.n} 株</span></li>`).join('') : '';
}

// 图的左边、右边还有没看到的格子时，那一边画虚线
function edges() {
  const w = $('#ly-plot');
  w.classList.toggle('more-l', w.scrollLeft > 1);
  w.classList.toggle('more-r', w.scrollLeft + w.clientWidth < w.scrollWidth - 1);
}
$('#ly-plot').addEventListener('scroll', edges, { passive: true });
new ResizeObserver(edges).observe($('#ly-plot'));

$('.ly-pick').addEventListener('click', (e) => {
  const k = e.target.closest('[data-crop]')?.dataset.crop;
  if (!k) return;
  state.kinds = state.kinds.includes(k) ? state.kinds.filter((x) => x !== k) : [...state.kinds, k];
  render();
});
for (const key of ['length', 'width']) {
  $(`#ly-${key}`).addEventListener('input', (e) => { state[key] = readSide(e.target.value); render(); });
}
render();
