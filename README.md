# 星布谷地攻略站

《星布谷地》玩家整理的非官方攻略站（施工中）。

- 数据文件：`data/`（字段说明见 `data/README.md`）
- 校验脚本：`python tools/validate_data.py`

数据来源和许可待补全。

## 本地预览

```
node tools/server.mjs
```

打开 `http://127.0.0.1:4173/petit_planet_cheatsheet/`。服务器把本目录挂在 `/petit_planet_cheatsheet/` 下，和线上 GitHub Pages 的子路径一样。所以页面里的路径一律写相对路径，不写 `/css/…` 这种绝对路径。

## 测试

```
cd tools
npm install
npx playwright test                 # 四种视口 × 全部测试
npx playwright test smoke           # 只跑冒烟测试
npm run size                        # 只跑体积检查
SHOTS_DIR=<目录> npx playwright test screens   # 截图：<视口>-<页面>.png
```

- 浏览器用系统装的 Edge（`playwright.config.mjs` 里的 `channel: 'msedge'`），不另下载内核。
- 四种视口：手机竖屏 390×844、手机横屏 844×390、平板竖屏 768×1024、电脑横屏 1280×800。
- 单个测试超时 30 秒，整轮超时 10 分钟。本地服务器由 Playwright 启动，跑完自动关掉。
- 测试对着正式数据 `data/*.json` 跑。测试里的物品、菜名都是正式数据里有的。
- 测试文件在 `tools/tests/`：
  - `smoke`：每页能打开、控制台没有报错、没有横向滚动、导航够得着且互通。
  - `itemcard`：物品小卡。`search`：全站搜索框外壳。
  - `recipes-using`：单测“能做的菜”的判断（`js/itemcard.js` 的 `fitsSlot`、`recipesUsing`，纯函数，不开页面）。只在电脑横屏跑。
  - `size`：体积检查，每页首次加载除图片外不超过 500KB，另测 `#item=` 打开小卡的情况。只在电脑横屏跑。
    - **按传输大小算**：GitHub Pages 会对 HTML、CSS、JS、JSON 做 gzip 压缩，玩家下载的是压缩后的字节。所以把每个非图片响应的内容用 gzip（默认压缩级别）压一遍，累加压缩后的字节数，和 500KB 比。本地服务器本身不压缩。
    - 输出里每页打印未压缩和 gzip 后的总数，以及每个文件的“未压缩/gzip 后”KB 数。
  - `screens`：截图，只在设了 `SHOTS_DIR` 时运行。
- 写新页面的测试时，可以用 `tests/helpers.mjs` 里的 `watchErrors`、`expectNoHScroll`、`expectHitArea`、`params`。

## 目录

| 路径 | 内容 |
|---|---|
| `index.html` `recipes.html` `flowers.html` `crops.html` `starsea.html` `about.html` | 六个页面，都在根目录 |
| `css/site.css` | 公共样式：颜色变量、布局、通用部件 |
| `js/site.js` | 每页都引入的入口：注入顶栏、导航、搜索框、物品小卡；转出全部公共接口 |
| `js/data.js` `js/util.js` `js/icons.js` `js/search.js` `js/itemcard.js` | 公共模块，页面代码不直接引用，统一从 `site.js` 取 |
| `data/` | 数据（JSON）、schema、示例数据 |
| `assets/` | 图标和配图，路径由 id 推出。物品图标（花色物品也算物品）：`assets/items/<物品 id>.webp`，`has_icon` 为 `true` 才有。品种图标：`assets/flowers/<品种 id>.webp`，只给花卉页用，物品小卡不用。菜品图标：`assets/dishes/<菜谱 id>.webp` |
| `tools/` | 校验脚本、本地服务器、Playwright 测试、部件样例页 `parts.html` |

## 写一个页面

