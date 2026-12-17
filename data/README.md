# 数据文件说明

本目录放网站用的结构化数据。每个文件的精确定义在 `schema/<文件名>.schema.json`（JSON Schema 2020-12）。本文件说明每个字段的含义，每种数据附 2 条示例。

`examples/` 下是一套能通过校验的示例数据（字段写法照 wiki，部分数值是示例）。正式数据合成之前，页面开发可以先用它。

## 通用约定

| 约定 | 说明 |
|---|---|
| 文件格式 | UTF-8 JSON。`sources.json`、`dye.json` 是对象，其余文件都是数组，一条记录一个元素 |
| 谁来改 | `guides.json` 是手写的，直接改；其余文件由仓库外的整理脚本生成，不要手改 |
| `id` | 用 wiki 正名（中文）。不能有空白和 `/ \ ? # % &`。图标路径由 id 推出，数据里不存路径 |
| `name` | 页面上显示的名称，用 wiki 正名 |
| `aliases` | 别名：refs 或其他来源的写法。搜索时认别名 |
| 品质 | 统一写 `普通` / `蓝` / `紫` / `金`。wiki 的“白色 / 灰色品质”记成 `普通` |
| 没有资料 | 单值字段写 `null`，列表字段写 `[]`。页面显示“暂无资料” |
| 不用的字段 | 每个对象只能有 schema 里列出的字段，多写的字段会被校验脚本报错 |

### `source`：每条记录都要写来源

```json
{ "wiki": "https://wiki.biligame.com/xbgd/番茄龙虾汤" }
{ "wiki": "https://wiki.biligame.com/xbgd/星屿产出", "refs": "exploration/0e60372c5b0a51236bbcb78115466a72.jpg" }
```

| 字段 | 说明 |
|---|---|
| `wiki` | wiki 页面网址。一个或多个（字符串或数组） |
| `refs` | 玩家攻略图（下文简称 refs）的文件名，写相对攻略图目录的路径，如 `flowers/99837a56….jpg`。攻略图本身不放在本仓库里，作者和平台记在 `sources.json` 的 `refs` 里。一个或多个 |
| `web` | 其他网络来源的网址数组 |
| `wiki_says_datamined` | `true` = 来源 wiki 页面自述含客户端解包内容，即页面上字面写着“解包”。本站用到的 wiki 页面里只有“苹果”“牛油果”两页（写的是“数据来源：宠物星球图鉴站（pid.im）与游戏客户端解包图标；……”）。只做记录，校验不额外检查 |

`wiki`、`refs`、`web` 至少写一个。

### `uncertain`：读不清时标出来

任何记录（菜谱、物品、花种、花色、配方、星海区、星屿、攻略节）都可以加：

| 字段 | 说明 |
|---|---|
| `uncertain` | `true` = 有读不清或拿不准的地方。页面显示“待确认” |
| `uncertain_note` | `uncertain` 为 `true` 时必填。写明哪个字段、为什么。例：`"stamina：wiki 自述暂无公开数据"` |

### 图标路径（由 id 推出）

| 图标 | 路径 | 什么时候必须有 |
|---|---|---|
| 菜品 | `assets/dishes/<菜谱 id>.webp` | 每道菜 |
| 品种 | `assets/flowers/<品种 id>.webp`（`flowers.json` 的 `id`） | 每个品种。`flowers/` 下只放品种图标 |
| 花色 | `assets/items/<花色全名>.webp`（`colors[].name`，也就是类别为“花”的物品 id） | 每个花色。和物品小卡共用这一个文件，花色物品的 `has_icon` 为 `true` |
| 其他物品 | `assets/items/<物品 id>.webp` | 不要求；有文件时 `has_icon` 为 `true` |
| 其他配图 | `assets/crops/`、`assets/starsea/`、`assets/guides/` | 不由 id 推出；只要求记进 `sources.json` |

---

