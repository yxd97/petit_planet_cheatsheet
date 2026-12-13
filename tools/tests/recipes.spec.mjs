// 菜谱页 recipes.html。对着正式数据 data/*.json，期望值都从数据里读。
// 设了 SHOTS_DIR 时另外截图（渲染验收用）：<视口>-菜谱-<名字>.png。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { watchErrors, expectNoHScroll, expectHitArea, params, startComposing, endComposing } from './helpers.mjs';
import { uncertainText } from '../../js/util.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const recipes = read('recipes');
const items = read('items');
const names = read('names');
const itemName = new Map(items.map((it) => [it.id, it.name]));

const allKeys = (r) => [r.name, ...r.aliases, ...names.filter((n) => n.type === '菜谱' && n.name === r.name).flatMap((n) => n.aliases)];
/** 输入 name 只会命中这一道菜：它不是别的菜名或别名的一部分。 */
const unique = (r) => recipes.every((o) => o === r || allKeys(o).every((k) => !k.includes(r.name)));

const WITH_STAMINA = recipes.find((r) => r.stamina != null && r.slots.length && unique(r));
const NO_STAMINA = recipes.find((r) => r.stamina == null && unique(r));
const UNCERTAIN = recipes.find((r) => r.uncertain && unique(r));
const NO_SLOTS = recipes.find((r) => !r.slots.length && unique(r));
const WITH_QUALITY = recipes.find((r) => r.slots.some((s) => s.quality) && unique(r));
const ALIAS = recipes.flatMap((r) => allKeys(r).slice(1).map((alias) => ({ r, alias })))[0];
// 备注里讲出处的话（“体力值 / 难度取自玩家攻略图……”、括号里的“玩家攻略图……”）不显示
const SOURCE_NOTE = /^(体力值|难度)取自玩家攻略图/;
const SOURCE_PAREN = /（玩家攻略图[^）]*）/;
// 有固定槽位、又带备注（不是讲出处的）的菜：备注全部显示
const WITH_NOTE = recipes.find((r) => r.slots.length && r.notes.some((n) => !SOURCE_NOTE.test(n) && !SOURCE_PAREN.test(n)) && unique(r));
// 备注只有讲出处的话的菜：不显示“备注”一栏
const ONLY_SOURCE_NOTE = recipes.find((r) => r.slots.length && r.notes.length && r.notes.every((n) => SOURCE_NOTE.test(n)) && unique(r));
// 备注括号里交代出处的菜：括号去掉，前面的话照常显示
const PAREN_NOTE = recipes.find((r) => r.slots.length && r.notes.some((n) => SOURCE_PAREN.test(n)) && unique(r));

const DIR = process.env.SHOTS_DIR;
const q = (name) => `recipes.html?q=${encodeURIComponent(name)}`;
const cards = (page) => page.locator('details.rcp:visible');
const opened = (page) => page.locator('details.rcp[open]');
/** 展开的菜里某一栏（dt 文字为 name）的内容 dd。 */
const field = (page, name) => opened(page).locator('dt', { hasText: name }).locator('xpath=following-sibling::dd[1]');

test('选出的测试用菜都在数据里', () => {
  for (const r of [WITH_STAMINA, NO_STAMINA, UNCERTAIN, NO_SLOTS, WITH_QUALITY, WITH_NOTE, ONLY_SOURCE_NOTE, PAREN_NOTE]) expect(r).toBeTruthy();
  expect(ALIAS).toBeTruthy();
});