页面骨架（六个页面都是这样）：

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>菜谱 · 星布谷地攻略</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="css/site.css">
<script type="module" src="js/site.js"></script>
<script type="module" src="js/recipes.js"></script>   <!-- 页面自己的脚本 -->
</head>
<body>
<main class="page" id="main">…</main>
</body>
</html>
```

顶栏（站名、导航、全站搜索框）由 `site.js` 注入，页面里不要写。当前页按文件名自动标记。

页面脚本这样取公共接口：

```js
import { loadData, itemLink, icon, esc, getParam, pageHref } from './site.js';
```

### 公共接口（都从 `js/site.js` 取）

| 接口 | 说明 |
|---|---|
| `loadData(名字)` | 读 `data/<名字>.json`，返回 Promise。同一个文件整页只请求一次。名字：`recipes` `items` `flowers` `flower-guides` `crops` `starsea` `names` `sources`。每页只加载自己要用的文件 |
| `itemLink(id, 文字?)` | 物品链接的 HTML：`<a class="lnk" href="#item=…" data-item="…">`。点了弹物品小卡。文字不给时显示 id |
| `openItem(id)` / `closeItem()` | 用代码打开、关闭物品小卡 |
| `icon(名字)` | 图标 HTML（Lucide 内联 SVG）。现有：`search` `arrow` `pin` `x` `pot` `box` `check` `flower` `sprout` `map` `info`。要新图标，在 `js/icons.js` 的 `PATHS` 里加一行 |
| `esc(文字)` | HTML 转义。数据里的文字拼进 `innerHTML` 之前都要转义 |
| `getParam(名字)` | 读当前网址的查询参数，已解码；没有时返回 `null` |
| `pageHref(页面, 参数)` | 拼跳转网址：`pageHref('starsea', { region: 'H83', island: 11 })` → `starsea.html?region=H83&island=11`。参数会正确编码 |
| `itemHash(id)` | `'#item=<编码后的 id>'` |
| `registerSearchSource(来源)` | 给全站搜索登记内容，见下文 |
| `createSearch(容器, { placeholder })` | 在容器里再放一个全站搜索框（首页的大搜索框用），返回其中的 `input` |

### 物品小卡

- 任何带 `data-item="<物品 id>"` 的元素，点了都弹出小卡。用 `itemLink()` 生成，它是 `<a>`，键盘也能打开。
- 网址带 `#item=<物品 id>` 时，打开页面就弹出小卡。打开小卡时网址片段同步改成 `#item=<id>`，可以直接复制分享；关闭后清掉。`items.json` 里没有的 id 不弹小卡。
- 小卡第一次打开时才加载 `items`、`recipes`、`starsea` 三个数据文件。
- 内容：
  - 标题行：图标（`has_icon` 为 `true` 时读 `assets/items/<id>.webp`，否则显示占位格，不发请求）、名称、类别和品质。标了 `uncertain` 的显示“待确认”。
  - 从哪获得（`kind` 为 `大类` 时不显示）：每条途径一行。星屿产出跳到 `starsea.html?region=<区>&island=<编号>`；只写了区的跳到 `starsea.html?region=<区>`；其他途径只显示文字和说明。
  - 包括：别的物品在 `groups` 里列了它，就列出这些物品，点了换成它们的小卡。`大类` 总是显示这一栏。`大类` 的 `notes` 里有“wiki 自述共 N 种……”（成员没列全）时，这句话用次要文字写在本栏下面；`notes` 的其他内容是数据维护说明，不显示。
  - 花卉（`category` 为 `花` 或 `花卉品种` 时，放在第一栏）：链接文字固定写“配方与育种”，跳到 `flowers.html?flower=<物品 id>`。小卡不加载 `flowers.json`。
  - 能做的菜：点菜名跳到 `recipes.html?q=<菜名>`。判断规则是 `js/itemcard.js` 的 `fitsSlot`（纯函数）：
    - 槽位的 `options` 里有它：算，不看品质。
    - 槽位的 `group` 是它本身或它所属的大类：槽位没有 `quality` 时算；有 `quality`（如 `紫`）时，物品的 `quality` 要和它一样才算。
    - 例外：`大类` 没有品质。槽位的 `group` 就是这个大类时，不看品质也算（大类的小卡列的是用到这一类的菜）。
    - 这道菜只靠带品质要求的槽位对上时，菜名后面标出要求，如“需紫色”。
  - 没有资料的栏写“暂无资料”。
- 交互：手机竖屏（宽度小于 600px）从底部弹起，其他视口居中。按 Esc、点关闭按钮、点小卡外面都能关闭；关闭后焦点回到打开它的链接。可点区域都不小于 44×44。

### 全站搜索

`site.js` 在顶栏放了搜索框外壳。搜索内容用 `registerSearchSource` 登记，结果按登记顺序分组显示，每组最多 8 条：

