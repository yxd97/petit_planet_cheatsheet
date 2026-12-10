// 单测：育种路线推导（js/breeding.js），对着正式数据 data/flowers.json。
// 纯函数，不开浏览器页面；和视口无关，只在“电脑横屏”跑一次。
// 期望值从数据推：每一步用的配方就是数据里产出这个花色的那条；选哪条路线另用穷举（试遍每个花色的每条配方）来对：
// 先比路线里有没有标着“待确认”的配方，再比步数。
// 系谱树 pedigree() 和“先选没有待确认的配方”另用自造的小品种数据测，不受正式数据更正的影响。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { routeFor, recipesOf, alternatives, pedigree } from '../../js/breeding.js';

const flowers = JSON.parse(readFileSync(new URL('../../data/flowers.json', import.meta.url), 'utf8'));
const byName = new Map(flowers.flatMap((s) => s.colors.map((c) => [c.name, [s, c]])));

function lookup(name) {
  const hit = byName.get(name);
  expect(hit, `flowers.json 里没有 ${name}`).toBeTruthy();
  return hit;
}

/** 路线自洽：每步亲本要么是普通花色，要么是前面某步的产出；最后一步是目标；同一花色只出现一步。 */
function expectWellFormed(sp, colorId, route) {
  const made = new Set();
  for (const s of route.steps) {
    expect(sp.recipes, '步骤用的是数据里的配方').toContain(s.recipe);
    expect(s.child).toBe(s.recipe.child);
    for (const p of s.parents) {
      if (p == null) continue;
      const pc = sp.colors.find((c) => c.id === p);
      expect(pc.quality === '普通' || made.has(p), `${sp.id} ${s.child} 的亲本 ${p} 要先配出来`).toBe(true);
    }
    expect(made.has(s.child), `${s.child} 重复出现`).toBe(false);
    made.add(s.child);
  }
  expect(route.steps.at(-1).child).toBe(colorId);
}

/** 路线里有没有标着“待确认”的配方。 */
const doubtful = (route) => route.steps.some((s) => !!s.recipe.uncertain);
/** 路线的好坏：[用了待确认的配方（0 / 1），步数]，先比前一项。 */
const rankOf = (route) => [doubtful(route) ? 1 : 0, route.steps.length];
const worse = (a, b) => a[0] - b[0] || a[1] - b[1];

/**
 * 穷举求最好的路线（独立于 breeding.js 的写法）：给每个非普通花色从它的配方里各选一条，
 * 从目标往回收集要配的花色；有环、或碰到亲本待确认的组合不算。
 * 返回最好的 [用了待确认的配方（0 / 1），步数]：先选没有待确认配方的，再选步数少的。配不出返回 null。
 * root 给了时，目标花色只用这条配方。
 */
function bruteBest(sp, colorId, root = null) {
  const ids = sp.colors.filter((c) => c.quality !== '普通').map((c) => c.id);
  const choices = ids.map((id) => (root && id === colorId ? [root] : recipesOf(sp, id)));
  let min = null;
  const pick = new Map();
  const walk = (i) => {
    if (i === ids.length) {
      const need = new Set();
      const onPath = new Set();
      const collect = (id) => {
        const c = sp.colors.find((x) => x.id === id);
        if (c.quality === '普通' || need.has(id)) return true;
        if (onPath.has(id)) return false;
        const r = pick.get(id);
        if (!r || r.parents.includes(null)) return false;
        onPath.add(id);
        const ok = r.parents.every(collect);
        onPath.delete(id);
        if (ok) need.add(id);
        return ok;
      };
      if (!collect(colorId)) return;
      const got = [[...need].some((id) => pick.get(id).uncertain) ? 1 : 0, need.size];
      if (min == null || worse(got, min) < 0) min = got;
      return;
    }
    if (!choices[i].length) { pick.delete(ids[i]); walk(i + 1); return; }
    for (const r of choices[i]) { pick.set(ids[i], r); walk(i + 1); }
  };
  walk(0);
  return min;
}

