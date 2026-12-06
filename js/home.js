// 首页：大搜索框 + 示例问题。点示例问题，把它的关键词填进大搜索框并搜。

import { createSearch } from './site.js';

const input = createSearch(document.querySelector('.home-search'), { placeholder: '菜名、食材、花色、星屿' });

document.querySelector('.home-ask').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-q]');
  if (!btn) return;
  input.value = btn.dataset.q;
  input.focus();
  input.dispatchEvent(new Event('input'));
});