## recipes.json 菜谱

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` / `name` / `aliases` | id、name | 见通用约定 |
| `cookware` | 是 | 厨具：煮锅 / 烤箱 / 榨汁机 / 通用，照 wiki 写 |
| `recipe_type` | | 菜谱类型：常规 / 隐藏/秘制 / 节日等，照 wiki 写 |
| `dish_category` | 是 | 菜品分类：主食 / 汤羹 / 甜点 / 烧烤 / 炖菜 / 饮品 / 炒菜 / 炸物等 |
| `difficulty` | 是 | 难度：简单 / 招牌 / 宴客。秘制菜 wiki 常不写，写 `null` |
| `stamina` | 是 | 恢复体力（整数）。wiki 有约 51 道菜没有体力数据，写 `null` |
| `effect` | | 其他效果，如 `大力播洒二阶*20秒` |
| `unlock` | | 菜谱怎么获得，如 `纸飞机奖池`、`哈佩诺友邻事件获得` |
| `slots` | 是 | 食材槽位，按 wiki 槽位顺序。奇迹盛宴这类没有固定槽位的写 `[]`，规则写进 `notes` |
| `slots[].need` | 是 | 槽位要求原文，如 `紫色稻米`、`番茄`、`素菜 / 荤菜` |
| `slots[].group` | | `need` 对应的物品或大类 id（指向 `items.json`）。对不上写 `null` |
| `slots[].quality` | | 品质要求，没有写 `null` |
| `slots[].count` | 是 | 数量 |
| `slots[].options` | 是 | 可选食材（物品 id 数组）。wiki 写“—”时为 `[]` |
| `slots[].options_note` | | 可选食材的说明。wiki 详情页最多列 14 种，后面写“等共 N 种”，没列全时在这里写明 |
| `notes` | | 备注，如 refs 上的“自由模式”“其中一项需紫色” |

示例 1（简单菜，有体力）：

```json
{
  "id": "番茄龙虾汤", "name": "番茄龙虾汤", "aliases": [],
  "cookware": "煮锅", "recipe_type": "常规", "dish_category": "汤羹", "difficulty": "简单",
  "stamina": 40, "effect": "大力播洒一阶*10秒", "unlock": "纸飞机奖池",
  "slots": [
    { "need": "番茄", "group": "番茄", "quality": null, "count": 1, "options": ["瘦小番茄", "番茄"],
      "options_note": "示例只列 2 种；wiki 原页列了 9 种" },
    { "need": "龙虾", "group": "龙虾", "quality": null, "count": 1, "options": ["螯龙虾", "蓝龙虾"] }
  ],
  "notes": [],
  "source": { "wiki": "https://wiki.biligame.com/xbgd/番茄龙虾汤" }
}
```

示例 2（体力暂无资料，带品质要求和疑点）：

```json
{
  "id": "梦幻水果烤虾拼盘", "name": "梦幻水果烤虾拼盘", "aliases": [],
  "cookware": "烤箱", "recipe_type": "常规", "dish_category": "烧烤", "difficulty": "宴客",
  "stamina": null, "effect": null, "unlock": null,
  "slots": [
    { "need": "金色水果", "group": "金色水果", "quality": "金", "count": 1, "options": ["梦幻果王草莓"],
      "options_note": "示例只列 1 种；wiki 原页列出 14 种，自述共 30 种" },
    { "need": "虾", "group": "虾", "quality": null, "count": 1, "options": ["医生虾"] },
    { "need": "虾", "group": "虾", "quality": null, "count": 1, "options": ["医生虾"] }
  ],
  "notes": ["refs 宴客菜谱（二）上有两道菜都写作“梦幻水果烤虾拼盘”，食材不同（示例备注）"],
  "source": { "wiki": "https://wiki.biligame.com/xbgd/梦幻水果烤虾拼盘",
              "refs": "cooking/ScreenShot_2026-12-05_215124_320.png" },
  "uncertain": true, "uncertain_note": "stamina：wiki 自述“体力与效果暂无公开数据”"
}
```

## items.json 物品

只收会出现在菜谱槽位、星屿产出、攻略里的物品，以及食材大类。家具、服饰不收。

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` / `name` / `aliases` | id、name | 见通用约定。花（`category` 为 `花`）的 `aliases` 就是 `flowers.json` 里这个花色的 `aliases`（改名前的旧名、wiki 另一处的写法），物品小卡靠它认旧链接，如 `#item=黑绒紫罗兰` 打开雾绒紫罗兰 |
| `kind` | 是 | `物品` = 具体的东西；`大类` = 抽象的食材大类（如“蔬菜”“红色水果”“虾”） |
| `category` | | wiki 的类别 / 子类：作物、花、采摘材料、材料、水生生物、海岸生物、陆地生物等 |
| `quality` | | 品质。能做菜的物品（作物形态、生物，和是某个食材大类成员、或被菜谱槽位点名的物品）有资料时填。树木、灌木、木材、矿产、货币这类不做菜的物品不填 |
| `groups` | 是 | 它属于哪些大类，写大类或物品的 id。例：`瘦小番茄` 属于 `番茄`、`蔬菜`。一个物品被别的物品列进 `groups`，它就有“成员”，物品小卡列出这些成员 |
| `obtain` | 是 | 获取途径数组，没有资料写 `[]` |
| `obtain[].type` | 是 | `星屿产出` / `种植` / `采集` / `钓鱼` / `赶海` / `捕虫` / `杂交` / `烹饪` / `商店` / `其他` |
| `obtain[].region` | | 星海区 id。区内通用产出只写区 |
| `obtain[].island` | | 星屿 id。同时写了 `region` 时，星屿必须在这个区里 |
| `obtain[].note` / `obtain[].source` | | 说明；这条途径另有来源时写 |
| `has_icon` | | `true` = 有 `assets/items/<id>.webp`。默认 `false` |
| `price` | | 价格，见下面“`price` 价格”。没有任何价格资料的物品不写 |
| `cook_warning` | | 不能拿来做菜的物品写一句提示，页面原样显示。现有两种写法：`烹饪有风险，无法烹饪`；正直爱洁蟹写 `有毒，放进料理会做出不能吃的菜`（在游戏里确认）。写了它的物品不在任何食材大类里，也不是菜谱槽位的可选食材。能做菜的物品不写 |
| `notes` | | 备注 |

### `price` 价格

格连商店的固定价格，单位是碎钱（游戏里的货币）。只有具体物品（`kind` 为 `物品`）有，大类没有。没有数的键不写；一个数都没有的物品不写 `price`，页面不显示价格。

| 字段 | 说明 |
|---|---|
| `sell` | 卖价：把这个物品卖给格连商店得多少碎钱。正整数。生物不写这个键 |
| `sell_stars` | 生物（鱼、虫、海岸生物）的星级售价，正好三个正整数，按 **1 星、2 星、3 星** 的顺序，从低到高（可以相等）。来源只说是“1/2/3 星的售价”，没说星级怎么定 |
| `buy` | 买价：在格连商店花多少碎钱买到 `buy_what` 说的东西。正整数。和 `buy_what` 成对出现 |
| `buy_what` | 买的是什么：`种子` = 这种作物的种子（种出来的各档品质共用一个种子价，数记在作物一般档、和作物同名的那个物品上，如 `番茄`）；`本体` = 物品本身（如肉、蛋、奶） |

- `sell` 和 `sell_stars` 不同时写：生物页上的“售价”就是 1 星价，已经在 `sell_stars` 里。
- 作物在菜市的收购价每天 12 点、20 点变动，不是固定价，不收。`sell` 是卖给格连商店的价。
- 种子价目前只有甜瓜、卷心菜、番茄、小麦、茄子 5 种有资料。别的作物没有资料就不写，不照这 5 种的价推。
- 菜的售价不收。
- 价格的出处记在物品的 `source` 里（卖价是物品自己的 wiki 页，买价在 `web`），用到的页面登记在 `sources.json`。页面上不逐条写出处。
- 价格拿不准时，照通用约定标 `uncertain`，`uncertain_note` 写 `price：` 开头的原因。

