// 果王页的显示规则：先后顺序、哪些内容不显示。纯数据和纯函数，页面脚本和测试共用。
// 数据文件 data/crops.json 本身不改；不该给玩家看的内容在这里列明，汇报里也逐条写了。

// 页面上各节的先后顺序（节 id）。不在这里的节不显示。
export const ORDER = [
  '果王', '攻略图-问田升至6级解锁果王', '攻略图-种植果王',
  '丰硕作物', '攻略图-丰硕作物', '奇异作物', '攻略图-奇异作物',
  '变异作物', '攻略图-作物品质分类',
  '攻略图-梦幻炫彩果王',
  '种植基础', '作物生长', '种植循环', '作物图鉴',
];

// 这些节用物品链接列出 related_items，不再画表格（表格和 related_items 是同一份名单）
export const ITEM_LIST = ['作物图鉴'];

// 配图：节 id → 图片
export const FIGURES = {
  果王: { src: 'assets/guides/果王长成.webp', width: 362, height: 428, alt: '果王长成后的样子' },
};

// 段落：写给数据维护者的话、描述截图版面的话、指向图的位置的话（“如上图”）不显示
const HIDDEN_PARAS = new Set([
  '例：下表中，设 A、B 代表不同类型作物。', // 图例已写明 A、B
  '最小农田培育出“梦幻果王”。', // 布局的标题
  '例：下表中，设 A 代表同类型作物。', // 图例已写明 A
  '种出的果王面积会占四格，基础种植方式如上图',
  '更高概率的果王种植方法，如下图',
]);
export const paraShown = (p) => !/^截图/.test(p) && !HIDDEN_PARAS.has(p);
// 段落里描述红圈、红线的括号不显示
export const cleanPara = (p) => p.replace(/（红[线圈][^）]*）/g, '');

// 布局的说明：描述红圈、箭头、左图的、标着“原话”的是给维护者的话，不显示
export const noteShown = (n) => !!n && !/红圈|箭头|左图|原话/.test(n);
// 图例：“图上这一格没有字……”是读图时的记录、“红圈圈出”是描述截图，都不显示
export const cleanLegend = (t) => t.replace(/；图上这一格没有字.*$/, '').replace(/[，；]红圈圈出/g, '');

// 节：封面那一节整节是封面描述，不显示。其余按 ORDER 排
export function visibleSections(all) {
  const byId = new Map(all.map((s) => [s.id, s]));
  return ORDER.map((id) => byId.get(id)).filter(Boolean);
}

/** 本节要显示的段落。 */
export const visibleParas = (sec) => (sec.paragraphs ?? []).filter(paraShown).map(cleanPara);

/** 本节要画的表格：用物品链接列名单的节不画。表头全空的表格不画表头。 */
export const visibleTables = (sec) => (ITEM_LIST.includes(sec.id) ? [] : sec.tables ?? []);
export const hasHeader = (t) => t.headers.some((h) => h !== '');

/** 格子的种类：决定样式。 */
export function cellKind(label) {
  if (label === null) return 'e';
  if (label.startsWith('丰硕')) return 'big';
  if (label.startsWith('奇异')) return 'odd';
  if (label.startsWith('幼苗')) return 'sp';
  return 'p';
}

/** 图例条目：先按格子里出现的顺序，再补上图例里有、格子里没有的。 */
export function legendKeys(layout) {
  const seen = [];
  for (const row of layout.cells) for (const c of row) if (c !== null && !seen.includes(c)) seen.push(c);
  for (const k of Object.keys(layout.legend ?? {})) if (!seen.includes(k)) seen.push(k);
  return seen;
}

/** 出处标签：wiki 链接、玩家攻略。refs 在这个文件里全是 plants/ 下的图，作者是星布谷地攻略组。 */
export function sourceTags(sec) {
  const tags = [];
  const w = sec.source.wiki;
  if (w) tags.push({ text: 'wiki', href: Array.isArray(w) ? w[0] : w });
  if (sec.source.refs) tags.push({ text: '玩家攻略 · 星布谷地攻略组' });
  return tags;
}
