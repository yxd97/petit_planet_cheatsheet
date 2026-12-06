// 单测：育种路线推导（js/breeding.js），对着正式数据 data/flowers.json。
// 纯函数，不开浏览器页面；和视口无关，只在“电脑横屏”跑一次。
// 期望值从数据推：每一步用的配方就是数据里产出这个花色的那条；步数另用穷举（试遍每个花色的每条配方）算出最少步数来对。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { routeFor, recipesOf, alternatives } from '../../js/breeding.js';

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

/**
 * 穷举求最少步数（独立于 breeding.js 的写法）：给每个非普通花色从它的配方里各选一条，
 * 从目标往回收集要配的花色；有环、或碰到亲本待确认的组合不算。返回最少步数，配不出返回 null。
 */
function bruteMin(sp, colorId) {
  const ids = sp.colors.filter((c) => c.quality !== '普通').map((c) => c.id);
  const choices = ids.map((id) => recipesOf(sp, id));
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
      if (collect(colorId) && (min == null || need.size < min)) min = need.size;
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

  test('多条配方：星漫风铃草选步数最少的，另一条也推得出', () => {
    const [sp, c] = lookup('星漫风铃草');
    const own = recipesOf(sp, c.id);
    expect(own.length).toBeGreaterThan(1);
    const alts = alternatives(sp, c.id);
    expect(alts).toHaveLength(own.length);
    expect(new Set(alts.map((a) => a.recipe))).toEqual(new Set(own));
    const route = routeFor(sp, c.id);
    expect(route.steps.length).toBe(bruteMin(sp, c.id));
    expect(alts[0].route).toEqual(route);
    for (const a of alts) {
      expectWellFormed(sp, c.id, a.route);
      expect(a.route.steps.at(-1).recipe).toBe(a.recipe);
      expect(a.route.steps.length).toBeGreaterThanOrEqual(route.steps.length);
    }
  });

  test('全部花色：不抛错、不死循环；非普通花色要么有路线、要么待确认；步数等于穷举的最少步数', () => {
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
          expect(route.steps.length, c.name).toBe(bruteMin(sp, c.id));
        }
        for (const a of alternatives(sp, c.id)) expect(a.route.status, c.name).not.toBe('none');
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
});