```json
{ "sell": 24, "buy": 2, "buy_what": "种子" }
{ "sell": 2, "buy": 10, "buy_what": "本体" }
{ "sell_stars": [180, 198, 234] }
```

示例 1（具体物品，有星屿产出）：

```json
{
  "id": "苹果", "name": "苹果", "aliases": [], "kind": "物品", "category": "野果与蘑菇",
  "groups": [],
  "obtain": [
    { "type": "星屿产出", "region": "H83", "note": "区概览“果实”一栏列出，没写具体星屿" },
    { "type": "采集", "note": "摇晃果树或伐木后拾取" }
  ],
  "has_icon": true,
  "source": { "wiki": ["https://wiki.biligame.com/xbgd/苹果", "https://wiki.biligame.com/xbgd/星屿产出"],
              "wiki_says_datamined": true }
}
```

示例 2（食材大类）：

```json
{ "id": "龙虾", "name": "龙虾", "kind": "大类", "category": null, "groups": [], "obtain": [],
  "source": { "wiki": "https://wiki.biligame.com/xbgd/番茄龙虾汤" } }
```

## flowers.json 花卉

每种花一条。花色和配方挂在品种下面，配方只在同一品种内配对。

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` / `name` / `aliases` | id、name | 品种，用 wiki 品种页名，如 `月季`、`大花马齿苋` |
| `origin` | | 来源，照 wiki 杂交表的“分类”：禾夏初始花种 / 塔法初始花种 / 赛季限定花卉 / 星海花种花卉 |
| `season` | | 限定赛季，如 `沐雪季`。不限定写 `null` |
| `colors` | 是 | 花色数组 |
| `colors[].id` | 是 | 花色短名，品种内唯一，如 `黑绒`、`白` |
| `colors[].name` | 是 | 花色全名（wiki 物品名），如 `黑绒月季` |
| `colors[].quality` | 是 | 品质。不知道写 `null` 并标 `uncertain` |
| `recipes` | 是 | 配方数组 |
| `recipes[].parents` | 是 | 两个亲本花色 id。亲本相同 = 自交。待确认写 `null`，这时必须标 `uncertain` |
| `recipes[].child` | 是 | 产出花色 id |
| `recipes[].note` | | 备注。wiki 一格写了多组亲本（如“绯粉+绯粉/绯粉+淡蓝”）时拆成多条 |
| `notes` | | 杂项备注，如售价、“季前参考” |

示例 1：

```json
{
  "id": "月季", "name": "月季", "aliases": [], "origin": "禾夏初始花种", "season": null,
  "colors": [
    { "id": "粉", "name": "粉月季", "quality": "普通", "source": { "wiki": "https://wiki.biligame.com/xbgd/月季" } },
    { "id": "蓝", "name": "蓝月季", "quality": "普通", "source": { "wiki": "https://wiki.biligame.com/xbgd/月季" } },
    { "id": "紫霞", "name": "紫霞月季", "quality": "蓝", "source": { "wiki": "https://wiki.biligame.com/xbgd/杂交" } },
    { "id": "黑绒", "name": "黑绒月季", "quality": "紫", "source": { "wiki": "https://wiki.biligame.com/xbgd/杂交" } }
  ],
  "recipes": [
    { "parents": ["蓝", "粉"], "child": "紫霞", "source": { "wiki": "https://wiki.biligame.com/xbgd/杂交" } },
    { "parents": ["紫霞", "紫霞"], "child": "黑绒", "source": { "wiki": "https://wiki.biligame.com/xbgd/杂交" } }
  ],
  "notes": [],
  "source": { "wiki": ["https://wiki.biligame.com/xbgd/月季", "https://wiki.biligame.com/xbgd/杂交"] }
}
```

示例 2（亲本待确认）：

```json
{
  "id": "矮牵牛", "name": "矮牵牛", "aliases": [], "origin": null, "season": null,
  "colors": [
    { "id": "白", "name": "白矮牵牛", "quality": "普通", "source": { "wiki": "https://wiki.biligame.com/xbgd/矮牵牛" } },
    { "id": "朝颜", "name": "朝颜矮牵牛", "quality": null, "source": { "wiki": "https://wiki.biligame.com/xbgd/矮牵牛" },
      "uncertain": true, "uncertain_note": "quality：wiki 杂交表没有矮牵牛（示例）" }
  ],
  "recipes": [
    { "parents": [null, null], "child": "朝颜", "source": { "refs": "flowers/99837a560e23d7283fef9fb762b82679.jpg" },
      "uncertain": true, "uncertain_note": "parents：refs 写“待确认”，wiki 杂交表没有矮牵牛（示例）" }
  ],
  "notes": [],
  "source": { "wiki": "https://wiki.biligame.com/xbgd/矮牵牛" }
}
```

## flower-guides.json 花卉攻略、crops.json 果王攻略

这两个文件是攻略的**原始材料**：从 wiki 和玩家攻略图整理出来的各节原文，内容有重复。页面不直接显示它们，下表里“页面怎么用”的说法是它们还上页面时的约定（例外：花卉图鉴页“全部”视图下面的“用途”表取自 `flower-guides.json` 的“攻略图-杂交花先留株，再摘花”一节；奇异作物布局器的作物名单取自 `crops.json` 的“作物图鉴”一节的 `related_items`，一共 17 种，每种都要有图标）。攻略页显示的是去重整理后的 `guides.json`（见下一节）。

两个文件结构相同：一个数组，一个元素是攻略的一节。

- `flower-guides.json` 的节：杂交方式、种植布局、鲜花用途、采摘次数等。
- `crops.json` 的节：作物品质分类、丰硕、奇异、果王、梦幻炫彩果王。

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` / `title` | 是 | 节的 id 和标题 |
| `summary` | | 一两句话的结论（“怎么种”），页面放在本节最前面 |
| `paragraphs` | | 正文段落 |
| `tables` | | 表格：`{ "title", "headers": [...], "rows": [[...], ...] }` |
| `layouts` | | 布局网格：`{ "title", "cells", "legend", "note" }`。`cells` 是行的列表；格子写 `A` / `B` / `奇异A` 等，空格写 `null`。行数、列数由 `cells` 得出 |
| `related_items` | | 本节提到的物品 id，页面上可点开物品小卡 |