```js
registerSearchSource({
  group: '菜谱',                       // 结果分组的标题
  load: async () => {                  // 第一次搜索时调用一次，返回条目数组
    const recipes = await loadData('recipes');
    return recipes.map((r) => ({
      title: r.name,                   // 显示的名称，参与匹配
      keys: r.aliases ?? [],           // 别名，参与匹配
      sub: `${r.cookware} · ${r.dish_category}`,  // 可选，显示在名称后面
      href: pageHref('recipes', { q: r.name }),   // 点了跳到这里
    }));
  },
});
// 物品条目写 item: '<物品 id>'（不写 href），点了直接弹物品小卡。
```

- 匹配：忽略大小写和空白，名称或别名里包含输入就算命中。排序：完全相同 > 开头相同 > 包含，同档按名称长短。
- 回车跳到第一条结果；Esc 收起结果。
- 登记要在每个页面都执行，所以登记代码要放进一个由 `site.js` 引入的模块（如 `js/search-sources.js`），而不是某个页面自己的脚本。

### 页面间跳转的网址参数

参数值都用 `pageHref` 或 `URLSearchParams` 编码，读的时候用 `getParam` 解码。id 都是中文（wiki 正名）。

| 网址 | 意思 |
|---|---|
| `recipes.html?q=番茄龙虾汤` | 菜谱页带入搜索词。搜到唯一一道菜时直接展开 |
| `flowers.html?species=月季&color=黑绒` | 花卉页定位到品种和花色（花种 id、品种内的花色 id） |
| `flowers.html?species=月季` | 只定位到品种 |
| `flowers.html?flower=黑绒月季` | 值是花色全名或品种名对应的物品 id（如 `黑绒月季`、`月季`、`紫罗兰（品种）`），由花卉页解析成品种和花色。物品小卡用它 |
| `flowers.html?section=杂交方式` | 跳到花卉攻略的某一节（`flower-guides.json` 的节 id） |
| `crops.html?section=果王` | 跳到果王攻略的某一节（`crops.json` 的节 id） |
| `starsea.html?region=H83` | 星海页切到某个区（星海区 id） |
| `starsea.html?region=H83&island=11` | 切到区并高亮星屿。`island` 是区内编号 `no`，不是星屿名 |
| `starsea.html?item=竹笋` | 星海页按特产搜索（物品 id） |
| 任意页面 `#item=竹笋` | 打开页面就弹出这个物品的小卡 |

`#` 片段只用于物品小卡。页面内的其他定位都用查询参数，不用 `#`。

### 样式部件（`css/site.css`）

规范见工程的 `ui-design` 技能。各部件的样子见 `tools/parts.html`（本地预览时打开 `…/petit_planet_cheatsheet/tools/parts.html`）。

| 类名 | 用途 |
|---|---|
| `.page` | 页面主体：最大宽 1200px，居中 |
| `.sec` `.blk` | 一节、一块：竖排，间距 24px、16px |
| `.cols` > `.col` | 竖屏单列，横屏（宽度至少 720px）多列，每列至少 320px |
| `.grid` | 图标网格，自动换行。格子最小宽度用 `--cell` 改，默认 144px |
| `.hl` | 马克笔底色（标题、关键字） |
| `.lab` | 次要文字：14px 灰蓝 |
| `.none` | “暂无资料”等灰色文字 |
| `.lnk` | 能点的文字：虚线下划线 |
| `.go` | 能点的整行：至少 44px 高，里面放图标和 `.lnk` |
| `.tag` `.tag.key` `.tag.warn` | 标签；马克笔黄的关键数值（如体力）；“待确认” |
| `.head` `.ttl` | 条目标题行：图标 + 标题和副标题 + 右侧标签 |
| `.dish` | 圆形图标框 56px（菜品、花色），里面放 `<img>` 或占位图标 |
| `.thumb` `.thumb.empty` | 方形图标框 56px（物品）；`.empty` 是没有图标时的占位格 |
| `.slots` | 食材打勾清单 |
| `.steps` `.n` `.eq` `.fl` `.dot` | 编号步骤（育种路线）；花色圆点用 `style="--c:#颜色"` |
| `.rows` `.rows.wrap` | 一行一条的列表；`.wrap` 横排换行 |
| `.table-wrap` > `.table` | 表格；太宽时只在表格内横向滚动 |
| `.search` | 输入框外观（白底、蓝黑边） |

手机竖屏（宽度小于 600px）时导航固定在屏幕底部，`body` 已留出底部空间。
