// 菜谱页的筛选面板（页面部分）。筛选规则本身在 recipe-filter.spec.mjs 里单测；这里测控件、网址、显示。
// 期望的菜数用 js/recipe-filter.js 对着正式数据算（规则的正确性由单测保证），页面显示要和它一致。
// 设了 SHOTS_DIR 时另外截图（只在手机竖屏、电脑横屏）：<视口>-筛选-<名字>.png。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { watchErrors, expectNoHScroll, expectHitArea, expectFullyShown, params } from './helpers.mjs';
import { filterIndex, filterRecipes, normalizeFilter, emptyFilter } from '../../js/recipe-filter.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const recipes = read('recipes');
const items = read('items');
const idx = filterIndex(items, recipes);
/** 条件 f 命中的菜名（按数据顺序）。 */
const expected = (f) => {
  const { ids } = filterRecipes(recipes, idx, normalizeFilter({ ...emptyFilter(), ...f }, idx));
  return recipes.filter((r) => !ids || ids.has(r.id)).map((r) => r.name);
};

const DIR = process.env.SHOTS_DIR;
const url = (p) => `recipes.html?${new URLSearchParams(p)}`;
const cards = (page) => page.locator('details.rcp:visible');
const shownNames = (page) => cards(page).locator('.nm').allTextContents();
const toggle = (page) => page.locator('.flt-tog');
const panel = (page) => page.locator('#rcp-flt');
const count = (page) => page.locator('.flt-count');
const select = (page) => page.getByRole('combobox', { name: '食材' });
const chip = (page, group, text) => page.getByRole('group', { name: group }).getByRole('button', { name: text, exact: true });
const clearBtn = (page) => page.getByRole('button', { name: '清空筛选' });
const sorted = (a) => [...a].sort();

/** 打开页面，等菜谱画出来；面板收着时点开。 */
async function openPanel(page) {
  await expect(page.locator('details.rcp').first()).toBeAttached();
  if ((await toggle(page).getAttribute('aria-expanded')) === 'false') await toggle(page).click();
  await expect(panel(page)).toBeVisible();
}

const SMALL = ['手机竖屏', '手机横屏'];

