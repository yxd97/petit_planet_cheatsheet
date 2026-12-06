// 单测：物品小卡“能做的菜”的判断（js/itemcard.js 的 fitsSlot、recipesUsing），对着正式数据 data/*.json。
// 纯函数，不开浏览器页面；和视口无关，只在“电脑横屏”跑一次。
// 规则：槽位有品质要求时，只有“options 里点名了它”或“group 对上且品质相同”才算；大类对上自己的 group 时不看品质。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fitsSlot, recipesUsing } from '../../js/itemcard.js';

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

// 6 个按旧规则多列了菜的物品。dropped：旧规则列了、新规则不再列的菜（槽位要求的品质和物品不符）。
// marked：新规则下靠带品质要求的槽位对上的菜和要求的品质。count：新规则下一共几道菜。
const CASES = [
  { id: '瑰黄果王黄瓜', quality: '金', count: 29,
    dropped: ['健康金玉沙拉', '冬虫夏草煲', '时蔬烧烤派对', '珍蔬麦饮'],
    marked: { 梦幻舒身沙拉: '金', 梦幻锦绣香蔬宴: '金' }, plain: ['果蔬沙拉', '炒鲜蔬'] },
  { id: '瑰黄果王草莓', quality: '金', count: 28,
    dropped: ['四时蔬果汤', '漫香果麦奶', '潮汐优格', '琉璃水果派', '百果甜甜圈', '竹香苹果冰', '莓莓花乳'],
    marked: { 梦幻水果烤虾拼盘: '金', 梦幻草莓奶蛋糕: '金' }, plain: ['草莓奶蛋糕', '和煦花果茶'] },
  // 露营方便烤鱼：一个槽位要紫色鱼、一个槽位只要鱼，所以还能做，也不标品质
  { id: '月亮鱼', quality: '金', count: 16,
    dropped: ['果酥烤鱼', '果香鱼壶', '炙鱼烤虾贝', '鲜笃鱼汤'],
    marked: { 梦幻三仙过海鱼: '金', 梦幻鱼鲜寿司: '金' }, plain: ['露营方便烤鱼', '握鱼大手卷'] },
  { id: '紫礁螯虾', quality: '金', count: 5,
    dropped: ['辣龙虾过海', '鲜风龙虾锅'],
    marked: { 梦幻奇迹蒜龙虾: '金' }, plain: ['番茄龙虾汤'] },
  { id: '黄雏菊', quality: '普通', count: 6, dropped: ['甜瓜珍色花茶'], marked: {}, plain: ['和煦花果茶', '花香蜜瓜派'] },
  { id: '紫矮牵牛', quality: '普通', count: 6, dropped: ['甜瓜珍色花茶'], marked: {}, plain: ['天然沙拉', '莓莓花乳'] },
];

test.describe('能做的菜要看品质', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== '电脑横屏', '纯函数，和视口无关，只跑一次');
  });

  for (const c of CASES) {
    test(`${c.id}（${c.quality}）`, () => {
      expect(byId.get(c.id).quality).toBe(c.quality);
      const res = using(c.id);
      for (const name of c.dropped) expect(res, `${name} 要求的品质不符，不该列出`).not.toHaveProperty(name);
      expect(marked(res)).toEqual(c.marked);
      for (const name of c.plain) expect(res[name], `${name} 有不要求品质的槽位`).toBeNull();
      expect(Object.keys(res)).toHaveLength(c.count);
    });
  }

  test('普通食材：番茄没有品质，要求紫色、金色番茄或蔬菜的菜都不列', () => {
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
    expect(fitsSlot(it, slot({ group: '蔬菜' }))).toBe(true);
    expect(fitsSlot(it, slot({ group: '甲' }))).toBe(true);
    expect(fitsSlot(it, slot({ group: '水果' }))).toBe(false);
    expect(fitsSlot(it, slot({}))).toBe(false);
  });
});