示例 1（flower-guides.json，带布局）：

```json
{
  "id": "杂交方式", "title": "杂交方式",
  "summary": "同种花、同品质才能配对；八格内相邻并浇水，就可能长出下一品质的花。",
  "layouts": [
    { "title": "两色杂交 · 棋盘格", "cells": [["A","B","A"],["B","A","B"],["A","B","A"]],
      "legend": { "A": "花色 A", "B": "同种的花色 B" } },
    { "title": "两色杂交 · 四角 + 中心", "cells": [["A",null,"A"],[null,"B",null],["A",null,"A"]] }
  ],
  "source": { "wiki": "https://wiki.biligame.com/xbgd/杂交" }
}
```

示例 2（crops.json）：

```json
{
  "id": "果王", "title": "果王",
  "summary": "先种出同种的丰硕和奇异，成熟后在旁边补种同种幼苗并持续浇水，有概率长出占 4 格的梦幻果王。",
  "layouts": [
    { "title": "果王布局", "cells": [["A","A","A"],["奇异A","丰硕A","奇异A"],["A","A","A"]], "legend": { "A": "同种作物" } }
  ],
  "related_items": ["梦幻果王草莓"],
  "source": { "wiki": "https://wiki.biligame.com/xbgd/果王" }
}
```

## guides.json 攻略

攻略页的内容。一个数组，一个元素是一篇攻略：一篇讲一项通用机制。**手写的整理稿**，直接在本仓库里改（别的数据文件不要手改）；原始材料在 `flower-guides.json` 和 `crops.json`。

一篇攻略有两种写法，看有没有 `sections`：

| | 单页攻略 | 分章攻略 |
|---|---|---|
| 例子 | 花卉杂交（`breeding.html`） | 果王培育（`crops.html`） |
| 样子 | 一页：左边规则，右边几个布局 | 标题下是章节标签，一次显示一章；每章左边规则，右边插图 |
| 格子里写什么 | 代号（亲本 A、亲本 B；目标作物、别的作物），不配图、不列物品 | 物品 id，页面画成真实作物图片 |
| 页面模板 | `js/guide.js` | `js/crops.js` |

### 单页攻略

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` / `title` | 是 | 攻略的 id（页面的 `<main data-guide>` 写它）和页面标题 |
| `page` | 是 | 这篇攻略所在的页面，文件名去掉 `.html`，如 `breeding`。这个页面必须存在 |
| `keywords` | | 全站搜索认这些词，如 `退化` |
| `rules` | 是 | 规则，一条一句：`{ "key", "text" }`。`key` 是划马克笔的关键词，`text` 是后半句，连起来读是一句话 |
| `legend` | 是 | 布局图的图例，整篇只写一次：`{ "key", "text", "style" }`。`key` 是格子里的代号；`style` 是格子的底色：`mark`（马克笔黄）、`plain`（白）、`fill`（浅灰） |
| `empty` | | 空格（`cells` 里的 `null`）的含义，如“留给子代”。布局里有空格时必须写 |
| `layouts` | 是 | 布局：`{ "title", "count", "cells", "note" }`。`count` 是标题后面的小字（要几株、什么形状）；`cells` 是行的列表，格子写图例里的代号或 `null`，每行一样长 |
| `links` | | 去相关页面的链接：`{ "text", "page" }`。页面必须存在 |

示例：

```json
{
  "id": "杂交", "page": "breeding", "title": "花卉杂交攻略", "keywords": ["杂交", "退化"],
  "rules": [
    { "key": "相邻是周围八格", "text": "，斜角也算" }
  ],
  "legend": [
    { "key": "A", "text": "亲本 A", "style": "mark" },
    { "key": "B", "text": "亲本 B，自交时和 A 同花色", "style": "plain" }
  ],
  "empty": "留给子代",
  "layouts": [
    { "title": "中心加四角", "count": "5 株", "cells": [["B", null, "B"], [null, "A", null], ["B", null, "B"]], "note": "亲本 A 只有一株时用" }
  ],
  "links": [{ "text": "花卉图鉴", "page": "flowers" }]
}
```

### 分章攻略

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` / `title` / `page` / `keywords` | | 同单页攻略。章名不要写进 `keywords`：全站搜索每章另给一条，写进去会让整篇和那一章两条都搜出来 |
| `legend` | 是 | 插图的图例，三章共用，只写一次：`{ "cell", "text" }`。`cell` 是一格（写法同插图的格子），`text` 是它的意思 |
| `legend_note` | 是 | 图例下面的一句话，如“可能长出里标出的格子都有可能变，不是一定会变” |
| `sections` | 是 | 章。`id` 是章名，也是标签上的字和网址参数 `?section=` 的值，不能重复 |

每章：

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 章名 |
| `rules` | 是 | 规则，一条一句：`{ "text", "link", "sub" }`。`text` 里用 `**…**` 标出压马克笔的关键词；`link`（`{ "text", "page" }`，页面必须存在）在这条下面加一个去别的页面的链接；`sub` 是小项（写法同规则） |
| `figures` | 是 | 插图，写法见下 |

插图是“种下 → 可能长出”：

| 字段 | 说明 |
|---|---|
| `title` | 插图的标题，如 `3×3` |
| `plant`、`grow` | 种下、可能长出，各是行的列表，每行一样长，**两块地一样大**。格子写物品 id，必须是有图标的物品 |
| `auto` | 代替 `plant`、`grow`：`{ "crops", "length", "width" }`。种下的那块用布局器的算法铺（`crops` 至少 4 种，每种和它的奇异形态都要有图标），可能长出的每格都是奇异 |

