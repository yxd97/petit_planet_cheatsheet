# 星布谷地攻略站

《星布谷地》玩家整理的非官方攻略站。首页就是搜索框：搜菜名、食材、花色、星屿，点一下看到答案。不要账号，没有广告和统计脚本。

线上地址：`https://yxd97.github.io/petit_planet_cheatsheet/`。仓库：`https://github.com/yxd97/petit_planet_cheatsheet`。

## 数据来源和许可

- **这是什么**：玩家整理的非官方攻略站。数据可能有错或过时（wiki 自述部分资料是测试版本的记录），以游戏内为准。
- **文字数据**：菜谱、物品、花卉配方、星屿产出等基础数据整理自 [B 站《星布谷地》wiki](https://wiki.biligame.com/xbgd/%E9%A6%96%E9%A1%B5) 的 746 个页面。这些页面上写的出处，按页面类别列在下面，引号里是页面上的原话（wiki 链接只留文字）。这些资料怎么采集的，wiki 没有写明，本站不替它们下结论。
  - 菜谱详情页（165 页）：
    - 105 页：“配方与描述取自社区图鉴站 pid.im，体力与效果来自 GitHub 图鉴站，两源交叉核对。”
    - 51 页：“配方与描述取自社区图鉴站 pid.im；本菜体力与效果暂无公开数据，待游戏内食谱图鉴核对后补充。”
    - 6 页：“配方与描述取自社区图鉴站 pid.im；体力与效果取自 The Petit Planet Wiki（英文社区库，0.95 终测记录）。”
    - 3 页（“冬虫夏草煲”“潮汐优格”“独角仙米面包”）：“配方与描述取自社区图鉴站 pid.im；体力数据来自 Petit Planet DB（测试版记录），效果暂无公开数据。”
  - 生物页：鱼、海岸生物、陆地生物（335 页）：
    - 297 页：“数据取自站内 生物 页（游戏内图鉴文案）。”
    - 22 页：“数据来源：社区图鉴站 pid.im 攻略百科。图鉴编号与记录尺寸待与游戏内图鉴核对后补充。”
    - 16 页：“数据来源：社区图鉴站 pid.im 攻略百科。图鉴编号与记录尺寸”
  - 物品页：花色、作物的各形态、材料、露卡果实、货币（206 页）：
    - 185 页：“数据来源：站内 植物 的物品卡片（原始描述照录）；图标取自 物品图鉴。”
    - 14 页：“数据来源：站内 杂物 的物品卡片（原始描述照录）；图标取自 物品图鉴。”
    - 4 页：“数据取自站内 露卡果实 页（游戏内文案）。”
    - 2 页（“牛油果”“苹果”）：“数据来源：宠物星球图鉴站（pid.im）与游戏客户端解包图标；本条目为站点基础材料页，数值（售价/堆叠）待游戏内确认。”
    - “露芽”页：“货币体系与获取渠道来自多份公开攻略（TapTap 货币速查、NGA 三测搬运、PTT 连接测试心得），三处对「露芽＝抽卡货币」的口径一致；具体数值随版本调整。”
  - 作物页：每种作物一页（17 页）：
    - 全部 17 页：“九种形态来自社区图鉴（pid.im 攻略百科），与站内 种植 页的五形态说明互为补充。”
    - 全部 17 页：“数据来源：pid.im 攻略百科（成熟周期 / 幼苗 / 变体），菜谱关联取自站内配方表；形态说明取自 变异作物。”
    - 16 页：“物品数据取自站内 植物 页（游戏内文案）。产出形态：瘦小 / 一般 / 奇异 / 丰硕 / 梦幻果王，随种植布局与施肥变化。”
    - “小麦”页：“物品数据取自站内 植物 页（游戏内文案），种植要点为公开攻略多站一致的测试版本记录。”
  - 花卉品种页（13 页）：
    - 全部 13 页：“数据来源：pid.im 攻略百科花卉表；玩法说明取自站内 杂交。”
  - 图鉴汇总页（4 页）：
    - “星屿产出”页：“数据来源：游侠网《星布谷地星屿产出物大全》（测试版本记录）；岛屿名称与站内 星屿名录 对照，个别译名两源不一致时以游戏内为准。”
    - “花卉图鉴”页：“玩法见 杂交；数据来源 pid.im 攻略百科。”
    - “采集图鉴”页：“数据来源 pid.im 攻略百科；这些材料是 DIY 家具的主要来源。这些材料在哪个岛掉落，见 星屿产出。”
    - “图鉴/作物”页没写出处。
  - 玩法说明页（6 页）：
    - 全部 6 页没写出处。
    - 其中 3 页（“杂交”“烹饪”“种植”）末尾写：“本页面内容由玩家自行整理编辑的资料站，游戏内容版本均为测试版本”

  原话里点名的站外来源有 8 个：pid.im（237 页）、GitHub 图鉴站（105 页）、The Petit Planet Wiki（6 页）、Petit Planet DB（3 页）、游侠网《星布谷地星屿产出物大全》（“星屿产出”页）、TapTap 货币速查（“露芽”页）、NGA 三测搬运（“露芽”页）、PTT 连接测试心得（“露芽”页）。“小麦”页写的是“公开攻略多站”，没写是哪几站。

  以上页数是 2026-12-06 逐页统计 wiki 原始页面源码得出的，结果和每种写法的例子存在 `data/wiki-statements.json`，声明页从这个文件读。
- **玩家攻略图**：种植布局、果王攻略、星海地图上的星屿位置等内容，也整理自玩家攻略图。作者：远行四刻（花卉）、星布谷地攻略组（果王）、猫冲冲（星海）。菜谱截图未署名。每张图的作者和平台记在 `data/sources.json` 的 `refs` 里，平台只写图上看得到的，声明页按这里显示；其中 40 道菜的体力值 wiki 暂无，取自这些菜谱截图（`recipes.json` 里这些菜的备注写着“体力值取自玩家攻略图”）。
- **本站自己没有对游戏做解包等逆向操作。**
- **图标**：图标来自 wiki 的文件页，另有 1 张果王配图截自玩家攻略图（星布谷地攻略组）。wiki 文件页对图标来路的写法不一样，按原话分四类：
  1. 文件页的说明或上传摘要字面写着“客户端解包图标（Texture2D/Sprite）”的，主要是花色和作物图标；
  2. 文件页只写“图标（Texture2D/Sprite）”、没写来路的，不下结论；
  3. 文件页写出处是 pid.im 的（“菜谱立绘（pid.im 攻略百科）”“生物立绘（pid.im 攻略百科）”），包括全部菜品图标；
  4. 文件页只写了用途（如“生物图鉴图标”）或没有说明的。

  各类的张数以 `data/sources.json` 为准，声明页 `about.html` 打开时从这个文件算出来显示。每张图的出处记在 `sources.json` 的 `assets` 里，文件页说明或上传摘要字面写着“解包”的标了 `wiki_says_datamined`。
- **页面上的标记**：“待确认”是资料读不清或拿不准的地方；星屿产出里的“玩家攻略记载”是玩家攻略图上有、wiki 没列的；鱼、海岸生物、陆地生物的获取方式（钓鱼、赶海、捕虫）是按 wiki 图鉴的分类归的，wiki 页面上没有明说；部分物品没有图标，是因为 wiki 上没有，或者 wiki 上的图和名字对不上，所以没放。
- **许可**：数据和攻略文字沿用 wiki 首页的 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans) 协议（署名、相同方式共享）。转载请注明出处，并沿用同一协议。wiki 的“关于本站”页另写着 CC BY-NC-SA 3.0，和首页不一致；本站按首页的说法，两处原文记在 `data/sources.json` 的 `license_note` 里。代码的许可还没有定。
- **素材版权**：游戏内的美术素材和名称，版权归游戏官方所有。

