// 育种路线推导：从普通花色一步步配到目标花色。纯函数，不碰页面，测试直接 import。
//
// 输入是 flowers.json 里的一个品种（{ colors, recipes }），配方只在同一品种内配对。
// 规则：
// - 普通品质的花色是起点（0 步），不用杂交。
// - 一个花色有多条配方时，先选路线里没有“待确认”配方的，再选“整条路线步数最少”的；都相同取数据里靠前的。其他配法用 routeFor 的 recipe 参数单独推。
// - 亲本是 null（待确认）的配方算一步“待确认”的步骤；只要还有亲本都已知的配法，就优先用已知的。
// - 重复的中间花色只配一次（一个花色在路线里只出现一步）。
// - 防环：推导某个花色时，它的祖先链上的花色不能再当它的亲本；只能靠环才配得出的花色算“推不出”。

const BASE = '普通';

/**
 * 推一条育种路线。
 * @param species flowers.json 的一个品种
 * @param colorId 目标花色 id（品种内的短名）
 * @param recipe  可选：目标花色指定用哪条配方（species.recipes 里的那个对象）。不给时自动选步数最少的
 * @returns {{
 *   status: 'base' | 'ok' | 'uncertain' | 'none',
 *   steps: { recipe: object, child: string, parents: (string|null)[], level: number }[],
 * }}
 *   - base：普通花色，0 步。
 *   - ok：每一步的亲本都已知。
 *   - uncertain：路线里有亲本待确认的步骤（parents 里是 null）。
 *   - none：没有配方，或者只有靠环才配得出。steps 为空。
 *   steps 按先后排：level 是这一步离起点隔了几代（亲本都是普通花色的为 1），同一代按推导顺序。
 */
export function routeFor(species, colorId, recipe = null) {
  const color = species.colors.find((c) => c.id === colorId);
  if (!color) throw new Error(`${species.id} 没有花色 ${colorId}`);
  if (color.quality === BASE && !recipe) return { status: 'base', steps: [] };

  const plan = recipe ? withRecipe(species, recipe, new Set([colorId])) : best(species, colorId, new Set());
  if (!plan) return { status: 'none', steps: [] };
  return { status: plan.unknown ? 'uncertain' : 'ok', steps: order(species, colorId, plan.pick) };
}

/** 一个花色的全部配方（数据顺序）。 */
export function recipesOf(species, colorId) {
  return species.recipes.filter((r) => r.child === colorId);
}

/**
 * 目标花色的每条配方各推一条路线，按选用顺序排：第一条就是 routeFor 默认选的那条。
 * 返回 [{ recipe, route }]。普通花色、没有配方的返回 []。
 */
export function alternatives(species, colorId) {
  const list = recipesOf(species, colorId).map((recipe) => ({ recipe, route: routeFor(species, colorId, recipe) }));
  return list
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => rank(a.route) - rank(b.route) || a.i - b.i)
    .map(({ recipe, route }) => ({ recipe, route }));
}

/**
 * 系谱树：把 routeFor 选好的配方排成一棵树，产出是父节点，两个亲本是子节点。
 * 节点 { id, recipe?, kids?, ref? }：
 *   - 普通花色、没有配方的花色是叶子（只有 id）。
 *   - 展开过的花色记进 seen；再遇到时只留一个节点（ref: true），不重复展开。
 *     一个品种画几棵树时共用一个 seen，同一个花色只展开一次。树根总是展开。
 *   - kids 和配方的 parents 一一对应；亲本待确认时是 null。
 * @param recipe 可选：树根指定用哪条配方（同 routeFor）
 */
export function pedigree(species, colorId, { recipe = null, seen = new Set() } = {}) {
  const pick = new Map(routeFor(species, colorId, recipe).steps.map((s) => [s.child, s.recipe]));
  const node = (id, top) => {
    const r = pick.get(id);
    if (!r) return { id };
    if (!top && seen.has(id)) return { id, ref: true };
    seen.add(id);
    return { id, recipe: r, kids: r.parents.map((p) => (p == null ? null : node(p, false))) };
  };
  return node(colorId, true);
}

// 排序用：推不出的排最后，亲本待确认的排在已知的后面，用了待确认配方的排在没用的后面，同类按步数。
function rank(route) {
  if (route.status === 'none') return 1e6;
  return (route.status === 'uncertain' ? 1e3 : 0) + (route.steps.some((s) => s.recipe.uncertain) ? 500 : 0) + route.steps.length;
}

// 推 colorId 的最优方案。path 是祖先链（防环）。返回 { pick: Map<花色, 配方>, unknown, doubt } 或 null（推不出）。
// unknown：有亲本待确认的步骤；doubt：用了标着待确认的配方。
function best(species, colorId, path) {
  const color = species.colors.find((c) => c.id === colorId);
  if (color.quality === BASE) return { pick: new Map(), unknown: false, doubt: false };
  if (path.has(colorId)) return null;
  const inner = new Set(path).add(colorId);
  let top = null;
  for (const r of recipesOf(species, colorId)) {
    const plan = withRecipe(species, r, inner);
    if (plan && (!top || cost(plan) < cost(top))) top = plan;
  }
  return top;
}

// 用指定配方 r 配出它的产出：亲本各自取最优方案，合并去重。
function withRecipe(species, r, path) {
  const pick = new Map([[r.child, r]]);
  let unknown = false;
  let doubt = !!r.uncertain;
  for (const p of r.parents) {
    if (p == null) { unknown = true; continue; }
    const sub = best(species, p, path);
    if (!sub) return null;
    unknown ||= sub.unknown;
    doubt ||= sub.doubt;
    for (const [k, v] of sub.pick) if (!pick.has(k)) pick.set(k, v);
  }
  return { pick, unknown, doubt };
}

const cost = (plan) => (plan.unknown ? 1e3 : 0) + (plan.doubt ? 500 : 0) + plan.pick.size;

// 把选好的配方排成步骤：先亲本后产出，再按代数稳定排序。
function order(species, target, pick) {
  const steps = [];
  const level = new Map();
  const visit = (id) => {
    if (level.has(id)) return level.get(id);
    const r = pick.get(id);
    if (!r) { level.set(id, 0); return 0; } // 普通花色
    level.set(id, 0); // 占位，pick 由 best 保证无环
    const lv = 1 + Math.max(0, ...r.parents.filter((p) => p != null).map(visit));
    level.set(id, lv);
    steps.push({ recipe: r, child: id, parents: r.parents, level: lv });
    return lv;
  };
  visit(target);
  return steps.map((s, i) => ({ s, i })).sort((a, b) => a.s.level - b.s.level || a.i - b.i).map(({ s }) => s);
}