test('默认：手机上面板收起，菜谱在第一屏；平板、电脑上展开，菜谱也在第一屏', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto('recipes.html');
  await expect(page.locator('details.rcp')).toHaveCount(recipes.length);
  const small = SMALL.includes(info.project.name);
  await expect(toggle(page)).toHaveAttribute('aria-expanded', String(!small));
  await expect(panel(page)).toBeVisible({ visible: !small });
  // 没有条件：不显示命中数、角标和清空
  await expect(count(page)).toHaveText('');
  await expect(toggle(page).locator('.n')).toBeHidden();
  await expect(clearBtn(page)).toBeHidden();
  // 第一道菜完整露在第一屏（顶栏下面、屏幕底边或底部导航上面）
  await expectFullyShown(page, cards(page).first().locator('summary'), '第一道菜');
  await expectHitArea(toggle(page));
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('折叠、展开：点“筛选”切换，aria-expanded 跟着变；收起时角标写生效的条件数', async ({ page }) => {
  await page.goto(url({ mat: '海鱼', qual: '紫', diff: '简单' }));
  await openPanel(page);
  await toggle(page).click();
  await expect(panel(page)).toBeHidden();
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle(page).locator('.n')).toHaveText('3');
  await expect(toggle(page)).toHaveAccessibleName(/筛选.*3 个条件/);
  await expect(count(page)).toHaveText(`共 ${expected({ mat: '海鱼', qual: '紫', diff: ['简单'] }).length} 道`);
  await toggle(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
});

test('用控件选“海鱼 + 紫”：“能放的菜”“点名要的菜”两种范围（口径），命中数、菜、网址都对', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('recipes.html');
  await openPanel(page);
  // 没选食材时不显示稀有度和范围
  await expect(page.getByRole('group', { name: '稀有度' })).toBeHidden();
  await expect(page.getByRole('group', { name: '范围' })).toBeHidden();
  await select(page).selectOption('海鱼');
  await chip(page, '稀有度', '紫').click();
  await expect(chip(page, '稀有度', '紫')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, '范围', '能放的菜')).toHaveAttribute('aria-pressed', 'true'); // 默认范围：能放的菜（内部值“可放”）
  const fit = expected({ mat: '海鱼', qual: '紫' });
  await expect(count(page)).toHaveText(`共 ${fit.length} 道`);
  expect(sorted(await shownNames(page))).toEqual(sorted(fit));
  expect(params(page)).toEqual({ mat: '海鱼', qual: '紫' });

  await chip(page, '范围', '点名要的菜').click();
  const need = expected({ mat: '海鱼', qual: '紫', mode: '必需' });
  await expect(count(page)).toHaveText(`共 ${need.length} 道`);
  expect(await shownNames(page)).toEqual(need);
  expect(params(page)).toEqual({ mat: '海鱼', qual: '紫', mode: '必需' });
  // 再点一次已选的稀有度：取消
  await chip(page, '稀有度', '紫').click();
  await expect(chip(page, '稀有度', '紫')).toHaveAttribute('aria-pressed', 'false');
  expect(params(page)).toEqual({ mat: '海鱼', mode: '必需' });
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('多选：同一项里是“或”，跨项是“且”；空的节不显示', async ({ page }) => {
  await page.goto('recipes.html');
  await openPanel(page);
  await chip(page, '难度', '简单').click();
  await chip(page, '难度', '宴客').click();
  await chip(page, '厨具', '烤箱').click();
  const want = expected({ diff: ['简单', '宴客'], ware: ['烤箱'] });
  await expect(count(page)).toHaveText(`共 ${want.length} 道`);
  expect(sorted(await shownNames(page))).toEqual(sorted(want));
  expect(params(page)).toEqual({ diff: '简单,宴客', ware: '烤箱' });
  await expect(page.locator('.rcp-secs > section:visible h2')).toHaveText(['简单', '宴客']);
});

test('网址重开：条件、控件状态、结果都一样；和 ?q= 共存', async ({ page }) => {
  const f = { mat: '海鱼', qual: '紫', diff: ['简单', '招牌'], ware: ['煮锅'] };
  await page.goto('recipes.html');
  await openPanel(page);
  await select(page).selectOption('海鱼');
  await chip(page, '稀有度', '紫').click();
  await chip(page, '难度', '简单').click();
  await chip(page, '难度', '招牌').click();
  await chip(page, '厨具', '煮锅').click();
  await page.getByRole('searchbox', { name: '搜索菜谱' }).fill('鱼');
  const before = await shownNames(page);
  const link = page.url();
  expect(params(page)).toEqual({ q: '鱼', mat: '海鱼', qual: '紫', diff: '简单,招牌', ware: '煮锅' });

  await page.goto('about:blank');
  await page.goto(link);
  await openPanel(page);
  await expect(page.getByRole('searchbox', { name: '搜索菜谱' })).toHaveValue('鱼');
  await expect(select(page)).toHaveValue('海鱼');
  await expect(chip(page, '稀有度', '紫')).toHaveAttribute('aria-pressed', 'true');
  for (const d of ['简单', '招牌']) await expect(chip(page, '难度', d)).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, '难度', '宴客')).toHaveAttribute('aria-pressed', 'false');
  await expect(chip(page, '厨具', '煮锅')).toHaveAttribute('aria-pressed', 'true');
  expect(await shownNames(page)).toEqual(before);
  expect(sorted(before)).toEqual(sorted(expected(f).filter((n) => n.includes('鱼'))));
});

test('和菜名搜索叠加：搜索词在筛选结果里再过滤；搜到唯一一道直接展开', async ({ page }) => {
  await page.goto(url({ mat: '海鱼', qual: '紫', mode: '必需' }));
  await expect(cards(page)).toHaveCount(1);
  const box = page.getByRole('searchbox', { name: '搜索菜谱' });
  await box.fill('汤');
  // 必需只有一道菜，名字里没有“汤”：没有找到
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByText('没有找到')).toBeVisible();
  await expect(count(page)).toHaveText('共 0 道');
  // 换成可放：名字带“汤”的海鱼菜
  await page.goto(url({ q: '汤', mat: '海鱼', qual: '紫' }));
  const want = expected({ mat: '海鱼', qual: '紫' }).filter((n) => n.includes('汤'));
  expect(want.length).toBeGreaterThan(1);
  await expect(cards(page)).toHaveCount(want.length);
  expect(sorted(await shownNames(page))).toEqual(sorted(want));
  await expect(count(page)).toHaveText(`共 ${want.length} 道`);
  // 搜一个筛选结果外的完整菜名：不出现
  const outside = recipes.find((r) => !expected({ mat: '海鱼', qual: '紫' }).includes(r.name) && r.slots.length);
  await box.fill(outside.name);
  await expect(cards(page).locator('.nm', { hasText: new RegExp(`^${outside.name}$`) })).toHaveCount(0);
  // 搜筛选结果里的完整菜名：直接展开，网址同时带搜索词和筛选条件
  await box.fill(want[0]);
  await expect(page.locator('details.rcp[open] .nm')).toHaveText(want[0]);
  expect(params(page)).toEqual({ q: want[0], mat: '海鱼', qual: '紫' });
});

