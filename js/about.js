// 声明页：页面上的数字和名单都从 data/sources.json、data/items.json 算，数据改了这里跟着变。
// 图标按 wiki 文件页对来路的写法分成四类（规则见 iconClass），测试 tools/tests/about.spec.mjs 用同一规则核对。

import { loadData, esc } from './site.js';

const [sources, items] = await Promise.all([loadData('sources'), loadData('items')]);
const itemById = new Map(items.map((it) => [it.id, it]));

const fill = (key, text) => {
  for (const el of document.querySelectorAll(`[data-n="${key}"]`)) el.textContent = text;
};

// ---------- 文字数据 ----------
fill('pages', sources.wiki.pages.length);
fill('dmPages', sources.wiki.pages.filter((p) => p.wiki_says_datamined).map((p) => p.title).join('”“'));

// ---------- 玩家攻略图：按文件夹（主题）分组 ----------
const TOPIC = { cooking: '菜谱', flowers: '花卉', plants: '果王', exploration: '星海' };
const refGroups = new Map();
for (const r of sources.refs) {
  const topic = TOPIC[r.file.split('/')[0]];
  const key = `${topic}|${r.author ?? ''}|${r.platform}`;
  if (!refGroups.has(key)) refGroups.set(key, { topic, author: r.author, platform: r.platform, n: 0 });
  refGroups.get(key).n += 1;
}
document.getElementById('ab-refs-list').innerHTML = [...refGroups.values()].map((g) =>
  `<li><span class="ab-who">${g.author ? esc(g.author) : '未署名'}</span><span class="lab">${esc(g.topic)} · ${g.n} 张 · ${esc(g.platform)}${g.author ? '' : '截图'}</span></li>`).join('');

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
