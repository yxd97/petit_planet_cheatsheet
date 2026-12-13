// 单测：物品小卡“能做的菜”的判断（js/itemcard.js 的 fitsSlot、recipesUsing），对着正式数据 data/*.json。
// 纯函数，不开浏览器页面；和视口无关，只在“电脑横屏”跑一次。
// 规则：槽位有品质要求时，“options 里点名了它”或“group 对上且品质等于或高于要求”（普通 < 蓝 < 紫 < 金）才算；
// 没有品质的物品放不进有品质要求的槽位；大类对上自己的 group 时不看品质。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fitsSlot, recipesUsing, qualityNeed, QUALITIES } from '../../js/itemcard.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const items = read('items');
const recipes = read('recipes');
const byId = new Map(items.map((it) => [it.id, it]));

/** 按新规则算出的结果：{ 菜名: 品质要求或 null } */
function using(id) {
  const item = byId.get(id);
  expect(item, `items.json 里没有 ${id}`).toBeTruthy();
  return Object.fromEntries(recipesUsing(item, recipes).map(({ recipe, quality }) => [recipe.name, quality]));
}
/** 只看要求品质的那些菜 */
const marked = (res) => Object.fromEntries(Object.entries(res).filter(([, q]) => q));

// 6 个物品。旧规则（必须同色）下，它们都有菜因为“品质不符”不列。
// gained：金色物品在新规则（及以上）下多列出的菜：这些菜放它的槽位要求紫色，金色够格，标“紫”（显示“至少紫色”）。
// dropped：新规则下仍然不列的菜（物品品质低于要求，如普通的花放不进要求紫色鲜花的槽位）。
// marked：靠带品质要求的槽位对上的菜和要求的品质（取对上的槽位里最低的要求）。count：一共几道菜。
const CASES = [
  { id: '瑰黄果王黄瓜', quality: '金', count: 33, gained: ['健康金玉沙拉', '冬虫夏草煲', '时蔬烧烤派对', '珍蔬麦饮'], dropped: [],
    marked: { 梦幻舒身沙拉: '金', 梦幻锦绣香蔬宴: '金', 健康金玉沙拉: '紫', 冬虫夏草煲: '紫', 时蔬烧烤派对: '紫', 珍蔬麦饮: '紫' },
    plain: ['果蔬沙拉', '炒鲜蔬'] },
  { id: '瑰黄果王草莓', quality: '金', count: 35, gained: ['四时蔬果汤', '漫香果麦奶', '潮汐优格', '琉璃水果派', '百果甜甜圈', '竹香苹果冰', '莓莓花乳'], dropped: [],
    marked: { 梦幻水果烤虾拼盘: '金', 梦幻草莓奶蛋糕: '金', 四时蔬果汤: '紫', 漫香果麦奶: '紫', 潮汐优格: '紫', 琉璃水果派: '紫', 百果甜甜圈: '紫', 竹香苹果冰: '紫', 莓莓花乳: '紫' },
    plain: ['草莓奶蛋糕', '和煦花果茶'] },
  // 露营方便烤鱼：一个槽位要紫色鱼、一个槽位只要鱼，所以不标品质
  { id: '月亮鱼', quality: '金', count: 20, gained: ['果酥烤鱼', '果香鱼壶', '炙鱼烤虾贝', '鲜笃鱼汤'], dropped: [],
    marked: { 梦幻三仙过海鱼: '金', 梦幻鱼鲜寿司: '金', 果酥烤鱼: '紫', 果香鱼壶: '紫', 炙鱼烤虾贝: '紫', 鲜笃鱼汤: '紫' },
    plain: ['露营方便烤鱼', '握鱼大手卷'] },
  // 12-10 起龙虾都在“海鲜”里（在游戏里确认过）：多了 9 道用海鲜的菜，其中 4 道要求紫色海鲜
  { id: '紫礁螯虾', quality: '金', count: 16, gained: ['辣龙虾过海', '鲜风龙虾锅', '海岸风情烤串', '海烩焗饭', '海鲜大铺面', '轰炸大菇肉'], dropped: [],
    marked: { 梦幻奇迹蒜龙虾: '金', 辣龙虾过海: '紫', 鲜风龙虾锅: '紫', 海岸风情烤串: '紫', 海烩焗饭: '紫', 海鲜大铺面: '紫', 轰炸大菇肉: '紫' },
    plain: ['番茄龙虾汤'] },
  { id: '黄雏菊', quality: '普通', count: 6, gained: [], dropped: ['甜瓜珍色花茶'], marked: {}, plain: ['和煦花果茶', '花香蜜瓜派'] },
  { id: '紫矮牵牛', quality: '普通', count: 6, gained: [], dropped: ['甜瓜珍色花茶'], marked: {}, plain: ['天然沙拉', '莓莓花乳'] },
];