格子怎么写：

- 普通作物：`番茄`。丰硕：`丰硕番茄`，右上角 `+`，淡紫底。奇异：`奇异番茄`，右上角 `*`，淡紫底。
- 幼苗：`番茄幼苗`，画成幼苗图标。只要 `番茄` 这个物品存在。
- 果王：`梦幻果王番茄`，金色底，右上角五角星。占 2×2：四格都写同一个 id，页面合成一块。

示例（只写了一章）：

```json
{
  "id": "果王", "page": "crops", "title": "果王培育", "keywords": ["梦幻果王", "变异"],
  "legend": [
    { "cell": "丰硕番茄", "text": "丰硕" },
    { "cell": "番茄幼苗", "text": "幼苗" }
  ],
  "legend_note": "“可能长出”里标出的格子都有可能变，不是一定会变",
  "sections": [
    {
      "id": "果王",
      "rules": [
        { "text": "把 1 株丰硕、1 株奇异、2 株普通植株种在 **2×2** 的耕地里。四株是**同一种作物**" },
        { "text": "**不要施肥**：", "sub": [{ "text": "“精品提质肥”会挤占果王的概率" }] }
      ],
      "figures": [
        {
          "title": "2×2",
          "plant": [["丰硕番茄", "奇异番茄"], ["番茄幼苗", "番茄幼苗"]],
          "grow": [["梦幻果王番茄", "梦幻果王番茄"], ["梦幻果王番茄", "梦幻果王番茄"]]
        }
      ]
    }
  ]
}
```

## starsea.json 星海

每个星海区一条，星屿挂在区下面。

岛名、编号、生物、特产、标签、推荐顺序、阶段、地图位置、星门、整备点都取自三张星海地图（`exploration/new/` 下，正式版岛名）。区概览里“通用产出 / 树种 / 花卉 / 果实”四行出自 wiki 星屿产出页（测试版本记录），和图矛盾的条目标了待确认。

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 区 id，如 `T31`、`H83`、`H84`。网址参数 `region=` 用它 |
| `name` / `aliases` | name | 区名照 wiki 写，如 `禾夏‑H84区（沐雪季）` |
| `season` | | 赛季区写赛季名 |
| `limited` | | 可选，限时开放的区写：`{ "label", "entry", "entry_region" }`。`label` 是限时的说法（`沐雪季限定`）；`entry` 是怎么进去，一句话，照图写（`首次从禾夏 H83 右下角的星门进入`）；`entry_region` 是入口所在的区 id（`H83`）。只有 `label` 必填 |
| `neighbors` | | 分布友邻（名字数组） |
| `overview` | | 区域概览：`[{ "label", "items": [物品 id], "uncertain_items", "note", "source" }]`。label 如 通用产出 / 树种 / 花卉 / 果实 / 当季植物 / 特产植物 / 特产动物 |
| `overview[].uncertain_items` | | 可选，这一栏里待确认的条目：`[{ "item", "note" }]`。`item` 必须也在这一栏的 `items` 里；`note` 是给玩家看的简短原因（不写出处）。页面在这个条目旁标“待确认” |
| `has_map` | 是 | 有没有星屿地图位置资料。`false` 时页面只列清单 |
| `map` | | 可选，有地图的区写：`{ "aspect", "center", "gates" }`，见下 |
| `map.aspect` | 是 | 地图框宽除以高，按读图时量的地图框像素算，每个区各算各的（星海图的地图框是竖的，约 0.93～1.05） |
| `map.center` | 是 | 地图中心点图标的位置 `{ "x", "y", "label" }`，坐标系和 `islands[].map_pos` 相同。`label` 是图上的名字，现在都是 `整备点`（可选） |
| `map.gates` | | 可选，地图上的星门：`[{ "label", "caption", "to", "x", "y" }]`。`label` 是图上的字（如 `去塔法`、`沐雪季星门`、`回禾夏 H83`、`星门`）；`caption` 是图上的小字（如 `12月11日开启`，没有不写）；`to` 是通向的区 id，图上没写通向哪里的不写；`x`、`y` 是星门图标的位置，坐标系同上 |
| `islands` | 是 | 星屿数组 |
| `islands[].id` | 是 | 用正式版岛名，全局唯一，如 `海滨屿` |
| `islands[].no` | 是 | 区内编号，网址参数 `island=` 用它。T31、H83 沿用原来的编号；H84 用图上的旅行漂流星编号（`雪栈之屿` 有 12～14 三颗，记 12） |
| `islands[].name` | 是 | 星屿名，同 id |
| `islands[].aliases` | | 旧名：测试版的岛名和旧版星海图的写法。搜索认，页面不显示。某个旧名正好是另一座岛的正式名时不收（`陶罐之屿` 现在是原“陶罐花池之屿”的正式名，不作 `小罐屿` 的别名） |
| `islands[].outputs` | 是 | 特产（物品 id），照星海图文字框的顺序。图上写了花色的指向花色物品（如 `白风铃草`）；只写花名的指向品种（如 `百子莲`、`紫罗兰（品种）`）。搜索和物品小卡只看这一项 |
| `islands[].output_notes` | | 可选，给 `outputs` 里的个别产出加限定词：`[{ "item", "qualifier" }]`，两项都必填。`item` 必须也在 `outputs` 里；`qualifier` 现在只有 `三色`（这座岛的这种花有三个花色，没写是哪三个） |
| `islands[].creatures` | | 生物大类，只用四种写法：`河鱼`、`海鱼`、`海岸生物`、`昆虫`，一座岛可以有几种。不指向物品。没有资料写 `[]` |
| `islands[].tags` | | 可选，星海图上的标签：`采矿`、`钓鱼` |
| `islands[].stage` | | `基础`（初始开放的 8 座）/ `2阶段`（后开的 4 座）/ `null` |
| `islands[].recommended` | | 星海图推荐先去的岛为 `true`，也就是有 `order` 的岛 |
| `islands[].order` | | 可选，推荐顺序：`1` = 首站，`2` = 第 2 站，`3` = 第 3 站。同一区里不重复 |
| `islands[].drift_stars` | | 可选，这座岛上旅行漂流星的编号数组（星海图上的数字），如 `[12, 13, 14]`。只有 H84 有。指的是物品 `旅行漂流星`（别名“漂流流星”“漂流星”） |
| `islands[].map_pos` | 是 | `{ "x", "y" }`，地图框里的相对位置，左上 (0,0)、右下 (1,1)。没有资料写 `null` |