## 数据

- 数据文件在 `data/`：`recipes.json` `items.json` `flowers.json` `flower-guides.json` `crops.json` `starsea.json` `names.json` `sources.json`，字段说明和 schema 见 `data/README.md`。另有 `wiki-statements.json`：声明页用的“wiki 页面上写的出处”统计结果，见 `data/README.md` 最后一节。
- 数据由仓库外的整理脚本从 wiki 抓取、再和玩家攻略图比对整理而成，本仓库只保存结果。每个字段的写法见 `data/README.md`。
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
  - `smoke`：每页能打开、控制台没有报错、没有横向滚动、导航够得着且互通；带截坏的参数和 `#item=` 片段也能正常打开；数据文件读不到时页面写一句提示。
  - `itemcard`：物品小卡。`search`：全站搜索（各组、别名、同名区分、排序、展开、键盘、输入法组字、读屏语义、数据何时加载）。
  - `flows`：全流程，对应“从输入关键词到看到答案最多点 2 下”等原则（首页搜菜名、花色、食材，示例问题，菜谱 → 小卡 → 星海）。
  - `about`：声明页。每个要点一条断言；数字和 `data/sources.json`、`data/items.json`、`data/recipes.json` 一致；“wiki 页面上写的出处”一节和 `data/wiki-statements.json` 一致，README 的同一节也逐条核对；行内链接的可点区域不小于 44×44。
  - `recipes` `flowers` `breeding` `crops` `starsea`：各页面。
  - 只要一个“空页面”来放小卡、搜索框时，用 `tools/host.html`：它只引入 `site.js`，自己不加载数据，`<base href="../">` 让相对路径和正式页面一样。不要借正式页面。
  - `recipes-using`：单测“能做的菜”的判断（`js/itemcard.js` 的 `fitsSlot`、`recipesUsing`，纯函数，不开页面）。只在电脑横屏跑。
  - `size`：体积检查，每页首次加载除图片外不超过 500KB，另测 `#item=` 打开小卡的情况。只在电脑横屏跑。
    - **按传输大小算**：GitHub Pages 会对 HTML、CSS、JS、JSON 做 gzip 压缩，玩家下载的是压缩后的字节。所以把每个非图片响应的内容用 gzip（默认压缩级别）压一遍，累加压缩后的字节数，和 500KB 比。本地服务器本身不压缩。
    - 输出里每页打印未压缩和 gzip 后的总数，以及每个文件的“未压缩/gzip 后”KB 数。
  - `screens`、`flowers-screens`、`starsea-screens`：截图（全站和小卡、花卉页、星海页），只在设了 `SHOTS_DIR` 时运行。
