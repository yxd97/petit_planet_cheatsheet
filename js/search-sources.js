// 全站搜索的内容：菜谱、花卉、物品、星海、攻略五组。有完全相同的结果的组排前面，同档按这个顺序。
// 花卉排在物品前面：搜花色名时，先看到去育种路线的那条，再看到花色物品的小卡。由 site.js 引入，每个页面都能搜。
// 这里只登记；数据在搜索框第一次获得焦点或开始输入时才加载（见 js/search.js）。
// 每条结果的次要文字（sub）说明它是什么，同名的东西靠它分清（如花色“紫罗兰”和花卉品种“紫罗兰”）。

import { loadData } from './data.js';
import { pageHref } from './util.js';
import { registerSearchSource } from './search.js';

/** names.json 里某几类的别名：正名 → [别名…]。 */
async function aliasesOf(...types) {
  const map = new Map();
  for (const n of await loadData('names')) {
    if (types.includes(n.type)) map.set(n.name, [...(map.get(n.name) ?? []), ...n.aliases]);
  }
  return map;
}

const uniq = (list) => [...new Set(list.filter(Boolean))];

registerSearchSource({
  group: '菜谱',
  load: async () => {
    const [recipes, extra] = await Promise.all([loadData('recipes'), aliasesOf('菜谱')]);
    return recipes.map((r) => ({
      title: r.name,
      keys: uniq([...(r.aliases ?? []), ...(extra.get(r.name) ?? [])]),
      sub: uniq([r.cookware, r.dish_category, r.difficulty]).join(' · '),
      href: pageHref('recipes', { q: r.name }),
    }));
  },
});

registerSearchSource({
  group: '花卉',
  load: async () => {
    const [flowers, extra] = await Promise.all([loadData('flowers'), aliasesOf('花卉', '花色')]);
    return flowers.flatMap((sp) => [
      {
        title: sp.name,
        keys: uniq([...(sp.aliases ?? []), ...(extra.get(sp.name) ?? [])]),
        sub: `花卉品种 · ${sp.colors.length} 个花色`,
        href: pageHref('flowers', { species: sp.id }),
      },
      ...sp.colors.map((c) => ({
        title: c.name,
        // 品种别名 + 花色名也算（如“马齿苋”的花色）
        keys: uniq([...(extra.get(c.name) ?? []), ...[...(sp.aliases ?? []), ...(extra.get(sp.name) ?? [])].map((a) => c.id + a)]),
        sub: `花色 · ${sp.name} · ${c.quality}`,
        href: pageHref('flowers', { species: sp.id, color: c.id }),
      })),
    ]);
  },
});

// 物品的类别名：花 → 花色；大类 → 食材大类
const itemKind = (it) => (it.kind === '大类' ? '食材大类' : it.category === '花' ? '花色' : it.category ?? '物品');

registerSearchSource({
  group: '物品',
  load: async () => {
    const [items, extra] = await Promise.all([loadData('items'), aliasesOf('物品', '花卉', '花色')]);
    return items.map((it) => ({
      title: it.name,
      keys: uniq([it.id, ...(it.aliases ?? []), ...(extra.get(it.id) ?? []), ...(extra.get(it.name) ?? [])]),
      sub: uniq([itemKind(it), it.quality]).join(' · '),
      item: it.id,
    }));
  },
});

registerSearchSource({
  group: '星海',
  load: async () => {
    const [regions, extra] = await Promise.all([loadData('starsea'), aliasesOf('星屿', '星海区')]);
    return regions.flatMap((r) => [
      {
        title: r.name,
        keys: uniq([...(r.aliases ?? []), ...(extra.get(r.name) ?? [])]),
        sub: '星海区',
        href: pageHref('starsea', { region: r.id }),
      },
      ...r.islands.map((is) => ({
        title: is.name,
        keys: uniq([...(is.aliases ?? []), ...(extra.get(is.name) ?? [])]),
        sub: `星屿 · ${r.name}`,
        href: pageHref('starsea', { region: r.id, island: is.no }),
      })),
    ]);
  },
});

registerSearchSource({
  group: '攻略',
  load: async () => {
    const [guides, crops, { visibleSections }] = await Promise.all([loadData('flower-guides'), loadData('crops'), import('./crops-config.js')]);
    // 只收果王页显示的节；标题重名的（wiki 和玩家攻略各一节）在次要文字里标出处，和果王页目录一样
    const shown = visibleSections(crops);
    const dup = (s) => shown.filter((x) => x.title === s.title).length > 1;
    return [
      ...guides.map((g) => ({ title: g.title, sub: '花卉攻略', href: pageHref('flowers', { section: g.id }) })),
      ...shown.map((s) => ({
        title: s.title,
        sub: `果王攻略${dup(s) ? ` · ${s.source.wiki ? 'wiki' : '玩家攻略'}` : ''}`,
        href: pageHref('crops', { section: s.id }),
      })),
    ];
  },
});
