// 奇异作物布局器：点作物图片选种类、填地的长宽，选够 4 种就出图（没有“生成”按钮，改了马上重画）。
// 算法在 js/crop-layout.js（纯函数），画格子在 js/crop-plot.js。
// 作物名单取 data/crops.json “作物图鉴”一节的 related_items。选择和长宽写进网址参数（?crops=番茄,玉米&length=10&width=6）。

import { loadData, esc, getParam, pageHref } from './site.js';
import { plotHtml, cropImg } from './crop-plot.js';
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
  <p id="ly-msg" role="status"></p>
  <div class="ly-wrap" id="ly-plot"></div>
  <ul class="ly-counts" id="ly-counts"></ul>
</section>`;

const $ = (sel) => main.querySelector(sel);
const chips = [...main.querySelectorAll('[data-crop]')];

function render() {
  for (const b of chips) b.setAttribute('aria-pressed', String(state.kinds.includes(b.dataset.crop)));
  $('#ly-n').textContent = `已选 ${state.kinds.length} 种`;
  for (const key of ['length', 'width']) {
    const bad = state[key] == null;
    $(`#ly-${key}`).toggleAttribute('aria-invalid', bad);
    $(`#ly-${key}-err`).textContent = bad ? `填 1 到 ${MAX_SIDE} 的整数` : '';
  }
  history.replaceState(history.state, '', pageHref('layout', queryParams(state)) + location.hash);

  const res = state.length && state.width ? plantLayout(state.kinds, state.length, state.width) : null;
  const msg = state.kinds.length < MIN_KINDS
    ? `至少选 ${MIN_KINDS} 种：任意 2×2 的四格都互相挨着。`
    : res?.missing.length ? `没种进去：${res.missing.join('、')}。把地加大，或少选几种。` : '';
  $('#ly-msg').textContent = msg;
  $('#ly-plot').innerHTML = res ? plotHtml(res.cells, { label: '布局', cls: 'fluid' }) : '';
  $('#ly-plot').tabIndex = res ? 0 : -1; // 地很宽时要在图里左右滑动，键盘也要能滚
  $('#ly-counts').innerHTML = res ? res.counts.map((c) =>
    `<li><span class="ly-ic">${cropImg(c.kind)}</span><span>${esc(c.kind)}</span><span class="lab">${c.n} 株</span></li>`).join('') : '';
}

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