- 写新页面的测试时，可以用 `tests/helpers.mjs` 里的：
  - `watchErrors(page, allow)`：记下控制台报错、脚本异常、HTTP 4xx/5xx、请求失败。
  - `expectNoHScroll(page)`：没有横向滚动。
  - `expectHitArea(locator)`：可点区域不小于 44×44。元素本身够大就算；不够大的，在以它为中心的 44×44 方框四条边的中点上用 `elementFromPoint` 实际找最上层的元素，都要是它或它里面的东西（靠透明伪元素撑开的小链接也能这样量）。
  - `expectFullyShown(page, locator, 名称)`：元素上下沿都露在顶栏和屏幕底边（手机竖屏时是底部导航）之间。
  - `startComposing(input, 拼音)`、`endComposing(input, 上屏文字)`：模拟输入法组字。
  - `params(page)`、`expectHash(page, hash)`、`withSite(page, fn, arg)`。

## 目录

| 路径 | 内容 |
|---|---|
| `index.html` `recipes.html` `flowers.html` `crops.html` `starsea.html` `about.html` | 六个页面，都在根目录。页面自己的脚本和样式：`js/<页面>.js`、`css/<页面>.css`（首页是 `home`） |
| `css/site.css` | 公共样式：颜色变量、布局、通用部件 |
| `js/site.js` | 每页都引入的入口：注入顶栏、导航、搜索框、物品小卡；转出全部公共接口 |
| `js/data.js` `js/util.js` `js/icons.js` `js/search.js` `js/itemcard.js` | 公共模块，页面代码不直接引用，统一从 `site.js` 取 |
| `js/search-sources.js` | 全站搜索的内容登记，由 `site.js` 引入 |
| `js/breeding.js` | 育种路线推导（纯函数），花卉页用，测试直接引入 |
| `js/crops-config.js` | 果王页的显示规则：各节顺序、哪些内容不显示（纯数据和纯函数），果王页和全站搜索共用 |
| `data/` | 数据（JSON）、schema、示例数据 |
| `assets/` | 图标和配图，路径由 id 推出。物品图标（花色物品也算物品）：`assets/items/<物品 id>.webp`，`has_icon` 为 `true` 才有。品种图标：`assets/flowers/<品种 id>.webp`，只给花卉页用，物品小卡不用。菜品图标：`assets/dishes/<菜谱 id>.webp` |
| `tools/` | 校验脚本、本地服务器、Playwright 测试、部件样例页 `parts.html`、测试宿主页 `host.html` |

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

