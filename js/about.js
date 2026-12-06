// 声明页：页面上的数字和名单都从数据文件算，数据改了这里跟着变。
// - data/sources.json、data/items.json、data/recipes.json：页面数、攻略图、图标、标记。
// - data/wiki-statements.json：wiki 页面上写的出处（由仓库外的统计脚本逐页读 wiki 原始源码生成）。
// 图标按 wiki 文件页对来路的写法分成四类（规则见 iconClass），测试 tools/tests/about.spec.mjs 用同一规则核对。

import { loadData, esc } from './site.js';

const [sources, items, recipes, stmts] = await Promise.all(
  ['sources', 'items', 'recipes', 'wiki-statements'].map((n) => loadData(n)));
const itemById = new Map(items.map((it) => [it.id, it]));

const fill = (key, text) => {
  for (const el of document.querySelectorAll(`[data-n="${key}"]`)) el.textContent = text;
};
const quoteNames = (names) => names.map((n) => `“${esc(n)}”`).join('');

// ---------- 文字数据 ----------
fill('pages', sources.wiki.pages.length);
fill('statDate', stmts.generated_at);

/** 一种写法前面的页数：全类都这么写写“全部 N 页”；只有 1 页写页名；2、3 页带上页名。 */
function howMany(n, total, examples) {
  if (n === total && total > 1) return `全部 ${n} 页`;
  if (n === 1) return `${quoteNames(examples)}页`;
  if (n <= 3) return `${n} 页（${quoteNames(examples)}）`;
  return `${n} 页`;
}

document.getElementById('ab-quotes').innerHTML = stmts.categories.map((c) => {
  const rows = c.statements.filter((s) => s.is_source).map((s) =>
    `<li><span class="ab-n">${howMany(s.pages, c.pages, s.examples)}</span><q>${esc(s.text)}</q></li>`);
  if (c.pages_without_source) {
    rows.push(`<li class="none">${howMany(c.pages_without_source, c.pages, c.without_source_examples)}没写出处</li>`);
  }
  // 页面末尾那句说的是版本，不是出处，单列
  for (const s of c.statements.filter((x) => !x.is_source)) {
    const h = howMany(s.pages, c.pages, s.examples);
    rows.push(`<li><span class="ab-n">其中${/^\d/.test(h) ? ' ' : ''}${h}末尾写</span><q>${esc(s.text)}</q></li>`);
  }
  return `<dt data-cat="${esc(c.id)}">${esc(c.name)}<span class="lab">${c.pages} 页</span></dt><dd data-cat="${esc(c.id)}"><ul>${rows.join('')}</ul></dd>`;
}).join('');

const named = stmts.upstream.map((u) => `${esc(u.name)}（${u.pages === 1 ? quoteNames(u.examples) + '页' : `${u.pages} 页`}）`);
const unnamed = stmts.unnamed.map((u) => `${quoteNames(u.examples)}页写的是“${esc(u.text)}”，没写是哪几站。`);
document.getElementById('ab-upstream').innerHTML =
  `原话里点名的站外来源有 ${named.length} 个：${named.join('、')}。${unnamed.join('')}`;

// ---------- 玩家攻略图：按文件夹（主题）分组 ----------
const TOPIC = { cooking: '菜谱', flowers: '花卉', plants: '果王', exploration: '星海' };
/** 平台只写图上看得到的；数据里没写或写“未标明”的显示“平台未标明”。 */
const platformText = (p) => (!p || p.includes('未标明') ? '平台未标明' : p);
const refGroups = new Map();
for (const r of sources.refs) {
  const topic = TOPIC[r.file.split('/')[0]];
  const key = `${topic}|${r.author ?? ''}|${r.platform}`;
  if (!refGroups.has(key)) refGroups.set(key, { topic, author: r.author, platform: r.platform, n: 0 });
  refGroups.get(key).n += 1;
}
document.getElementById('ab-refs-list').innerHTML = [...refGroups.values()].map((g) =>
  `<li><span class="ab-who">${g.author ? esc(g.author) : '未署名'}</span><span class="lab">${esc(g.topic)} · ${g.n} 张 · ${esc(platformText(g.platform))}</span></li>`).join('');
// 体力值 wiki 暂无、取自菜谱截图的菜（数据里备注写“体力值取自玩家攻略图”）
fill('refsStamina', recipes.filter((r) => r.notes?.some((n) => n.startsWith('体力值取自玩家攻略图'))).length);

// ---------- 图标 ----------
const assetsWiki = sources.assets.filter((a) => a.from === 'wiki');
const assetsRefs = sources.assets.filter((a) => a.from === 'refs');
fill('assets', sources.assets.length);
fill('assetsWiki', assetsWiki.length);
fill('assetsRefs', assetsRefs.length);
fill('refsAssetAuthor', [...new Set(assetsRefs.map((a) => sources.refs.find((r) => r.file === a.refs_file)?.author ?? '未署名'))].join('、'));

/** wiki 图标的类别：按文件页的写法分。先看解包标记，再看说明里的原话。 */
function iconClass(a) {
  if (a.wiki_says_datamined) return 'datamined';
  if (a.note?.includes('图标（Texture2D/Sprite）')) return 'texture';
  if (a.note?.includes('pid.im')) return 'pid';
  return 'other';
}

const BEASTS = new Set(['水生生物', '海鱼', '河鱼', '海岸生物', '赶海生物', '陆地生物', '昆虫']);
/** 图是什么东西的：菜品、花卉品种、花色、作物、生物、其他物品。 */
function kindOf(a) {
  const [dir, file] = a.path.split('/');
  if (dir === 'dishes') return '菜品';
  if (dir === 'flowers') return '花卉品种';
  const cat = itemById.get(file.replace(/\.webp$/, ''))?.category;
  if (cat === '花') return '花色';
  if (cat === '作物') return '作物';
  if (BEASTS.has(cat)) return '生物';
  return '其他物品';
}

const CLASSES = [
  ['datamined', '写着“解包”', '张：文件页的说明或上传摘要，字面写着“客户端解包图标（Texture2D/Sprite）”。'],
  ['texture', '只写“图标”', '张：文件页只写“图标（Texture2D/Sprite）”，没写来路。'],
  ['pid', '写着 pid.im', '张：文件页写的出处是“菜谱立绘（pid.im 攻略百科）”或“生物立绘（pid.im 攻略百科）”。'],
  ['other', '没写来路', '张：文件页只写了用途（如“生物图鉴图标”“友邻印象奖励图标”），或者没有说明。'],
];
document.getElementById('ab-icons-list').innerHTML = CLASSES.map(([cls, dt, text]) => {
  const list = assetsWiki.filter((a) => iconClass(a) === cls);
  const kinds = new Map();
  for (const a of list) kinds.set(kindOf(a), (kinds.get(kindOf(a)) ?? 0) + 1);
  const parts = [...kinds].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${n}`).join('、');
  return `<dt>${esc(dt)}</dt><dd data-class="${cls}"><b>${list.length}</b> ${esc(text)}<span class="lab">${esc(parts)}</span></dd>`;
}).join('');

// ---------- 标记 ----------
fill('noIcon', items.filter((it) => it.has_icon !== true).length);
