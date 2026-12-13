// 单测：菜谱页的筛选（js/recipe-filter.js），对着正式数据 data/*.json。
// 纯函数，不开浏览器页面；和视口无关，只在“电脑横屏”跑一次。
// 期望值用本文件里按规则另写的一份算法算（reference），再加几条按数据手查过的具体结果。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  QUALITIES, MODES, PARAMS, filterIndex, emptyFilter, normalizeFilter, readFilter, filterParams, activeCount, filterRecipes, difficultyOf,
  candidates, materialHit,
} from '../../js/recipe-filter.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const items = read('items');
const recipes = read('recipes');
const byId = new Map(items.map((it) => [it.id, it]));
const idx = filterIndex(items, recipes);

// ---------- 按规则另写的一份（不用被测模块的函数） ----------
const RANK = { 普通: 0, 蓝: 1, 紫: 2, 金: 3 };
/** 槽位能不能放：options 点名；或 group 是它本身 / 它的大类，且（没有品质要求、大类对上自己、品质不低于要求）。 */
function fits(it, s) {
  if (s.options.includes(it.id)) return true;
  if (s.group !== it.id && !it.groups.includes(s.group)) return false;
  if (!s.quality || (it.kind === '大类' && s.group === it.id)) return true;
  return it.quality in RANK && RANK[it.quality] >= RANK[s.quality];
}
const diffOf = (r) => r.difficulty ?? (r.recipe_type === '隐藏/秘制' ? '隐藏/秘制' : null);
/** 返回命中的菜名数组，或 'GAP'（可放 + 稀有度，素材没有这一档品质的资料）。 */
function reference({ mat = null, qual = null, mode = '可放', diff = [], ware = [], cat = [] }) {
  const pool = mat ? items.filter((it) => it.id === mat || it.groups.includes(mat)) : [];
  const cands = qual ? pool.filter((it) => it.quality === qual) : pool;
  if (mat && mode === '可放' && qual && !cands.length) return 'GAP';
  return recipes.filter((r) => {
    if (diff.length && !diff.includes(diffOf(r))) return false;
    if (ware.length && !ware.includes(r.cookware)) return false;
    if (cat.length && !cat.includes(r.dish_category)) return false;
    if (!mat) return true;
    if (mode === '必需') return r.slots.some((s) => s.group === mat && (!qual || s.quality === qual));
    return r.slots.some((s) => cands.some((it) => fits(it, s)));
  }).map((r) => r.name);
}
/** 被测模块的结果，写法同 reference。 */
function actual(f) {
  const { ids, gap } = filterRecipes(recipes, idx, normalizeFilter({ ...emptyFilter(), ...f }, idx));
  if (gap) return 'GAP';
  return recipes.filter((r) => !ids || ids.has(r.id)).map((r) => r.name);
}
const slotsOf = (name) => recipes.find((r) => r.name === name).slots;

