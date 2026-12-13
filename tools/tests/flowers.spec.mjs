// 花卉图鉴页 flowers.html：全部品种的系谱图、单个品种、单个花色、本页搜索、网址定位、“用途”表。四种视口都跑。
// 期望值从 data/*.json 读；路线和系谱树由 js/breeding.js 推（它本身另有单测 breeding.spec.mjs）。
// 花色大多按条件从数据里挑；写死的只有名字已经定下来的：黑绒月季、星什紫罗兰、粉月季、紫罗兰，
// 月季和风铃草两个品种的整棵树（不经过下面照着页面规则写的 speciesTrees，防止两边错到一起），
// 以及改名的明确用例（雏菊的“香槟”→“淡粉”、紫罗兰的“黑绒”→“雾绒”、大花马齿苋的“炽霞”→“绮霞”、名字待确认的“香槟美人蕉”）。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { routeFor, recipesOf, alternatives, pedigree } from '../../js/breeding.js';
import { watchErrors, expectNoHScroll, expectHitArea, params, expectFullyShown, expectOnScreen, brokenImages, startComposing, endComposing } from './helpers.mjs';
import { uncertainText, norm, matchScore } from '../../js/util.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const flowers = read('flowers');
const flowerGuides = read('flower-guides');
const guides = read('guides');
const items = read('items');
const COLORS = flowers.flatMap((s) => s.colors.map((c) => [s, c]));
const byName = new Map(COLORS.map(([s, c]) => [c.name, [s, c]]));
const QUALITIES = ['普通', '蓝', '紫', '金'];
const qText = (q) => (q === '普通' ? '普通' : `${q}品`);
const qi = (c) => QUALITIES.indexOf(c.quality);
const MAX_HITS = 12;
// “用途”表：花卉原始攻略稿里这一节的第一张表
const USES = flowerGuides.find((g) => g.id === '攻略图-杂交花先留株，再摘花')?.tables?.[0];

const url = (p) => `flowers.html?${new URLSearchParams(p)}`;
const answer = (page) => page.locator('#answer');
const charts = (page) => page.locator('#fl-body article.chart');
const chip = (page, sp) => page.locator(`#fl-chips button[data-species="${sp.id}"]`);
const allChip = (page) => page.locator('#fl-chips button[data-all]');
const node = (scope, c) => scope.locator(`button.pn[data-color="${c.id}"]`);
const findBox = (page) => page.getByRole('searchbox', { name: '搜索花色' });
const hits = (page) => page.locator('#fl-hits');

// ---------- 从数据推出页面该画什么 ----------

/** 去掉 recipe，只留树的形状：{ id, ref?, kids? }，亲本待确认是 null。 */
const shape = (n) => (n == null ? null : { id: n.id, ...(n.ref ? { ref: true } : {}), ...(n.kids ? { kids: n.kids.map(shape) } : {}) });
/** 配方待确认，而且亲本都已知（亲本待确认的，节点上已经写了“待确认”，树下面不再标）。 */
const doubt = (recipe) => !!recipe?.uncertain && !recipe.parents.includes(null);
/**
 * 一棵树下面要标“待确认”的原因（不重复，按节点在页面上的先后）：
 * 树里任何一步用了待确认的配方（不只看树根）；colors 为 true（品种图）时，树上有花色本身待确认的也算。
 * 有原因才标，标一个；单花色视图把每条原因都写出来（花色本身的原因在标题下面，不在树下重复）。
 */
function treeNotes(sp, tree, colors) {
  const notes = [];
  for (const n of walk(tree)) {
    if (doubt(n.recipe)) notes.push(n.recipe.uncertain_note);
    const c = sp.colors.find((x) => x.id === n.id);
    if (colors && c.uncertain) notes.push(c.uncertain_note);
  }
  return [...new Set(notes)];
}
/** 树里的全部节点（不含待确认的空位），按页面上的先后：亲本在前，产出在后。 */
const walk = (n, out = []) => { if (n) { (n.kids ?? []).forEach((k) => walk(k, out)); out.push(n); } return out; };

/**
 * 一个品种的全部系谱树（js/flowers.js 的规则）：从“没再往下配”的花色画起，品质高的在前；
 * 前面的树展开过的花色，后面只画一个 ref 节点；一个花色的其他配法各画一棵，排在后面；
 * 最后是没画进任何一棵树的花色（如亲本待确认的品种里的普通花色），各自一个节点：图鉴要把花色列全。
 */
function speciesTrees(sp) {
  const bred = sp.colors.filter((c) => c.quality !== '普通');
  const chosen = (c) => routeFor(sp, c.id).steps.find((s) => s.child === c.id)?.recipe;
  const used = new Set(bred.flatMap((c) => chosen(c)?.parents ?? []));
  const roots = bred.filter((c) => !used.has(c.id)).sort((a, b) => qi(b) - qi(a));
  const seen = new Set();
  const trees = roots.map((c) => pedigree(sp, c.id, { seen }));
  for (const c of bred) {
    for (const { recipe } of alternatives(sp, c.id).slice(1)) trees.push(pedigree(sp, c.id, { recipe, seen }));
  }
  const drawn = new Set(trees.flatMap((t) => walk(t)).map((n) => n.id));
  for (const c of sp.colors) if (!drawn.has(c.id)) trees.push({ id: c.id });
  return trees;
}

/** 读屏软件念的步骤。 */
const stepTexts = (sp, route) => route.steps.map((s) =>
  `${s.parents.map((p) => p ?? '待确认').join(' + ')} → ${s.child}（${qText(sp.colors.find((c) => c.id === s.child).quality)}）`);

/** 花色短名：现在的 id，加上改名前的短名（别名形如“<旧短名><品种名>”的）。 */
const shortsOf = (sp, c) => [c.id, ...(c.aliases ?? []).filter((a) => a.endsWith(sp.name) && a !== sp.name).map((a) => a.slice(0, -sp.name.length))];
/** 本页搜索该出哪些花色：名字、别名、“花色短名 + 品种别名”里有一个匹配就算。返回 [[档次, 条目]…]，档次小的在前。 */
const ENTRIES = COLORS.map(([sp, c]) => ({ sp, c, keys: [c.name, ...(c.aliases ?? []), ...shortsOf(sp, c).flatMap((x) => (sp.aliases ?? []).map((a) => x + a))] }));
const searchModel = (q) => ENTRIES.map((e) => [matchScore(e.keys, norm(q)), e]).filter(([s]) => s >= 0).sort((a, b) => a[0] - b[0]);

// ---------- 读页面上画出来的东西 ----------

/** scope 里的每棵树：形状、树根、树下面“待确认”标签的个数、写出来的每条原因、这一段是不是排在树的下面。 */
const readTrees = (scope) => scope.locator('.tree').evaluateAll((trees) => {
  const read = (ped) => {
    const pn = ped.querySelector(':scope > .pn');
    if (pn.tagName !== 'BUTTON') return null;
    const n = { id: pn.dataset.color };
    if (pn.classList.contains('ref')) n.ref = true;
    const kids = ped.querySelector(':scope > .kids');
    if (kids) n.kids = [...kids.children].map(read);
    return n;
  };
  return trees.map((t) => {
    const ped = t.querySelector(':scope > .ped');
    const tw = t.querySelector(':scope > .tw');
    return {
      shape: read(ped),
      root: ped.querySelector(':scope > .pn').dataset.color ?? null,
      warn: t.querySelectorAll(':scope > .tw .tag.warn').length,
      why: [...t.querySelectorAll(':scope > .tw .why')].map((w) => w.textContent),
      // 整棵树里的“待确认”标签都在 .tw 里，.tw 最多一段，排在树的下面
      tags: t.querySelectorAll('.tag.warn').length,
      tws: t.querySelectorAll('.tw').length,
      below: tw ? tw.getBoundingClientRect().top >= ped.getBoundingClientRect().bottom - 0.5 && !!(ped.compareDocumentPosition(tw) & Node.DOCUMENT_POSITION_FOLLOWING) : null,
    };
  });
});

/** 一棵树下面的“待确认”：有原因才标，只标一个，排在树下面；withWhy（单花色视图）时每条原因各写一句，字段名换成中文。 */
function expectMarks(got, notes, what, { withWhy = false } = {}) {
  expect(got.warn, `${what}：树下面“待确认”标签的个数`).toBe(notes.length ? 1 : 0);
  expect(got.tags, `${what}：这棵树里“待确认”标签的总数`).toBe(notes.length ? 1 : 0);
  expect(got.tws, `${what}：树下面那一段的个数`).toBe(notes.length ? 1 : 0);
  expect(got.why, `${what}：写出来的原因`).toEqual(withWhy ? notes.map(uncertainText) : []);
  if (notes.length) expect(got.below, `${what}：“待确认”排在树的下面`).toBe(true);
}

/** scope 里的每个节点（含待确认的空位）的属性和大小。 */
const readNodes = (scope) => scope.locator('.pn').evaluateAll((ns) => ns.map((n) => {
  const b = n.getBoundingClientRect();
  return {
    tag: n.tagName, type: n.getAttribute('type'), species: n.dataset.species ?? null, color: n.dataset.color ?? null,
    nm: n.querySelector('.nm')?.textContent ?? null, pc: n.querySelector('.pc')?.textContent ?? null, q: n.querySelector('.pc')?.dataset.q ?? null,
    label: n.getAttribute('aria-label'), current: n.getAttribute('aria-current'),
    ref: n.classList.contains('ref'), on: n.classList.contains('on'),
    img: decodeURIComponent(n.querySelector('img')?.getAttribute('src') ?? ''), alt: n.querySelector('img')?.getAttribute('alt') ?? null,
    w: b.width, h: b.height, tabIndex: n.tabIndex,
  };
}));

/** 一张品种图画的树和数据推出来的一样；每个节点的品种、名字、品质、读屏名字都对。 */
async function expectChart(chart, sp) {
  const withWhy = false;
  const want = speciesTrees(sp);
  const got = await readTrees(chart);
  expect(got.map((t) => t.shape), `${sp.name} 的树`).toEqual(want.map(shape));
  // “待确认”按个数、按位置：哪棵树该标就标在哪棵树下面，各标一个；品种图里不写原因
  expect(got.map((t) => t.root), `${sp.name} 各棵树的树根`).toEqual(want.map((t) => t.id));
  for (const [i, t] of want.entries()) expectMarks(got[i], treeNotes(sp, t, true), `${sp.name} 第 ${i + 1} 棵树（${t.id}）`, { withWhy });
  const nodes = (await readNodes(chart)).filter((n) => n.tag === 'BUTTON');
  const wantNodes = want.flatMap((t) => walk(t));
  expect(nodes.map((n) => n.color)).toEqual(wantNodes.map((n) => n.id));
  for (const [i, n] of nodes.entries()) {
    const c = sp.colors.find((x) => x.id === wantNodes[i].id);
    expect(n, `${sp.name} 的 ${c.id}`).toMatchObject({
      type: 'button', species: sp.id, nm: c.id, q: c.quality, label: `${c.name}，${qText(c.quality)}`,
      ref: !!wantNodes[i].ref, on: false, current: null, img: `assets/items/${c.name}.webp`, alt: '',
    });
  }
  return want;
}