数据文件读失败（断网、HTTP 出错）时，`loadData` 在页面主体最上面写一句“数据没有加载出来，请刷新重试”（`role="alert"`，一页只写一次），各页不用自己处理。

页面脚本这样取公共接口：

```js
import { loadData, itemLink, icon, esc, getParam, pageHref } from './site.js';
```

### 公共接口（都从 `js/site.js` 取）

| 接口 | 说明 |
|---|---|
| `loadData(名字)` | 读 `data/<名字>.json`，返回 Promise。同一个文件整页只请求一次。名字：`recipes` `items` `flowers` `flower-guides` `crops` `starsea` `names` `sources` `wiki-statements`。每页只加载自己要用的文件 |
| `itemLink(id, 文字?)` | 物品链接的 HTML：`<a class="lnk" href="#item=…" data-item="…">`。点了弹物品小卡。文字不给时显示 id |
| `openItem(id)` / `closeItem()` | 用代码打开、关闭物品小卡 |
| `icon(名字)` | 图标 HTML（Lucide 内联 SVG）。现有：`search` `arrow` `pin` `x` `pot` `box` `check` `flower` `sprout` `map` `info`。要新图标，在 `js/icons.js` 的 `PATHS` 里加一行 |
| `esc(文字)` | HTML 转义。数据里的文字拼进 `innerHTML` 之前都要转义 |
| `getParam(名字)` | 读当前网址的查询参数，已解码；没有时返回 `null`。网址被截坏（如 `?q=%E7%AC`，解码后含 U+FFFD）时也返回 `null`，当成没有这个参数 |
| `pageHref(页面, 参数)` | 拼跳转网址：`pageHref('starsea', { region: 'H83', island: 11 })` → `starsea.html?region=H83&island=11`。参数会正确编码 |
| `itemHash(id)` | `'#item=<编码后的 id>'` |
| `registerSearchSource(来源)` | 给全站搜索登记内容，见下文 |
| `createSearch(容器, { placeholder })` | 在容器里再放一个全站搜索框（首页的大搜索框用），返回其中的 `input` |
| `norm(文字)` | 匹配用的写法：转小写、去掉空白 |
| `matchScore(名称和别名数组, q)` | `q` 要先 `norm`。返回匹配档次：0 完全相同、1 开头相同、2 包含、-1 不匹配。全站搜索、菜谱页、星海特产搜索共用 |
| `aliasMap(names, ...类型)` | 从 `names.json` 取某几类（如 `'菜谱'`）的别名，返回 `Map`：正名 → 别名数组 |
| `clearable(输入框)` | 在输入框后面加一个清除按钮（Lucide 的 x，读屏名字“清空”）：框里有字时才显示，点了清空、焦点回到输入框、派发一次 `input` 事件。全站搜索、菜谱页、星海特产搜索都用它；输入框要有占位文字（靠 `:placeholder-shown` 判断空不空） |
| `onInput(输入框, fn)` | 输入框文字变了就调 `fn`。输入法组字期间（`compositionstart` 到 `compositionend`）不调，组字结束后调一次，免得按还没上屏的拼音过滤 |
| `uncertainText(uncertain_note)` | “待确认”原因的显示文字：开头和“；”后面的字段名换成中文（如 `stamina：` → `体力：`），映射写在 `js/util.js` 的 `FIELD_NAMES` |
| `headBottom()` | 吸顶顶栏底边的位置（像素，相对视口）。平板竖屏时顶栏有两行 |
| `scrollToEl(元素, gap = 24)` | 把元素滚到顶栏下面，留 `gap` 像素 |
| `reveal(段落数组, { smooth })` | 尽量少滚，让几段内容露在顶栏和屏幕底边（手机竖屏时是底部导航上沿）之间。参数是 `[[上沿元素, 下沿元素], …]`，按重要性排，第一段一定照顾到。`smooth` 为 `true` 时平滑滚动，系统设了“减少动态效果”时直接跳过去 |

