# 星布谷地攻略站

《星布谷地》玩家整理的非官方攻略站。首页就是搜索框：搜菜名、食材、花色、星屿、发色，点一下看到答案。不要账号，没有广告和统计脚本。

线上地址：`https://yxd97.github.io/petit_planet_cheatsheet/`。仓库：`https://github.com/yxd97/petit_planet_cheatsheet`。

## 数据来源和许可

- **这是什么**：玩家整理的非官方攻略站。数据可能有错或过时，以游戏内为准。
- **数据来源**：
  - [B 站《星布谷地》wiki](https://wiki.biligame.com/xbgd/%E9%A6%96%E9%A1%B5)
  - [远行四刻](https://xhslink.cn/o/GuJGTGCJe6)（小红书）
  - [星布谷地攻略组](https://xhslink.cn/o/2aDOS1AxsIl)（小红书）
  - [猫冲冲](https://xhslink.cn/o/vowPvO7g90)（小红书）
  - [GameWith 《星布谷地》攻略站](https://gamewith.ai/petitplanet/zh-hans/)
- **许可**：数据和攻略文字采用 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans) 协议（署名、非商业性使用、相同方式共享）。转载请注明出处，不得商用，并沿用同一协议。代码的许可还没有定。
- **素材版权**：游戏内的美术素材和名称，版权归游戏官方所有。
- **页面上的标记**：“待确认”是资料读不清或拿不准的地方。
- **反馈**：有问题、发现数据错误，到仓库的 [Discussions](https://github.com/yxd97/petit_planet_cheatsheet/discussions) 留言。
- **其他**：部分资料是测试版本的记录，可能和正式服不一样；鱼、海岸生物、陆地生物的获取方式（钓鱼、赶海、捕虫）是按 wiki 图鉴的分类归的；有些物品没有图标。

## 数据

- 数据文件在 `data/`：`recipes.json` `items.json` `flowers.json` `flower-guides.json` `crops.json` `guides.json` `starsea.json` `dye.json` `names.json` `sources.json`，字段说明和 schema 见 `data/README.md`。每条记录的出处记在它的 `source` 字段里，每张攻略图的作者记在 `sources.json` 的 `refs` 里，只给维护的人看，页面不显示。
- 数据里讲出处的文字，页面上也不显示：
  - 菜谱备注：“体力值 / 难度取自玩家攻略图……”整条不显示；括号里讲出处的（如“（玩家攻略图卡片右上角标；……）”）去掉。规则在 `js/recipes.js` 的 `notesShown`。
  - 物品小卡的途径说明照数据原样显示，数据里的途径说明不写出处（如星屿产出的限定词写成“限定：三色”）。
  - 星海页：星屿和星海区的 `notes`、区域概览各栏的 `note` 都不显示。星屿的旧名（`aliases`）只给搜索用，页面不显示。
  - 出处不显示后还拿不准的值，数据里标 `uncertain`，页面显示“待确认”。星海区概览里拿不准的条目记在 `uncertain_items`，页面在条目旁标“待确认”，原因照它的 `note` 写。
- 数据由仓库外的整理脚本从 wiki 抓取、再和玩家攻略图比对整理而成，本仓库只保存结果。每个字段的写法见 `data/README.md`。例外：`guides.json`（攻略页的内容）是手写的整理稿，直接在本仓库里改；它的原始材料是 `flower-guides.json` 和 `crops.json`。
- 校验脚本 `tools/validate_data.py` 依赖 `jsonschema`（Python 3，本仓库在 3.12 上跑过）。建一个虚拟环境装上再跑（在本目录下执行）：

  ```
  python -m venv .venv
  .venv/Scripts/python -m pip install jsonschema      # 这是 Windows 的路径；macOS、Linux 上换成 .venv/bin/python
  .venv/Scripts/python tools/validate_data.py         # 校验 data/；加 --check-assets 另查图标
  ```

  `.venv` 只在本机用，不要提交。

## 本地预览

```
node tools/server.mjs              # 端口默认 4173；换端口：PORT=5000 node tools/server.mjs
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
- 端口默认 4173。被占用时设环境变量 `PORT` 换一个，如 `PORT=4300 npx playwright test`（配置和服务器都读它）。
- 测试对着正式数据 `data/*.json` 跑。测试里的物品、菜名都是正式数据里有的。
- 测试文件在 `tools/tests/`：
  - `smoke`：每页能打开、控制台没有报错、没有横向滚动、导航够得着且互通；四种视口之外的宽度（320～1280 每 20px 一档、640×360、600×800）顶栏不多占行、导航不折行不溢出、每项 44×44，首页入口在 320、360 宽排得下；带截坏的参数和 `#item=` 片段也能正常打开；数据文件读不到时页面写一句提示。
  - `itemcard`：物品小卡。`search`：全站搜索（各组、别名、改名前的旧名（花色、星屿）、同名区分、排序、展开、键盘、输入法组字、读屏语义、数据何时加载）。
  - `flows`：全流程，对应“从输入关键词到看到答案最多点 2 下”等原则（首页搜菜名、花色、食材，示例问题，菜谱 → 小卡 → 星海）。
  - `about`：声明页。每个要点一条断言（数据来源、许可和协议链接、素材版权、“待确认”的意思）；不谈游戏数据是怎么采集的，不链接数据文件；README 的“数据来源和许可”一节也核对同样的要点；行内链接的可点区域不小于 44×44。
  - `recipes` `flowers` `breeding` `crops` `starsea` `dye`：各页面（`breeding` 是育种路线和系谱树的单测；两个攻略页的测试在 `crops` 里）。
    - `starsea`：地图（坐标换算、整备点、星门、推荐顺序、标签不重叠、相邻星屿至少隔 44px、可点区域）、走星门切区（不整页刷新、键盘、焦点）、限时的区、星屿详情（特产和限定词、生物、标签、阶段、旅行漂流星、推荐顺序）、区域概览的“待确认”、特产搜索、网址参数（含改名前的旧网址）、页面上不出现旧岛名和讲出处的字样、选中星屿后详情和高亮都露在屏幕上。没有地图的区（正式数据里没有）用改过的数据模拟。
  - 只要一个“空页面”来放小卡、搜索框时，用 `tools/host.html`：它只引入 `site.js`，自己不加载数据，`<base href="../">` 让相对路径和正式页面一样。不要借正式页面。
  - `dye`：染发页（四种视口）：首屏、倒查 10 种发色（单染、混染、点名的搭配、各颜色能用的花，和 `js/dye-lookup.js` 算的逐个对照）、同色普通花合成一行、路线图（默认收起、点开、键盘、和花卉图鉴同一个花色的树和步骤一致、全部要杂交的花和 `breeding.js` 一致）、正查（单染图点名的花（从 `by_hair` 去掉补上的蓝品花，22 种）、补上的蓝品花和它们的依据、没有条目的、全部金品、粉紫罗兰）、发色链接跳到倒查、本页搜索（别名、回车、清除、输入法组字）、混染表（9 × 9、两侧一致、和数据相同、整张放得下）、网址参数和前进后退（查 1 次、查 6 次都是后退一次回到空状态、再一次离开；带参数打开；取消查询不留空步；小卡开着时）、乱写的参数、“待确认”、不横向滚动和可点区域、两块的排列。逐个对照数据的几条只在电脑横屏跑。
  - `dye-lookup`：单测染发页的查询（`js/dye-lookup.js`，纯函数）：期望值按 `data/README.md` 的规则另写一份算，再加几条照染发图手查的结果；网址参数的读写往返、别名和不合法的值。只在电脑横屏跑。
  - `recipes-using`：单测“能做的菜”的判断（`js/itemcard.js` 的 `fitsSlot`、`recipesUsing`、`qualityNeed`，纯函数，不开页面）。只在电脑横屏跑。
  - `recipe-filter`：单测菜谱筛选（`js/recipe-filter.js`，纯函数）：全部“素材 × 稀有度 × 口径”组合对照测试里另写的一份算法；“及以上”规则、没有品质资料的大类、被点名的具体物品、多选的“或”和跨项的“且”、网址参数的读写往返和不合法的值。只在电脑横屏跑。
  - `recipes-panel`：菜谱页的筛选面板（四种视口）：默认折叠 / 展开、菜谱在第一屏、用控件选条件、两种范围（口径）、网址重开、和菜名搜索叠加、清空、“资料里没有……”、不合法的参数、只用键盘操作、可点区域。设了 `SHOTS_DIR` 时另截手机竖屏和电脑横屏的图：`<视口>-筛选-<名字>.png`。
  - `size`：体积检查，每页首次加载除图片外不超过 500KB，另测 `#item=` 打开小卡的情况（苹果；花的小卡淡粉雏菊另加载 `dye.json`）。只在电脑横屏跑。
    - **按传输大小算**：GitHub Pages 会对 HTML、CSS、JS、JSON 做 gzip 压缩，玩家下载的是压缩后的字节。所以把每个非图片响应的内容用 gzip（默认压缩级别）压一遍，累加压缩后的字节数，和 500KB 比。本地服务器本身不压缩。
    - 输出里每页打印未压缩和 gzip 后的总数，以及每个文件的“未压缩/gzip 后”KB 数。
  - `screens`、`flowers-screens`、`starsea-screens`、`dye-screens`：截图（全站和小卡、花卉图鉴页和花卉杂交攻略页、星海页、染发页和导航），只在设了 `SHOTS_DIR` 时运行。
- 写新页面的测试时，可以用 `tests/helpers.mjs` 里的：
  - `watchErrors(page, allow)`：记下控制台报错、脚本异常、HTTP 4xx/5xx、请求失败。
  - `expectNoHScroll(page)`：没有横向滚动。
  - `expectHitArea(locator)`：可点区域不小于 44×44。元素本身够大就算；不够大的，在以它为中心的 44×44 方框四条边的中点上用 `elementFromPoint` 实际找最上层的元素，都要是它或它里面的东西（靠透明伪元素撑开的小链接也能这样量）。
  - `expectFullyShown(page, locator, 名称)`：元素上下沿都露在顶栏和屏幕底边（手机竖屏时是底部导航）之间。
  - `startComposing(input, 拼音)`、`endComposing(input, 上屏文字)`：模拟输入法组字。
  - `expectOnScreen(page, locator)`：元素露在屏幕里。`brokenImages(page, scope)`：列出没加载成功的图片。
  - `PAGES`（全部页面，按导航顺序）、`NAV_TEXT`（导航 7 项的文字）。
  - `params(page)`、`expectHash(page, hash)`、`withSite(page, fn, arg)`。

## 目录

| 路径 | 内容 |
|---|---|
| `index.html` `recipes.html` `flowers.html` `starsea.html` `dye.html` `breeding.html` `crops.html` `about.html` | 八个页面，都在根目录。页面自己的脚本和样式：`js/<页面>.js`、`css/<页面>.css`（首页是 `home`；两个攻略页 `breeding.html`、`crops.html` 共用 `guide`；关于页是静态页，只有样式，没有自己的脚本）。页面分两类，见下文“两类页面” |
| `css/site.css` | 公共样式：颜色变量、布局、通用部件 |
| `js/site.js` | 每页都引入的入口：注入顶栏、导航、搜索框、物品小卡；转出全部公共接口 |
| `js/data.js` `js/util.js` `js/icons.js` `js/search.js` `js/itemcard.js` | 公共模块，页面代码不直接引用，统一从 `site.js` 取 |
| `js/search-sources.js` | 全站搜索的内容登记，由 `site.js` 引入 |
| `js/breeding.js` | 育种路线推导、系谱树（纯函数），花卉图鉴页和染发页用，测试直接引入 |
| `js/pedigree-view.js`、`css/pedigree.css` | 系谱图的画法（把 `breeding.js` 推出来的树画成 HTML）和样式。花卉图鉴页、染发页共用 |
| `js/dye-lookup.js` | 染发的查询（纯函数）：倒查、正查、混染表、网址参数。染发页用，测试直接引入。见下文“染发页” |
| `js/recipe-filter.js` | 菜谱筛选（纯函数）：条件的网址参数读写、哪些菜命中。菜谱页用，测试直接引入。见下文“菜谱页的筛选” |
| `js/guide.js` | 攻略页的统一模板：读 `data/guides.json`，画规则清单和布局图。`breeding.html`、`crops.html` 共用 |
| `data/` | 数据（JSON）、schema、示例数据 |
| `assets/` | 图标和配图，路径由 id 推出。物品图标（花色物品也算物品）：`assets/items/<物品 id>.webp`，`has_icon` 为 `true` 才有。品种图标：`assets/flowers/<品种 id>.webp`，只给花卉页用，物品小卡不用。菜品图标：`assets/dishes/<菜谱 id>.webp` |
| `tools/` | 校验脚本、本地服务器、Playwright 测试、部件样例页 `parts.html`、测试宿主页 `host.html` |

## 两类页面

除了首页和关于页，站点只有两类页面。新增内容先判断它属于哪一类。

| | 数据库页 | 攻略页 |
|---|---|---|
| 讲什么 | 游戏里有什么：一条一条的数据 | 一项通用机制：规则和推荐布局 |
| 现有 | 菜谱 `recipes.html`、花卉图鉴 `flowers.html`、星海 `starsea.html`、染发 `dye.html` | 花卉杂交 `breeding.html`、果王 `crops.html` |
| 内容从哪来 | 数据文件，页面按数据画（每个品种自己的系谱图、每道菜自己的配方） | `data/guides.json`，手写的整理稿 |
| 统一的样子 | 页头 `.db-top`：标题 + 本页搜索框（`.db-find`），搜索结果另起一行（`.db-hits`）；要按条件筛时，筛选面板（`.db-filter`）也另起一行放在页头里；下面是分类切换和条目 | `js/guide.js` 的模板：标题；左边“规则”（打勾清单 `.check`，一条一句）；右边“布局”（一份图例 + 几个 `.plot` 网格）；可选的相关页面链接 |
| 不放什么 | 机制说明、种植布局（给一个去对应攻略页的链接） | 和具体条目挂钩的内容：布局里只用代号（亲本 A、亲本 B、子代；目标作物、别的作物） |

- 个别页面可以在统一的样子之外自定义：星海页的地图是自己画的，页头仍用 `.db-top`。
- 要加一篇攻略：在 `data/guides.json` 加一条，照 `breeding.html` 建一个页面（`<main class="page" id="main" data-guide="<攻略 id>">`），在 `js/site.js` 的 `NAV` 里加一项。全站搜索自动收录它的标题和 `keywords`。

## 写一个页面

页面骨架（八个页面都是这样）：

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

数据文件读失败（断网、HTTP 出错）时，`loadData` 在页面主体最上面写一句“数据没有加载出来，请刷新重试”（`role="alert"`，一页只写一次），各页不用自己处理。

页面脚本这样取公共接口：

```js
import { loadData, itemLink, icon, esc, getParam, pageHref } from './site.js';
```

### 公共接口（都从 `js/site.js` 取）

| 接口 | 说明 |
|---|---|
| `loadData(名字)` | 读 `data/<名字>.json`，返回 Promise。同一个文件整页只请求一次。名字：`recipes` `items` `flowers` `flower-guides` `crops` `guides` `starsea` `dye` `names` `sources`（`sources`、`crops` 现在没有页面加载；`flower-guides` 只有花卉图鉴页的“用途”表用）。每页只加载自己要用的文件。读失败时页面上写一句提示（见上）；可有可无的数据用 `loadData(名字, { quiet: true })`，读失败时不写提示，由调用的地方自己处理（物品小卡的“染发”一栏这样读 `dye`） |
| `QUALITIES` | 品质从低到高：`['普通', '蓝', '紫', '金']` |
| `qualityNeed(品质)` | 槽位品质要求的短写法：`至少紫色`；最高一档写 `需金色`。菜谱页的槽位和小卡“能做的菜”都用它 |
| `itemLink(id, 文字?)` | 物品链接的 HTML：`<a class="lnk" href="#item=…" data-item="…">`。点了弹物品小卡。文字不给时显示 id |
| `openItem(id)` / `closeItem()` | 用代码打开、关闭物品小卡 |
| `icon(名字)` | 图标 HTML（Lucide 内联 SVG）。现有：`search` `arrow` `pin` `x` `pot` `box` `check` `flower` `sprout` `map` `grid` `info` `funnel` `down` `palette`。要新图标，在 `js/icons.js` 的 `PATHS` 里加一行 |
| `esc(文字)` | HTML 转义。数据里的文字拼进 `innerHTML` 之前都要转义 |
| `getParam(名字)` | 读当前网址的查询参数，已解码；没有时返回 `null`。网址被截坏（如 `?q=%E7%AC`，解码后含 U+FFFD）时也返回 `null`，当成没有这个参数 |
| `pageHref(页面, 参数)` | 拼跳转网址：`pageHref('starsea', { region: 'H83', island: 11 })` → `starsea.html?region=H83&island=11`。参数会正确编码 |
| `itemHash(id)` | `'#item=<编码后的 id>'` |
| `registerSearchSource(来源)` | 给全站搜索登记内容，见下文 |
| `createSearch(容器, { placeholder })` | 在容器里再放一个全站搜索框（首页的大搜索框用），返回其中的 `input` |
| `norm(文字)` | 匹配用的写法：转小写、去掉空白 |
| `matchScore(名称和别名数组, q)` | `q` 要先 `norm`。返回匹配档次：0 完全相同、1 开头相同、2 包含、-1 不匹配。全站搜索、菜谱页、花卉图鉴页、星海特产搜索共用 |
| `aliasMap(names, ...类型)` | 从 `names.json` 取某几类（如 `'菜谱'`）的别名，返回 `Map`：正名 → 别名数组 |
| `clearable(输入框)` | 在输入框后面加一个清除按钮（Lucide 的 x，读屏名字“清空”）：框里有字时才显示，点了清空、焦点回到输入框、派发一次 `input` 事件。全站搜索、菜谱页、花卉图鉴页、星海特产搜索都用它；输入框要有占位文字（靠 `:placeholder-shown` 判断空不空） |
| `onInput(输入框, fn)` | 输入框文字变了就调 `fn`。输入法组字期间（`compositionstart` 到 `compositionend`）不调，组字结束后调一次，免得按还没上屏的拼音过滤 |
| `uncertainText(uncertain_note)` | “待确认”原因的显示文字：开头和“；”后面的字段名换成中文（如 `stamina：` → `体力：`），映射写在 `js/util.js` 的 `FIELD_NAMES` |
| `headBottom()` | 吸顶顶栏底边的位置（像素，相对视口）。平板竖屏时顶栏有两行 |
| `scrollToEl(元素, gap = 24)` | 把元素滚到顶栏下面，留 `gap` 像素 |
| `reveal(段落数组, { smooth })` | 尽量少滚，让几段内容露在顶栏和屏幕底边（手机竖屏时是底部导航上沿）之间。参数是 `[[上沿元素, 下沿元素], …]`，按重要性排，第一段一定照顾到。`smooth` 为 `true` 时平滑滚动，系统设了“减少动态效果”时直接跳过去 |

### 物品小卡

- 任何带 `data-item="<物品 id>"` 的元素，点了都弹出小卡。用 `itemLink()` 生成，它是 `<a>`，键盘也能打开。
- 网址带 `#item=<物品 id>` 时，打开页面就弹出小卡。打开小卡时网址片段同步改成 `#item=<id>`，可以直接复制分享；关闭后清掉。浏览器后退、前进（染发页从空状态查询时会记一笔历史）时小卡跟着网址走：网址里没有 `#item=` 就关掉，有就打开那个物品（查询参数也变了时浏览器只派发 `popstate`，不派发 `hashchange`，两种都要处理）。改片段用 `replaceState`，`history.state` 照留（染发页靠它认历史，见“染发页”）。打开小卡要先等数据，等的时候又换了物品或小卡被关掉，先前那次等完数据后不再弹出。关掉后马上又打开（如后退后马上前进、关掉的同一刻改了片段），上一次关闭晚到的 `close` 事件不再清片段、不动焦点，网址留着新开的那张的 `#item=`。`items.json` 里没有的 id 不弹小卡；改过名的物品，旧 id（现在是它的别名，如 `香槟雏菊`）照样弹出，网址片段换成新 id。
- 小卡第一次打开时才加载 `items`、`recipes`、`starsea` 三个数据文件；第一次打开花（`category` 为 `花`）的小卡时再加载 `dye`。
- 内容：
  - 标题行：图标（`has_icon` 为 `true` 时读 `assets/items/<id>.webp`，否则显示占位格，不发请求）、名称、类别和品质。标了 `uncertain` 的显示“待确认”，下面用次要文字写原因（`uncertainText` 处理过的 `uncertain_note`）。
  - 从哪获得（`kind` 为 `大类` 时不显示）：每条途径一行。星屿产出跳到 `starsea.html?region=<区>&island=<编号>`；只写了区的跳到 `starsea.html?region=<区>`；其他途径只显示文字和说明。说明照数据原样显示；说明里“；待确认：原因”这一段，“待确认”显示成标签（`.tag.warn`），原因照写。
  - 包括：别的物品在 `groups` 里列了它，就列出这些物品，点了换成它们的小卡。`大类` 总是显示这一栏。`大类` 的 `notes` 里有“wiki 自述共 N 种……”（成员没列全）时，这句话去掉开头的“wiki 自述”，写成“共 N 种，这里列出 M 种”，用次要文字放在本栏下面；`notes` 的其他内容是数据维护说明，不显示。
  - 价格（`kind` 为 `大类` 或没有 `price` 时不显示这一栏，不写“暂无资料”；放在“从哪获得”后面，因为都是“怎么拿到、值多少”）：`sell` 写“卖价 24 碎钱”；生物的 `sell_stars` 写“卖价 180 / 198 / 234 碎钱”，后面用次要文字标“1 / 2 / 3 星”；`buy` 另起一行，`buy_what` 为 `种子` 写“种子 2 碎钱”，为 `本体` 写“买价 10 碎钱”。价格不单独标待确认，物品带 `uncertain` 时照标题行的写法。生成这几行的是纯函数 `priceLines(price)`（`js/itemcard.js`）。
  - 烹饪提示（有 `cook_warning` 的物品）：整句话原样放在标题行下面，用 `.tag.warn`。这类物品不显示“能做的菜”这一栏（不是没资料，是不能做菜）。
  - 花卉（`category` 为 `花` 或 `花卉品种` 时，放在第一栏）：链接文字固定写“配方与育种”，跳到 `flowers.html?flower=<物品 id>`。小卡不加载 `flowers.json`。
  - 染发（`category` 为 `花`、`dye.json` 的 `by_flower` 里有这朵花时，放在“花卉”后面）：单染的发色和朵数，如“粉色 · 3 朵”，链接到 `dye.html?flower=<物品 id>`。`by_flower` 标了 `uncertain` 的，后面带“待确认”标签和原因（`uncertainText`）。没有条目的花（没点名的紫品，金品）不显示这一栏，不写“暂无资料”。
  - 能做的菜：点菜名跳到 `recipes.html?q=<菜名>`。判断规则是 `js/itemcard.js` 的 `fitsSlot`（纯函数）：
    - 槽位的 `options` 里有它：算，不看品质。
    - 槽位的 `group` 是它本身或它所属的大类：槽位没有 `quality` 时算；有 `quality`（如 `紫`）时，物品的 `quality` 要**等于或高于**它才算（普通 < 蓝 < 紫 < 金：金色物品能放进要求紫色的槽位）。没有品质的物品放不进有品质要求的槽位。
    - 例外：`大类` 没有品质。槽位的 `group` 就是这个大类时，不看品质也算（大类的小卡列的是用到这一类的菜）。
    - 这道菜只靠带品质要求的槽位对上时，菜名后面标出要求（对上的槽位里最低的那档），如“至少紫色”；要求金色写“需金色”。标的是菜的要求，不是物品的品质：金色物品对上要求紫色的槽位，也标“至少紫色”。
  - 没有资料的栏写“暂无资料”。
- 交互：手机竖屏（宽度小于 600px）从底部弹起，其他视口居中。按 Esc、点关闭按钮、点小卡外面都能关闭；关闭后焦点回到打开它的链接。
- 可点区域：关闭按钮 44×44；途径里的星海链接、“包括”、“能做的菜”、“配方与育种”都是整行链接（`.go`），至少 44px 高；“包括”里只有两个字的物品名不到 44px 宽，靠透明伪元素把点击范围撑到 44×44（见下文样式部件）。测试 `itemcard` 用 `expectHitArea` 按实际点得到的范围核对：苹果小卡的关闭按钮和全部整行链接，花色和品种小卡的“配方与育种”，大类小卡“包括”里两个字的物品名。

### 全站搜索

`site.js` 在顶栏放了搜索框（首页不放，首页用 `createSearch` 放了一个大搜索框）。搜索内容在 `js/search-sources.js` 里用 `registerSearchSource` 登记，分六组：

| 组 | 内容 | 点了去哪 | 次要文字 |
|---|---|---|---|
| 菜谱 | 菜名，认 `aliases` 和 `names.json` 的别名 | `recipes.html?q=<菜名>` | 厨具 · 分类 · 难度 |
| 花卉 | 花卉品种、花色，认别名 | `flowers.html?species=` 或 `?species=&color=` | “花卉品种 · N 个花色”或“花色 · 品种 · 品质” |
| 物品 | 全部物品和食材大类，认别名 | 直接弹物品小卡 | 类别 · 品质；大类写“食材大类”，花写“花色” |
| 星海 | 星海区、星屿，认别名（星屿改名前的旧名在星屿的 `aliases` 和 `names.json` 里，如搜“望洋之屿”得到“夜岸屿”） | `starsea.html?region=` 或 `?region=&island=` | “星海区”或“星屿 · 区名” |
| 染发 | 染发页一条（另认“发色”“鲜花染发”等）；10 种发色各一条，另认“染粉色”“粉色头发”这类写法。花名不收进这一组（搜花名看花卉组、物品组） | `dye.html`；发色是 `dye.html?hair=<发色>` | 发色写“发色”；染发页不写 |
| 攻略 | 每篇攻略一条：标题，另认 `guides.json` 里的 `keywords`（如“退化”“丰硕”） | 攻略所在的页面（`breeding.html`、`crops.html`） | 不写 |

同名的东西（如花色“紫罗兰”和花卉品种“紫罗兰”）靠次要文字分清。

登记格式：

```js
registerSearchSource({
  group: '菜谱',                       // 结果分组的标题
  load: async () => {                  // 只调用一次，返回条目数组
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

- **数据什么时候加载**：搜索框第一次获得焦点（或开始输入）时，才调用各组的 `load`，加载 `recipes` `items` `flowers` `guides` `starsea` `dye` `names` 七个数据文件。页面打开时不加载，页面首次加载的体积不因为搜索变大。
- 匹配：忽略大小写和空白，名称或别名里包含输入就算命中。组内排序：完全相同 > 开头相同 > 包含，同档按名称长短。有完全相同或开头相同的组排在前面，同档按登记顺序（菜谱、花卉、物品、星海、染发、攻略）。
- 每组先列 5 条，多的点“还有 N 条”展开。
- 输入法组字期间不过滤（用 `onInput`），上屏后才搜。
- 键盘：上下键在结果和“还有 N 条”之间选（首尾相接），回车打开选中的那条或展开那一组（没选时打开第一条结果），Esc 收起。
- 框里有字时右边有清除按钮（`clearable`）。
- 读屏：输入框是 `role="combobox"`，`aria-expanded` 随结果框展开收起变化，`aria-activedescendant` 指向选中的那条，收起后去掉；结果框是 `listbox`，每组是 `group`，每条结果和“还有 N 条”按钮是 `option`。

### 页面间跳转的网址参数

参数值都用 `pageHref` 或 `URLSearchParams` 编码，读的时候用 `getParam` 解码。id 都是中文（wiki 正名）。

| 网址 | 意思 |
|---|---|
| `recipes.html?q=番茄龙虾汤` | 菜谱页带入搜索词。搜到唯一一道菜时直接展开 |
| `recipes.html?mat=海鱼&qual=紫&mode=必需&diff=简单,招牌&ware=煮锅&cat=汤羹` | 菜谱页的筛选条件，可以和 `q` 一起用。见下文“菜谱页的筛选” |
| `flowers.html?species=月季&color=黑绒` | 花卉图鉴页定位到品种和花色（花种 id、品种内的花色 id）：只显示这个花色的系谱。花色改过名时，旧 id 也认（旧 id 加品种名是它的别名，如雏菊的 `香槟`） |
| `flowers.html?species=月季` | 只定位到品种：显示这个品种的全部系谱。两个参数都不给时显示全部品种 |
| `flowers.html?flower=黑绒月季` | 值是花色全名、花色别名或品种名对应的物品 id（如 `黑绒月季`、`香槟雏菊`、`月季`、`紫罗兰（品种）`），由花卉图鉴页解析成品种和花色。物品小卡用它 |
| `flowers.html?section=…` | 旧链接：花卉攻略原来在花卉页里，按节定位。现在一律转到 `breeding.html` |
| `crops.html?section=…` | 旧链接：果王攻略原来分节。现在整篇一屏，参数不起作用，页面照常打开 |
| `starsea.html?region=H83` | 星海页切到某个区（星海区 id） |
| `starsea.html?region=H83&island=11` | 切到区并高亮星屿。`island` 是区内编号 `no`，不是星屿名。星屿改名时编号不变，旧网址照旧定位到同一座岛 |
| `starsea.html?item=竹笋` | 星海页按特产搜索（物品 id；名称和别名也认，物品的 `aliases` 和 `names.json` 都算，如 `?item=漂流流星` 得到旅行漂流星）。没给 `region` 时切到第一个产出它的区；只有一个星屿产出时直接高亮它 |
| `dye.html?hair=粉色` | 染发页倒查一种发色（10 种之一，写全名“粉色”） |
| `dye.html?flower=淡粉雏菊` | 染发页正查一朵花：花色全名，也认别名（如 `香槟雏菊`）和“短名 + 品种别名”（如 `白马齿苋`），打开后网址换成全名。和 `hair` 一起给时以 `flower` 为准。物品小卡用它 |
| 任意页面 `#item=竹笋` | 打开页面就弹出这个物品的小卡 |

`#` 片段只用于物品小卡。页面内的其他定位都用查询参数，不用 `#`。

### 星海页

页头（`.db-top`）是标题和特产搜索；下面是区的切换、地图、星屿详情、区域概览。代码在 `js/starsea.js`，字段见 `data/README.md` 的 starsea 一节。

- **区的切换**：限时开放的区（有 `limited`）在区名后面加一个标签（`limited.label`，如“沐雪季限定”）；切到这个区时，区名下面写怎么进去（`limited.entry`）。
- **地图**：SVG，按 `map_pos`、`map.center`、`map.gates` 画，坐标乘上 `map.aspect` 换回原图比例，不拉伸。
  - 星屿：圆圈里写编号；2阶段的圆圈是虚线；推荐先去的填马克笔黄，旁边的小标签写第几站（`order`：首站、第 2 站、第 3 站）。
  - 整备点：中心的星球，旁边写 `map.center.label`。
  - 星门：拱门图标，下面写 `label`，有 `caption` 时再一行小字。星门只表示在岛群的哪一侧，不按远近画：原图位置离岛群（星屿和整备点的外框）太远时，逐轴收到海岸线外面一点，方向不变。有 `to` 的是链接，点了（或聚焦后按回车）切到那个区，不整页刷新，焦点落到对面回来的那道星门上；没有 `to` 的只显示。
  - 名字放得下时写在星屿旁边，放不下时地图上只写编号，名字列在下面的清单里。推荐顺序的小标签和整备点的名字一直显示，放不下时先把地图放大（宽度放得下为止）。
  - 大小：按星屿、整备点、收紧后的星门算，四周给海岸线留够地方（海岸线不被画布边裁掉）。宽度放得下；横屏（详情在右边）时，打开页面的第一屏就看得到整张地图和图例（特产搜索的结果展开时不跟着缩）；竖屏（详情在地图下面）时，滚到地图顶边，下面还露得出详情的标题和第一栏。屏幕太矮时宁可地图比一屏高，也让相邻星屿的圆心至少隔 44px。
  - 手机横屏这类矮的横屏：详情吸在顶栏下面，星屿清单放到地图下面，滚到地图下半部时详情还在旁边。
- **星屿详情**：标题行写编号、名字、区名，有推荐顺序时右边是“首站”这类标签。下面各栏：特产（带限定词，点了弹物品小卡）、生物、标签（有才写，如“采矿”）、阶段、旅行漂流星（有才写，写编号，栏名是物品 `旅行漂流星` 的名字）。
- **特产搜索**：结果按区列出产出它的星屿；没有星屿产出、只在区域概览里列了的，指向那个区的概览栏（栏名写在结果上），这一栏把它标了待确认时，结果上也标“待确认”（原因只在区域概览里写）。
- **区域概览**：分布友邻和 `overview` 各栏；`uncertain_items` 里的条目旁标“待确认”，后面用次要文字写原因。超过 12 项的栏默认收起。

### 染发页

页头（`.db-top`）是标题和花名搜索；下面是 10 种发色的选择、查询结果、混染表、规则。查询逻辑在 `js/dye-lookup.js`（纯函数），页面代码在 `js/dye.js`，字段见 `data/README.md` 的 dye 一节（“没有条目的花色”“页面怎么用”两段）。

- **倒查**（选一种发色）：结果分“单染”“混染”两块，横屏（宽度至少 720px）并排，竖屏上下排，单染在前。
  - 单染：名单从 `by_flower[].single` 取（`by_hair` 只有图上点了名的花和蓝品花）。
    - 普通花（`mix` 不为 null）同色可以互换，按花的颜色合成一行：“白色的普通花 · 任选一种 · 30 朵”，下面列出有哪些（花名点了弹物品小卡）；只有一种时直接写花名。`by_hair` 的 `preferred` 只有一项时，那朵花标“优先”，排在组里第一个。
    - 要杂交的花（蓝品、紫品，`mix` 为 null）一朵一行，只写花名、朵数、品质。整行是一个按钮（`aria-expanded`），点了（或聚焦后按回车、空格）在下面展开它的杂交路线图，再点收起。路线图第一次展开时才画。粉色、黄色这种行多的发色也照样一朵一行。顺序：优先用的、品质从低到高；同一品质里依据是 `按花色推` 的排在后面。
    - 依据（`single.basis`）：`按花色推`、`游戏里确认` 用次要文字（`.lab.dy-basis`）写在按钮后面，照字面写；`图上写明`、`同色互换` 不写（前者就是染发图，后者是规则里的“同色替换”）。正查的“单染”一栏同样写在朵数后面。物品小卡的“染发”一栏不写依据。
  - 混染：`mixing.pairs` 里染出这种发色的每一对，写成“红色的花 30 朵 + 白色的花 30 朵”。`by_hair` 里两项的 `preferred` 和 `more_combos` 是点名的搭配，按两朵花的颜色挂在对应的一对下面，两朵花按这一对颜色的顺序写（“如 白雏菊 + 黄雏菊”，`preferred` 的标“优先”）。下面按颜色列出每种颜色能用的花（`flower_color` 是这个颜色、`mix` 不为 null 的条目，混染表里这个颜色的基础花排第一）。同一种颜色的两种花一起放没有资料，不推。
- **正查**（搜花名）：搜索框认花色全名、别名、“短名 + 品种别名”，输入法组字期间不过滤，有清除按钮，回车选第一个。结果最多列 12 个，多的写“还有 N 个，再多打几个字”。选中一朵花后：
  - 有条目：“单染”写发色和朵数；“混染”写它和另外八种颜色的花各 30 朵分别染出什么（从 `flower_color` 查 `pairs`）；`mix` 为 null 的写“暂无资料”（不是“不能混染”）。发色是链接，点了倒查这个发色。
  - 没有条目：到 `flowers.json` 查品质，金品写“金品花用来挑染，这里还没有收录”，其余写“暂无资料”。
  - 要杂交的花（品质不是普通）多一栏“杂交”，同样点了展开路线图；每朵花都有去花卉图鉴的“配方与育种”。
- **路线图**：推导用 `js/breeding.js`（取 `alternatives()` 排第一的那条配法，和花卉图鉴页单个花色的视图一样），画法用 `js/pedigree-view.js` 的 `treeHtml`（和花卉图鉴页共用，样式在 `css/pedigree.css`）。这里的节点不是按钮，整棵树对读屏软件隐藏，另用 `stepsText` 给出步骤。
- **混染表**：9 × 9，行、列是花的颜色，格子是发色，对角线空着；表上面一句是 `rules` 里“混染”的原文。宽不到 720px（手机竖屏、窄的横屏手机）时格子里色块在上、名字在下，表格撑满一行宽，列宽按内容平分：宽 360px 起整张放得下；更窄时只在表格里横向滚动，页面本身不横向滚动。倒查时这个发色的格子压马克笔；正查时花的颜色那一行的行头加粗。
- **规则**：`rules` 里“概率”“同色替换”两条，原文照写，各一句。数据里有依据为 `按花色推` 的花时，再加一句本站写的（`data-rule="按花色推"`）：“蓝品花单染按花本身的颜色算：3 朵，染出同名的发色。标“按花色推”的还没逐个在游戏里试过。”
- **待确认**：`by_flower` 标了 `uncertain` 的花（现在只有粉紫罗兰）在单染名单、混染的“能用的花”、正查的标题旁都带“待确认”标签（`.tag.warn`），原因用 `uncertainText()` 写（`flower_color` 显示成“花的颜色”）。另一种待确认是花色本身拿不准（`flowers.json` 的 `uncertain`，如香槟美人蕉的名字）：正查的标题旁也标，和花卉图鉴页一样。两种都有时标题旁只放一个标签，原因各写一行（`.why[data-of="flower"]`、`.why[data-of="dye"]`），不合在一起。
- **网址和前进后退**：`?hair=`、`?flower=` 两个参数（见上文网址参数表），最多一个生效。不管查了多少次，后退一次回到没有查询的染发页（空状态：网址里没有 `?hair`、`?flower`），再后退一次离开本页；前进回到最后一次查询（`popstate` 时重读网址）。做法（代码在 `js/dye.js` 开头）：
  - 从空状态做第一次查询：`pushState` 记一笔，这一笔的 `history.state` 写 `{ dyeFromEmpty: true }`。之后再换查询（换发色、换花、正查倒查互换）：`replaceState`，`state` 照留。
  - 取消查询（再点一次按下的发色）：当前这一笔带着 `dyeFromEmpty` 时 `history.back()`，回到记它之前的那个空状态；不带时（直接带着参数打开的那一笔）`replaceState` 成空状态。这样历史里不会有两笔相邻的空状态，任何时候按后退页面都会变；回到空状态后再查询，又算第一次。
  - 直接带着 `?hair=`、`?flower=` 打开（外链、物品小卡的“染发”链接）：没有空状态可回，之后的查询只替换，后退一次就离开本页。
  - 标记在 `history.state` 里，刷新后还在。物品小卡改 `#item=` 片段时 `state` 照留。
  - 打开页面时把网址理成规范的写法（别名换成全名，不认识的参数去掉，`#item=` 片段留着），用 `replaceState`，不多记一笔。
  - 没处理的：在地址栏手改 `#` 片段会多一笔不带标记的历史（浏览器自己记的）；`history.back()` 还没走完的一瞬间又点了一个发色，这一下会被后退冲掉。
- **发色的颜色**：10 个发色色块的颜色定义在 `css/dye.css` 开头的变量（`--hair-white` 等）。这是数据的颜色（游戏里的发色），不是界面配色，只用在发色的色块（`.hd[data-hair]`）上；取低饱和、和纸色协调的颜色，色块都有蓝黑描边，白色靠描边、黑色靠深浅和纸色分开。发色名始终另用文字写出来，不只靠颜色。花的颜色（混染里的“红色的花”）只写文字，不配色块，免得和发色混淆。
- 纯函数（`js/dye-lookup.js`，直接引入 `util.js`，不经过 `site.js`）：

  | 接口 | 说明 |
  |---|---|
  | `dyeIndex(dye, flowers)` | 索引：`hairs`、`colors`（9 种花的颜色）、`flowerOf`（全名 → 品种和花色）、`byItem`、`resolve`（网址和搜索认的写法 → 全名）、`entries`（本页搜索用） |
  | `singleFor(idx, 发色)` | 倒查单染：`{ swaps: [{ color, count, items }], named: [行] }`；行是 `{ item, count, quality, preferred, basis, uncertain, note }` |
  | `mixFor(idx, 发色)` | 倒查混染：`{ count, pairs: [{ colors, examples }], pools: [{ color, items }], unmatched }` |
  | `flowerInfo(idx, 花色全名)` | 正查：`{ status: 'entry' / 'gold' / 'none', single, mix: [{ with, hair }] 或 null, uncertain, note, sp, c, quality }` |
  | `mixTable(idx)`、`mixHair(idx, 颜色, 颜色)`、`poolOf(idx, 颜色)` | 混染表（9 × 9，对角线 null）、一对颜色的结果、一种颜色能用的花 |
  | `searchFlowers(idx, q)` | 本页搜索 |
  | `readQuery(get, idx)`、`queryParams(查询)` | 网址参数的读写；不认识的值当作没有 |
  | `needsBreeding(品质)`、`PARAMS`、`QUALITIES` | 要不要杂交（普通花不用）、参数名、品质顺序 |

### 菜谱页的筛选

菜谱页页头（`.db-top`）里，搜索框下面是筛选面板（`.db-filter`）。菜名搜索和筛选叠加：先筛，再在结果里按菜名搜。

- 条件：

  | 条件 | 网址参数 | 选项 | 说明 |
  |---|---|---|---|
  | 食材 | `mat` | 全部大类，加上被槽位的 `group` 点名的具体物品（如番茄、小麦、奶），值是物品 id | 选一个（下拉框）。页面上叫“食材”，代码和下文里叫“素材”（`mat`），是同一个条件 |
  | 稀有度 | `qual` | `普通` `蓝` `紫` `金` | 可不选。选了素材才显示、才起作用 |
  | 范围 | `mode` | `可放`（页面上写“能放的菜”，默认，不写进网址）、`必需`（页面上写“点名要的菜”） | 选了素材才显示。代码里叫“口径”（`MODES`），参数值不变 |
  | 难度 | `diff` | 数据里的难度，加上 `隐藏/秘制`（没有难度的菜按菜谱类型） | 多选，网址里用英文逗号隔开 |
  | 厨具 | `ware` | 烤箱、煮锅、榨汁机、通用 | 多选 |
  | 分类 | `cat` | 数据里的 `dish_category` | 多选 |

- 同一项里多选是“或”，不同项之间是“且”。
- 两种范围（代码里叫口径，以“海鱼 + 紫”为例）：
  - **可放**（页面上写“能放的菜”）：手上有紫色海鱼，能放进哪些菜。候选是素材自己和它的成员（`groups` 里列了它的物品），取品质正好是所选稀有度的；有一个候选能用 `fitsSlot` 放进任一槽位就算（包括只写“鱼”不限品质的菜、要求紫色鱼的菜）。没选稀有度时候选不筛品质。
  - **必需**（页面上写“点名要的菜”）：哪些菜点名要它：有一个槽位的 `group` 就是这个素材，且品质要求正好是所选稀有度；没选稀有度时不看品质。只写“鱼”的菜不算点名要海鱼。
- 资料缺口：范围是“能放的菜”、选了稀有度，而素材的候选里没有这一档品质（成员都没有品质资料，或资料里没有这一档）时，列表区空着，只在第一行命中数的位置写“资料里没有紫色的蘑菇”（普通那档写“资料里没有普通的荤菜”），不显示“共 0 道”。数据分不出“游戏里本来没有这一档”和“缺资料”，所以用两种情况都说得通的说法，不写“暂无资料”。“点名要的菜”看的是菜谱的要求，照常算。
- 不合法的参数值（不认识的素材、稀有度、口径、多选值，截坏的值）当作没有。稀有度、口径没有素材时不起作用。多选的值按选项的顺序写回网址。
- 页面：面板第一行是“筛选”开关（角标是生效的条件数：食材、稀有度、“点名要的菜”各算 1 个，多选项每选一个算 1 个）、命中数“共 N 道”（有条件或搜索词时才显示；资料缺口时写“资料里没有……”。这个位置是一直在的实时区域 `role="status"`，结果变了读屏会读，面板展开时也在第一屏）、“清空筛选”（有条件时才显示，只清筛选，不清搜索词）。屏幕宽、高都至少 600px 时面板默认展开，否则（手机）默认收起。网址随条件即时改写；点开一道菜时 `q` 换成菜名，筛选条件留着。
- 纯函数在 `js/recipe-filter.js`（页面代码只管控件和显示）。它直接从 `itemcard.js` 引入 `fitsSlot`，不经过 `site.js`（`site.js` 一引入就改页面，测试里用不了）：

  | 接口 | 说明 |
  |---|---|
  | `filterIndex(items, recipes)` | 面板的选项和素材的候选：`{ materials: [{ id, name, kind }], pools: Map<素材 id, 候选物品[]>, difficulties, wares, cats }` |
  | `emptyFilter()` | 什么都没选的条件：`{ mat: null, qual: null, mode: '可放', diff: [], ware: [], cat: [] }` |
  | `normalizeFilter(条件, idx)` | 去掉不认识的值，多选去重并按选项顺序排；没有素材时稀有度、口径回到默认 |
  | `readFilter(get, idx)` | 从网址参数读条件。`get(名字)` 返回参数值或 `null`，页面里传 `getParam` |
  | `filterParams(条件)` | 条件写成 `{ 参数名: 值或 null }`，交给 `pageHref`；默认值和没选的写 `null`（不出现在网址里） |
  | `activeCount(条件)` | 生效的条件数 |
  | `filterRecipes(recipes, idx, 条件)` | `{ ids, gap }`：`ids` 是命中的菜谱 id 集合，没有任何条件时是 `null`（全部显示）；`gap` 为 `true` 表示资料缺口（见上），这时 `ids` 是空集合 |
  | `candidates(idx, 素材, 稀有度)`、`materialHit(recipe, 条件, 候选)`、`difficultyOf(recipe)` | 上面用到的几步，`recipe-filter.spec.mjs` 直接测这三个 |
  | `QUALITIES` `MODES` `PARAMS` | 品质顺序、两种口径、网址参数名 |

### 样式部件（`css/site.css`）

规范的要点写在 `css/site.css` 开头的注释里。各部件的样子见 `tools/parts.html`（本地预览时打开 `…/petit_planet_cheatsheet/tools/parts.html`）。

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
| `.rows li > a`、`.ttl h2 a.lnk` | 不用加类名：这两处链接可能不到 44×44（两个字的物品名、标题里的花色名），`site.css` 给它们加了透明伪元素，以链接为中心把点击范围撑到至少 44×44，样子不变 |
| `.go` | 能点的整行：至少 44px 高，里面放图标和 `.lnk` |
| `.tag` `.tag.key` `.tag.warn` | 标签；马克笔黄的关键数值（如体力）；“待确认” |
| `.head` `.ttl` | 条目标题行：图标 + 标题和副标题 + 右侧标签 |
| `.dish` | 圆形图标框 56px（菜品、花色），里面放 `<img>` 或占位图标 |
| `.thumb` `.thumb.empty` | 方形图标框 56px（物品）；`.empty` 是没有图标时的占位格 |
| `.db-top` `.db-find` `.db-hits` | 数据库页的页头：标题 + 本页搜索框，宽屏并成一行；搜索结果另起一行 |
| `.chips` > `.chip` | 标签按钮（分类切换、筛选条件）：可点区域至少 44×44；按下的（`aria-pressed="true"`）白底描边，文字（`.t`）压马克笔。花卉图鉴页的品种选择器、菜谱页的筛选面板都用它 |
| `.db-filter` | 数据库页的筛选面板，放在 `.db-top` 里另起一行：`.flt-bar`（“筛选”开关 `.flt-tog`、命中数 `.flt-count`、清空 `.flt-clear`）；`.flt` 是两列网格，左边条件名 `.flt-k`，右边下拉框（`.search.flt-sel` 包一个 `select`）或 `.chips`；品质色点 `.qd[data-q]` |
| `.slots` | 食材打勾清单 |
| `.check` | 规则打勾清单（攻略页）：`li` 里放 `icon('check')` 和一句话，关键词用 `<b class="hl">` |
| `.plots` > `.plot` > `.cell` | 种植网格（攻略页的布局图）：`--cols` 给列数；格子底色 `.s-mark` `.s-plain` `.s-fill` `.s-note` `.s-ghost`，空格 `.cell.empty`；图例用 `.legend` |
| `.steps` `.n` `.eq` `.fl` `.dot` | 编号步骤、配方（亲本 + 亲本 → 产出）；花色圆点用 `style="--c:#颜色"` |
| `.rows` `.rows.wrap` | 一行一条的列表；`.wrap` 横排换行 |
| `.table-wrap` > `.table` | 表格；太宽时只在表格内横向滚动 |
| `.search` | 输入框外观（白底、蓝黑边） |

手机竖屏（宽度小于 600px）时导航固定在屏幕底部（7 列），`body` 已留出底部空间。宽 840～1023px（横屏手机）和 600～699px（窄的横屏手机，如 640×360；窄平板）的屏幕上，导航的图标放到文字上面，每项窄下来：前一段站名、7 项导航和搜索框排一行，后一段站名和导航一行、搜索框一行，顶栏不比导航 6 项时高。宽不到 360px 时底部导航去掉左右内边距，7 项每项仍有 44px 宽。