/** 答案区显示的是这个花色：标题是花色全名（能点开物品小卡），下面写品种、品质、别名。 */
async function expectShowing(page, sp, c) {
  await expect(answer(page).locator('h2 a[data-item]')).toHaveText(c.name);
  await expect(answer(page).locator('h2 a[data-item]')).toHaveAttribute('data-item', c.name);
  const sub = [sp.name, qText(c.quality), ...(c.aliases?.length ? [`又名 ${c.aliases.join('、')}`] : [])].join(' · ');
  await expect(answer(page).locator('.ttl > .lab:not(.why)')).toHaveText(sub);
  await expect(chip(page, sp)).toHaveAttribute('aria-pressed', 'true');
  await expect(charts(page)).toHaveCount(0);
}

/** 答案的标题、系谱树的开头（至少一个节点）都露在顶栏和屏幕底边之间。 */
function expectAnswerShown(page) {
  return expect(async () => {
    await expectFullyShown(page, answer(page).locator('h2'), '答案的标题');
    const shown = await answer(page).locator('.trees').first().locator('.pn').evaluateAll((ns) => {
      const head = document.querySelector('.site-head').getBoundingClientRect().bottom;
      const nav = document.querySelector('.site-nav');
      const end = getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().top : innerHeight;
      return ns.filter((n) => { const b = n.getBoundingClientRect(); return b.top >= head && b.bottom <= end && b.left >= 0 && b.right <= innerWidth; }).length;
    });
    expect(shown, '系谱树至少露出一个节点').toBeGreaterThan(0);
  }).toPass({ timeout: 5000 });
}

// 测试用的花色
const [ROSE, BLACK] = byName.get('黑绒月季'); // 两步
const [VIOLET, STAR] = byName.get('星什紫罗兰'); // 四步，两条支线
const ROUTED = COLORS.filter(([sp, c]) => routeFor(sp, c.id).status === 'ok');
// 步数最多的花色：树最高，最容易被挤出屏幕
const [LONG_SP, LONG_C] = [...ROUTED].sort(([a, x], [b, y]) => routeFor(b, y.id).steps.length - routeFor(a, x.id).steps.length)[0];
// 亲本待确认的花色
const UNKNOWN = COLORS.filter(([sp, c]) => routeFor(sp, c.id).status === 'uncertain');
// 有多条配方的花色
const MULTI = COLORS.filter(([sp, c]) => recipesOf(sp, c.id).length > 1);
// 配方待确认、亲本已知的配方：[品种, 配方]
const DOUBTFUL = flowers.flatMap((sp) => sp.recipes.filter(doubt).map((r) => [sp, r]));
/** 花色页上画的每棵树：默认的一棵，后面是其他配法；普通花色只有它自己一个节点。 */
const colorTrees = (sp, c) => (c.quality === '普通' ? [{ id: c.id }]
  : alternatives(sp, c.id).filter((a) => a.route.status !== 'none').map((a, i) => (i ? pedigree(sp, c.id, { recipe: a.recipe }) : pedigree(sp, c.id))));
const usesOf = (sp, c) => sp.recipes.filter((r) => r.parents.includes(c.id));

// 写死的两个品种的树（数据已经定了）：树的形状和先后直接写在这里，不经过上面的 speciesTrees
const N = (id, ...kids) => (kids.length ? { id, kids } : { id });
const REF = (id) => ({ id, ref: true });
const ROSE_TREES = [
  N('黑绒', N('紫霞', N('蓝'), N('粉')), REF('紫霞')),
  N('奶黄', N('青'), N('青')),
];
const BELL_MAIN = N('星漫', N('绯粉', N('黄'), N('浅粉', N('白'), N('白'))), N('淡蓝', N('黄'), N('青')));
const BELL_TREES = [
  BELL_MAIN,
  N('星漫', REF('绯粉'), REF('绯粉')), // 绯粉 + 绯粉：待确认
];
// 别名：[品种, 花色, 别名]
const ALIASES = COLORS.flatMap(([sp, c]) => (c.aliases ?? []).map((a) => [sp, c, a]));

test('选出的测试用花色都在数据里', () => {
  for (const x of [ROSE, BLACK, VIOLET, STAR, LONG_SP, LONG_C, USES]) expect(x).toBeTruthy();
  expect(UNKNOWN.length, '数据里有亲本待确认的花色').toBeGreaterThan(0);
  expect(MULTI.length, '数据里有多条配方的花色').toBeGreaterThan(0);
  expect(DOUBTFUL.length, '数据里有亲本已知、但配方待确认的配方').toBeGreaterThan(0);
  expect(ALIASES.length, '数据里有带别名的花色').toBeGreaterThan(0);
  expect(flowers.some((sp) => sp.uncertain), '数据里有待确认的品种').toBe(true);
});

// ---------- 全部品种 ----------

