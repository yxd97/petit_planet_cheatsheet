// 菜谱页的筛选：条件的读写（网址参数）和“哪些菜命中”。纯函数，不碰页面；页面代码（js/recipes.js）只管控件和显示。
// 测试直接引入本模块（tools/tests/recipe-filter.spec.mjs），所以这里不从 site.js 取接口（site.js 一引入就改页面）。
//
// 条件：素材（选一个）、稀有度（可不选，和素材一起用）、口径（可放 / 必需）、难度、厨具、分类（后三项多选）。
// 同一项里多选是“或”，不同项之间是“且”。
//
// 两种口径（以“海鱼 + 紫”为例）：
// - 可放：手上有紫色海鱼，能放进哪些菜。素材的“候选”是素材自己加上它的成员（groups 里列了它的物品），
//   取品质正好是所选稀有度的那些；有任何一个能放进这道菜的任一槽位（fitsSlot：options 点名、或 group 对上且品质够），就算命中。
//   没选稀有度时候选不筛品质（素材自己也在内：大类对上自己的槽位时不看品质，等于“用到这一类的菜”）。
// - 必需：哪些菜点名要它。这道菜有一个槽位的 group 就是这个素材，且槽位的品质要求就是所选稀有度；没选稀有度时不看品质。
//
// 资料缺口：口径是“可放”、选了稀有度，而候选里没有一个是这个品质（成员都没有品质资料，或资料里没有这一档）时，
// 结果不是“0 道菜”，而是 gap: true，页面写“暂无资料”。“必需”看的是菜谱槽位的要求，不受物品品质资料影响。

import { fitsSlot, QUALITIES } from './itemcard.js';

export { QUALITIES };
export const MODES = ['可放', '必需'];

/** 网址参数名。和菜名搜索的 q 共存。 */
export const PARAMS = { mat: 'mat', qual: 'qual', mode: 'mode', diff: 'diff', ware: 'ware', cat: 'cat' };
/** 多选的值在网址里用这个隔开，如 diff=简单,招牌。 */
const SEP = ',';

const DIFFICULTY_ORDER = ['简单', '招牌', '宴客'];
const WARE_ORDER = ['烤箱', '煮锅', '榨汁机', '通用'];

/** 菜的难度。没有难度的按菜谱类型（如“隐藏/秘制”）；都没有返回 null。和菜谱页分节的规则一致。 */
export const difficultyOf = (r) => r.difficulty ?? (r.recipe_type && r.recipe_type !== '常规' ? r.recipe_type : null);

/** 按 order 排；order 里没有的排在后面，保持出现的先后。 */
function ordered(values, order = []) {
  const seen = [...new Set(values.filter((v) => v != null))];
  return [...order.filter((v) => seen.includes(v)), ...seen.filter((v) => !order.includes(v))];
}

/**
 * 从数据算出面板的选项和素材的候选。
 * - materials：[{ id, name, kind }]。全部大类在前，再是被槽位的 group 点名的具体物品（如番茄、奶）；各按 items.json 的顺序。
 * - pools：素材 id → 候选物品数组（素材自己 + 成员）。
 * - difficulties、wares、cats：数据里出现过的难度、厨具、分类。
 */
export function filterIndex(items, recipes) {
  const groupIds = new Set(recipes.flatMap((r) => r.slots.map((s) => s.group)).filter(Boolean));
  const materials = [
    ...items.filter((it) => it.kind === '大类'),
    ...items.filter((it) => it.kind !== '大类' && groupIds.has(it.id)),
  ].map(({ id, name, kind }) => ({ id, name, kind }));
  const pools = new Map(materials.map((m) => [m.id, items.filter((it) => it.id === m.id || it.groups.includes(m.id))]));
  return {
    materials,
    pools,
    difficulties: ordered(recipes.map(difficultyOf), DIFFICULTY_ORDER),
    wares: ordered(recipes.map((r) => r.cookware), WARE_ORDER),
    cats: ordered(recipes.map((r) => r.dish_category)),
  };
}

/** 什么都没选的条件。 */
export const emptyFilter = () => ({ mat: null, qual: null, mode: MODES[0], diff: [], ware: [], cat: [] });

