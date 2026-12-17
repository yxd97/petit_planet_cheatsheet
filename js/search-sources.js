// 全站搜索的内容：菜谱、花卉、物品、星海、染发、攻略六组。有完全相同的结果的组排前面，同档按这个顺序。
// 花卉排在物品前面：搜花色名时，先看到去育种路线的那条，再看到花色物品的小卡。由 site.js 引入，每个页面都能搜。
// 这里只登记；数据在搜索框第一次获得焦点或开始输入时才加载（见 js/search.js）。
// 每条结果的次要文字（sub）说明它是什么，同名的东西靠它分清（如花色“紫罗兰”和花卉品种“紫罗兰”）。

import { loadData } from './data.js';
import { pageHref, aliasMap, shortNameKeys } from './util.js';
import { registerSearchSource } from './search.js';

/** names.json 里某几类的别名：正名 → [别名…]。 */
const aliasesOf = async (...types) => aliasMap(await loadData('names'), ...types);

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
        // 花色短名 + 品种别名也算（如“白马齿苋”；改过名的花色，旧短名也算）
        keys: uniq([...(extra.get(c.name) ?? []), ...shortNameKeys(sp, c, [...(sp.aliases ?? []), ...(extra.get(sp.name) ?? [])])]),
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
  group: '染发',
  load: async () => {
    // 染发页一条，再加 10 种发色各一条（如搜“粉色”“染粉色”到 dye.html?hair=粉色）。花名不在这一组：搜花名看花卉组和物品组
    const dye = await loadData('dye');
    return [
      { title: '染发', keys: ['发色', '鲜花染发', '染色', '头发'], href: pageHref('dye') },
      ...dye.hair_colors.map((h) => ({ title: h, keys: [`染${h}`, `${h}头发`], sub: '发色', href: pageHref('dye', { hair: h }) })),
    ];
  },
});

registerSearchSource({
  group: '攻略',
  load: async () => {
    // 一篇攻略一条；keywords 里的词也搜得到（如“退化”）。
    // 分章的攻略每章再加一条，直接打开那一章（如搜“丰硕”到 crops.html?section=丰硕）；章名不再算整篇那条的关键词，免得两条都出
    const guides = await loadData('guides');
    return [
      ...guides.flatMap((g) => {
        const ids = (g.sections ?? []).map((s) => s.id);
        return [
          { title: g.title, keys: (g.keywords ?? []).filter((k) => !ids.includes(k)), href: pageHref(g.page) },
          ...ids.map((id) => ({ title: id, sub: g.title, href: pageHref(g.page, { section: id }) })),
        ];
      }),
      { title: '奇异作物布局器', keys: ['布局器', '奇异', '布局'], href: pageHref('layout') },
    ];
  },
});