test.describe('育种路线', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== '电脑横屏', '纯函数，和视口无关，只跑一次');
  });

  test('两步：黑绒月季', () => {
    const [sp, c] = lookup('黑绒月季');
    const route = routeFor(sp, c.id);
    expect(route.status).toBe('ok');
    expect(route.steps).toHaveLength(2);
    expectWellFormed(sp, c.id, route);
    // 第 1 步配出黑绒的亲本，第 2 步配出黑绒
    const last = recipesOf(sp, c.id)[0];
    expect(route.steps[1].recipe).toBe(last);
    expect(route.steps[0].child).toBe(last.parents[0]);
    expect(route.steps.map((s) => s.level)).toEqual([1, 2]);
  });

  test('四步：星什紫罗兰（两条支线汇合）', () => {
    const [sp, c] = lookup('星什紫罗兰');
    const route = routeFor(sp, c.id);
    expect(route.status).toBe('ok');
    expect(route.steps).toHaveLength(4);
    expectWellFormed(sp, c.id, route);
    expect(new Set(route.steps.map((s) => s.child))).toEqual(new Set(['嫣红', '鹅黄', '嫣夜', '星什']));
    // 同一代的步骤排在一起，代数不减
    const lv = route.steps.map((s) => s.level);
    expect(lv).toEqual([...lv].sort((a, b) => a - b));
  });

  test('四步：香槟美人蕉', () => {
    const [sp, c] = lookup('香槟美人蕉');
    const route = routeFor(sp, c.id);
    expect(route.steps).toHaveLength(4);
    expectWellFormed(sp, c.id, route);
  });

  test('普通花色 0 步：粉月季', () => {
    const [sp, c] = lookup('粉月季');
    expect(c.quality).toBe('普通');
    expect(routeFor(sp, c.id)).toEqual({ status: 'base', steps: [] });
    expect(alternatives(sp, c.id)).toEqual([]);
  });

  test('待确认：浅紫矮牵牛', () => {
    const [sp, c] = lookup('浅紫矮牵牛');
    const route = routeFor(sp, c.id);
    expect(route.status).toBe('uncertain');
    expect(route.steps).toHaveLength(1);
    expect(route.steps[0].parents).toEqual([null, null]);
    expect(route.steps[0].recipe.uncertain).toBe(true);
  });

  test('多条配方：星漫风铃草先选没有待确认配方的、再选步数最少的，另一条也推得出', () => {
    const [sp, c] = lookup('星漫风铃草');
    const own = recipesOf(sp, c.id);
    expect(own.length).toBeGreaterThan(1);
    const alts = alternatives(sp, c.id);
    expect(alts).toHaveLength(own.length);
    expect(new Set(alts.map((a) => a.recipe))).toEqual(new Set(own));
    const route = routeFor(sp, c.id);
    expect(route.status).toBe('ok');
    expect(rankOf(route)).toEqual(bruteBest(sp, c.id));
    expect(alts[0].route).toEqual(route);
    for (const [i, a] of alts.entries()) {
      expectWellFormed(sp, c.id, a.route);
      expect(a.route.steps.at(-1).recipe).toBe(a.recipe);
      // 指定了配方的路线：其余花色照样选最好的
      expect(rankOf(a.route)).toEqual(bruteBest(sp, c.id, a.recipe));
      // 按选用顺序排：后面的不比前面的好
      if (i) expect(worse(rankOf(a.route), rankOf(alts[i - 1].route))).toBeGreaterThanOrEqual(0);
    }
  });

  test('全部花色：不抛错、不死循环；非普通花色要么有路线、要么待确认；选的路线和穷举的最好路线一样好', () => {
    let total = 0;
    for (const sp of flowers) {
      for (const c of sp.colors) {
        total += 1;
        const route = routeFor(sp, c.id);
        if (c.quality === '普通') {
          expect(route.status, c.name).toBe('base');
          continue;
        }
        expect(['ok', 'uncertain'], `${c.name}：${route.status}`).toContain(route.status);
        expectWellFormed(sp, c.id, route);
        if (route.status === 'uncertain') {
          expect(route.steps.some((s) => s.parents.includes(null)), c.name).toBe(true);
        } else {
          expect(rankOf(route), c.name).toEqual(bruteBest(sp, c.id));
        }
        const alts = alternatives(sp, c.id);
        for (const a of alts) expect(a.route.status, c.name).not.toBe('none');
        // 第一条就是默认选的那条
        if (alts.length) expect(alts[0].route, c.name).toEqual(route);
      }
    }
    expect(total).toBe(flowers.reduce((n, s) => n + s.colors.length, 0));
  });

  test('防环：自造的带环数据', () => {
    const q = (id, quality) => ({ id, name: id, quality });
    const sp = {
      id: '测试花',
      colors: [q('白', '普通'), q('红', '普通'), q('甲', '蓝'), q('乙', '蓝'), q('丙', '紫'), q('丁', '紫'), q('戊', '金')],
      recipes: [
        // 甲、乙互为亲本（环），甲另有一条正常配方
        { parents: ['乙', '白'], child: '甲' },
        { parents: ['甲', '红'], child: '乙' },
        { parents: ['白', '红'], child: '甲' },
        // 丙只能靠自己配出自己（自环）
        { parents: ['丙', '丙'], child: '丙' },
        // 丁、戊只能互相配出（两个花色构成的环，没有出口）
        { parents: ['戊', '白'], child: '丁' },
        { parents: ['丁', '白'], child: '戊' },
      ],
    };
    const jia = routeFor(sp, '甲');
    expect(jia.status).toBe('ok');
    expect(jia.steps.map((s) => s.recipe)).toEqual([sp.recipes[2]]);
    const yi = routeFor(sp, '乙');
    expect(yi.steps.map((s) => s.child)).toEqual(['甲', '乙']);
    expect(yi.steps[0].recipe).toBe(sp.recipes[2]);
    expect(routeFor(sp, '丙')).toEqual({ status: 'none', steps: [] });
    expect(routeFor(sp, '丁')).toEqual({ status: 'none', steps: [] });
    expect(routeFor(sp, '戊')).toEqual({ status: 'none', steps: [] });
    // 甲走环的那条配法：乙要用甲，推不出
    expect(alternatives(sp, '甲').map((a) => a.route.status)).toEqual(['ok', 'none']);
  });

  // ---------- 先选没有“待确认”配方的路线（自造数据） ----------

  const q = (id, quality) => ({ id, name: id, quality });
  const BASES = [q('白', '普通'), q('红', '普通'), q('黄', '普通')];

  test('先选没有待确认配方的：步数相同时不看数据里谁在前', () => {
    const sp = {
      id: '测试花',
      colors: [...BASES, q('甲', '蓝')],
      recipes: [
        { parents: ['白', '白'], child: '甲', uncertain: true },
        { parents: ['白', '红'], child: '甲' },
      ],
    };
    const route = routeFor(sp, '甲');
    expect(route.status).toBe('ok');
    expect(route.steps.map((s) => s.recipe)).toEqual([sp.recipes[1]]);
    expect(alternatives(sp, '甲').map((a) => a.recipe)).toEqual([sp.recipes[1], sp.recipes[0]]);
    // 指定用待确认的那条也推得出
    expect(routeFor(sp, '甲', sp.recipes[0]).steps.map((s) => s.recipe)).toEqual([sp.recipes[0]]);
  });

  test('先选没有待确认配方的：没有待确认的路线步数更多也选它', () => {
    const sp = {
      id: '测试花',
      colors: [...BASES, q('甲', '蓝'), q('乙', '蓝'), q('丙', '紫')],
      recipes: [
        { parents: ['白', '红'], child: '丙', uncertain: true }, // 1 步，待确认
        { parents: ['白', '白'], child: '甲' },
        { parents: ['红', '红'], child: '乙' },
        { parents: ['甲', '乙'], child: '丙' }, // 3 步
      ],
    };
    const route = routeFor(sp, '丙');
    expect(route.status).toBe('ok');
    expect(route.steps.map((s) => s.child)).toEqual(['甲', '乙', '丙']);
    expect(route.steps.at(-1).recipe).toBe(sp.recipes[3]);
    expect(route.steps.some((s) => s.recipe.uncertain)).toBe(false);
    const alts = alternatives(sp, '丙');
    expect(alts.map((a) => a.recipe)).toEqual([sp.recipes[3], sp.recipes[0]]);
    expect(alts.map((a) => a.route.steps.length)).toEqual([3, 1]);
  });

  test('先选没有待确认配方的：中间花色的配方待确认也算', () => {
    const sp = {
      id: '测试花',
      colors: [...BASES, q('甲', '蓝'), q('乙', '蓝'), q('丙', '蓝'), q('丁', '紫')],
      recipes: [
        { parents: ['白', '白'], child: '甲', uncertain: true },
        { parents: ['甲', '白'], child: '丁' }, // 2 步，但甲的配方待确认
        { parents: ['红', '红'], child: '乙' },
        { parents: ['黄', '黄'], child: '丙' },
        { parents: ['乙', '丙'], child: '丁' }, // 3 步，都确认
      ],
    };
    const route = routeFor(sp, '丁');
    expect(route.steps.at(-1).recipe).toBe(sp.recipes[4]);
    expect(route.steps.map((s) => s.child)).toEqual(['乙', '丙', '丁']);
    expect(alternatives(sp, '丁').map((a) => a.recipe)).toEqual([sp.recipes[4], sp.recipes[1]]);
    // 中间花色自己有两条配方时，也先用没有待确认的那条
    sp.recipes.push({ parents: ['红', '黄'], child: '甲' });
    const again = routeFor(sp, '丁');
    expect(again.steps.map((s) => s.recipe)).toEqual([sp.recipes[5], sp.recipes[1]]);
  });

  test('先选没有待确认配方的：都没有待确认时选步数少的，步数也一样取数据里靠前的', () => {
    const sp = {
      id: '测试花',
      colors: [...BASES, q('甲', '蓝'), q('乙', '紫'), q('丙', '蓝')],
      recipes: [
        { parents: ['白', '白'], child: '甲' },
        { parents: ['甲', '甲'], child: '乙' }, // 2 步
        { parents: ['红', '黄'], child: '乙' }, // 1 步
        { parents: ['白', '红'], child: '丙' },
        { parents: ['白', '黄'], child: '丙' },
      ],
    };
    expect(routeFor(sp, '乙').steps.map((s) => s.recipe)).toEqual([sp.recipes[2]]);
    expect(alternatives(sp, '乙').map((a) => a.recipe)).toEqual([sp.recipes[2], sp.recipes[1]]);
    expect(routeFor(sp, '丙').steps.map((s) => s.recipe)).toEqual([sp.recipes[3]]);
    expect(alternatives(sp, '丙').map((a) => a.recipe)).toEqual([sp.recipes[3], sp.recipes[4]]);
  });

  test('先选没有待确认配方的：只有待确认的配方时照样给出路线；亲本待确认的排在最后', () => {
    const sp = {
      id: '测试花',
      colors: [...BASES, q('甲', '蓝'), q('乙', '蓝')],
      recipes: [
        { parents: [null, null], child: '甲', uncertain: true },
        { parents: ['白', '红'], child: '甲', uncertain: true },
        { parents: ['白', '白'], child: '乙', uncertain: true },
      ],
    };
    // 亲本已知、配方待确认：比亲本待确认的好，状态是 ok
    const jia = routeFor(sp, '甲');
    expect(jia.status).toBe('ok');
    expect(jia.steps.map((s) => s.recipe)).toEqual([sp.recipes[1]]);
    const alts = alternatives(sp, '甲');
    expect(alts.map((a) => a.recipe)).toEqual([sp.recipes[1], sp.recipes[0]]);
    expect(alts.map((a) => a.route.status)).toEqual(['ok', 'uncertain']);
    const yi = routeFor(sp, '乙');
    expect(yi.status).toBe('ok');
    expect(yi.steps.map((s) => s.recipe)).toEqual([sp.recipes[2]]);
  });

  // ---------- 系谱树 pedigree() ----------

  /** 去掉 recipe，只留树的形状，便于整棵比较。 */
  const shape = (n) => (n == null ? null : { id: n.id, ...(n.ref ? { ref: true } : {}), ...(n.kids ? { kids: n.kids.map(shape) } : {}) });
  /** 树里展开了的节点（有 kids 的）。 */
  const expanded = (n, out = []) => {
    if (n?.kids) { out.push(n); n.kids.forEach((k) => expanded(k, out)); }
    return out;
  };

  // 甲 = 白 + 红；乙 = 甲 + 甲（自交）；丙 = 乙 + 甲；丁 = 白 + 白；戊 = 丁 + 甲；己 的亲本待确认；庚 = 己 + 白；辛 没有配方
  const PED = {
    id: '测试花',
    colors: [...BASES, q('甲', '蓝'), q('乙', '紫'), q('丙', '金'), q('丁', '蓝'), q('戊', '紫'), q('己', '蓝'), q('庚', '紫'), q('辛', '蓝')],
    recipes: [
      { parents: ['白', '红'], child: '甲' },
      { parents: ['甲', '甲'], child: '乙' },
      { parents: ['乙', '甲'], child: '丙' },
      { parents: ['白', '白'], child: '丁' },
      { parents: ['丁', '甲'], child: '戊' },
      { parents: [null, null], child: '己', uncertain: true },
      { parents: ['己', '白'], child: '庚' },
    ],
  };
  const JIA = { id: '甲', kids: [{ id: '白' }, { id: '红' }] };

  test('系谱树：普通花色、没有配方的花色是叶子', () => {
    expect(pedigree(PED, '白')).toEqual({ id: '白' });
    expect(pedigree(PED, '辛')).toEqual({ id: '辛' });
  });

  test('系谱树：产出是父节点，亲本按配方的顺序是子节点；节点带着用的配方', () => {
    const t = pedigree(PED, '甲');
    expect(shape(t)).toEqual(JIA);
    expect(t.recipe).toBe(PED.recipes[0]);
    // 普通花色的叶子只有 id
    expect(t.kids).toEqual([{ id: '白' }, { id: '红' }]);
    const wu = pedigree(PED, '戊');
    expect(shape(wu)).toEqual({ id: '戊', kids: [{ id: '丁', kids: [{ id: '白' }, { id: '白' }] }, JIA] });
    expect(wu.kids[0].recipe).toBe(PED.recipes[3]);
  });

  test('系谱树：同一棵树里重复的花色只展开一次，后面的只留一个 ref 节点', () => {
    // 乙 = 甲 + 甲：第二个甲不再展开
    expect(shape(pedigree(PED, '乙'))).toEqual({ id: '乙', kids: [JIA, { id: '甲', ref: true }] });
    // 丙 = 乙 + 甲：甲在乙下面展开过
    const t = pedigree(PED, '丙');
    expect(shape(t)).toEqual({ id: '丙', kids: [{ id: '乙', kids: [JIA, { id: '甲', ref: true }] }, { id: '甲', ref: true }] });
    // ref 节点不带配方、不带子节点；普通花色重复出现不算 ref
    expect(t.kids[1]).toEqual({ id: '甲', ref: true });
    expect(shape(pedigree(PED, '丁'))).toEqual({ id: '丁', kids: [{ id: '白' }, { id: '白' }] });
  });

  test('系谱树：几棵树共用 seen，别的树里展开过的花色是 ref；树根总是展开', () => {
    const seen = new Set();
    const first = pedigree(PED, '丙', { seen });
    expect(expanded(first).map((n) => n.id)).toEqual(['丙', '乙', '甲']);
    // seen 里是展开过的花色，不含普通花色
    expect(seen).toEqual(new Set(['丙', '乙', '甲']));
    // 戊 = 丁 + 甲：甲在上一棵树里展开过
    expect(shape(pedigree(PED, '戊', { seen }))).toEqual({ id: '戊', kids: [{ id: '丁', kids: [{ id: '白' }, { id: '白' }] }, { id: '甲', ref: true }] });
    expect(seen).toEqual(new Set(['丙', '乙', '甲', '戊', '丁']));
    // 树根已经在 seen 里也照样展开，它下面展开过的还是 ref
    expect(shape(pedigree(PED, '乙', { seen }))).toEqual({ id: '乙', kids: [{ id: '甲', ref: true }, { id: '甲', ref: true }] });
    // 不给 seen：每次都是新的
    expect(shape(pedigree(PED, '戊'))).toEqual({ id: '戊', kids: [{ id: '丁', kids: [{ id: '白' }, { id: '白' }] }, JIA] });
  });

  test('系谱树：亲本待确认时子节点是 null', () => {
    const ji = pedigree(PED, '己');
    expect(ji).toEqual({ id: '己', recipe: PED.recipes[5], kids: [null, null] });
    expect(shape(pedigree(PED, '庚'))).toEqual({ id: '庚', kids: [{ id: '己', kids: [null, null] }, { id: '白' }] });
    // 只有一个亲本待确认
    const sp = { id: '测试花', colors: [...BASES, q('甲', '蓝')], recipes: [{ parents: ['白', null], child: '甲', uncertain: true }] };
    expect(shape(pedigree(sp, '甲'))).toEqual({ id: '甲', kids: [{ id: '白' }, null] });
  });

  test('系谱树：recipe 参数指定树根用哪条配方', () => {
    const sp = {
      id: '测试花',
      colors: [...BASES, q('甲', '蓝'), q('乙', '紫')],
      recipes: [
        { parents: ['白', '红'], child: '甲' },
        { parents: ['红', '黄'], child: '乙' },
        { parents: ['甲', '甲'], child: '乙' },
      ],
    };
    expect(shape(pedigree(sp, '乙'))).toEqual({ id: '乙', kids: [{ id: '红' }, { id: '黄' }] });
    const alt = pedigree(sp, '乙', { recipe: sp.recipes[2] });
    expect(alt.recipe).toBe(sp.recipes[2]);
    expect(shape(alt)).toEqual({ id: '乙', kids: [{ id: '甲', kids: [{ id: '白' }, { id: '红' }] }, { id: '甲', ref: true }] });
  });

  test('系谱树：只能靠环配出的花色是叶子，不死循环', () => {
    const sp = {
      id: '测试花',
      colors: [...BASES, q('甲', '蓝'), q('乙', '蓝')],
      recipes: [{ parents: ['乙', '白'], child: '甲' }, { parents: ['甲', '白'], child: '乙' }],
    };
    expect(pedigree(sp, '甲')).toEqual({ id: '甲' });
    expect(pedigree(sp, '乙')).toEqual({ id: '乙' });
  });

  test('系谱树：正式数据的每个花色，展开的节点正好是路线的每一步，各一次', () => {
    for (const sp of flowers) {
      for (const c of sp.colors) {
        const route = routeFor(sp, c.id);
        const tree = pedigree(sp, c.id);
        expect(tree.id).toBe(c.id);
        const open = expanded(tree);
        expect(open.map((n) => n.id).sort(), c.name).toEqual(route.steps.map((s) => s.child).sort());
        for (const n of open) {
          const step = route.steps.find((s) => s.child === n.id);
          expect(n.recipe, `${c.name} 的 ${n.id}`).toBe(step.recipe);
          expect(n.kids.map((k) => k?.id ?? null), `${c.name} 的 ${n.id}`).toEqual(step.recipe.parents);
        }
        // 另一种配法：树根用指定的配方
        for (const { recipe, route: r } of alternatives(sp, c.id)) {
          const alt = pedigree(sp, c.id, { recipe });
          expect(alt.recipe, c.name).toBe(recipe);
          expect(expanded(alt).map((n) => n.id).sort(), c.name).toEqual(r.steps.map((s) => s.child).sort());
        }
      }
    }
  });
});
