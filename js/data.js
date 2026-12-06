// 数据加载：按名字读 data/<名字>.json，同一个文件只请求一次。
// 名字就是文件名去掉 .json：recipes、items、flowers、flower-guides、crops、starsea、names、sources。

const cache = new Map();

export function loadData(name) {
  if (!cache.has(name)) {
    cache.set(name, fetch(`data/${name}.json`).then((res) => {
      if (!res.ok) throw new Error(`读取 data/${name}.json 失败：HTTP ${res.status}`);
      return res.json();
    }));
  }
  return cache.get(name);
}