test('打开页面：页头、品种选择器、品质图例、全部品种各一张系谱图', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('flowers.html');
  // 页头：标题 + 本页搜索框
  await expect(page.locator('.db-top h1')).toHaveText('花卉图鉴');
  await expect(page.locator('main h1')).toHaveCount(1);
  await expect(page.locator('.db-top .db-find #fl-q')).toBeVisible();
  await expect(hits(page)).toBeHidden();
  // 品种选择器：“全部”在最前，后面每个品种一个
  const chipBtns = page.locator('#fl-chips button');
  await expect(chipBtns).toHaveText(['全部', ...flowers.map((s) => s.name)]);
  await expect(page.locator('#fl-chips button[data-species]')).toHaveCount(flowers.length);
  await expect(allChip(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#fl-chips [aria-pressed="true"]')).toHaveCount(1);
  // 品质图例和去杂交攻略的链接
  await expect(page.locator('.keys .legend li')).toHaveText(QUALITIES.map(qText));
  expect(await page.locator('.keys .legend .pc').evaluateAll((ps) => ps.map((p) => p.dataset.q))).toEqual(QUALITIES);
  await expect(page.locator('.keys a.go')).toHaveAttribute('href', 'breeding.html');
  // 全部品种的图
  await expect(page.locator('#fl-body .charts.all')).toHaveCount(1);
  await expect(charts(page)).toHaveCount(flowers.length);
  await expect(answer(page)).toHaveCount(0);
  for (const [i, sp] of flowers.entries()) {
    const h2 = charts(page).nth(i).locator('h2');
    await expect(h2.locator('button[data-species]')).toHaveText(sp.name);
    await expect(h2.locator('button[data-species]')).toHaveAttribute('data-species', sp.id);
    const sub = [sp.origin, sp.season].filter(Boolean).join(' · ');
    await expect(h2.locator('.lab:not(.why)')).toHaveText(sub ? [sub] : []);
    await expect(h2.locator('.tag.warn')).toHaveText(sp.uncertain ? ['待确认'] : []);
    // 全部品种一起看时不写原因
    await expect(h2.locator('.why')).toHaveCount(0);
  }
  expect(params(page), '没选的时候网址不带参数').toEqual({});
  // 没有搬走的东西：花色选择器、品质总表、花卉攻略
  for (const sel of ['.pickers', '#quality', '#guides', '.route']) await expect(page.locator(sel)).toHaveCount(0);
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('全部品种：每张图的树和数据推出来的一样；节点的名字、品质、读屏名字都对', async ({ page }) => {
  await page.goto('flowers.html');
  await expect(charts(page)).toHaveCount(flowers.length);
  for (const [i, sp] of flowers.entries()) {
    const trees = await expectChart(charts(page).nth(i), sp);
    // 独立于画法的几条：有配方的花色，每条配方正好展开一次；ref 节点前面一定展开过；没展开的要么是 ref、要么本来就没有配方可展开
    const all = trees.flatMap((t) => walk(t));
    for (const c of sp.colors) {
      const open = all.filter((n) => n.id === c.id && n.kids);
      expect(open.length, `${c.name} 展开的次数`).toBe(recipesOf(sp, c.id).length);
      expect(new Set(open.map((n) => n.recipe)).size, `${c.name} 每次展开用的配方不同`).toBe(open.length);
      for (const n of open) expect(n.kids.map((k) => k?.id ?? null)).toEqual(n.recipe.parents);
    }
    const seen = new Set();
    for (const t of trees) {
      for (const n of walk(t)) {
        if (n.ref) expect(seen.has(n.id), `${sp.name}：${n.id} 是 ref，前面要展开过`).toBe(true);
        if (n.kids) seen.add(n.id);
        if (!n.kids && !n.ref) expect(recipesOf(sp, n.id), `${sp.name}：${n.id} 没展开`).toEqual([]);
      }
    }
    // 亲本待确认的空位个数
    const blanks = trees.flatMap((t) => walk(t)).flatMap((n) => n.kids ?? []).filter((k) => k == null).length;
    await expect(charts(page).nth(i).locator('span.pn')).toHaveCount(blanks);
  }
});

test('全部品种：无横向滚动、控制台无报错、图片全部加载成功，每个品种、每个花色的图标都在页面上', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('flowers.html');
  await expect(charts(page)).toHaveCount(flowers.length);
  await page.waitForLoadState('networkidle');
  await expectNoHScroll(page);
  expect(await brokenImages(page)).toEqual([]);
  const srcs = new Set(await page.locator('main img').evaluateAll((ims) => ims.map((im) => decodeURIComponent(new URL(im.src).pathname.split('/').slice(-2).join('/')))));
  for (const sp of flowers) {
    expect(srcs.has(`flowers/${sp.id}.webp`), sp.id).toBe(true);
    // 图鉴要列全：每个花色（包括没有配方提到的）都画在它的品种图里
    for (const c of sp.colors) expect(srcs.has(`items/${c.name}.webp`), c.name).toBe(true);
  }
  await expectNoHScroll(page);
  expect(errors).toEqual([]);
});

test('全部品种：能点的东西都不小于 44×44；节点和名字互不重叠、不被裁掉', async ({ page }) => {
  await page.goto('flowers.html');
  await expect(charts(page)).toHaveCount(flowers.length);
  for (const b of await page.locator('#fl-chips button').all()) await expectHitArea(b);
  await expectHitArea(page.locator('.keys a.go'));
  await expectHitArea(findBox(page).locator('xpath=..'));
  for (const b of await page.locator('#fl-body .chart h2 button').all()) await expectHitArea(b);
  const nodes = await readNodes(page.locator('#fl-body'));
  expect(nodes.length).toBeGreaterThan(flowers.length);
  for (const n of nodes.filter((x) => x.tag === 'BUTTON')) {
    expect(n.w, `${n.label} 的宽`).toBeGreaterThanOrEqual(44);
    expect(n.h, `${n.label} 的高`).toBeGreaterThanOrEqual(44);
  }
  // 抽几个节点实际量一遍（含名字最长的那张图的第一个）
  for (const i of [0, 1, Math.floor(nodes.length / 2)]) await expectHitArea(page.locator('#fl-body button.pn').nth(i));
  // 同一张图里：圆圈之间、名字之间、名字和别的圆圈之间都不重叠；名字不超出这张图的树区（超出会被裁掉）
  const bad = await charts(page).evaluateAll((arts) => {
    const out = [];
    const rect = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    const hit = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
    for (const art of arts) {
      const name = art.querySelector('h2 button').textContent;
      const box = art.querySelector('.trees');
      const tr = rect(box);
      const pns = [...art.querySelectorAll('.pn')].map((p) => ({ id: p.querySelector('.nm').textContent, pc: rect(p.querySelector('.pc')), nm: rect(p.querySelector('.nm')) }));
      pns.forEach((a, i) => {
        // 树区能横向滚动时，只看没滚动时就该在里面的上下边
        if (a.nm.b > tr.b + 0.5 || a.nm.t < tr.t - 0.5) out.push(`${name}：${a.id} 的名字超出树区上下边`);
        if (box.scrollWidth <= box.clientWidth && (a.nm.l < tr.l - 0.5 || a.nm.r > tr.r + 0.5)) out.push(`${name}：${a.id} 的名字超出树区左右边`);
        pns.slice(i + 1).forEach((b) => {
          if (hit(a.pc, b.pc)) out.push(`${name}：${a.id} 和 ${b.id} 的圆圈重叠`);
          if (hit(a.nm, b.nm)) out.push(`${name}：${a.id} 和 ${b.id} 的名字重叠`);
          if (hit(a.nm, b.pc) || hit(a.pc, b.nm)) out.push(`${name}：${a.id} 和 ${b.id} 的名字压到圆圈`);
        });
      });
    }
    return out;
  });
  expect(bad).toEqual([]);
});

// ---------- 单个品种 ----------

test('点品种：只剩这一个品种的图，网址跟着变；点“全部”回到全部品种', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('flowers.html');
  await expectHitArea(chip(page, ROSE));
  await chip(page, ROSE).click();
  await expect(chip(page, ROSE)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#fl-chips [aria-pressed="true"]')).toHaveCount(1);
  expect(params(page)).toEqual({ species: ROSE.id });
  await expect(charts(page)).toHaveCount(1);
  await expect(page.locator('#fl-body .charts.all')).toHaveCount(0);
  await expect(charts(page).locator('h2 button')).toHaveText(ROSE.name);
  await expectChart(charts(page), ROSE);
  await expectNoHScroll(page);
  // 分享出去的网址打开是同一个样子
  await page.reload();
  await expect(chip(page, ROSE)).toHaveAttribute('aria-pressed', 'true');
  await expect(charts(page)).toHaveCount(1);
  await expectChart(charts(page), ROSE);
  // 回到全部
  await allChip(page).click();
  await expect(allChip(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(charts(page)).toHaveCount(flowers.length);
  expect(params(page)).toEqual({});
  expect(errors).toEqual([]);
});

test('每个品种挨个点一遍：图和数据一致，不横向溢出', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('flowers.html');
  for (const sp of flowers) {
    await chip(page, sp).click();
    await expect(chip(page, sp)).toHaveAttribute('aria-pressed', 'true');
    await expect(charts(page)).toHaveCount(1);
    await expect(charts(page).locator('h2 button')).toHaveText(sp.name);
    await expectChart(charts(page), sp);
    await expectNoHScroll(page);
  }
  expect(errors).toEqual([]);
});

test('全部品种里点品种名：只看这个品种，焦点落到它的标题', async ({ page }) => {
  await page.goto('flowers.html');
  const sp = flowers.at(-2);
  const btn = charts(page).locator(`h2 button[data-species="${sp.id}"]`);
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  await expect(charts(page)).toHaveCount(1);
  await expect(chip(page, sp)).toHaveAttribute('aria-pressed', 'true');
  expect(params(page)).toEqual({ species: sp.id });
  await expect(charts(page).locator('h2')).toBeFocused();
  await expect(async () => { await expectOnScreen(page, charts(page).locator('h2')); }).toPass({ timeout: 5000 });
});

// ---------- 单个花色 ----------

test('点节点看一个花色：标题、系谱树、读屏步骤；网址跟着变；再点一次选中的花色回到整个品种', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(url({ species: ROSE.id }));
  const btn = node(charts(page), BLACK).first();
  await btn.scrollIntoViewIfNeeded();
  await expectHitArea(btn);
  await btn.click();
  await expectShowing(page, ROSE, BLACK);
  expect(params(page)).toEqual({ species: ROSE.id, color: BLACK.id });
  // 系谱树：全部展开（不沿用品种图里的 ref）
  const route = routeFor(ROSE, BLACK.id);
  expect(route.steps).toHaveLength(2);
  const [tree] = await readTrees(answer(page).locator(':scope > .trees'));
  expect(tree.shape).toEqual(shape(pedigree(ROSE, BLACK.id)));
  await expect(answer(page).locator('ol.vh > li')).toHaveText(stepTexts(ROSE, route));
  // 选中的花色有标记
  const on = answer(page).locator('.pn.on');
  await expect(on).toHaveCount(1);
  await expect(on).toHaveAttribute('data-color', BLACK.id);
  await expect(on).toHaveAttribute('aria-current', 'true');
  await expect(answer(page).locator('[aria-current]')).toHaveCount(1);
  await expectAnswerShown(page);
  await expectNoHScroll(page);
  // 再点一次：回到整个品种
  await expectHitArea(on);
  await on.click();
  await expect(answer(page)).toHaveCount(0);
  await expect(charts(page)).toHaveCount(1);
  await expect(charts(page).locator('h2 button')).toHaveText(ROSE.name);
  await expect(chip(page, ROSE)).toHaveAttribute('aria-pressed', 'true');
  expect(params(page)).toEqual({ species: ROSE.id });
  await expect(charts(page).locator('h2')).toBeFocused();
  expect(errors).toEqual([]);
});

test('全部品种里点节点，直接看那个花色', async ({ page }) => {
  await page.goto('flowers.html');
  const i = flowers.indexOf(VIOLET);
  const btn = node(charts(page).nth(i), STAR).first();
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  await expectShowing(page, VIOLET, STAR);
  expect(params(page)).toEqual({ species: VIOLET.id, color: STAR.id });
  await expectAnswerShown(page);
});

test('花色页里点别的节点换花色；ref 节点和普通节点一样能点', async ({ page }) => {
  // 找一张有 ref 节点的品种图
  const [sp, ref] = flowers.flatMap((s) => speciesTrees(s).flatMap((t) => walk(t)).filter((n) => n.ref).map((n) => [s, n]))[0];
  expect(ref, '数据里有重复出现的中间花色').toBeTruthy();
  const c = sp.colors.find((x) => x.id === ref.id);
  await page.goto(url({ species: sp.id }));
  const dashed = charts(page).locator(`button.pn.ref[data-color="${c.id}"]`).first();
  await dashed.scrollIntoViewIfNeeded();
  // 虚线圈
  expect(await dashed.locator('.pc').evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe('dashed');
  expect(await charts(page).locator('button.pn:not(.ref) .pc').first().evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe('solid');
  await expectHitArea(dashed);
  await dashed.click();
  await expectShowing(page, sp, c);
  // 花色页里它是树根，全部展开
  const [tree] = await readTrees(answer(page).locator(':scope > .trees'));
  expect(tree.shape).toEqual(shape(pedigree(sp, c.id)));
  // 点它的一个亲本，换成看那个亲本
  const parent = sp.colors.find((x) => x.id === routeFor(sp, c.id).steps.at(-1).parents[0]);
  await node(answer(page), parent).first().click();
  await expectShowing(page, sp, parent);
  expect(params(page)).toEqual({ species: sp.id, color: parent.id });
  await expect(answer(page).locator('.pn.on').first()).toHaveAttribute('data-color', parent.id);
});

test('四步的花色看到完整的树和步骤；花色名点开物品小卡', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(url({ species: VIOLET.id, color: STAR.id }));
  await expectShowing(page, VIOLET, STAR);
  const route = routeFor(VIOLET, STAR.id);
  expect(route.steps).toHaveLength(4);
  const [tree] = await readTrees(answer(page).locator(':scope > .trees'));
  expect(tree.shape).toEqual(shape(pedigree(VIOLET, STAR.id)));
  expect(tree.warn).toBe(0);
  await expect(answer(page).locator(':scope > ol.vh > li')).toHaveText(stepTexts(VIOLET, route));
  // 树上每个展开的花色的亲本都画出来了：节点数 = 每步 1 个产出 + 2 个亲本里没再展开的
  const nodes = await readNodes(answer(page).locator(':scope > .trees'));
  expect(nodes.map((n) => n.color)).toEqual(walk(pedigree(VIOLET, STAR.id)).map((n) => n.id));
  for (const n of nodes) {
    const c = VIOLET.colors.find((x) => x.id === n.color);
    expect(n).toMatchObject({ tag: 'BUTTON', species: VIOLET.id, nm: c.id, q: c.quality, label: `${c.name}，${qText(c.quality)}`, on: c === STAR });
  }
  await expectNoHScroll(page);
  await answer(page).locator('h2 [data-item]').click();
  await expect(page.locator('dialog.itemcard h2')).toHaveText(STAR.name);
  expect(errors).toEqual([]);
});

test('紫品花色（数据里第一个至少两步的）看到完整的树', async ({ page }) => {
  const [sp, c] = ROUTED.find(([s, x]) => x.quality === '紫' && routeFor(s, x.id).steps.length >= 2);
  await page.goto(url({ species: sp.id, color: c.id }));
  await expectShowing(page, sp, c);
  const [tree] = await readTrees(answer(page).locator(':scope > .trees'));
  expect(tree.shape).toEqual(shape(pedigree(sp, c.id)));
  await expect(answer(page).locator(':scope > ol.vh > li')).toHaveText(stepTexts(sp, routeFor(sp, c.id)));
});

test('多条配方：默认的一棵树在前，其余各是一块“另一种配法”', async ({ page }) => {
  for (const [sp, c] of MULTI) {
    await page.goto(url({ species: sp.id, color: c.id }));
    await expectShowing(page, sp, c);
    const [first, ...rest] = alternatives(sp, c.id);
    expect(first.route).toEqual(routeFor(sp, c.id));
    const [main] = await readTrees(answer(page).locator(':scope > .trees'));
    expect(main.shape, c.name).toEqual(shape(pedigree(sp, c.id)));
    expectMarks(main, treeNotes(sp, pedigree(sp, c.id), false), `${c.name} 默认的配法`, { withWhy: true });
    await expect(answer(page).locator(':scope > ol.vh > li')).toHaveText(stepTexts(sp, first.route));
    const blocks = answer(page).locator('.blk', { has: page.locator('h3', { hasText: /^另一种配法$/ }) });
    await expect(blocks).toHaveCount(rest.length);
    for (const [i, alt] of rest.entries()) {
      const trees = await readTrees(blocks.nth(i));
      expect(trees).toHaveLength(1);
      expect(trees[0].shape, `${c.name} 的第 ${i + 2} 种配法`).toEqual(shape(pedigree(sp, c.id, { recipe: alt.recipe })));
      expectMarks(trees[0], treeNotes(sp, pedigree(sp, c.id, { recipe: alt.recipe }), false), `${c.name} 的第 ${i + 2} 种配法`, { withWhy: true });
      await expect(blocks.nth(i).locator('ol.vh > li')).toHaveText(stepTexts(sp, alt.route));
      // 每棵树的树根都是选中的花色
      await expect(blocks.nth(i).locator('.pn.on')).toHaveAttribute('data-color', c.id);
      await expect(blocks.nth(i).locator('.pn.on')).toHaveAttribute('aria-current', 'true');
    }
    await expect(answer(page).locator('.pn.on')).toHaveCount(1 + rest.length);
    await expectNoHScroll(page);
  }
  // 只有一条配方的没有这一块
  await page.goto(url({ species: ROSE.id, color: BLACK.id }));
  await expectShowing(page, ROSE, BLACK);
  await expect(answer(page).locator('h3', { hasText: '另一种配法' })).toHaveCount(0);
});

test('亲本待确认的花色：空位写“待确认”、不能点；步骤里也写待确认', async ({ page }) => {
  for (const [sp, c] of UNKNOWN) {
    await page.goto(url({ species: sp.id, color: c.id }));
    await expectShowing(page, sp, c);
    const route = routeFor(sp, c.id);
    const [tree] = await readTrees(answer(page).locator(':scope > .trees'));
    expect(tree.shape, c.name).toEqual(shape(pedigree(sp, c.id)));
    // 亲本待确认的，节点上已经写了，树后面不再标
    expect(tree.warn).toBe(0);
    const blanks = route.steps.flatMap((s) => s.parents).filter((p) => p == null).length;
    expect(blanks).toBeGreaterThan(0);
    const spans = answer(page).locator(':scope > .trees span.pn');
    await expect(spans).toHaveCount(blanks);
    await expect(spans.locator('.nm')).toHaveText(Array(blanks).fill('待确认'));
    await expect(spans.locator('.pc')).toHaveText(Array(blanks).fill('?'));
    for (const n of (await readNodes(answer(page).locator(':scope > .trees'))).filter((x) => x.tag !== 'BUTTON')) {
      expect(n).toMatchObject({ tag: 'SPAN', species: null, color: null, tabIndex: -1, label: null });
    }
    await expect(answer(page).locator(':scope > .trees span.pn button, :scope > .trees span.pn a')).toHaveCount(0);
    // 点了没反应
    await spans.first().click();
    await expectShowing(page, sp, c);
    expect(params(page)).toEqual({ species: sp.id, color: c.id });
    const texts = stepTexts(sp, route);
    expect(texts.some((t) => t.includes('待确认'))).toBe(true);
    await expect(answer(page).locator(':scope > ol.vh > li')).toHaveText(texts);
    await expectNoHScroll(page);
  }
});

test('普通花色：只有它自己一个节点，写“不用杂交”', async ({ page }) => {
  const [sp, c] = byName.get('粉月季');
  expect(c.quality).toBe('普通');
  await page.goto(url({ species: sp.id, color: c.id }));
  await expectShowing(page, sp, c);
  await expect(answer(page)).toContainText('普通花色，不用杂交');
  if (sp.origin) await expect(answer(page)).toContainText(sp.origin);
  const [tree] = await readTrees(answer(page));
  expect(tree.shape).toEqual({ id: c.id });
  await expect(answer(page).locator('.pn')).toHaveCount(1);
  await expect(answer(page).locator('.pn.on')).toHaveAttribute('aria-current', 'true');
  await expect(answer(page).locator('ol.vh')).toHaveCount(0);
  await expect(answer(page).locator('h3', { hasText: '另一种配法' })).toHaveCount(0);
});

test('可配出：列出用到这个花色的配方，里面的花色能点', async ({ page }) => {
  const errors = watchErrors(page);
  // 用到它的配方最多的花色
  const [sp, c] = [...COLORS].sort(([a, x], [b, y]) => usesOf(b, y).length - usesOf(a, x).length)[0];
  const uses = usesOf(sp, c);
  expect(uses.length).toBeGreaterThan(1);
  await page.goto(url({ species: sp.id, color: c.id }));
  await expectShowing(page, sp, c);
  const blk = answer(page).locator('.blk', { has: page.locator('h3', { hasText: /^可配出$/ }) });
  await expect(blk).toHaveCount(1);
  const lis = blk.locator('ul.steps > li');
  await expect(lis).toHaveCount(uses.length);
  for (const [i, r] of uses.entries()) {
    const li = lis.nth(i);
    const child = sp.colors.find((x) => x.id === r.child);
    // 亲本 + 亲本 → 产出，按配方的顺序
    expect(await li.locator('.fl').evaluateAll((fs) => fs.map((f) => f.dataset.color ?? null))).toEqual([...r.parents, r.child]);
    await expect(li.locator('.fl')).toHaveText([...r.parents.map((p) => p ?? '待确认'), r.child]);
    await expect(li.locator('.eq > .lab')).toHaveText(qText(child.quality));
    await expect(li.locator('.tag.warn')).toHaveCount(r.uncertain ? 1 : 0);
    for (const b of await li.locator('button.fl').all()) {
      await b.scrollIntoViewIfNeeded();
      await expectHitArea(b);
      await expect(b).toHaveAttribute('data-species', sp.id);
    }
  }
  await expectNoHScroll(page);
  // 点当前花色自己（它是每条配方的亲本）：留在这个花色，不跳回品种（只有在系谱树的节点上再点一次才回品种）
  const self = lis.first().locator(`button.fl[data-color="${c.id}"]`).first();
  await self.scrollIntoViewIfNeeded();
  await self.click();
  await expectShowing(page, sp, c);
  await expect(answer(page)).toHaveCount(1);
  await expect(lis).toHaveCount(uses.length);
  expect(params(page)).toEqual({ species: sp.id, color: c.id });
  // 键盘也一样
  await lis.last().locator(`button.fl[data-color="${c.id}"]`).first().focus();
  await page.keyboard.press('Enter');
  await expectShowing(page, sp, c);
  expect(params(page)).toEqual({ species: sp.id, color: c.id });
  // 点产出：换成看那个花色
  const target = sp.colors.find((x) => x.id === uses.at(-1).child);
  const btn = lis.last().locator(`button.fl[data-color="${target.id}"]`).last();
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  await expectShowing(page, sp, target);
  expect(params(page)).toEqual({ species: sp.id, color: target.id });
  await expect(answer(page).locator('h2')).toBeFocused();
  await expectAnswerShown(page);
  // 没有配方用到的花色没有这一块
  const [ls, leaf] = COLORS.find(([s, x]) => !usesOf(s, x).length);
  await page.goto(url({ species: ls.id, color: leaf.id }));
  await expectShowing(page, ls, leaf);
  await expect(answer(page).locator('h3', { hasText: '可配出' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('花色页：“待确认”标在该标的那棵树下面，个数对得上；什么都确认了的花色一个都不标', async ({ page }) => {
  // 路线里有待确认的地方（亲本待确认，或某一步、某种配法的配方待确认）的花色，花色本身待确认的，“可配出”里有待确认配方的
  const hasDoubt = ([sp, c]) => colorTrees(sp, c).some((t) => walk(t).some((n) => n.recipe?.uncertain)) || !!c.uncertain || usesOf(sp, c).some((r) => r.uncertain);
  const warned = COLORS.filter(hasDoubt);
  const plain = ROUTED.find((x) => !hasDoubt(x));
  expect(warned.length).toBeGreaterThan(0);
  expect(warned.some(([sp, c]) => colorTrees(sp, c).some((t) => treeNotes(sp, t, false).length)), '有树下面要标“待确认”的花色').toBe(true);
  for (const [sp, c] of [...warned, plain]) {
    await page.goto(url({ species: sp.id, color: c.id }));
    await expectShowing(page, sp, c);
    const want = colorTrees(sp, c);
    const got = await readTrees(answer(page));
    expect(got.map((t) => t.shape), `${c.name} 的树`).toEqual(want.map(shape));
    // 每棵树：该标的标一个、写出每条原因；不该标的一个都没有
    const marked = want.map((t) => treeNotes(sp, t, false));
    for (const [i, t] of want.entries()) expectMarks(got[i], marked[i], `${c.name} 第 ${i + 1} 棵树`, { withWhy: true });
    // 亲本待确认的空位：只在节点上写，不算进树下面的标签
    const blanks = want.flatMap((t) => walk(t)).flatMap((n) => n.kids ?? []).filter((k) => k == null).length;
    await expect(answer(page).locator('span.pn .nm'), c.name).toHaveText(Array(blanks).fill('待确认'));
    // 整个花色页的“待确认”标签：标题上的（花色本身）+ 树下面的 + “可配出”里待确认的配方，各在各的位置
    const uses = usesOf(sp, c);
    await expect(answer(page).locator('h2 .tag.warn'), `${c.name} 标题上的`).toHaveCount(c.uncertain ? 1 : 0);
    await expect(answer(page).locator('.tree > .tw > .tag.warn'), `${c.name} 树下面的`).toHaveCount(marked.filter((m) => m.length).length);
    const useLis = answer(page).locator('ul.steps > li');
    await expect(useLis).toHaveCount(uses.length);
    for (const [i, r] of uses.entries()) await expect(useLis.nth(i).locator('.tag.warn'), `${c.name} 可配出第 ${i + 1} 条`).toHaveCount(r.uncertain ? 1 : 0);
    await expect(answer(page).locator('.tag.warn'), `${c.name} 整页的“待确认”标签`).toHaveCount(
      (c.uncertain ? 1 : 0) + marked.filter((m) => m.length).length + uses.filter((r) => r.uncertain).length);
    // 花色本身的原因写在标题下面，不在树下重复
    if (c.uncertain) expect(got.flatMap((t) => t.why), c.name).not.toContain(uncertainText(c.uncertain_note));
  }
  // 什么都确认了的：页面上没有“待确认”三个字
  await expect(answer(page)).not.toContainText('待确认');
});

test('品种图：树里任何一步待确认、树上有花色本身待确认，都在那棵树下面标一个“待确认”，不写原因', async ({ page }) => {
  // 有要标的树的品种（现在是风铃草的第二棵星漫树、美人蕉里有“香槟”的那棵）
  const marked = flowers.filter((sp) => speciesTrees(sp).some((t) => treeNotes(sp, t, true).length));
  expect(marked.length).toBeGreaterThan(0);
  expect(marked.some((sp) => speciesTrees(sp).some((t) => walk(t).some((n) => sp.colors.find((c) => c.id === n.id).uncertain))), '有花色本身待确认的').toBe(true);
  for (const sp of marked) {
    await page.goto(url({ species: sp.id }));
    await expect(charts(page)).toHaveCount(1);
    const want = await expectChart(charts(page), sp);
    const n = want.filter((t) => treeNotes(sp, t, true).length).length;
    await expect(charts(page).locator('.trees .tag.warn'), sp.name).toHaveCount(n);
    await expect(charts(page).locator('.tree > .tw'), sp.name).toHaveCount(n);
    await expect(charts(page).locator('.trees .why'), sp.name).toHaveCount(0);
  }
  // 全部品种的视图里也一样（expectChart 在“全部品种”那条里逐张核对），这里核对总数
  await page.goto('flowers.html');
  await expect(charts(page)).toHaveCount(flowers.length);
  const total = flowers.reduce((sum, sp) => sum + speciesTrees(sp).filter((t) => treeNotes(sp, t, true).length).length, 0);
  await expect(page.locator('#fl-body .trees .tag.warn')).toHaveCount(total);
  // 没有要标的品种，树区里一个都没有
  const clean = flowers.find((sp) => !marked.includes(sp) && !sp.uncertain);
  await page.goto(url({ species: clean.id }));
  await expect(charts(page)).toHaveCount(1);
  await expect(charts(page).locator('.tag.warn')).toHaveCount(0);
});

// 用 page.route 改 flowers.json 的响应：把月季“蓝 + 粉 → 紫霞”这条配方标成待确认。
// 它是黑绒月季路线的中间一步（黑绒 = 紫霞 + 紫霞），不是任何一棵树的树根配方之外的东西：专测“不只看树根”。
const PATCH_NOTE = 'parents：测试里造的原因';
async function patchRose(page) {
  await page.route('**/data/flowers.json', async (route) => {
    const res = await route.fetch();
    const list = await res.json();
    const sp = list.find((x) => x.id === '月季');
    const r = sp.recipes.find((x) => x.child === '紫霞' && [...x.parents].sort().join('+') === ['蓝', '粉'].sort().join('+'));
    r.uncertain = true;
    r.uncertain_note = PATCH_NOTE;
    await route.fulfill({ response: res, json: list });
  });
}

test('中间一步的配方待确认（改 flowers.json 的响应造出来）：品种图和花色页的那棵树都标“待确认”', async ({ page }) => {
  const errors = watchErrors(page);
  // 正式数据里这条配方没有待确认，月季的图上一个“待确认”都没有
  expect(ROSE.recipes.find((r) => r.child === '紫霞').uncertain).toBeFalsy();
  await page.goto(url({ species: ROSE.id }));
  await expect(charts(page)).toHaveCount(1);
  await expect(charts(page).locator('.tag.warn')).toHaveCount(0);

  await patchRose(page);
  // 单品种：黑绒那棵树（紫霞是它的中间一步）下面标一个，不写原因；奶黄那棵不标
  for (const u of [url({ species: ROSE.id }), 'flowers.html']) {
    await page.goto(u);
    const chart = u === 'flowers.html' ? charts(page).nth(flowers.indexOf(ROSE)) : charts(page);
    await expect(chart.locator('h2 button')).toHaveText(ROSE.name);
    const got = await readTrees(chart);
    expect(got.map((t) => t.shape)).toEqual(ROSE_TREES);
    expect(got.map((t) => t.root)).toEqual(['黑绒', '奶黄']);
    expect(got.map((t) => t.warn), `${u}：黑绒那棵标，奶黄那棵不标`).toEqual([1, 0]);
    expect(got.map((t) => t.why)).toEqual([[], []]);
    expect(got[0].below).toBe(true);
    await expect(chart.locator('.tag.warn')).toHaveCount(1);
    // 别的品种不受影响
    if (u === 'flowers.html') await expect(page.locator('#fl-body .trees .tag.warn')).toHaveCount(1 + flowers.reduce((sum, sp) => sum + speciesTrees(sp).filter((t) => treeNotes(sp, t, true).length).length, 0));
  }
  // 黑绒月季：路线靠这条配方，树下面标“待确认”并写出原因（字段名换成中文）
  await page.goto(url({ species: ROSE.id, color: BLACK.id }));
  await expectShowing(page, ROSE, BLACK);
  let got = await readTrees(answer(page));
  expect(got).toHaveLength(1);
  expect(got[0].shape).toEqual(ROSE_TREES[0]);
  expect(got[0].warn).toBe(1);
  expect(got[0].why).toEqual(['亲本：测试里造的原因']);
  expect(got[0].below).toBe(true);
  await expect(answer(page).locator('.tree .tw .why')).toBeVisible();
  await expect(answer(page).locator('.tag.warn')).toHaveCount(1);
  await expect(answer(page).locator('h2 .tag.warn')).toHaveCount(0);
  // 紫霞月季自己：这条配方是它的树根配方，也标
  const [, haze] = byName.get('紫霞月季');
  await page.goto(url({ species: ROSE.id, color: haze.id }));
  await expectShowing(page, ROSE, haze);
  got = await readTrees(answer(page));
  expect(got[0].shape).toEqual(N('紫霞', N('蓝'), N('粉')));
  expect(got[0].warn).toBe(1);
  expect(got[0].why).toEqual(['亲本：测试里造的原因']);
  // 奶黄月季：路线不靠这条配方，不标
  const [, cream] = byName.get('奶黄月季');
  await page.goto(url({ species: ROSE.id, color: cream.id }));
  await expectShowing(page, ROSE, cream);
  await expect(answer(page).locator('.tag.warn')).toHaveCount(0);
  await expect(answer(page)).not.toContainText('待确认');
  expect(errors).toEqual([]);
});

test('写死的期望树：月季、风铃草的品种图，形状、先后、哪棵标“待确认”', async ({ page }) => {
  const [BELL] = byName.get('星漫风铃草');
  const cases = [[ROSE, ROSE_TREES, [0, 0]], [BELL, BELL_TREES, [0, 1]]];
  // 单品种的视图
  for (const [sp, trees, warn] of cases) {
    await page.goto(url({ species: sp.id }));
    await expect(charts(page)).toHaveCount(1);
    await expect(charts(page).locator('h2 button')).toHaveText(sp.name);
    const got = await readTrees(charts(page));
    expect(got.map((t) => t.shape), `${sp.name} 的树`).toEqual(trees);
    expect(got.map((t) => t.warn), `${sp.name} 哪棵树标“待确认”`).toEqual(warn);
    expect(got.map((t) => t.why)).toEqual(trees.map(() => []));
    // 虚线圈就是写死的那几个 ref
    const refs = trees.flatMap((t) => walk(t)).filter((n) => n.ref).map((n) => n.id);
    expect(await charts(page).locator('button.pn.ref').evaluateAll((ns) => ns.map((n) => n.dataset.color))).toEqual(refs);
  }
  // 全部品种的视图里，这两个品种的图一样
  await page.goto('flowers.html');
  await expect(charts(page)).toHaveCount(flowers.length);
  for (const [sp, trees, warn] of cases) {
    const chart = charts(page).nth(flowers.indexOf(sp));
    await expect(chart.locator('h2 button')).toHaveText(sp.name);
    const got = await readTrees(chart);
    expect(got.map((t) => t.shape), `全部品种里 ${sp.name} 的树`).toEqual(trees);
    expect(got.map((t) => t.warn)).toEqual(warn);
  }
});

test('写死的期望树：黑绒月季、星漫风铃草的花色页', async ({ page }) => {
  const [BELL, STARRY] = byName.get('星漫风铃草');
  await page.goto(url({ species: ROSE.id, color: BLACK.id }));
  await expectShowing(page, ROSE, BLACK);
  let got = await readTrees(answer(page));
  // 花色页的树全部展开到普通花色，重复的那个紫霞仍是 ref
  expect(got.map((t) => t.shape)).toEqual([ROSE_TREES[0]]);
  expect(got.map((t) => t.warn)).toEqual([0]);
  await expect(answer(page).locator(':scope > ol.vh > li')).toHaveText(['蓝 + 粉 → 紫霞（蓝品）', '紫霞 + 紫霞 → 黑绒（紫品）']);
  await expect(answer(page).locator('h3', { hasText: '另一种配法' })).toHaveCount(0);

  await page.goto(url({ species: BELL.id, color: STARRY.id }));
  await expectShowing(page, BELL, STARRY);
  got = await readTrees(answer(page));
  // 第一棵：绯粉 + 淡蓝 的四步树；第二棵（另一种配法）：绯粉 + 绯粉，待确认，在花色页里绯粉展开一次
  expect(got.map((t) => t.shape)).toEqual([
    BELL_MAIN,
    N('星漫', N('绯粉', N('黄'), N('浅粉', N('白'), N('白'))), REF('绯粉')),
  ]);
  expect(got.map((t) => t.warn)).toEqual([0, 1]);
  expect(got[0].why).toEqual([]);
  expect(got[1].why).toHaveLength(1);
  expect(got[1].why[0]).toMatch(/^亲本：.+/);
  expect(got[1].below).toBe(true);
  await expect(answer(page).locator(':scope > ol.vh > li')).toHaveText(['白 + 白 → 浅粉（蓝品）', '黄 + 青 → 淡蓝（蓝品）', '黄 + 浅粉 → 绯粉（紫品）', '绯粉 + 淡蓝 → 星漫（金品）']);
  const alt = answer(page).locator('.blk', { has: page.locator('h3', { hasText: /^另一种配法$/ }) });
  await expect(alt).toHaveCount(1);
  await expect(alt.locator('ol.vh > li')).toHaveText(['白 + 白 → 浅粉（蓝品）', '黄 + 浅粉 → 绯粉（紫品）', '绯粉 + 绯粉 → 星漫（金品）']);
});

// ---------- 待确认的原因 ----------

test('待确认的原因用次要文字直接显示，字段名换成中文', async ({ page }) => {
  // 品种待确认（矮牵牛）：只看这个品种时，原因写在品种标题里
  for (const sp of flowers.filter((x) => x.uncertain)) {
    await page.goto(url({ species: sp.id }));
    const h2 = charts(page).locator('h2');
    await expect(h2.locator('.tag.warn')).toHaveText('待确认');
    const why = h2.locator('.why');
    await expect(why).toHaveText(uncertainText(sp.uncertain_note));
    await expect(why).toBeVisible();
    expect(await why.innerText()).not.toMatch(/[a-z]{2,}：/);
  }
  // 没有待确认的品种不写
  await page.goto(url({ species: ROSE.id }));
  expect(ROSE.uncertain).toBeFalsy();
  await expect(charts(page).locator('h2 .tag.warn, h2 .why')).toHaveCount(0);
  // 配方待确认（亲本已知）：花色页里，用这条配方的那棵树下面写原因
  for (const [sp, r] of DOUBTFUL) {
    const c = sp.colors.find((x) => x.id === r.child);
    await page.goto(url({ species: sp.id, color: c.id }));
    await expectShowing(page, sp, c);
    const i = alternatives(sp, c.id).findIndex((a) => a.recipe === r);
    const trees = await readTrees(answer(page));
    expect(trees[i].warn, `${c.name} 第 ${i + 1} 棵树`).toBe(1);
    expect(trees[i].why).toContain(uncertainText(r.uncertain_note));
    const why = answer(page).locator('.tree').nth(i).locator('.tw .why');
    await expect(why).toBeVisible();
    expect(await why.innerText()).not.toMatch(/[a-z]{2,}：/);
    await expectNoHScroll(page);
  }
  // 花色本身待确认（如名字拿不准）：标题带“待确认”，原因写在标题下面
  for (const [sp, c] of COLORS.filter(([, x]) => x.uncertain)) {
    await page.goto(url({ species: sp.id, color: c.id }));
    await expectShowing(page, sp, c);
    await expect(answer(page).locator('h2 .tag.warn')).toHaveText('待确认');
    const why = answer(page).locator('.ttl > .why');
    await expect(why).toHaveText(uncertainText(c.uncertain_note));
    expect(await why.innerText()).not.toMatch(/[a-z]{2,}：/);
  }
  // 花色不待确认的，标题不带
  expect(BLACK.uncertain).toBeFalsy();
  await page.goto(url({ species: ROSE.id, color: BLACK.id }));
  await expectShowing(page, ROSE, BLACK);
  await expect(answer(page).locator('h2 .tag.warn, .ttl > .why')).toHaveCount(0);
});

test('树下面的“待确认”和原因完整露在屏幕里：排在树的下面，不用横着滚树区才看得到', async ({ page }) => {
  /** scope 里每一段 .tw：是一段文字（p），在自己那棵树的下面，左右都在树区里（按树区没横着滚过的位置量）。 */
  const measure = (scope) => scope.locator('.tree > .tw').evaluateAll((tws) => tws.map((el) => {
    const box = el.closest('.trees');
    box.scrollLeft = 0;
    const [t, b, ped] = [el.getBoundingClientRect(), box.getBoundingClientRect(), el.parentElement.querySelector(':scope > .ped').getBoundingClientRect()];
    const whys = [...el.querySelectorAll('.why')].map((w) => w.getBoundingClientRect());
    return {
      tag: el.tagName, left: t.left, right: t.right, top: t.top, bottom: t.bottom, pedBottom: ped.bottom,
      boxLeft: b.left, boxRight: b.left + box.clientLeft + box.clientWidth, boxBottom: b.bottom, sw: box.scrollWidth, cw: box.clientWidth,
      whyWidths: whys.map((w) => w.width), whyRights: whys.map((w) => w.right), vw: innerWidth,
    };
  }));
  const check = (m, what) => {
    expect(m.tag, what).toBe('P');
    expect(m.top, `${what}：排在树的下面`).toBeGreaterThanOrEqual(m.pedBottom - 0.5);
    expect(m.left, `${what}：左边在树区里`).toBeGreaterThanOrEqual(m.boxLeft - 0.5);
    expect(m.right, `${what}：右边超出树区（树区 ${m.cw}px 宽，内容 ${m.sw}px 宽），被裁掉了`).toBeLessThanOrEqual(m.boxRight + 0.5);
    expect(m.right, `${what}：右边超出屏幕`).toBeLessThanOrEqual(m.vw);
    expect(m.bottom, `${what}：下边超出树区，被裁掉了`).toBeLessThanOrEqual(m.boxBottom + 0.5);
    // 原因不被挤成几个字一行的窄条
    for (const w of m.whyWidths) expect(w, `${what}：原因那一栏的宽度`).toBeGreaterThanOrEqual(120);
    for (const r of m.whyRights) expect(r, `${what}：原因的右边`).toBeLessThanOrEqual(m.boxRight + 0.5);
  };
  // 花色页：树下面要标的每个花色
  const marked = COLORS.filter(([sp, c]) => colorTrees(sp, c).some((t) => treeNotes(sp, t, false).length));
  expect(marked.length).toBeGreaterThan(0);
  for (const [sp, c] of marked) {
    await page.goto(url({ species: sp.id, color: c.id }));
    await expectShowing(page, sp, c);
    const ms = await measure(answer(page));
    expect(ms).toHaveLength(colorTrees(sp, c).filter((t) => treeNotes(sp, t, false).length).length);
    for (const m of ms) {
      expect(m.whyWidths.length, `${c.name}：写了原因`).toBeGreaterThan(0);
      check(m, c.name);
    }
    await expectNoHScroll(page);
  }
  // 品种图：树下面的“待确认”标签
  for (const sp of flowers.filter((x) => speciesTrees(x).some((t) => treeNotes(x, t, true).length))) {
    await page.goto(url({ species: sp.id }));
    await expect(charts(page)).toHaveCount(1);
    const ms = await measure(charts(page));
    expect(ms).toHaveLength(speciesTrees(sp).filter((t) => treeNotes(sp, t, true).length).length);
    for (const m of ms) check(m, `${sp.name} 的品种图`);
    await expectNoHScroll(page);
  }
});

test('矮牵牛的原因把“recipes：”“origin：”换成“配方：”“来源：”', async ({ page }) => {
  const sp = flowers.find((x) => x.uncertain && /recipes：/.test(x.uncertain_note) && /origin：/.test(x.uncertain_note));
  test.skip(!sp, '数据里没有同时带这两个字段名的品种');
  await page.goto(url({ species: sp.id }));
  const why = charts(page).locator('h2 .why');
  await expect(why).toContainText('配方：');
  await expect(why).toContainText('来源：');
  await expect(why).not.toContainText('recipes');
});

// ---------- 本页搜索 ----------

test('本页搜索：按花色名找，结果是按钮；点一个定位到那个花色并清空输入框', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('flowers.html');
  await expect(charts(page)).toHaveCount(flowers.length);
  const q = '黑绒';
  const want = searchModel(q);
  expect(want.length).toBeGreaterThan(1);
  expect(want.length).toBeLessThanOrEqual(MAX_HITS);
  await findBox(page).fill(q);
  await expect(hits(page)).toBeVisible();
  const btns = hits(page).locator('button.chip');
  await expect(btns).toHaveCount(want.length);
  // 该出的都出了；档次高的（完全相同 > 开头相同 > 包含）在前
  const titles = await btns.locator('.t').allTextContents();
  expect([...titles].sort()).toEqual(want.map(([, e]) => e.c.name).sort());
  const ranks = titles.map((t) => want.find(([, e]) => e.c.name === t)[0]);
  expect(ranks, '按档次排好').toEqual([...ranks].sort((a, b) => a - b));
  // 每条：图标、全名、品质
  for (const [i, t] of titles.entries()) {
    const [sp, c] = byName.get(t);
    await expect(btns.nth(i)).toHaveAttribute('data-species', sp.id);
    await expect(btns.nth(i)).toHaveAttribute('data-color', c.id);
    await expect(btns.nth(i).locator('.lab')).toHaveText(qText(c.quality));
    await expectHitArea(btns.nth(i));
  }
  expect(await brokenImages(page, '#fl-hits')).toEqual([]);
  await expectNoHScroll(page);
  // 搜的时候下面的图不变
  await expect(charts(page)).toHaveCount(flowers.length);
  // 点“黑绒月季”
  await btns.filter({ has: page.locator('.t', { hasText: new RegExp(`^${BLACK.name}$`) }) }).click();
  await expectShowing(page, ROSE, BLACK);
  await expect(findBox(page)).toHaveValue('');
  await expect(hits(page)).toBeHidden();
  await expect(hits(page).locator('button')).toHaveCount(0);
  expect(params(page)).toEqual({ species: ROSE.id, color: BLACK.id });
  await expect(answer(page).locator('h2')).toBeFocused();
  await expectAnswerShown(page);
  expect(errors).toEqual([]);
});

test('本页搜索：回车选第一个', async ({ page }) => {
  await page.goto('flowers.html');
  await findBox(page).fill(STAR.name);
  await expect(hits(page).locator('button.chip .t').first()).toHaveText(STAR.name);
  await findBox(page).press('Enter');
  await expectShowing(page, VIOLET, STAR);
  await expect(findBox(page)).toHaveValue('');
  await expect(hits(page)).toBeHidden();
  expect(params(page)).toEqual({ species: VIOLET.id, color: STAR.id });
  await expectAnswerShown(page);
  // 没有结果时回车：什么都不变
  await findBox(page).fill('没有这种花呀');
  await expect(hits(page)).toHaveText('没有找到');
  await findBox(page).press('Enter');
  await expectShowing(page, VIOLET, STAR);
  await expect(findBox(page)).toHaveValue('没有这种花呀');
  // 框空着回车也一样
  await findBox(page).fill('');
  await findBox(page).press('Enter');
  await expectShowing(page, VIOLET, STAR);
  expect(new URL(page.url()).pathname.endsWith('/flowers.html')).toBe(true);
});

test('本页搜索：认花色的别名、“花色短名 + 品种别名”', async ({ page }) => {
  await page.goto('flowers.html');
  const titles = () => hits(page).locator('button.chip .t');
  // 花色的别名（改名前的旧名、wiki 另一处的写法）
  for (const [sp, c, alias] of ALIASES) {
    await findBox(page).fill(alias);
    const exact = searchModel(alias).filter(([s]) => s === 0);
    expect(exact.map(([, e]) => e.c), alias).toContain(c);
    // 完全相同的排最前：只有它一个时就是第一条
    if (exact.length === 1) await expect(titles().first(), alias).toHaveText(c.name);
    else await expect(titles().filter({ hasText: new RegExp(`^${c.name}$`) }), alias).toHaveCount(1);
    // 结果显示的是正名
    await expect(hits(page).locator(`button.chip[data-species="${sp.id}"][data-color="${c.id}"] .t`)).toHaveText(c.name);
  }
  // 用别名搜到后点开，定位到正名的花色
  const [sp, c, alias] = ALIASES[0];
  await findBox(page).fill(alias);
  await hits(page).locator(`button.chip[data-species="${sp.id}"][data-color="${c.id}"]`).click();
  await expectShowing(page, sp, c);
  await expect(answer(page).locator('.ttl > .lab:not(.why)')).toContainText(`又名 ${c.aliases.join('、')}`);
  // 品种的别名（如“马齿苋”）：花色短名 + 品种别名
  const withAlias = flowers.filter((s) => s.aliases?.length);
  expect(withAlias.length).toBeGreaterThan(0);
  for (const s of withAlias) {
    const x = s.colors.find((k) => k.quality !== '普通');
    const q = x.id + s.aliases[0];
    await findBox(page).fill(q);
    await expect(titles().filter({ hasText: new RegExp(`^${x.name}$`) }), q).toHaveCount(1);
  }
  // 忽略空白和大小写
  await findBox(page).fill(` ${BLACK.name.slice(0, 2)} ${BLACK.name.slice(2)} `);
  await expect(titles().first()).toHaveText(BLACK.name);
});

test('本页搜索：最多列 12 个；没有结果写“没有找到”；清空后收起', async ({ page }) => {
  await page.goto('flowers.html');
  // 找一个字，名字里有它的花色多于 12 个
  const chars = [...new Set(COLORS.flatMap(([, c]) => [...c.name]))];
  const q = chars.find((ch) => searchModel(ch).length > MAX_HITS);
  expect(q, '数据里有能搜出 12 个以上花色的字').toBeTruthy();
  const want = searchModel(q);
  await findBox(page).fill(q);
  const btns = hits(page).locator('button.chip');
  await expect(btns).toHaveCount(MAX_HITS);
  // 列出来的是档次最靠前的 12 个
  const titles = await btns.locator('.t').allTextContents();
  const ranks = titles.map((t) => want.find(([, e]) => e.c.name === t)[0]);
  expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  expect(ranks.at(-1)).toBeLessThanOrEqual(want[MAX_HITS][0]);
  expect(new Set(titles).size).toBe(MAX_HITS);
  for (const b of [btns.first(), btns.last()]) await expectHitArea(b);
  await expectNoHScroll(page);
  // 没有结果
  await findBox(page).fill('没有这种花呀');
  await expect(hits(page)).toBeVisible();
  await expect(hits(page).locator('p.none')).toHaveText('没有找到');
  await expect(btns).toHaveCount(0);
  // 清空：结果收起
  const clear = findBox(page).locator('xpath=..').getByRole('button', { name: '清空' });
  await expect(clear).toBeVisible();
  await clear.click();
  await expect(findBox(page)).toHaveValue('');
  await expect(findBox(page)).toBeFocused();
  await expect(hits(page)).toBeHidden();
  await expect(hits(page)).toHaveText('');
});

test('本页搜索：输入法组字期间不搜，组字结束后再搜', async ({ page }) => {
  await page.goto('flowers.html');
  await expect(charts(page)).toHaveCount(flowers.length);
  await startComposing(findBox(page), 'heirong');
  await expect(hits(page)).toBeHidden();
  await endComposing(findBox(page), BLACK.name);
  await expect(hits(page).locator('button.chip .t').first()).toHaveText(BLACK.name);
});

// ---------- 网址定位 ----------

test('?species=&color= 定位到花色，答案在屏幕上；只给 ?species= 定位到品种', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(url({ species: LONG_SP.id, color: LONG_C.id }));
  await expectShowing(page, LONG_SP, LONG_C);
  await expectAnswerShown(page);
  // 打开网址不改网址
  expect(params(page)).toEqual({ species: LONG_SP.id, color: LONG_C.id });
  await page.goto(url({ species: LONG_SP.id }));
  await expect(chip(page, LONG_SP)).toHaveAttribute('aria-pressed', 'true');
  await expect(charts(page)).toHaveCount(1);
  await expect(answer(page)).toHaveCount(0);
  // 从品种图点到步数最多的花色，答案也在屏幕上
  const btn = node(charts(page), LONG_C).first();
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  await expectShowing(page, LONG_SP, LONG_C);
  await expectAnswerShown(page);
  expect(errors).toEqual([]);
});

test('?flower= 能定位：花色全名、花色别名、品种 id、品种物品 id', async ({ page }) => {
  const errors = watchErrors(page);
  // 花色全名
  await page.goto(url({ flower: STAR.name }));
  await expectShowing(page, VIOLET, STAR);
  await expectAnswerShown(page);
  // “紫罗兰”是紫罗兰品种里紫色那一朵的全名
  const [vs, vc] = byName.get('紫罗兰');
  await page.goto(url({ flower: '紫罗兰' }));
  await expectShowing(page, vs, vc);
  // 花色的别名（改名前的旧名也在里面）
  for (const [sp, c, alias] of ALIASES) {
    if (byName.has(alias)) continue; // 别名正好是另一个花色的正名时，以正名为准
    await page.goto(url({ flower: alias }));
    await expectShowing(page, sp, c);
  }
  // 品种 id
  await page.goto(url({ flower: ROSE.id }));
  await expect(chip(page, ROSE)).toHaveAttribute('aria-pressed', 'true');
  await expect(charts(page).locator('h2 button')).toHaveText(ROSE.name);
  // items.json 里类别为“花卉品种”的每一个物品（含“紫罗兰（品种）”）都定位到同名品种
  const kinds = items.filter((it) => it.category === '花卉品种');
  expect(kinds.map((it) => it.id)).toContain('紫罗兰（品种）');
  for (const it of kinds) {
    const target = flowers.find((s) => s.name === it.name);
    expect(target, `${it.id} 对不上品种`).toBeTruthy();
    await page.goto(url({ flower: it.id }));
    await expect(chip(page, target)).toHaveAttribute('aria-pressed', 'true');
    await expect(charts(page)).toHaveCount(1);
    await expect(charts(page).locator('h2 button')).toHaveText(target.name);
    await expect(answer(page)).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('?color= 给的是改名前的花色 id 也能定位（旧 id + 品种名是别名）', async ({ page }) => {
  const errors = watchErrors(page);
  // 别名形如“<旧 id><品种名>”，而且旧 id 不是这个品种现在的花色 id
  const renamed = ALIASES.map(([sp, c, alias]) => [sp, c, alias.endsWith(sp.name) ? alias.slice(0, -sp.name.length) : null])
    .filter(([sp, , old]) => old && !sp.colors.some((x) => x.id === old));
  expect(renamed.length, '数据里有改过名的花色').toBeGreaterThan(0);
  for (const [sp, c, old] of renamed) {
    await page.goto(url({ species: sp.id, color: old }));
    await expectShowing(page, sp, c);
    await expect(answer(page).locator('.pn.on').first()).toHaveAttribute('data-color', c.id);
  }
  await expectAnswerShown(page);
  expect(errors).toEqual([]);
});

test('改名的明确用例：雏菊的旧花色 id“香槟”、旧名“香槟雏菊”都落到“淡粉雏菊”', async ({ page }) => {
  const errors = watchErrors(page);
  for (const p of [{ species: '雏菊', color: '香槟' }, { flower: '香槟雏菊' }]) {
    await page.goto(url(p));
    await expect(answer(page).locator('h2 a[data-item]')).toHaveText('淡粉雏菊');
    await expect(answer(page).locator('h2 a[data-item]')).toHaveAttribute('data-item', '淡粉雏菊');
    await expect(answer(page).locator('.ttl > .lab:not(.why)')).toHaveText('雏菊 · 蓝品 · 又名 香槟雏菊');
    await expect(page.locator('#fl-chips [aria-pressed="true"]')).toHaveText('雏菊');
    await expect(answer(page).locator('.pn.on')).toHaveAttribute('data-color', '淡粉');
    await expect(answer(page).locator('.pn.on')).toHaveAttribute('aria-label', '淡粉雏菊，蓝品');
    // 图标是改名后的文件
    await expect(answer(page).locator('.dish img')).toHaveAttribute('src', `assets/items/${encodeURIComponent('淡粉雏菊')}.webp`);
    expect(await brokenImages(page, '#answer')).toEqual([]);
    // 打开旧网址不改网址；之后再选，网址里是新 id
    expect(params(page)).toEqual(p);
  }
  await answer(page).locator('button.fl[data-color="淡粉"]').first().click();
  expect(params(page)).toEqual({ species: '雏菊', color: '淡粉' });
  // 雏菊的图里没有叫“香槟”的节点
  await page.goto(url({ species: '雏菊' }));
  await expect(charts(page).locator('button.pn[data-color="淡粉"]').first()).toBeVisible();
  await expect(charts(page).locator('button.pn[data-color="香槟"]')).toHaveCount(0);
  // 本页搜索：搜旧名，出来的是新名
  await findBox(page).fill('香槟雏菊');
  await expect(hits(page).locator('button.chip .t')).toHaveText(['淡粉雏菊']);
  expect(errors).toEqual([]);
});

test('改名的明确用例：紫罗兰“黑绒”→“雾绒”、大花马齿苋“炽霞”→“绮霞”，旧 id、旧名、旧搜索词都落到新名', async ({ page }) => {
  const errors = watchErrors(page);
  for (const [spId, oldId, newId, OLD, NEW, olds] of [
    ['紫罗兰', '黑绒', '雾绒', '黑绒紫罗兰', '雾绒紫罗兰', ['黑绒紫罗兰']],
    ['大花马齿苋', '炽霞', '绮霞', '炽霞大花马齿苋', '绮霞大花马齿苋', ['炽霞大花马齿苋', '炽霞马齿苋']],
  ]) {
    const [sp, c] = byName.get(NEW);
    expect([sp.id, c.id, c.aliases], NEW).toEqual([spId, newId, [OLD]]);
    expect(byName.has(OLD), `${OLD} 不再是花色的正名`).toBe(false);
    for (const p of [{ species: spId, color: oldId }, { flower: OLD }, { flower: NEW }, { species: spId, color: newId }]) {
      await page.goto(url(p));
      await expectShowing(page, sp, c);
      await expect(answer(page).locator('h2 a[data-item]'), JSON.stringify(p)).toHaveAttribute('data-item', NEW);
      await expect(answer(page).locator('.ttl > .lab:not(.why)')).toHaveText(`${sp.name} · 金品 · 又名 ${OLD}`);
      await expect(answer(page).locator('.pn.on').first()).toHaveAttribute('data-color', newId);
      await expect(answer(page).locator('.dish img')).toHaveAttribute('src', `assets/items/${encodeURIComponent(NEW)}.webp`);
      expect(await brokenImages(page, '#answer')).toEqual([]);
    }
    // 品种图里没有旧 id 的节点
    await page.goto(url({ species: spId }));
    await expect(charts(page).locator(`button.pn[data-color="${newId}"]`).first()).toBeVisible();
    await expect(charts(page).locator(`button.pn[data-color="${oldId}"]`)).toHaveCount(0);
    // 本页搜索：旧名、旧搜索词出来的是新名；新名直接也搜得到
    for (const q of [...olds, NEW]) {
      await findBox(page).fill(q);
      await expect(hits(page).locator('button.chip .t'), q).toHaveText([NEW]);
    }
  }
  expect(errors).toEqual([]);
});

test('改名的明确用例：“香槟美人蕉”名字待确认，花色页和品种图都标“待确认”', async ({ page }) => {
  const [sp, c] = byName.get('香槟美人蕉');
  expect(c.uncertain, '数据里“香槟美人蕉”标了待确认').toBe(true);
  expect(c.aliases).toContain('淡粉美人蕉');
  // 花色页：标题带“待确认”，原因写在标题下面（字段名换成中文），树下面不重复
  await page.goto(url({ species: '美人蕉', color: '香槟' }));
  await expectShowing(page, sp, c);
  await expect(answer(page).locator('h2 .tag.warn')).toHaveText('待确认');
  const why = answer(page).locator('.ttl > .why');
  await expect(why).toBeVisible();
  await expect(why).toHaveText(uncertainText(c.uncertain_note));
  await expect(why).toHaveText(/^名称：/);
  await expect(answer(page).locator('.tree .tag.warn')).toHaveCount(0);
  await expect(answer(page).locator('.ttl > .lab:not(.why)')).toContainText('又名 淡粉美人蕉');
  // 另一个写法也认
  for (const p of [{ flower: '淡粉美人蕉' }, { species: '美人蕉', color: '淡粉' }]) {
    await page.goto(url(p));
    await expectShowing(page, sp, c);
    await expect(answer(page).locator('h2 .tag.warn')).toHaveCount(1);
  }
  // 品种图：有“香槟”的那棵树下面标一个“待确认”，不写原因
  await page.goto(url({ species: '美人蕉' }));
  await expect(charts(page)).toHaveCount(1);
  const got = await readTrees(charts(page));
  const withIt = (t) => JSON.stringify(t.shape).includes('"香槟"');
  expect(got.filter(withIt).length).toBeGreaterThan(0);
  for (const t of got) {
    expect(t.warn, `树根是 ${t.root} 的树`).toBe(withIt(t) ? 1 : 0);
    expect(t.why).toEqual([]);
  }
  // 品种本身没有待确认：标题上不带
  await expect(charts(page).locator('h2 .tag.warn')).toHaveCount(0);
});

test('认不出的参数当作没给：不报错', async ({ page }) => {
  const errors = watchErrors(page);
  // 品种认不出：全部品种
  for (const p of [{ species: '没有这个品种' }, { species: '没有这个品种', color: BLACK.id }, { flower: '没有这种花' }, { color: BLACK.id }]) {
    await page.goto(url(p));
    await expect(allChip(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(charts(page)).toHaveCount(flowers.length);
    await expect(answer(page)).toHaveCount(0);
  }
  // 花色认不出：只定位到品种
  await page.goto(url({ species: ROSE.id, color: '没有这个花色' }));
  await expect(chip(page, ROSE)).toHaveAttribute('aria-pressed', 'true');
  await expect(charts(page)).toHaveCount(1);
  await expect(answer(page)).toHaveCount(0);
  // ?species= 比 ?flower= 优先
  await page.goto(url({ species: ROSE.id, flower: STAR.name }));
  await expect(chip(page, ROSE)).toHaveAttribute('aria-pressed', 'true');
  await expect(charts(page)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('旧的攻略节链接 ?section= 转到花卉杂交攻略页', async ({ page }) => {
  const errors = watchErrors(page);
  const guide = guides.find((g) => g.page === 'breeding');
  // 花卉原始攻略稿里的节 id（搬走以前全站搜索、目录给过这种网址），和随便一个值
  for (const p of [{ section: flowerGuides[0].id }, { section: flowerGuides.at(-1).id }, { section: 'xxx' }, { section: flowerGuides[0].id, species: ROSE.id, color: BLACK.id }]) {
    await page.goto('index.html');
    await page.goto(url(p));
    await expect(page).toHaveURL(/\/petit_planet_cheatsheet\/breeding\.html$/);
    await expect(page.locator('main h1')).toHaveText(guide.title);
    await expect(page.locator('#rules ul.check > li')).toHaveCount(guide.rules.length);
    // 转过去不留历史：后退回到来的地方，而不是又被转一次
    await page.goBack();
    await expect(page).toHaveURL(/\/petit_planet_cheatsheet\/index\.html$/);
  }
  expect(errors).toEqual([]);
});

// ---------- 用途 ----------

test('“用途”表：内容来自花卉攻略稿的那张表，在系谱图后面', async ({ page }) => {
  expect(USES.rows.length).toBeGreaterThan(0);
  await page.goto('flowers.html');
  const sec = page.locator('#uses');
  await expect(sec).toBeVisible();
  await expect(sec.locator('h2')).toHaveText('用途');
  await expect(page.getByRole('region', { name: '用途' })).toHaveCount(1);
  const rows = sec.locator('table.uses tbody tr');
  await expect(rows).toHaveCount(USES.rows.length);
  await expect(rows.locator('th')).toHaveText(USES.rows.map((r) => r[0]));
  await expect(rows.locator('td')).toHaveText(USES.rows.map((r) => r[1]));
  await expect(sec.locator('th[scope="row"]')).toHaveCount(USES.rows.length);
  await expect(sec.locator('table')).toHaveCount(1);
  // 在系谱图后面
  expect(await page.evaluate(() => !!(document.querySelector('#query').compareDocumentPosition(document.querySelector('#uses')) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  // 表格不超出屏幕，不用横着滚才看得全
  await sec.scrollIntoViewIfNeeded();
  const { sw, cw } = await sec.locator('.table-wrap').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
  expect(sw, '表格比容器宽，要横着滚').toBeLessThanOrEqual(cw);
  await expectNoHScroll(page);
});

test('“用途”表只在全部品种的视图下显示：选了品种、花色就收起，回到“全部”再出来', async ({ page }) => {
  const sec = page.locator('#uses');
  const region = page.getByRole('region', { name: '用途' });
  // 从全部品种点过去
  await page.goto('flowers.html');
  await expect(sec).toBeVisible();
  await chip(page, ROSE).click();
  await expect(charts(page)).toHaveCount(1);
  await expect(sec).toBeHidden();
  await expect(sec).toHaveAttribute('hidden', '');
  await expect(region).toHaveCount(0);
  await node(charts(page), BLACK).first().click();
  await expectShowing(page, ROSE, BLACK);
  await expect(sec).toBeHidden();
  // 在树上再点一次回到品种：还是不显示
  await answer(page).locator('.pn.on').click();
  await expect(charts(page)).toHaveCount(1);
  await expect(sec).toBeHidden();
  await allChip(page).click();
  await expect(charts(page)).toHaveCount(flowers.length);
  await expect(sec).toBeVisible();
  await expect(sec.locator('table.uses tbody tr')).toHaveCount(USES.rows.length);
  await expect(region).toHaveCount(1);
  // 本页搜索选了一个花色：收起
  await findBox(page).fill(STAR.name);
  await findBox(page).press('Enter');
  await expectShowing(page, VIOLET, STAR);
  await expect(sec).toBeHidden();
  // 直接打开带品种、花色的网址：攻略稿加载完以后也不显示（表是后加载的，不能加载完又冒出来）
  for (const p of [{ species: ROSE.id }, { species: ROSE.id, color: BLACK.id }, { flower: STAR.name }]) {
    const loaded = page.waitForResponse((r) => r.url().endsWith('/data/flower-guides.json'));
    await page.goto(url(p));
    await loaded;
    await page.waitForLoadState('networkidle');
    await expect(sec.locator('table')).toBeAttached();
    await expect(sec, JSON.stringify(p)).toBeHidden();
    await expect(region).toHaveCount(0);
  }
  // 从带品种的网址回到“全部”：显示
  await allChip(page).click();
  await expect(sec).toBeVisible();
});

test('数据库页的边界：只加载花卉数据和攻略稿（不加载 guides.json、sources.json），页面上没有规则清单和种植布局', async ({ page }) => {
  const data = [];
  page.on('request', (r) => { if (r.url().includes('/data/')) data.push(decodeURIComponent(r.url()).split('/').pop()); });
  for (const u of ['flowers.html', url({ species: ROSE.id }), url({ species: ROSE.id, color: BLACK.id })]) {
    data.length = 0;
    await page.goto(u);
    await expect(page.locator('#uses table')).toBeAttached();
    await page.waitForLoadState('networkidle');
    expect([...data].sort(), u).toEqual(['flower-guides.json', 'flowers.json']);
    // 规则清单、种植布局是攻略页的东西：这里只给一个去攻略页的链接
    for (const sel of ['.plot', '.plots', '.cell', '.check', '#rules', '#layouts']) await expect(page.locator(sel), `${u} 上的 ${sel}`).toHaveCount(0);
    await expect(page.locator('main a[href="breeding.html"]')).toHaveCount(1);
  }
});

// ---------- 焦点、读屏 ----------

test('键盘选花色后焦点落到答案的标题；再选一次回到品种，焦点落到品种标题', async ({ page }) => {
  await page.goto(url({ species: LONG_SP.id }));
  const btn = node(charts(page), LONG_C).first();
  await btn.focus();
  await page.keyboard.press('Enter');
  await expectShowing(page, LONG_SP, LONG_C);
  await expect(answer(page).locator('h2')).toBeFocused();
  await expect(answer(page).locator('h2')).toHaveAttribute('tabindex', '-1');
  await expectAnswerShown(page);
  // 键盘再点一次选中的花色：回到品种，焦点落到品种标题
  await page.goto(url({ species: ROSE.id, color: BLACK.id }));
  await answer(page).locator('.pn.on').focus();
  await page.keyboard.press('Enter');
  await expect(charts(page)).toHaveCount(1);
  await expect(charts(page).locator('h2')).toBeFocused();
  await expect(charts(page).locator('h2')).toHaveAttribute('tabindex', '-1');
});

test('键盘选品种后焦点留在品种按钮上', async ({ page }) => {
  await page.goto(url({ species: LONG_SP.id }));
  // 选品种：选择器整块重画了，焦点要回到选中的那个按钮上，不能掉到页面开头
  const other = flowers.find((x) => x !== LONG_SP);
  await chip(page, other).focus();
  await page.keyboard.press('Enter');
  await expect(chip(page, other)).toHaveAttribute('aria-pressed', 'true');
  await expect(charts(page)).toHaveCount(1);
  await expect(chip(page, other)).toBeFocused();
  // “全部”也一样
  await allChip(page).focus();
  await page.keyboard.press('Enter');
  await expect(allChip(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(allChip(page)).toBeFocused();
  // 用点的也一样
  await chip(page, LONG_SP).click();
  await expect(chip(page, LONG_SP)).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, LONG_SP)).toBeFocused();
});

test('打开带花色的网址不抢焦点', async ({ page }) => {
  await page.goto(url({ species: ROSE.id, color: BLACK.id }));
  await expectShowing(page, ROSE, BLACK);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
});

test('读屏：各部分的名字、选中状态、图标不重复念、id 不重复', async ({ page }) => {
  /** 页面上每个按钮都有名字；图标都是装饰（alt 为空）；id 不重复。 */
  const audit = () => page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
    return {
      dupIds: ids.filter((id, i) => ids.indexOf(id) !== i),
      unnamed: [...document.querySelectorAll('main button, main a')].filter((b) => !(b.getAttribute('aria-label') || b.textContent.trim())).map((b) => b.outerHTML.slice(0, 80)),
      alts: [...new Set([...document.querySelectorAll('main img')].map((im) => im.getAttribute('alt')))],
      labelledby: [...document.querySelectorAll('main [aria-labelledby]')].filter((e) => !document.getElementById(e.getAttribute('aria-labelledby'))).map((e) => e.outerHTML.slice(0, 80)),
    };
  });
  await page.goto('flowers.html');
  await expect(charts(page)).toHaveCount(flowers.length);
  await expect(page.locator('#uses table')).toBeAttached();
  // 搜索框
  await expect(findBox(page)).toHaveCount(1);
  await expect(page.locator('main form[role="search"]')).toHaveCount(1);
  await expect(hits(page)).toHaveAttribute('aria-live', 'polite');
  // 品种选择器：一组按钮，正好一个是选中的
  const group = page.getByRole('list', { name: '品种' });
  await expect(group.getByRole('button')).toHaveCount(flowers.length + 1);
  await expect(group.locator('[aria-pressed]')).toHaveCount(flowers.length + 1);
  await expect(group.getByRole('button', { pressed: true })).toHaveText('全部');
  // 品质图例
  await expect(page.getByRole('list', { name: '品质' }).getByRole('listitem')).toHaveText(QUALITIES.map(qText));
  // 系谱图一节、每张图用品种名当名字
  await expect(page.getByRole('region', { name: '系谱图' })).toHaveCount(1);
  const named = await charts(page).evaluateAll((as) => as.map((a) => document.getElementById(a.getAttribute('aria-labelledby'))?.querySelector('button')?.textContent));
  expect(named).toEqual(flowers.map((s) => s.name));
  // 节点：名字是“花色全名，品质”
  const i = flowers.indexOf(ROSE);
  await expect(charts(page).nth(i).getByRole('button', { name: `${BLACK.name}，${qText(BLACK.quality)}`, exact: true })).toHaveCount(1);
  // 全部品种、单个品种时没有“当前”标记
  await expect(page.locator('main [aria-current]')).toHaveCount(0);
  await expect(page.locator('main .pn.on')).toHaveCount(0);
  expect(await audit()).toEqual({ dupIds: [], unnamed: [], alts: [''], labelledby: [] });

  // 单个花色
  await page.goto(url({ species: VIOLET.id, color: STAR.id }));
  await expectShowing(page, VIOLET, STAR);
  await expect(page.locator('#uses table')).toBeAttached();
  await expect(group.getByRole('button', { pressed: true })).toHaveText(VIOLET.name);
  await expect(answer(page).getByRole('heading', { level: 2 })).toContainText(STAR.name);
  await expect(answer(page).locator('[aria-current="true"]')).toHaveCount(await answer(page).locator('.pn.on').count());
  await expect(answer(page).getByRole('button', { name: `${STAR.name}，${qText(STAR.quality)}`, exact: true })).toHaveAttribute('aria-current', 'true');
  // 系谱图是画出来的：另给读屏软件一份步骤，眼睛看不到，但读屏软件读得到
  const steps = answer(page).locator(':scope > ol.vh');
  await expect(steps.getByRole('listitem')).toHaveText(stepTexts(VIOLET, routeFor(VIOLET, STAR.id)));
  const box = await steps.boundingBox();
  expect(box.width * box.height).toBeLessThanOrEqual(1);
  expect(await steps.evaluate((el) => { const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && !el.closest('[aria-hidden="true"]'); })).toBe(true);
  expect(await audit()).toEqual({ dupIds: [], unnamed: [], alts: [''], labelledby: [] });

  // 搜索结果的按钮：名字里有花色全名和品质
  await findBox(page).fill(BLACK.name);
  await expect(hits(page).getByRole('button', { name: new RegExp(`${BLACK.name}.*${qText(BLACK.quality)}`) })).toHaveCount(1);
  expect(await audit()).toEqual({ dupIds: [], unnamed: [], alts: [''], labelledby: [] });
});

test('答案标题里的花色名链接：可点区域不小于 44×44', async ({ page }) => {
  await page.goto(url({ species: LONG_SP.id, color: LONG_C.id }));
  await expectHitArea(answer(page).locator('h2 a.lnk'));
  // 名字最短的花色
  const [sp, c] = [...COLORS].sort(([, a], [, b]) => a.name.length - b.name.length)[0];
  await page.goto(url({ species: sp.id, color: c.id }));
  await expectShowing(page, sp, c);
  await expectHitArea(answer(page).locator('h2 a.lnk'));
});

test('去杂交攻略的链接：点了到花卉杂交攻略页', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('flowers.html');
  const a = page.locator('.keys a.go');
  await expect(a).toHaveText('杂交规则和布局');
  await a.click();
  await expect(page).toHaveURL(/\/petit_planet_cheatsheet\/breeding\.html$/);
  await expect(page.locator('main h1')).toHaveText(guides.find((g) => g.page === 'breeding').title);
  expect(errors).toEqual([]);
});