test('空搜索：列出全部菜谱，按节分组，无报错、无横向滚动、图标都加载成功', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('recipes.html');
  await expect(page.locator('details.rcp')).toHaveCount(recipes.length);
  await expect(cards(page)).toHaveCount(recipes.length);
  await expect(opened(page)).toHaveCount(0);
  // 每节的菜数加起来等于总数；“简单”节的菜数和数据一致
  const secCounts = await page.locator('.rcp-secs section').evaluateAll((ss) => ss.map((s) => s.querySelectorAll('details.rcp').length));
  expect(secCounts.reduce((a, b) => a + b, 0)).toBe(recipes.length);
  await expect(page.locator('[data-sec="简单"] details.rcp')).toHaveCount(recipes.filter((r) => r.difficulty === '简单').length);
  // 紧凑一行：菜名、厨具、体力
  const row = page.locator('details.rcp', { has: page.locator('.nm', { hasText: new RegExp(`^${WITH_STAMINA.name}$`) }) });
  await expect(row.locator('summary')).toContainText(WITH_STAMINA.cookware);
  await expect(row.locator('.power')).toHaveText(`体力 ${WITH_STAMINA.stamina}`);

  // 图标是懒加载的：改成立即加载，全部 165 张都要真的显示出来
  await page.locator('details.rcp img').evaluateAll((imgs) => imgs.forEach((i) => { i.loading = 'eager'; }));
  await expect.poll(() => page.locator('details.rcp img').evaluateAll((imgs) => imgs.filter((i) => !(i.complete && i.naturalWidth > 0)).length),
    { timeout: 15_000 }).toBe(0);
  await page.waitForLoadState('networkidle');
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('搜完整菜名只出 1 条，直接展开，显示数据里的体力值', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('recipes.html');
  await expect(page.locator('details.rcp')).toHaveCount(recipes.length);
  await page.getByRole('searchbox', { name: '搜索菜谱' }).fill(WITH_STAMINA.name);
  await expect(cards(page)).toHaveCount(1);
  await expect(opened(page)).toHaveCount(1);
  await expect(opened(page).locator('.nm')).toHaveText(WITH_STAMINA.name);
  await expect(opened(page).locator('.power')).toHaveText(`体力 ${WITH_STAMINA.stamina}`);
  await expect(field(page, '食材').locator('li')).toHaveCount(WITH_STAMINA.slots.length);
  expect(params(page).q).toBe(WITH_STAMINA.name);
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('只输菜名的一部分也能搜到', async ({ page }) => {
  await page.goto('recipes.html');
  const part = WITH_STAMINA.name.slice(1, 3);
  const want = recipes.filter((r) => allKeys(r).some((k) => k.includes(part))).length;
  await page.getByRole('searchbox', { name: '搜索菜谱' }).fill(part);
  await expect(cards(page)).toHaveCount(want);
  await expect(cards(page).locator('.nm', { hasText: new RegExp(`^${WITH_STAMINA.name}$`) })).toHaveCount(1);
});

test('搜别名能搜到这道菜', async ({ page }) => {
  await page.goto('recipes.html');
  await page.getByRole('searchbox', { name: '搜索菜谱' }).fill(ALIAS.alias);
  await expect(cards(page).locator('.nm', { hasText: new RegExp(`^${ALIAS.r.name}$`) })).toHaveCount(1);
});

test('梦幻海胆丛林筵：食材 4 项，最后一项是“海胆 需金色”；搜“海胆”能搜到这道菜', async ({ page }) => {
  const errors = watchErrors(page);
  const r = recipes.find((x) => x.name === '梦幻海胆丛林筵');
  expect(r.slots.map((s) => s.need)).toEqual(['蔬菜', '水果', '土豆', '金色海胆']);
  await page.goto(q(r.name));
  const slots = field(page, '食材').locator('li');
  await expect(slots).toHaveCount(4);
  await expect(slots.nth(3).locator('.lnk')).toHaveText('海胆');
  await expect(slots.nth(3)).toContainText('需金色');
  await page.goto('recipes.html');
  await page.getByRole('searchbox', { name: '搜索菜谱' }).fill('海胆');
  await expect(cards(page).locator('.nm', { hasText: /^梦幻海胆丛林筵$/ })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('搜不到时写“没有找到”，清空后恢复全部', async ({ page }) => {
  await page.goto('recipes.html');
  const box = page.getByRole('searchbox', { name: '搜索菜谱' });
  await box.fill('不存在的菜名甲乙丙');
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByText('没有找到')).toBeVisible();
  await box.fill('');
  await expect(cards(page)).toHaveCount(recipes.length);
  expect(params(page).q).toBeUndefined();
});

test('?q=菜名 打开后直接看到展开的配方', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(q(WITH_QUALITY.name));
  await expect(page.getByRole('searchbox', { name: '搜索菜谱' })).toHaveValue(WITH_QUALITY.name);
  await expect(opened(page)).toHaveCount(1);
  await expect(opened(page).locator('.nm')).toHaveText(WITH_QUALITY.name);
  await expect(field(page, '食材')).toBeVisible();
  // 带品质要求的槽位：“稻米 · 至少紫色”（该品质及以上都能放）；要求金色的写“需金色”
  const slots = field(page, '食材').locator('li');
  await expect(slots).toHaveCount(WITH_QUALITY.slots.length);
  for (const [i, s] of WITH_QUALITY.slots.entries()) {
    await expect(slots.nth(i).locator('.lnk')).toHaveText(itemName.get(s.group));
    if (s.quality) await expect(slots.nth(i)).toContainText(s.quality === '金' ? '需金色' : `至少${s.quality}色`);
    else await expect(slots.nth(i)).not.toContainText(/需|至少/);
    // 数量为 1 不标，大于 1 才标“×N”
    if (s.count > 1) await expect(slots.nth(i)).toContainText(`×${s.count}`);
    else await expect(slots.nth(i)).not.toContainText('×');
  }
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('点开一道菜，网址变成能分享的 ?q=菜名；收起后恢复', async ({ page }) => {
  await page.goto('recipes.html');
  const row = page.locator('details.rcp', { has: page.locator('.nm', { hasText: new RegExp(`^${WITH_STAMINA.name}$`) }) });
  await row.locator('summary').click();
  await expect(row).toHaveAttribute('open', '');
  await expect(row.locator('.rcp-body')).toBeVisible();
  expect(params(page).q).toBe(WITH_STAMINA.name);
  await row.locator('summary').click();
  await expect(row).not.toHaveAttribute('open', '');
  expect(params(page).q).toBeUndefined();
});

test('点槽位的食材，弹出物品小卡', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(q(WITH_STAMINA.name));
  const slot = WITH_STAMINA.slots[0];
  const link = field(page, '食材').locator(`a[data-item="${slot.group}"]`).first();
  await expectHitArea(link);
  await link.click();
  const card = page.locator('dialog.itemcard');
  await expect(card).toBeVisible();
  await expect(card.locator('h2')).toContainText(itemName.get(slot.group));
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
});

// 体力值是按食材和厨具对上的菜（攻略图上卡片的菜名是别的菜）：备注不显示，所以要标“待确认”并写明原因
test('体力值是推定的菜：标“待确认”，原因写在标题下面', async ({ page }) => {
  const r = recipes.find((x) => x.id === '梦幻蒜蓉海鲜咖');
  expect(r.uncertain).toBe(true);
  await page.goto(q(r.name));
  const card = page.locator(`details.rcp[data-id="${r.id}"]`);
  await expect(card).toHaveAttribute('open', '');
  await expect(card.locator('summary .tag.warn')).toHaveText('待确认');
  await expect(card.locator('summary .ttl .lab').last()).toHaveText(uncertainText(r.uncertain_note));
  await expect(card.locator('summary .ttl .lab').last()).toHaveText(/^体力：/);
});

test('体力为空的菜显示“暂无资料”', async ({ page }) => {
  await page.goto(q(NO_STAMINA.name));
  await expect(opened(page).locator('.power')).toHaveText('体力 暂无资料');
});

test('标了 uncertain 的菜显示“待确认”', async ({ page }) => {
  await page.goto(q(UNCERTAIN.name));
  await expect(opened(page).locator('.tag.warn')).toHaveText('待确认');
  // 不带 uncertain 的菜没有这个标签
  await page.goto(q(WITH_STAMINA.name));
  await expect(opened(page).locator('.tag.warn')).toHaveCount(0);
});

// 难度已确认是招牌的菜：落在“招牌”一节，不带“待确认”；没有菜的节（如“其他”）不显示
test('蘑菇果蔬烤串在“招牌”一节，不带“待确认”；页面上没有空的节', async ({ page }) => {
  const r = recipes.find((x) => x.id === '蘑菇果蔬烤串');
  expect(r.difficulty).toBe('招牌');
  expect(r.uncertain).toBeFalsy();
  await page.goto('recipes.html');
  await expect(page.locator('details.rcp')).toHaveCount(recipes.length);
  const row = page.locator(`[data-sec="招牌"] details.rcp[data-id="${r.id}"]`);
  await expect(row).toHaveCount(1);
  await expect(row.locator('.tag.warn')).toHaveCount(0);
  await expect(page.locator('[data-sec="其他"]')).toHaveCount(0);
  const secCounts = await page.locator('.rcp-secs section').evaluateAll((ss) => ss.map((s) => s.querySelectorAll('details.rcp').length));
  expect(secCounts.every((n) => n > 0)).toBe(true);
  // 搜这道菜：展开后标题下写着“招牌”，没有“待确认”
  await page.goto(q(r.name));
  const card = page.locator(`details.rcp[data-id="${r.id}"]`);
  await expect(card).toHaveAttribute('open', '');
  await expect(card.locator('summary .ttl .lab').first()).toContainText('招牌');
  await expect(card.locator('summary')).not.toContainText('待确认');
});

test('没有固定槽位的菜：显示做法说明，不显示食材清单', async ({ page }) => {
  await page.goto(q(NO_SLOTS.name));
  await expect(opened(page)).toHaveCount(1);
  await expect(field(page, '食材')).toHaveCount(0);
  for (const n of NO_SLOTS.notes) await expect(field(page, '做法')).toContainText(n);
});

test('有食材槽位的菜：备注全部显示', async ({ page }) => {
  await page.goto(q(WITH_NOTE.name));
  await expect(opened(page)).toHaveCount(1);
  for (const n of WITH_NOTE.notes) await expect(field(page, '备注')).toContainText(n);
});

test('备注里讲出处的话不显示：整条讲出处的不显示，括号里的出处去掉', async ({ page }) => {
  await page.goto(q(ONLY_SOURCE_NOTE.name));
  await expect(opened(page)).toHaveCount(1);
  await expect(opened(page).locator('dt', { hasText: '备注' })).toHaveCount(0);
  await expect(opened(page)).not.toContainText('玩家攻略图');
  await page.goto(q(PAREN_NOTE.name));
  await expect(opened(page)).toHaveCount(1);
  const want = PAREN_NOTE.notes.filter((n) => !SOURCE_NOTE.test(n)).map((n) => n.replace(SOURCE_PAREN, ''));
  await expect(field(page, '备注').locator('p')).toHaveText(want);
  await expect(field(page, '备注')).not.toContainText('玩家攻略图');
});

// ---------- 截图（只在设了 SHOTS_DIR 时运行） ----------
const SHOTS = [
  ['列表', 'recipes.html', true],
  ['展开', q(WITH_STAMINA.name), false],
  ['带品质', q(WITH_QUALITY.name), false],
  ['没有固定槽位', q(NO_SLOTS.name), false],
  ['待确认', q(UNCERTAIN.name), false],
  ['搜索结果', q(WITH_STAMINA.name.slice(0, 1)), false],
];
for (const [label, url, full] of SHOTS) {
  test(`截图 菜谱-${label}`, async ({ page }, info) => {
    test.skip(!DIR, '没有设 SHOTS_DIR');
    await page.goto(url);
    await page.locator('details.rcp img').evaluateAll((imgs) => imgs.forEach((i) => { i.loading = 'eager'; }));
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-菜谱-${label}.png`), fullPage: full });
  });
}
test('截图 菜谱-展开后点开小卡', async ({ page }, info) => {
  test.skip(!DIR, '没有设 SHOTS_DIR');
  await page.goto(q(WITH_QUALITY.name));
  await field(page, '食材').locator('a[data-item]').first().click();
  await page.locator('dialog.itemcard h2').waitFor();
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: path.resolve(DIR, `${info.project.name}-菜谱-小卡.png`) });
});
test.use({ deviceScaleFactor: DIR ? 2 : 1 });

// ---------- 待确认的原因、输入法组字 ----------

test('待确认的菜：原因用次要文字直接写在菜名下面，不靠悬停提示', async ({ page }) => {
  for (const r of recipes.filter((x) => x.uncertain)) {
    await page.goto(q(r.name));
    const head = page.locator(`details.rcp[data-id="${r.id}"] summary`);
    await expect(head.locator('.tag.warn')).toHaveText('待确认');
    const why = head.locator('.ttl > .lab').last();
    await expect(why).toHaveText(uncertainText(r.uncertain_note));
    await expect(why).toBeVisible();
    await expect(head.locator('[title]')).toHaveCount(0);
  }
});

test('菜谱搜索：输入法组字期间不过滤、不改网址，组字结束后再过滤', async ({ page }) => {
  await page.goto('recipes.html');
  const box = page.getByRole('searchbox', { name: '搜索菜谱' });
  await expect(cards(page)).toHaveCount(recipes.length);
  await startComposing(box, "fan'qie");
  await expect(page.locator('.rcp-empty')).toBeHidden();
  await expect(cards(page)).toHaveCount(recipes.length);
  expect(params(page)).toEqual({});
  await endComposing(box, WITH_STAMINA.name);
  await expect(cards(page)).toHaveCount(1);
  expect(params(page)).toEqual({ q: WITH_STAMINA.name });
});