test.describe('能做的菜要看品质', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== '电脑横屏', '纯函数，和视口无关，只跑一次');
  });

  for (const c of CASES) {
    test(`${c.id}（${c.quality}）`, () => {
      expect(byId.get(c.id).quality).toBe(c.quality);
      const res = using(c.id);
      for (const name of c.gained) expect(res[name], `${name} 要求紫色，金色物品够格`).toBe('紫');
      for (const name of c.dropped) expect(res, `${name} 要求的品质比它高，不该列出`).not.toHaveProperty(name);
      expect(marked(res)).toEqual(c.marked);
      for (const name of c.plain) expect(res[name], `${name} 有不要求品质的槽位`).toBeNull();
      expect(Object.keys(res)).toHaveLength(c.count);
    });
  }

  test('一般档作物：番茄是蓝色，要求紫色、金色番茄或蔬菜的菜都不列', () => {
    expect(byId.get('番茄').quality).toBe('蓝');
    const res = using('番茄');
    for (const name of ['时蔬烧烤派对', '番笋红宋汤', '梦幻番茄汤汁面', '冬虫夏草煲', '珍蔬麦饮', '梦幻锦绣香蔬宴']) {
      expect(res).not.toHaveProperty(name);
    }
    expect(marked(res)).toEqual({});
    expect(res['番茄龙虾汤']).toBeNull();
    expect(Object.keys(res)).toHaveLength(35);
  });

  test('大类：蔬菜列出要求紫色、金色蔬菜的菜，并标出品质', () => {
    const res = using('蔬菜');
    expect(marked(res)).toEqual({ 冬虫夏草煲: '紫', 珍蔬麦饮: '紫', 梦幻锦绣香蔬宴: '金' });
    expect(res['炒鲜蔬']).toBeNull();
    expect(Object.keys(res)).toHaveLength(28);
  });

  test('fitsSlot：options 点名的不看品质；没有品质要求时规则不变', () => {
    const it = { id: '甲', kind: '物品', groups: ['蔬菜'], quality: '普通' };
    const slot = (o) => ({ group: null, quality: null, options: [], ...o });
    expect(fitsSlot(it, slot({ group: '蔬菜', quality: '紫', options: ['甲'] }))).toBe(true);
    expect(fitsSlot(it, slot({ group: '蔬菜', quality: '紫' }))).toBe(false);
    expect(fitsSlot(it, slot({ group: '蔬菜', quality: '普通' }))).toBe(true);
    expect(fitsSlot(it, slot({ group: '蔬菜', quality: '蓝' }))).toBe(false);
    expect(fitsSlot(it, slot({ group: '蔬菜' }))).toBe(true);
    expect(fitsSlot(it, slot({ group: '甲' }))).toBe(true);
    expect(fitsSlot(it, slot({ group: '水果' }))).toBe(false);
    expect(fitsSlot(it, slot({}))).toBe(false);
  });

  test('fitsSlot：品质等于或高于要求才算；没有品质资料的放不进有要求的槽位', () => {
    const levels = [null, ...QUALITIES];
    for (const [i, have] of levels.entries()) {
      for (const [j, need] of QUALITIES.entries()) {
        const it = { id: '甲', kind: '物品', groups: ['鱼'], quality: have };
        expect(fitsSlot(it, { group: '鱼', quality: need, options: [] }), `${have ?? '没有品质'} 放进要求 ${need} 的槽位`).toBe(have != null && i - 1 >= j);
      }
    }
    // 正式数据：金色的月亮鱼能放进要求紫色鱼的槽位；紫色的大黄鱼放不进要求金色鱼的槽位
    const purpleFish = recipes.find((r) => r.name === '果酥烤鱼').slots.find((s) => s.group === '鱼');
    expect(purpleFish.quality).toBe('紫');
    expect(fitsSlot(byId.get('月亮鱼'), purpleFish)).toBe(true);
    const goldFish = recipes.flatMap((r) => r.slots).find((s) => s.group === '鱼' && s.quality === '金' && !s.options.includes('大黄鱼'));
    expect(byId.get('大黄鱼').quality).toBe('紫');
    expect(fitsSlot(byId.get('大黄鱼'), goldFish)).toBe(false);
    expect(fitsSlot(byId.get('大黄鱼'), purpleFish)).toBe(true);
  });

  test('recipesUsing：只靠带要求的槽位对上时，quality 取对上的槽位里最低的要求', () => {
    const it = { id: '甲', kind: '物品', groups: ['鱼'], quality: '金' };
    const r = (...qs) => ({ name: qs.join('+'), slots: qs.map((q) => ({ group: '鱼', quality: q, options: [] })) });
    const got = recipesUsing(it, [r('金', '紫'), r('紫', '金'), r('金'), r('紫', null)]).map((x) => x.quality);
    expect(got).toEqual(['紫', '紫', '金', null]);
  });

  test('品质要求的短写法：最高一档写“需金色”，其余写“至少某色”', () => {
    expect(QUALITIES.map(qualityNeed)).toEqual(['至少普通', '至少蓝色', '至少紫色', '需金色']);
  });
});
