// 数据加载：按名字读 data/<名字>.json，同一个文件只请求一次。
// 名字就是文件名去掉 .json：recipes、items、flowers、flower-guides、crops、guides、starsea、dye、names、sources（sources 现在没有页面加载，留给维护的人看）。
// 读失败（断网、HTTP 出错）时在页面主体最上面写一句提示，各页不用自己处理；Promise 仍然失败，页面脚本就此停下。
// 可有可无的数据（如物品小卡里“染发”一栏要的 dye）用 loadData(名字, { quiet: true })：读失败时不写提示，由调用的地方自己处理。

const cache = new Map();
const FAIL_TEXT = '数据没有加载出来，请刷新重试';

function showFailure() {
  const main = document.querySelector('main');
  if (!main || main.querySelector('.load-fail')) return;
  main.insertAdjacentHTML('afterbegin', `<p class="none load-fail" role="alert">${FAIL_TEXT}</p>`);
}

export function loadData(name, { quiet = false } = {}) {
  if (!cache.has(name)) {
    cache.set(name, fetch(`data/${name}.json`).then((res) => {
      if (!res.ok) throw new Error(`读取 data/${name}.json 失败：HTTP ${res.status}`);
      return res.json();
    }));
  }
  const p = cache.get(name);
  return quiet ? p : p.catch((e) => {
    showFailure();
    throw e;
  });
}