/**
 * 按选项把条件理干净：不认识的值去掉，多选去重并按选项的顺序排；没选素材时稀有度、口径不起作用，回到默认。
 * 网址读进来的、页面控件改出来的条件都过一遍，所以同样的条件总是写成同样的网址。
 */
export function normalizeFilter(f, idx) {
  const pick = (vals, opts) => opts.filter((o) => (vals ?? []).includes(o));
  const mat = idx.pools.has(f.mat) ? f.mat : null;
  return {
    mat,
    qual: mat && QUALITIES.includes(f.qual) ? f.qual : null,
    mode: mat && MODES.includes(f.mode) ? f.mode : MODES[0],
    diff: pick(f.diff, idx.difficulties),
    ware: pick(f.ware, idx.wares),
    cat: pick(f.cat, idx.cats),
  };
}

/** 从网址参数读条件。get(名字) 返回参数值或 null（页面里传 getParam）。不合法的值一律当作没有。 */
export function readFilter(get, idx) {
  const list = (name) => (get(name) ?? '').split(SEP).map((s) => s.trim()).filter(Boolean);
  return normalizeFilter({
    mat: get(PARAMS.mat), qual: get(PARAMS.qual), mode: get(PARAMS.mode),
    diff: list(PARAMS.diff), ware: list(PARAMS.ware), cat: list(PARAMS.cat),
  }, idx);
}

/** 条件写成网址参数：{ 参数名: 值或 null }，null 表示不写（默认值、没选）。交给 pageHref 拼网址。 */
export function filterParams(f) {
  const list = (v) => (v.length ? v.join(SEP) : null);
  return {
    [PARAMS.mat]: f.mat,
    [PARAMS.qual]: f.mat ? f.qual : null,
    [PARAMS.mode]: f.mat && f.mode !== MODES[0] ? f.mode : null,
    [PARAMS.diff]: list(f.diff),
    [PARAMS.ware]: list(f.ware),
    [PARAMS.cat]: list(f.cat),
  };
}

/** 生效的条件有几个：素材、稀有度、“必需”口径各算 1 个，多选项每选一个算 1 个。 */
export function activeCount(f) {
  return (f.mat ? 1 : 0) + (f.mat && f.qual ? 1 : 0) + (f.mat && f.mode === '必需' ? 1 : 0)
    + f.diff.length + f.ware.length + f.cat.length;
}

/** “可放”口径下素材的候选：素材自己 + 成员；选了稀有度时只留品质正好是这一档的。 */
export function candidates(idx, mat, qual) {
  const pool = idx.pools.get(mat) ?? [];
  return qual ? pool.filter((it) => it.quality === qual) : pool;
}

/** 一道菜对素材条件是否命中（f.mat 不为空）。 */
export function materialHit(recipe, f, cands) {
  if (f.mode === '必需') return recipe.slots.some((s) => s.group === f.mat && (!f.qual || s.quality === f.qual));
  return recipe.slots.some((s) => cands.some((it) => fitsSlot(it, s)));
}

/**
 * 按条件筛菜。返回 { ids, gap }：
 * - ids：命中的菜谱 id 集合；一个条件都没有时是 null（全部显示）。
 * - gap：true 表示“可放 + 稀有度”下素材没有这一档品质的资料，ids 为空集合，页面写“暂无资料”而不是“0 道菜”。
 */
export function filterRecipes(recipes, idx, f) {
  if (!activeCount(f)) return { ids: null, gap: false };
  const cands = f.mat && f.mode === '可放' ? candidates(idx, f.mat, f.qual) : [];
  if (f.mat && f.mode === '可放' && f.qual && !cands.length) return { ids: new Set(), gap: true };
  const ids = new Set();
  for (const r of recipes) {
    if (f.diff.length && !f.diff.includes(difficultyOf(r))) continue;
    if (f.ware.length && !f.ware.includes(r.cookware)) continue;
    if (f.cat.length && !f.cat.includes(r.dish_category)) continue;
    if (f.mat && !materialHit(r, f, cands)) continue;
    ids.add(r.id);
  }
  return { ids, gap: false };
}