test.describe('菜谱筛选（纯函数）', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== '电脑横屏', '纯函数，和视口无关，只跑一次');
  });

  test('选项：素材是全部大类加上被槽位点名的具体物品；难度、厨具、分类来自数据', () => {
    const groups = new Set(recipes.flatMap((r) => r.slots.map((s) => s.group)));
    const bigs = items.filter((it) => it.kind === '大类').map((it) => it.id);
    const named = items.filter((it) => it.kind !== '大类' && groups.has(it.id)).map((it) => it.id);
    expect(idx.materials.map((m) => m.id)).toEqual([...bigs, ...named]);
    expect(named).toEqual(expect.arrayContaining(['番茄', '小麦', '奶', '海胆']));
    // 每个被槽位点名的 group 都能选到
    for (const g of groups) expect(idx.pools.has(g), g).toBe(true);
    expect(idx.difficulties).toEqual(['简单', '招牌', '宴客', '隐藏/秘制']);
    expect(idx.wares).toEqual(['烤箱', '煮锅', '榨汁机', '通用']);
    expect(new Set(idx.cats)).toEqual(new Set(recipes.map((r) => r.dish_category)));
    expect(recipes.every((r) => idx.difficulties.includes(difficultyOf(r)))).toBe(true);
  });

  test('全部“素材 × 稀有度 × 口径”组合和另写的算法一致', () => {
    let gaps = 0;
    for (const { id: mat } of idx.materials) {
      for (const qual of [null, ...QUALITIES]) {
        for (const mode of MODES) {
          const want = reference({ mat, qual, mode });
          expect(actual({ mat, qual, mode }), `${mat} ${qual ?? '不限'} ${mode}`).toEqual(want);
          if (want === 'GAP') gaps += 1;
        }
      }
    }
    expect(gaps).toBeGreaterThan(0);
  });

  test('海鱼 + 紫 + 可放：包括只要“鱼”不限品质的菜、要求紫色鱼的菜；不包括要求金色海鱼的菜', () => {
    const got = actual({ mat: '海鱼', qual: '紫' });
    expect(got).toContain('时鱼汤'); // 鱼 + 鱼，不限品质
    expect(slotsOf('果酥烤鱼').find((s) => s.group === '鱼').quality).toBe('紫');
    expect(got).toContain('果酥烤鱼'); // 要求紫色的鱼
    expect(got).toContain('炙鱼烤虾贝'); // 要求紫色的海鱼
    expect(got).not.toContain('梦幻三仙过海鱼'); // 要求金色的海鱼：紫色放不进
    expect(got).not.toContain('梦幻鱼鲜寿司'); // 要求金色的鱼
    expect(got).toHaveLength(18);
  });

  test('“及以上”：金色海鱼能做的菜包括要求紫色海鱼的菜，且比紫色的多出要求金色的菜', () => {
    const gold = actual({ mat: '海鱼', qual: '金' });
    const purple = actual({ mat: '海鱼', qual: '紫' });
    expect(gold).toContain('炙鱼烤虾贝');
    expect(purple.every((n) => gold.includes(n))).toBe(true);
    expect(gold.filter((n) => !purple.includes(n)).sort()).toEqual(['梦幻三仙过海鱼', '梦幻鱼鲜寿司'].sort());
  });

  test('必需：槽位的大类就是素材、品质要求就是所选稀有度；没选稀有度时不看品质', () => {
    expect(actual({ mat: '海鱼', qual: '紫', mode: '必需' })).toEqual(['炙鱼烤虾贝']);
    expect(actual({ mat: '海鱼', qual: '金', mode: '必需' })).toEqual(['梦幻三仙过海鱼']);
    expect(actual({ mat: '海鱼', mode: '必需' }).sort()).toEqual(['握鱼大手卷', '梦幻三仙过海鱼', '炙鱼烤虾贝', '靓仔鱼虾汤'].sort());
    // 只写“鱼”的菜不算点名要海鱼
    expect(actual({ mat: '海鱼', mode: '必需' })).not.toContain('时鱼汤');
    // 没有槽位要求普通、蓝色：0 道（不是资料缺口）
    expect(actual({ mat: '海鱼', qual: '普通', mode: '必需' })).toEqual([]);
    expect(actual({ mat: '海鱼', qual: '蓝', mode: '必需' })).toEqual([]);
  });

  test('梦幻海胆丛林筵：4 个槽位，最后一个是金色海胆（在游戏里确认过）；筛“海胆 + 金”筛得到', () => {
    const slots = slotsOf('梦幻海胆丛林筵');
    expect(slots.map((s) => s.need)).toEqual(['蔬菜', '水果', '土豆', '金色海胆']);
    // 可选食材照现有规则：海胆里品质正好是金色的物品
    const gold = items.filter((it) => it.kind === '物品' && it.quality === '金' && (it.id === '海胆' || it.groups.includes('海胆'))).map((it) => it.id);
    expect(gold.length).toBeGreaterThan(0);
    expect(slots[3]).toEqual({ need: '金色海胆', group: '海胆', quality: '金', count: 1, options: gold });
    expect(actual({ mat: '海胆', qual: '金', mode: '必需' })).toEqual(['梦幻海胆丛林筵']);
    expect(actual({ mat: '海胆', qual: '金', mode: '可放' })).toContain('梦幻海胆丛林筵');
    expect(actual({ mat: '海胆', mode: '必需' })).toContain('梦幻海胆丛林筵');
    // 紫色海胆放不进要求金色的槽位
    expect(actual({ mat: '海胆', qual: '紫', mode: '可放' })).not.toContain('梦幻海胆丛林筵');
  });

  test('各档品质：两种口径下，选了某一档的结果都在“不限稀有度”的结果里', () => {
    for (const { id: mat } of idx.materials) {
      const all = actual({ mat });
      for (const qual of QUALITIES) {
        const got = actual({ mat, qual });
        if (got !== 'GAP') expect(got.every((n) => all.includes(n)), `${mat} ${qual}`).toBe(true);
        expect(actual({ mat, qual, mode: '必需' }).every((n) => actual({ mat, mode: '必需' }).includes(n))).toBe(true);
      }
    }
  });

  test('没有这一档品质资料的大类：选了稀有度是“暂无资料”（gap），不是 0 道；必需照常算', () => {
    // 蘑菇：成员都是普通（12-10 起有了品质资料），所以蓝、紫、金是缺口，普通能查到菜。
    // 成员全都没有品质的大类已经没有了（只剩没有成员的荤菜、素菜或荤菜，见下）
    expect(items.filter((it) => it.groups.includes('蘑菇')).every((it) => it.quality === '普通')).toBe(true);
    for (const qual of ['蓝', '紫', '金']) {
      const res = filterRecipes(recipes, idx, normalizeFilter({ ...emptyFilter(), mat: '蘑菇', qual }, idx));
      expect(res.gap).toBe(true);
      expect(res.ids.size).toBe(0);
    }
    expect(actual({ mat: '蘑菇', qual: '普通' }).length).toBeGreaterThan(0);
    expect(actual({ mat: '蘑菇' }).length).toBeGreaterThan(0);
    expect(actual({ mat: '蘑菇', qual: '紫', mode: '必需' })).toEqual([]);
    // 荤菜：没有成员。可放 + 紫是缺口；必需 + 紫能查到点名要紫色荤菜的菜
    expect(actual({ mat: '荤菜', qual: '紫' })).toBe('GAP');
    expect(actual({ mat: '荤菜', qual: '紫', mode: '必需' })).toEqual(['卡拉红汁炖肉']);
    // 不限稀有度时，大类自己对上自己的槽位不看品质：和“必需、不限”一样
    expect(actual({ mat: '荤菜' })).toEqual(actual({ mat: '荤菜', mode: '必需' }));
    // 资料里只是没有这一档（海鱼没有蓝色的）：也是缺口
    expect(items.some((it) => it.groups.includes('海鱼') && it.quality === '蓝')).toBe(false);
    expect(actual({ mat: '海鱼', qual: '蓝' })).toBe('GAP');
  });

  test('被点名的具体物品：番茄的候选是番茄和它的各个品种；奶没有成员', () => {
    expect(idx.pools.get('番茄').map((it) => it.id)).toEqual(items.filter((it) => it.id === '番茄' || it.groups.includes('番茄')).map((it) => it.id));
    expect(idx.pools.get('番茄').length).toBeGreaterThan(1);
    // 金色番茄放得进要求紫色番茄的槽位
    const purpleTomato = recipes.filter((r) => r.slots.some((s) => s.group === '番茄' && s.quality === '紫')).map((r) => r.name);
    expect(purpleTomato.length).toBeGreaterThan(0);
    for (const n of purpleTomato) expect(actual({ mat: '番茄', qual: '金' })).toContain(n);
    expect(actual({ mat: '番茄', qual: '紫', mode: '必需' }).sort()).toEqual(purpleTomato.sort());
    // 奶：没有成员，自己是蓝色；不限稀有度时就是用到奶的菜，选普通是缺口
    expect(idx.pools.get('奶').map((it) => it.id)).toEqual(['奶']);
    const withMilk = recipes.filter((r) => r.slots.some((s) => s.group === '奶' || s.options.includes('奶'))).map((r) => r.name);
    expect(actual({ mat: '奶' })).toEqual(withMilk);
    expect(actual({ mat: '奶', qual: '普通' })).toBe('GAP');
  });

  test('多选：同一项里是“或”，不同项之间是“且”', () => {
    const names = (pred) => recipes.filter(pred).map((r) => r.name);
    expect(actual({ diff: ['简单', '招牌'] })).toEqual(names((r) => ['简单', '招牌'].includes(r.difficulty)));
    expect(actual({ diff: ['隐藏/秘制'] })).toEqual(names((r) => r.recipe_type === '隐藏/秘制'));
    expect(actual({ ware: ['烤箱', '榨汁机'] })).toEqual(names((r) => ['烤箱', '榨汁机'].includes(r.cookware)));
    expect(actual({ cat: ['甜点', '饮品'] })).toEqual(names((r) => ['甜点', '饮品'].includes(r.dish_category)));
    const both = actual({ diff: ['简单'], ware: ['烤箱'], cat: ['烧烤', '主食'] });
    expect(both).toEqual(names((r) => r.difficulty === '简单' && r.cookware === '烤箱' && ['烧烤', '主食'].includes(r.dish_category)));
    expect(both.length).toBeGreaterThan(0);
    // 素材和别的条件也是“且”
    const fishEasy = actual({ mat: '海鱼', qual: '紫', diff: ['简单'] });
    expect(fishEasy).toEqual(actual({ mat: '海鱼', qual: '紫' }).filter((n) => recipes.find((r) => r.name === n).difficulty === '简单'));
    expect(fishEasy).toEqual(reference({ mat: '海鱼', qual: '紫', diff: ['简单'] }));
    // 什么都没选：全部（ids 为 null）
    expect(filterRecipes(recipes, idx, emptyFilter())).toEqual({ ids: null, gap: false });
  });

  test('网址参数：写出去再读回来不变；默认值不写', () => {
    const cases = [
      emptyFilter(),
      { ...emptyFilter(), mat: '海鱼', qual: '紫' },
      { ...emptyFilter(), mat: '海鱼', qual: '紫', mode: '必需' },
      { ...emptyFilter(), mat: '番茄', diff: ['简单', '隐藏/秘制'], ware: ['烤箱'], cat: ['甜点', '主食', '神秘菜肴'] },
      { ...emptyFilter(), diff: ['宴客'] },
    ];
    for (const f of cases) {
      const p = filterParams(f);
      const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v != null));
      const back = readFilter((k) => qs.get(k), idx);
      expect(back).toEqual(normalizeFilter(f, idx));
    }
    expect(filterParams(emptyFilter())).toEqual(Object.fromEntries(Object.values(PARAMS).map((k) => [k, null])));
    expect(filterParams({ ...emptyFilter(), mat: '海鱼' })).toMatchObject({ mat: '海鱼', qual: null, mode: null });
    expect(filterParams({ ...emptyFilter(), mat: '海鱼', mode: '必需', diff: ['简单', '招牌'] })).toMatchObject({ mode: '必需', diff: '简单,招牌' });
  });

  test('网址参数：不合法的值安全忽略', () => {
    const get = (obj) => (k) => obj[k] ?? null;
    // 不认识的素材、稀有度、口径、多选值
    expect(readFilter(get({ mat: '不存在', qual: '紫', mode: '必需' }), idx)).toEqual(emptyFilter());
    expect(readFilter(get({ mat: '海鱼', qual: '红', mode: '随便' }), idx)).toEqual({ ...emptyFilter(), mat: '海鱼' });
    expect(readFilter(get({ diff: '简单,不存在,,简单', ware: '微波炉', cat: '甜点, 主食' }), idx))
      .toEqual({ ...emptyFilter(), diff: ['简单'], cat: ['甜点', '主食'] });
    // 稀有度、口径要和素材一起用：没有素材时不算
    expect(readFilter(get({ qual: '紫', mode: '必需' }), idx)).toEqual(emptyFilter());
    // 多选按选项的顺序排，同样的条件总是写成同样的网址
    expect(readFilter(get({ diff: '宴客,简单' }), idx).diff).toEqual(['简单', '宴客']);
    // 物品的 id 不是素材（没被槽位点名的具体物品）：不认
    expect(readFilter(get({ mat: '月亮鱼' }), idx).mat).toBeNull();
    expect(byId.has('月亮鱼')).toBe(true);
  });

  test('candidates、materialHit：候选按品质筛；单道菜在两种口径下的判断', () => {
    const c = candidates(idx, '海鱼', '紫');
    expect(c.length).toBeGreaterThan(0);
    expect(c.every((it) => it.quality === '紫' && (it.id === '海鱼' || it.groups.includes('海鱼')))).toBe(true);
    expect(candidates(idx, '海鱼', null)).toEqual(idx.pools.get('海鱼'));
    expect(candidates(idx, '不存在', null)).toEqual([]);
    const r = (name) => recipes.find((x) => x.name === name);
    const f = (o = {}) => ({ ...emptyFilter(), mat: '海鱼', qual: '紫', ...o });
    expect(materialHit(r('时鱼汤'), f(), c)).toBe(true); // 鱼 + 鱼，不限品质
    expect(materialHit(r('梦幻三仙过海鱼'), f(), c)).toBe(false); // 要求金色海鱼
    expect(materialHit(r('时鱼汤'), f(), [])).toBe(false); // 没有候选就放不进
    // 必需：不看候选，只看槽位的 group 和品质要求
    expect(materialHit(r('炙鱼烤虾贝'), f({ mode: '必需' }), [])).toBe(true);
    expect(materialHit(r('时鱼汤'), f({ mode: '必需' }), c)).toBe(false);
  });

  test('生效的条件数', () => {
    expect(activeCount(emptyFilter())).toBe(0);
    expect(activeCount({ ...emptyFilter(), mat: '海鱼' })).toBe(1);
    expect(activeCount({ ...emptyFilter(), mat: '海鱼', qual: '紫', mode: '必需' })).toBe(3);
    expect(activeCount({ ...emptyFilter(), diff: ['简单', '招牌'], ware: ['烤箱'], cat: ['甜点'] })).toBe(4);
  });
});