物品的获取途径（`items.json` 的 `obtain`）由本文件反推：逐岛的特产 → 带 `island` 的“星屿产出”，`source` 记那张星海图；区概览里列了、但没有哪座岛产出的 → 只带 `region`，说明写“区概览“××”一栏列出，没写具体星屿”，待确认的条目在说明后面接“；待确认：原因”。

示例 1（禾夏 H83）：

```json
{
  "id": "H83", "name": "禾夏‑H83区", "aliases": ["禾夏 H83"], "season": null, "neighbors": [],
  "overview": [ { "label": "花卉", "items": ["小丽花", "雏菊", "风铃草", "紫罗兰（品种）"],
                  "uncertain_items": [ { "item": "雏菊", "note": "和别的资料对不上（示例）" } ],
                  "source": { "wiki": "https://wiki.biligame.com/xbgd/星屿产出" } } ],
  "has_map": true,
  "map": { "aspect": 0.928, "center": { "x": 0.444, "y": 0.57, "label": "整备点" },
           "gates": [ { "label": "去塔法", "to": "T31", "x": 0.933, "y": 0.142 },
                      { "label": "沐雪季星门", "caption": "12月11日开启", "to": "H84", "x": 0.701, "y": 0.89 } ] },
  "islands": [
    { "id": "礁石屿", "no": 11, "name": "礁石屿", "aliases": ["海岸小憩之屿", "滩岸小憩之屿"],
      "outputs": ["紫罗兰（品种）"], "output_notes": [ { "item": "紫罗兰（品种）", "qualifier": "三色" } ],
      "creatures": ["海岸生物"], "stage": "2阶段", "recommended": false,
      "map_pos": { "x": 0.274, "y": 0.359 },
      "source": { "refs": ["exploration/new/H83.jpg", "exploration/0e60372c5b0a51236bbcb78115466a72.jpg"] } },
    { "id": "秋风屿", "no": 7, "name": "秋风屿", "aliases": ["金秋麦浪之屿"],
      "outputs": ["银杏树", "银杏木", "栀子花丛"], "creatures": ["昆虫"],
      "stage": "基础", "recommended": true, "order": 1,
      "map_pos": { "x": 0.693, "y": 0.452 },
      "source": { "refs": ["exploration/new/H83.jpg", "exploration/0e60372c5b0a51236bbcb78115466a72.jpg"] } }
  ],
  "source": { "wiki": "https://wiki.biligame.com/xbgd/星屿产出", "refs": "exploration/new/H83.jpg" }
}
```

示例 2（沐雪季限定的 H84）：

```json
{
  "id": "H84", "name": "禾夏‑H84区（沐雪季）", "season": "沐雪季",
  "limited": { "label": "沐雪季限定", "entry": "首次从禾夏 H83 右下角的星门进入", "entry_region": "H83" },
  "neighbors": [],
  "overview": [ { "label": "当季植物", "items": ["蓝莓", "冰凌花", "南天竹丛", "迎客松"],
                  "source": { "refs": "exploration/new/H84.jpg" } } ],
  "has_map": true,
  "map": { "aspect": 1.049, "center": { "x": 0.521, "y": 0.508, "label": "整备点" },
           "gates": [ { "label": "回禾夏 H83", "to": "H83", "x": 0.657, "y": 0.092 } ] },
  "islands": [
    { "id": "雪栈之屿", "no": 12, "name": "雪栈之屿", "outputs": ["南天竹丛", "黄小丽花"],
      "creatures": ["河鱼", "昆虫"], "stage": "2阶段", "recommended": false, "drift_stars": [12, 13, 14],
      "map_pos": { "x": 0.634, "y": 0.429 }, "source": { "refs": "exploration/new/H84.jpg" } }
  ],
  "source": { "wiki": "https://wiki.biligame.com/xbgd/星屿产出", "refs": "exploration/new/H84.jpg" }
}
```

## names.json 名称统一表

正名（wiki 写法）和别名（refs 等其他写法）的对应。拿不准是不是同一个东西的不写进来。

| 字段 | 必填 | 说明 |
|---|---|---|
| `name` | 是 | 正名 |
| `aliases` | 是 | 别名数组 |
| `type` | 是 | `菜谱` / `物品` / `花卉` / `花色` / `星屿` / `星海区` / `用词` |
| `note` | | 说明 |

示例：

```json
{ "name": "体力", "aliases": ["力气"], "type": "用词", "note": "wiki 写“体力”，refs 菜谱图写“力气”",
  "source": { "wiki": "https://wiki.biligame.com/xbgd/烹饪", "refs": "cooking/ScreenShot_2026-12-05_215011_484.png" } }
{ "name": "大花马齿苋", "aliases": ["马齿苋"], "type": "花卉", "note": "wiki 杂交表和 refs 写“马齿苋”",
  "source": { "wiki": ["https://wiki.biligame.com/xbgd/大花马齿苋", "https://wiki.biligame.com/xbgd/杂交"] } }
```

## sources.json 来源

一个对象，有 5 个键：