test('点开一道菜：网址的 q 换成菜名，筛选条件留着', async ({ page }) => {
  await page.goto(url({ mat: '海鱼', qual: '紫', mode: '必需' }));
  await cards(page).first().locator('summary').click();
  await expect(page.locator('details.rcp[open]')).toHaveCount(1);
  expect(params(page)).toEqual({ q: '炙鱼烤虾贝', mat: '海鱼', qual: '紫', mode: '必需' });
});

test('清空筛选：条件全部取消，菜名搜索保留；焦点回到“筛选”按钮', async ({ page }) => {
  await page.goto(url({ q: '鱼', mat: '海鱼', qual: '金', diff: '招牌' }));
  await openPanel(page);
  await expect(clearBtn(page)).toBeVisible();
  await expectHitArea(clearBtn(page));
  await clearBtn(page).click();
  expect(params(page)).toEqual({ q: '鱼' });
  await expect(select(page)).toHaveValue('');
  // 按下的按钮只剩默认的“能放的菜”，它随稀有度、范围两行一起隐藏（没选食材）
  await expect(page.locator('#rcp-flt [aria-pressed="true"]:visible')).toHaveCount(0);
  await expect(page.getByRole('group', { name: '范围' })).toBeHidden();
  await expect(clearBtn(page)).toBeHidden();
  await expect(toggle(page)).toBeFocused();
  await expect(cards(page)).toHaveCount(expected({}).filter((n) => n.includes('鱼')).length);
  // 搜索框也清掉：全部菜谱，命中数不显示
  await page.getByRole('searchbox', { name: '搜索菜谱' }).fill('');
  await expect(cards(page)).toHaveCount(recipes.length);
  await expect(count(page)).toHaveText('');
  expect(params(page)).toEqual({});
});

test('资料里没有这一档：选了稀有度而食材没有这一档的品质资料，写“资料里没有紫色的蘑菇”，不显示“0 道”', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(url({ mat: '蘑菇', qual: '紫' }));
  await expect(page.locator('details.rcp')).toHaveCount(recipes.length);
  // 只在第一行的命中数位置（一直在的实时区域）写这句话，列表区不再写一遍；没有“暂无资料”这种说法
  await expect(count(page)).toHaveText('资料里没有紫色的蘑菇');
  await expect(count(page)).toHaveAttribute('role', 'status');
  await expect(page.getByText('资料里没有紫色的蘑菇')).toHaveCount(1);
  await expect(page.locator('#rcp-out')).not.toContainText('资料里没有');
  await expect(page.locator('.rcp-gap')).toHaveCount(0);
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByText('没有找到')).toBeHidden();
  await expect(page.locator('main')).not.toContainText('0 道');
  // 换成“点名要的菜”：菜谱的要求是知道的，照常显示（这里是 0 道，写“没有找到”）
  await openPanel(page);
  await chip(page, '范围', '点名要的菜').click();
  await expect(page.getByText('资料里没有')).toHaveCount(0);
  await expect(count(page)).toHaveText(`共 ${expected({ mat: '蘑菇', qual: '紫', mode: '必需' }).length} 道`);
  // 取消稀有度：恢复成菜
  await chip(page, '范围', '能放的菜').click();
  await chip(page, '稀有度', '紫').click();
  await expect(cards(page)).toHaveCount(expected({ mat: '蘑菇' }).length);
  // “普通”那档不加“色”（荤菜没有列成员）
  await page.goto(url({ mat: '荤菜', qual: '普通' }));
  await expect(count(page)).toHaveText('资料里没有普通的荤菜');
  expect(errors).toEqual([]);
});