### 物品小卡

- 任何带 `data-item="<物品 id>"` 的元素，点了都弹出小卡。用 `itemLink()` 生成，它是 `<a>`，键盘也能打开。
- 网址带 `#item=<物品 id>` 时，打开页面就弹出小卡。打开小卡时网址片段同步改成 `#item=<id>`，可以直接复制分享；关闭后清掉。`items.json` 里没有的 id 不弹小卡。
- 小卡第一次打开时才加载 `items`、`recipes`、`starsea` 三个数据文件。
- 内容：
  - 标题行：图标（`has_icon` 为 `true` 时读 `assets/items/<id>.webp`，否则显示占位格，不发请求）、名称、类别和品质。标了 `uncertain` 的显示“待确认”，下面用次要文字写原因（`uncertainText` 处理过的 `uncertain_note`）。
  - 从哪获得（`kind` 为 `大类` 时不显示）：每条途径一行。星屿产出跳到 `starsea.html?region=<区>&island=<编号>`；只写了区的跳到 `starsea.html?region=<区>`；其他途径只显示文字和说明。
  - 包括：别的物品在 `groups` 里列了它，就列出这些物品，点了换成它们的小卡。`大类` 总是显示这一栏。`大类` 的 `notes` 里有“wiki 自述共 N 种……”（成员没列全）时，这句话用次要文字写在本栏下面；`notes` 的其他内容是数据维护说明，不显示。
  - 花卉（`category` 为 `花` 或 `花卉品种` 时，放在第一栏）：链接文字固定写“配方与育种”，跳到 `flowers.html?flower=<物品 id>`。小卡不加载 `flowers.json`。
  - 能做的菜：点菜名跳到 `recipes.html?q=<菜名>`。判断规则是 `js/itemcard.js` 的 `fitsSlot`（纯函数）：
    - 槽位的 `options` 里有它：算，不看品质。
    - 槽位的 `group` 是它本身或它所属的大类：槽位没有 `quality` 时算；有 `quality`（如 `紫`）时，物品的 `quality` 要和它一样才算。
    - 例外：`大类` 没有品质。槽位的 `group` 就是这个大类时，不看品质也算（大类的小卡列的是用到这一类的菜）。
    - 这道菜只靠带品质要求的槽位对上时，菜名后面标出要求，如“需紫色”。
  - 没有资料的栏写“暂无资料”。