| 键 | 说明 |
|---|---|
| `license` | 本站数据和攻略文字的许可（不是 wiki 的许可）：`{ "name"（协议名，如 `CC BY-NC-SA 4.0`）, "url"（协议链接）, "note"（补充说明） }` |
| `wiki` | `site` 首页网址、`pages` 用到的页面：`{ "title", "url", "fetched_at": "YYYY-MM-DD", "wiki_says_datamined", "note" }` |
| `refs` | 每张图：`{ "file", "author"（未署名写 null）, "platform", "note" }` |
| `web` | 其他网络来源：`{ "url", "title", "fetched_at", "note" }` |
| `assets` | `site/assets` 下每个文件一条：`{ "path"（相对 assets）, "from": "wiki"/"refs"/"web", "url"（wiki/web 必填）, "refs_file"（refs 必填）, "wiki_says_datamined", "note" }` |

`assets[].wiki_says_datamined`：wiki 文件页的说明或上传摘要写着“客户端解包”时填 `true`。只做记录，页面不显示。

示例（两条图标记录）：

```json
{ "path": "dishes/番茄龙虾汤.webp", "from": "wiki", "url": "https://wiki.biligame.com/xbgd/文件:番茄龙虾汤.png",
  "note": "文件页说明：菜谱立绘（pid.im 攻略百科）" }
{ "path": "items/黑绒月季.webp", "from": "wiki", "url": "https://wiki.biligame.com/xbgd/文件:黑绒月季.png",
  "wiki_says_datamined": true, "note": "文件页说明：客户端解包图标（Texture2D/Sprite）" }
```

## dye.json 染发

鲜花染发：每个花色供哪种颜色、一份要几朵，两种颜色混出什么发色。每个花色供的颜色和朵数取自两张“单用染什么色”的图（`dying/native-flowers.jpg`、`dying/explore-flowers.jpg`），混色表取自 `dying/mixing.jpg`。

**机制**：

- 一份颜色 = 同一种花放够朵数：普通 30 朵、蓝品 3 朵、紫品 2 朵、金品 1 朵。一份里必须是同一种花。每种花只供一种颜色（`by_flower[].color`），品质高的花只是一份要的朵数少。
- 单色染发：一份要染的颜色。
- 混色染发：两份不同的颜色，混出的发色查 `mixing.pairs`。
- 没有统一的推荐用花：同一种颜色的花，哪一种都行。

一个对象，有 5 个键：

| 键 | 说明 |
|---|---|
| `hair_colors` | 10 种发色，固定按这个顺序：`白色` `红色` `粉色` `紫色` `蓝色` `青色` `绿色` `黄色` `橙色` `黑色`。发色指色系：染发图上说“选定色系后，6 个具体发色各有 1/6 的概率”，6 个具体发色叫什么图上没写，本文件不收 |
| `counts` | 每种品质一份要几朵：`{ "普通": 30, "蓝": 3, "紫": 2, "金": 1 }` |
| `rules` | 给玩家看的机制说明，一条一句：`{ "id", "text", "source" }`。`id` 是 `一份` / `单色` / `混色` / `概率`，按这个顺序。前三条是本站按上面的机制写的短句，不是图上的原文，不带 `source`，句子里不写朵数（朵数在 `counts`，页面另画成小标签）；“每种花只供一种颜色”“染出什么发色查混色表”不在规则里，见上面的机制说明；`概率` 是单染图（`dying/single-color.jpg`）副标题的原话“选定色系后，6 个具体发色各有 1/6 的概率。”，带 `source` |
| `mixing` | 混色表：`{ "pairs", "source" }`。`pairs` 是 36 对：`{ "colors": [颜色, 颜色], "hair": 发色 }`，两份不同的颜色混出 `hair`。每对只写一次（`白色 × 红色` 和 `红色 × 白色` 是同一格）。表里的颜色只有九种，没有黑色。同一种颜色的两份不算混色，表里没有 |
| `by_flower` | 每个花色一条（`flowers.json` 的 93 个花色都有，按 `flowers.json` 的顺序）：`{ "item", "color", "count", "source", "uncertain", "uncertain_note" }`，见下 |

**`by_flower[]`：每个花色供哪种颜色**

| 字段 | 说明 |
|---|---|
| `item` | 花色全名，也就是物品 id、`flowers.json` 的 `colors[].name`（如 `淡粉雏菊`） |
| `color` | 这种花供的颜色，10 种发色之一。单用一份，染出的就是这个发色；混色时它算这个颜色。只有嫣紫小丽花供黑色，混色表里没有黑色参与的组合 |
| `count` | 一份要几朵，等于 `counts` 里这朵花的品质（`flowers.json` 的 `colors[].quality`）对应的数。品质不重复存：页面本来就要加载 `flowers.json` |
| `source` | 照通用约定。`refs` 写新图；旧的单染图（`dying/single-color.jpg`）上单用过这朵花、结果相同的，另记这张图 |
| `uncertain` / `uncertain_note` | 照通用约定，`uncertain_note` 写“`color`：原因”。字段还在，现在没有条目用到 |

**页面怎么从数据推每种发色的做法**（不存在数据里）：

1. 单色：`by_flower` 里 `color` 等于这个发色的花，每种单独一份（`count` 朵）。
2. 混色：`mixing.pairs` 里 `hair` 等于这个发色的对；每对的两种颜色，各从 `by_flower` 里挑一种供这个颜色的花，各放一份。
3. 同一种颜色的两种花（如白雏菊 + 白百合）一起放，不是混色，没有资料，不要推成同名发色。

例：橙色。

- 单色 15 种：普通 `橘朱顶红` `橙小丽花` `橙美人蕉` `橙冰凌花`（各 30 朵）；蓝品 `炽橙向日葵` `炽橙大花马齿苋`（各 3 朵）；紫品 `淡粉向日葵` `炽霞帝王花` `绯粉风铃草` `奶桃小丽花` `玉金美人蕉` `奶桃大花马齿苋`（各 2 朵）；金品 `香槟美人蕉` `霞粉大花马齿苋` `绮霞大花马齿苋`（各 1 朵）。
- 混色 7 个组合：白色 + 粉色、白色 + 黄色、红色 + 粉色、红色 + 绿色、红色 + 黄色、粉色 + 绿色、粉色 + 黄色。如“白色 + 黄色”：一份白色（如白雏菊 30 朵）+ 一份黄色（如奶黄月季 3 朵）。