test('不合法的网址参数安全忽略：照常列出全部菜谱', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('recipes.html?mat=不存在&qual=红&mode=随便&diff=乱写,,&ware=%E7%AB%B9%E7%AC&cat=');
  await expect(page.locator('details.rcp')).toHaveCount(recipes.length);
  await expect(cards(page)).toHaveCount(recipes.length);
  await expect(count(page)).toHaveText('');
  await expect(toggle(page).locator('.n')).toBeHidden();
  // 稀有度没有食材时不起作用
  await page.goto('recipes.html?qual=紫&diff=简单');
  await expect(cards(page)).toHaveCount(expected({ diff: ['简单'] }).length);
  await expect(toggle(page).locator('.n')).toHaveText('1');
  expect(errors).toEqual([]);
});

test('只用键盘：展开面板、选食材、按标签、清空', async ({ page }) => {
  await page.goto('recipes.html');
  await expect(page.locator('details.rcp').first()).toBeAttached();
  const box = page.getByRole('searchbox', { name: '搜索菜谱' });
  await box.focus();
  // 搜索框后面依次是：“筛选”开关
  await page.keyboard.press('Tab');
  await expect(toggle(page)).toBeFocused();
  if ((await toggle(page).getAttribute('aria-expanded')) === 'false') {
    await page.keyboard.press('Enter');
    await expect(panel(page)).toBeVisible();
  }
  await page.keyboard.press('Tab');
  await expect(select(page)).toBeFocused();
  // 下拉框：方向键换选项（第一项“不限”的下一项）
  await page.keyboard.press('ArrowDown');
  const first = idx.materials[0];
  await expect(select(page)).toHaveValue(first.id);
  expect(params(page)).toEqual({ mat: first.id });
  // 下一个是稀有度的第一个按钮“普通”，空格按下
  await page.keyboard.press('Tab');
  await expect(chip(page, '稀有度', '普通')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(chip(page, '稀有度', '蓝')).toHaveAttribute('aria-pressed', 'true');
  // 一路 Tab 到“难度 · 招牌”，回车按下
  const target = chip(page, '难度', '招牌');
  for (let i = 0; i < 12 && !(await target.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press('Tab');
  await expect(target).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(target).toHaveAttribute('aria-pressed', 'true');
  // 往回 Shift+Tab 到“清空筛选”，回车
  await clearBtn(page).focus();
  await page.keyboard.press('Enter');
  expect(params(page)).toEqual({});
  await expect(toggle(page)).toBeFocused();
});

test('展开的面板：没有横向滚动，标签按钮可点区域不小于 44×44', async ({ page }) => {
  await page.goto(url({ mat: '海鱼', qual: '紫' }));
  await openPanel(page);
  await expectNoHScroll(page);
  const btns = await page.locator('#rcp-flt button').all();
  expect(btns.length).toBe(4 + 2 + idx.difficulties.length + idx.wares.length + idx.cats.length);
  for (const b of btns) await expectHitArea(b);
  await expectHitArea(select(page));
});

// ---------- 截图（只在设了 SHOTS_DIR 时运行；手机竖屏、电脑横屏） ----------
const SHOTS = [
  ['默认', {}],
  ['海鱼紫可放', { mat: '海鱼', qual: '紫' }],
  ['海鱼紫必需', { mat: '海鱼', qual: '紫', mode: '必需' }],
  ['海鱼紫可放加简单', { mat: '海鱼', qual: '紫', diff: '简单' }],
  ['暂无资料', { mat: '蘑菇', qual: '紫' }],
];
test.describe('截图', () => {
  // 减少动态效果：展开面板时箭头不转动画，截图不会截到转了一半的箭头
  test.use({ deviceScaleFactor: DIR ? 2 : 1, reducedMotion: 'reduce' });
  for (const [label, p] of SHOTS) {
    test(`截图 筛选-${label}`, async ({ page }, info) => {
      test.skip(!DIR, '没有设 SHOTS_DIR');
      test.skip(!['手机竖屏', '电脑横屏'].includes(info.project.name), '只截手机竖屏和电脑横屏');
      await page.goto(url(p));
      await expect(page.locator('details.rcp').first()).toBeAttached();
      await page.waitForLoadState('networkidle');
      await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-筛选-${label}.png`) });
      // 手机上面板默认收起：另截一张展开的
      if (info.project.name === '手机竖屏') {
        await toggle(page).click();
        await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-筛选-${label}-展开.png`) });
      }
    });
  }
});