- 交互：手机竖屏（宽度小于 600px）从底部弹起，其他视口居中。按 Esc、点关闭按钮、点小卡外面都能关闭；关闭后焦点回到打开它的链接。
- 可点区域：关闭按钮 44×44；途径里的星海链接、“包括”、“能做的菜”、“配方与育种”都是整行链接（`.go`），至少 44px 高；“包括”里只有两个字的物品名不到 44px 宽，靠透明伪元素把点击范围撑到 44×44（见下文样式部件）。测试 `itemcard` 用 `expectHitArea` 按实际点得到的范围核对：苹果小卡的关闭按钮和全部整行链接，花色和品种小卡的“配方与育种”，大类小卡“包括”里两个字的物品名。

### 全站搜索

`site.js` 在顶栏放了搜索框（首页不放，首页用 `createSearch` 放了一个大搜索框）。搜索内容在 `js/search-sources.js` 里用 `registerSearchSource` 登记，分五组：

| 组 | 内容 | 点了去哪 | 次要文字 |
|---|---|---|---|
| 菜谱 | 菜名，认 `aliases` 和 `names.json` 的别名 | `recipes.html?q=<菜名>` | 厨具 · 分类 · 难度 |
| 花卉 | 花卉品种、花色，认别名 | `flowers.html?species=` 或 `?species=&color=` | “花卉品种 · N 个花色”或“花色 · 品种 · 品质” |
| 物品 | 全部物品和食材大类，认别名 | 直接弹物品小卡 | 类别 · 品质；大类写“食材大类”，花写“花色” |
| 星海 | 星海区、星屿，认别名 | `starsea.html?region=` 或 `?region=&island=` | “星海区”或“星屿 · 区名” |
| 攻略 | 花卉攻略和果王攻略的章节标题（果王只收页面上显示的节） | `flowers.html?section=`、`crops.html?section=` | 花卉攻略 / 果王攻略 |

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

- **数据什么时候加载**：搜索框第一次获得焦点（或开始输入）时，才调用各组的 `load`，加载 `recipes` `items` `flowers` `flower-guides` `crops` `starsea` `names` 七个数据文件。页面打开时不加载，页面首次加载的体积不因为搜索变大。
- 匹配：忽略大小写和空白，名称或别名里包含输入就算命中。组内排序：完全相同 > 开头相同 > 包含，同档按名称长短。有完全相同或开头相同的组排在前面，同档按登记顺序（菜谱、花卉、物品、星海、攻略）。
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
| `flowers.html?species=月季&color=黑绒` | 花卉页定位到品种和花色（花种 id、品种内的花色 id） |
| `flowers.html?species=月季` | 只定位到品种 |
| `flowers.html?flower=黑绒月季` | 值是花色全名或品种名对应的物品 id（如 `黑绒月季`、`月季`、`紫罗兰（品种）`），由花卉页解析成品种和花色。物品小卡用它 |
| `flowers.html?section=杂交方式` | 跳到花卉攻略的某一节（`flower-guides.json` 的节 id） |
| `crops.html?section=果王` | 跳到果王攻略的某一节（`crops.json` 的节 id） |
| `starsea.html?region=H83` | 星海页切到某个区（星海区 id） |
| `starsea.html?region=H83&island=11` | 切到区并高亮星屿。`island` 是区内编号 `no`，不是星屿名 |
| `starsea.html?item=竹笋` | 星海页按特产搜索（物品 id）。没给 `region` 时切到第一个产出它的区；只有一个星屿产出时直接高亮它 |
| 任意页面 `#item=竹笋` | 打开页面就弹出这个物品的小卡 |

`#` 片段只用于物品小卡。页面内的其他定位都用查询参数，不用 `#`。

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
| `.rows li > a`、`.ttl h2 a.lnk`、`a.tag` | 不用加类名：这几处链接可能不到 44×44（两个字的物品名、标题里的花色名、出处标签），`site.css` 给它们加了透明伪元素，以链接为中心把点击范围撑到至少 44×44，样子不变 |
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