示例（四个花色）：

```json
{ "item": "白雏菊", "color": "白色", "count": 30,
  "source": { "wiki": "https://wiki.biligame.com/xbgd/白雏菊", "refs": ["dying/native-flowers.jpg", "dying/single-color.jpg"] } }
{ "item": "紫霞百合", "color": "紫色", "count": 3,
  "source": { "wiki": "https://wiki.biligame.com/xbgd/紫霞百合", "refs": "dying/native-flowers.jpg" } }
{ "item": "嫣紫小丽花", "color": "黑色", "count": 2,
  "source": { "wiki": "https://wiki.biligame.com/xbgd/嫣紫小丽花", "refs": ["dying/explore-flowers.jpg", "dying/single-color.jpg"] } }
{ "item": "雾绒紫罗兰", "color": "青色", "count": 1,
  "source": { "wiki": "https://wiki.biligame.com/xbgd/黑绒紫罗兰", "refs": "dying/explore-flowers.jpg" } }
```

`source.wiki` 写 wiki 上真实存在的页面。雾绒紫罗兰在 wiki 上只有旧名“黑绒紫罗兰”的独立页面，网址照旧指向它（`flowers.json`、`items.json` 里同样）。

---

## 校验

```
python tools/validate_data.py                       # 校验 data/
python tools/validate_data.py --check-assets        # 另查图标
python tools/validate_data.py --data-dir data/examples
python tools/validate_data.py --data-dir <目录> --dye-complete   # 别的目录也查染发条目齐全（见第 7 条）
python tools/test_validate_data.py                  # 校验脚本自测
```

依赖 `jsonschema`。装法见仓库根目录 `README.md` 的“数据”一节（建一个虚拟环境，`pip install jsonschema`），然后用虚拟环境里的 Python 跑上面的命令。

校验内容：

1. 每个文件按 schema 校验（类型、必填字段、多写的字段、`uncertain` 必须带说明、亲本为 `null` 必须标 `uncertain`）。
2. id 不重复（菜谱、物品、花种、品种内花色、星海区、星屿、星屿编号、攻略节）。
3. 引用都能对上：
   - 菜谱槽位的 `group` 和 `options`、物品的 `groups`、星屿的 `outputs`、区域概览、攻略的 `related_items` → `items.json`。
   - 物品获取途径的 `region`、`island` → `starsea.json`。
   - 花卉配方的亲本和产出 → 同一品种的花色。
   - 星屿 `output_notes` 的 `item` → 同一星屿的 `outputs`。
   - 区概览 `uncertain_items` 的 `item` → 同一栏的 `items`；星门的 `to`、`limited.entry_region` → `starsea.json` 的区。
   - 同一区里星屿的 `order`、`drift_stars` 不重复；有 `order` 的星屿 `recommended` 必须为 `true`。
   - `dye.json`：用到的花色 → `flowers.json` 的花色全名。
   - `guides.json`：
     - 所有攻略：`page` 和 `links` 指向的页面存在。
     - 单页攻略：布局格子里的代号 → 同一篇的 `legend`；每个布局各行一样长；有空格时必须写 `empty`。
     - 分章攻略：章名不重复；图例和插图的格子 → 有图标的物品（“<作物>幼苗”只要作物存在）；每行一样长；“种下”和“可能长出”一样大；规则里 `link` 指向的页面存在；`auto` 的作物和它们的奇异形态都有图标。
   - `crops.json`：“作物图鉴”一节的 `related_items` 都有图标（布局器的名单）。
   - 被引用的文件还不存在时（数据分批合成），跳过这类检查并打印“提示”。
4. 一种作物是菜谱槽位的大类（如“百香果”）时，它的每个形态的 `groups` 都要包含它。形态按名字认：类别为 `作物`、id 以这种作物的 id 结尾（如 `瘦小百香果`、`梦幻果王百香果`）。
5. 写了 `cook_warning` 的物品不能在任何食材大类里（`groups` 为空），也不能是菜谱槽位的可选食材。
6. 物品价格（`price`）：大类（`kind` 为 `大类`）不能有 `price`；只写上面列出的四个键；数都是正整数（`24.0` 这种写法也不收）；`sell_stars` 正好三个、从 1 星到 3 星不减；`buy` 和 `buy_what` 成对出现；`sell` 和 `sell_stars` 不同时写；`buy_what` 为 `种子` 的只能是作物。
7. 染发（`dye.json`）：`hair_colors` 是固定的 10 种、按固定顺序；`mixing.pairs` 的 36 对齐全，没有重复（反过来写的也算重复），没有同色配同色；`rules` 的 `id` 不重复；`by_flower` 不重复，用到的花色都是 `flowers.json` 的花色全名；每条的 `count` 等于 `counts` 里这朵花的品质对应的数（品质不明的报错）。`flowers.json` 的每个花色在 `by_flower` 里都有一条，缺了报出是哪朵：校验 `data/`（默认目录）时查；用 `--data-dir` 指别的目录时（如 `data/examples`，示例只摘了十几条，不是全量）默认不查，打印一条提示，加 `--dye-complete` 才查。朵数是正整数、`color` 是 10 种发色之一、`counts` 正好四种品质，由 schema 查。`flowers.json` 不在时跳过和它有关的检查。
8. `--check-assets`：每道菜、每个品种、每个花色的图标必须存在（路径见“图标路径”）；其他物品没有图标不算错，但 `has_icon` 为 `true` 的必须有文件、有文件的 `has_icon` 必须为 `true`；`sources.json` 的 `assets` 和 `site/assets` 下的文件一一对应。

有错误时，每条错误打印一行（哪个文件、哪条记录、什么问题），退出码 1。

