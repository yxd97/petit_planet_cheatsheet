"""校验 site/data 下的数据文件。

用法：
    python tools/validate_data.py                     # 校验 site/data
    python tools/validate_data.py --check-assets      # 另查图标文件
    python tools/validate_data.py --data-dir data/examples --assets-dir <目录>
    python tools/validate_data.py --data-dir <全量数据的副本> --dye-complete   # 别的目录也查染发条目齐全

依赖：jsonschema（pip install jsonschema；建虚拟环境的步骤见 README.md 的“数据”一节）。
有问题时打印每一条问题（哪个文件、哪条记录、什么问题），退出码 1；没问题退出码 0。

检查内容：
1. 每个数据文件按 data/schema 下对应的 schema 校验。
2. id 不重复。
3. 引用：菜谱槽位的可选食材和大类、物品的大类、星屿产出和生物、攻略提到的物品 → items.json；
   物品获取途径的区和星屿 → starsea.json；花卉配方的亲本和产出 → 同一品种的花色；
   星海：区概览的待确认条目 → 同一栏的条目；星门通向的区、限时区的入口区 → starsea.json；
   同一区里推荐顺序、漂流星编号不重复；有推荐顺序的星屿 recommended 为 true；
   攻略（guides.json）：页面和链接指向的 .html 存在。单页攻略（花卉杂交）：布局格子里的代号 → 同一篇的图例，
   每行一样长，有空格时必须写空格的含义。分章攻略（果王培育）：章名不重复；图例和插图的格子 → 有图标的物品
   （“<作物>幼苗”只要作物存在），每行一样长，“种下”和“可能长出”一样大；auto 插图的作物和它的奇异形态都有图标。
   crops.json 的“作物图鉴”（奇异作物布局器的名单）里的作物都有图标。
   染发（dye.json）：用到的花色 → flowers.json 的花色全名；见 check_dye。
   一种作物是菜谱槽位的大类时，它的每个形态（类别为作物、id 以作物 id 结尾）的 groups 都要包含它。
   写了 cook_warning（不能做菜）的物品不能在任何食材大类里，也不能是菜谱槽位的可选食材。
   被引用的文件不存在时，跳过这类检查并打印提示（数据分批合成时会出现）。
4. 物品价格（price）：大类不能有价格；数是整数，星级售价从 1 星到 3 星不减，buy_what 为“种子”的只能是作物。
   正整数、三个星级价、buy 和 buy_what 成对，由 schema 查。
5. 染发（dye.json）：发色是固定的 10 种、按固定顺序；混色表的 36 对两两组合齐全、不重复
   （A×B 和 B×A 只写一次，所以对称），没有同色配同色；机制说明的 id 不重复；花色条目不重复；
   每个花色的朵数等于 counts 里它的品质对应的数（品质不明的报错）。
   flowers.json 的每个花色在 by_flower 里都有一条：校验 site/data（默认的 --data-dir）时查；
   别的目录（如 data/examples，示例只摘了十几条）默认不查、打印提示，加 --dye-complete 才查。
   朵数是正整数、颜色是 10 种发色之一、counts 正好四种品质，由 schema 查。
6. --check-assets：每道菜（dishes/<菜谱 id>）、每个品种（flowers/<品种 id>）、每个花色（items/<花色全名>）
   的图标必须存在；其他物品没有图标不算错，但 has_icon 为 true 的物品必须有图标，有图标的物品 has_icon 必须为 true；
   sources.json 的 assets 和 site/assets 下的文件一一对应。
"""
import argparse
import json
import os
import sys
from pathlib import Path

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

SITE = Path(__file__).resolve().parents[1]
FILES = ["recipes", "items", "flowers", "flower-guides", "crops", "guides", "starsea", "names", "sources", "dye"]
HAIR = ["白色", "红色", "粉色", "紫色", "蓝色", "青色", "绿色", "黄色", "橙色", "黑色"]  # 染发图的顺序
FLOWER_COLORS = HAIR[:9]  # 混色表的九种颜色，没有黑色
ICON_EXT = ".webp"


class Report:
    def __init__(self):
        self.errors = []

    def err(self, where, msg):
        self.errors.append(f"{where}：{msg}")


def load_schemas(schema_dir):
    resources = []
    schemas = {}
    for p in sorted(schema_dir.glob("*.schema.json")):
        s = json.loads(p.read_text(encoding="utf-8"))
        resources.append((s["$id"], Resource.from_contents(s)))
        schemas[p.name.removesuffix(".schema.json")] = s
    return schemas, Registry().with_resources(resources)


def label(data, path):
    """把 jsonschema 的错误路径写成“[序号]（id=…）.字段.…”。"""
    parts = list(path)
    if not parts:
        return "（整个文件）"
    head = parts[0]
    text = f"[{head}]"
    if isinstance(head, int) and isinstance(data, list) and head < len(data) and isinstance(data[head], dict):
        rec = data[head]
        key = rec.get("id") or rec.get("name") or rec.get("path")
        if key:
            text += f"（id={key}）"
    return text + "".join(f".{p}" for p in parts[1:])


def check_schema(name, data, schemas, registry, rep):
    v = Draft202012Validator(schemas[name], registry=registry)
    for e in sorted(v.iter_errors(data), key=lambda e: list(map(str, e.absolute_path))):
        rep.err(f"{name}.json {label(data, e.absolute_path)}", e.message)


def dup_ids(where, ids, rep):
    seen = set()
    for i in ids:
        if i in seen:
            rep.err(where, f"id 重复：{i}")
        seen.add(i)


def check_refs(d, rep, notes):
    items = d.get("items")
    item_ids = {x["id"] for x in items} if items is not None else None
    icon_ids = {x["id"]: x.get("has_icon") for x in items} if items is not None else None
    regions = d.get("starsea")

    def need_item(where, ref):
        if item_ids is not None and ref is not None and ref not in item_ids:
            rep.err(where, f"物品 id 不存在：{ref}")

    def need_icon(where, ref):
        """物品存在，且有图标（has_icon；图标文件在不在由 --check-assets 查）。"""
        if item_ids is None:
            return
        if ref not in item_ids:
            rep.err(where, f"物品 id 不存在：{ref}")
        elif not icon_ids.get(ref):
            rep.err(where, f"物品没有图标（has_icon 不是 true）：{ref}")

    if item_ids is None:
        notes.append("缺少 items.json，跳过“指向物品”的引用检查")
    if regions is None:
        notes.append("缺少 starsea.json，跳过“指向星海区 / 星屿”的引用检查")

    if items is not None:
        dup_ids("items.json", [x["id"] for x in items], rep)
        island_region = {}
        if regions is not None:
            for r in regions:
                for isl in r["islands"]:
                    island_region[isl["id"]] = r["id"]
        region_ids = {r["id"] for r in regions} if regions is not None else set()
        for x in items:
            w = f"items.json（id={x['id']}）"
            for g in x["groups"]:
                need_item(f"{w}.groups", g)
            for o in x["obtain"]:
                if regions is None:
                    continue
                if "region" in o and o["region"] not in region_ids:
                    rep.err(f"{w}.obtain", f"星海区 id 不存在：{o['region']}")
                if "island" in o:
                    if o["island"] not in island_region:
                        rep.err(f"{w}.obtain", f"星屿 id 不存在：{o['island']}")
                    elif "region" in o and island_region[o["island"]] != o["region"]:
                        rep.err(f"{w}.obtain", f"星屿 {o['island']} 不在区 {o['region']} 里")

    if items is not None:
        # 写了烹饪提示（cook_warning）的物品不能做菜：不在任何食材大类里，也不是菜谱槽位的可选食材
        for x in items:
            if "cook_warning" in x and x["groups"]:
                rep.err(f"items.json（id={x['id']}）", f"写了 cook_warning（不能做菜），却在食材大类 {x['groups']} 里")
        warned = {x["id"] for x in items if "cook_warning" in x}
        for x in d.get("recipes", []):
            for n, s in enumerate(x["slots"], 1):
                for o in s["options"]:
                    if o in warned:
                        rep.err(f"recipes.json（id={x['id']}）槽位 {n}", f"可选食材 {o} 写了 cook_warning（不能做菜）")

    if items is not None and "recipes" in d:
        # 一种作物是菜谱槽位的大类（如“百香果”）时，它的每个形态都要把它列进 groups。
        # 形态按名字认：类别是“作物”、id 以这种作物的 id 结尾（瘦小百香果、奇异百香果、梦幻果王百香果……）
        crops = {x["id"] for x in items if x.get("category") == "作物" and x["kind"] == "物品"}
        slot_groups = {s.get("group") for r in d["recipes"] for s in r["slots"]}
        for c in sorted(crops & slot_groups):
            for x in items:
                if x["id"] in crops and x["id"] != c and x["id"].endswith(c) and c not in x["groups"]:
                    rep.err(f"items.json（id={x['id']}）", f"是作物“{c}”的形态，“{c}”是菜谱槽位的大类，groups 里却没有它")

    if "recipes" in d:
        dup_ids("recipes.json", [x["id"] for x in d["recipes"]], rep)
        for x in d["recipes"]:
            for n, s in enumerate(x["slots"], 1):
                w = f"recipes.json（id={x['id']}）槽位 {n}"
                need_item(w, s.get("group"))
                for o in s["options"]:
                    need_item(w, o)

    if "flowers" in d:
        dup_ids("flowers.json", [x["id"] for x in d["flowers"]], rep)
        for f in d["flowers"]:
            w = f"flowers.json（id={f['id']}）"
            cids = [c["id"] for c in f["colors"]]
            dup_ids(f"{w}.colors", cids, rep)
            for n, r in enumerate(f["recipes"], 1):
                for c in [*r["parents"], r["child"]]:
                    if c is not None and c not in cids:
                        rep.err(f"{w}配方 {n}", f"花色 id 不存在：{c}")

    if regions is not None:
        dup_ids("starsea.json", [r["id"] for r in regions], rep)
        dup_ids("starsea.json 星屿", [i["id"] for r in regions for i in r["islands"]], rep)
        region_ids = {r["id"] for r in regions}
        for r in regions:
            w = f"starsea.json（id={r['id']}）"
            dup_ids(f"{w}星屿编号", [i["no"] for i in r["islands"]], rep)
            dup_ids(f"{w}推荐顺序", [i["order"] for i in r["islands"] if "order" in i], rep)
            dup_ids(f"{w}漂流星编号", [n for i in r["islands"] for n in i.get("drift_stars", [])], rep)
            for ov in r.get("overview", []):
                for it in ov["items"]:
                    need_item(f"{w}概览“{ov['label']}”", it)
                for u in ov.get("uncertain_items", []):
                    if u["item"] not in ov["items"]:
                        rep.err(f"{w}概览“{ov['label']}”.uncertain_items", f"不在这一栏的 items 里：{u['item']}")
            for g in r.get("map", {}).get("gates", []):
                if "to" in g and g["to"] not in region_ids:
                    rep.err(f"{w}星门“{g['label']}”", f"通向的星海区 id 不存在：{g['to']}")
            lim = r.get("limited", {})
            if "entry_region" in lim and lim["entry_region"] not in region_ids:
                rep.err(f"{w}.limited", f"入口所在的星海区 id 不存在：{lim['entry_region']}")
            for i in r["islands"]:
                for it in i["outputs"]:
                    need_item(f"starsea.json（id={i['id']}）", it)
                for e in i.get("output_notes", []):
                    if e["item"] not in i["outputs"]:
                        rep.err(f"starsea.json（id={i['id']}）.output_notes", f"不在 outputs 里：{e['item']}")
                if "order" in i and i.get("recommended") is not True:
                    rep.err(f"starsea.json（id={i['id']}）", "有推荐顺序 order，recommended 却不是 true")

    for g in ("flower-guides", "crops"):
        if g in d:
            dup_ids(f"{g}.json", [s["id"] for s in d[g]], rep)
            for s in d[g]:
                for it in s.get("related_items", []):
                    need_item(f"{g}.json（id={s['id']}）", it)

    if "crops" in d and icon_ids is not None:
        # 奇异作物布局器的作物名单：格子里画作物图片，每种都要有图标（物品存在已在上面查过）
        for s in d["crops"]:
            if s["id"] == "作物图鉴":
                for it in s.get("related_items", []):
                    if it in icon_ids and not icon_ids[it]:
                        rep.err("crops.json（id=作物图鉴）", f"物品没有图标（has_icon 不是 true）：{it}")

    if "guides" in d:
        check_guides(d["guides"], need_item, need_icon, rep)


def check_guides(guides, need_item, need_icon, rep):
    """攻略：页面和链接指向的 .html 存在。单页攻略（花卉杂交）查代号布局；分章攻略（果王培育）查章名和插图。"""
    def need_page(where, page):
        if not (SITE / f"{page}.html").is_file():
            rep.err(where, f"页面不存在：{page}.html")

    def need_cell(where, c):
        # “<作物>幼苗”画成幼苗图标，只要作物存在；别的格子画物品图片
        if c.endswith("幼苗"):
            need_item(where, c.removesuffix("幼苗"))
        else:
            need_icon(where, c)

    def check_rule(where, r):
        if "link" in r:
            need_page(f"{where} 的链接", r["link"]["page"])
        for s in r.get("sub", []):
            check_rule(where, s)

    def same_rows(where, cells):
        if len({len(row) for row in cells}) > 1:
            rep.err(where, "各行的格子数不一样")

    dup_ids("guides.json", [g["id"] for g in guides], rep)
    for g in guides:
        w = f"guides.json（id={g['id']}）"
        need_page(w, g["page"])
        for l in g.get("links", []):
            need_page(f"{w}.links", l["page"])

        if "sections" in g:
            for e in g["legend"]:
                need_cell(f"{w}.legend", e["cell"])
            dup_ids(f"{w}.sections", [s["id"] for s in g["sections"]], rep)
            for s in g["sections"]:
                sw = f"{w}章“{s['id']}”"
                for n, r in enumerate(s["rules"], 1):
                    check_rule(f"{sw}规则 {n}", r)
                for f in s["figures"]:
                    fw = f"{sw}插图“{f['title']}”"
                    if "auto" in f:
                        for c in f["auto"]["crops"]:
                            need_icon(fw, c)
                            need_icon(fw, f"奇异{c}")  # 可能长出的那块每格都是奇异
                        continue
                    for side in ("plant", "grow"):
                        same_rows(f"{fw}.{side}", f[side])
                        for c in {c for row in f[side] for c in row}:
                            need_cell(f"{fw}.{side}", c)
                    if [len(r) for r in f["plant"]] != [len(r) for r in f["grow"]]:
                        rep.err(fw, "“种下”和“可能长出”两块地不一样大")
            continue

        keys = [e["key"] for e in g["legend"]]
        dup_ids(f"{w}.legend", keys, rep)
        for l in g["layouts"]:
            lw = f"{w}布局“{l['title']}”"
            same_rows(lw, l["cells"])
            for c in {c for row in l["cells"] for c in row}:
                if c is None:
                    if "empty" not in g:
                        rep.err(lw, "有空格，但这篇攻略没有写 empty（空格的含义）")
                elif c not in keys:
                    rep.err(lw, f"格子里的代号不在图例里：{c}")


def check_prices(d, rep):
    """物品价格里 schema 查不了的：数是真正的整数（不收 24.0）、星级售价不减、种子价只记在作物上。
    正整数、sell_stars 三个数、buy 和 buy_what 成对、sell 和 sell_stars 不同时写，由 schema 查。"""
    for x in d.get("items", []):
        p = x.get("price")
        if p is None:
            continue
        w = f"items.json（id={x['id']}）.price"
        if x["kind"] == "大类":
            rep.err(w, "大类不能有价格，价格只记在具体物品上")
        nums = [p[k] for k in ("sell", "buy") if k in p] + list(p.get("sell_stars", []))
        if any(type(n) is not int for n in nums):
            rep.err(w, f"价格要写整数：{p}")
        stars = p.get("sell_stars")
        if stars and any(a > b for a, b in zip(stars, stars[1:])):
            rep.err(w, f"sell_stars 要按 1、2、3 星从低到高（不减）：{stars}")
        if p.get("buy_what") == "种子" and x.get("category") != "作物":
            rep.err(w, f"buy_what 为“种子”的只能是作物，这个物品的类别是 {x.get('category')}")


def check_dye(d, rep, notes, complete):
    """染发：schema 查不了的组合约束。complete：每个花色都要有条目（正式数据查；示例数据只有几条，不查）。"""
    dye = d.get("dye")
    if dye is None:
        return
    w = "dye.json"
    if dye["hair_colors"] != HAIR:
        rep.err(f"{w}.hair_colors", f"要按这个顺序写 10 种发色：{'、'.join(HAIR)}")
    dup_ids(f"{w}.rules", [r["id"] for r in dye["rules"]], rep)
    mx = dye["mixing"]
    seen = set()
    for p in mx["pairs"]:
        a, b = p["colors"]
        if a == b:
            rep.err(f"{w}.mixing.pairs", f"同一种颜色不算混染：{a} × {b}")
            continue
        key = frozenset((a, b))
        if key in seen:
            rep.err(f"{w}.mixing.pairs", f"重复（A×B 和 B×A 只写一次）：{a} × {b}")
        seen.add(key)
    for i, a in enumerate(FLOWER_COLORS):
        for b in FLOWER_COLORS[i + 1:]:
            if frozenset((a, b)) not in seen:
                rep.err(f"{w}.mixing.pairs", f"缺少一对：{a} × {b}")

    flowers = d.get("flowers")
    quality = {c["name"]: c["quality"] for f in flowers for c in f["colors"]} if flowers is not None else None
    if quality is None:
        notes.append("缺少 flowers.json，跳过 dye.json 里“花色存在、品质”的检查")

    dup_ids(f"{w}.by_flower", [e["item"] for e in dye["by_flower"]], rep)
    for e in dye["by_flower"]:
        ew = f"{w}（花色={e['item']}）"
        if quality is None:
            continue
        if e["item"] not in quality:
            rep.err(ew, f"花色不存在（不是 flowers.json 的花色全名）：{e['item']}")
            continue
        q = quality[e["item"]]
        if q not in dye["counts"]:
            rep.err(ew, f"flowers.json 里这个花色的品质是 {q}，没法核对一份要几朵")
        elif e["count"] != dye["counts"][q]:
            rep.err(ew, f"{q}品一份是 {dye['counts'][q]} 朵（counts），这里写 {e['count']} 朵")

    if quality is None:
        return
    if not complete:
        notes.append("不是 site/data（如示例数据），跳过“每个花色都有染发条目”的检查；要查加 --dye-complete")
        return
    have = {e["item"] for e in dye["by_flower"]}
    for f in flowers:
        for c in f["colors"]:
            if c["name"] not in have:
                rep.err(f"{w}.by_flower", f"缺少花色：{c['name']}（flowers.json 的每个花色都要有一条）")


def check_assets(d, assets_dir, rep, notes):
    def need_file(where, rel):
        if not (assets_dir / rel).is_file():
            rep.err(where, f"缺图标文件 assets/{rel}")

    for x in d.get("recipes", []):
        need_file(f"recipes.json（id={x['id']}）", f"dishes/{x['id']}{ICON_EXT}")
    for f in d.get("flowers", []):
        need_file(f"flowers.json（id={f['id']}）", f"flowers/{f['id']}{ICON_EXT}")
        for c in f["colors"]:
            # 花色图标和物品小卡共用一处：assets/items/<花色全名>.webp
            need_file(f"flowers.json（id={f['id']}）花色 {c['id']}", f"items/{c['name']}{ICON_EXT}")
    for x in d.get("items", []):
        rel = f"items/{x['id']}{ICON_EXT}"
        exists = (assets_dir / rel).is_file()
        if x.get("has_icon") and not exists:
            rep.err(f"items.json（id={x['id']}）", f"has_icon 为 true，但缺图标文件 assets/{rel}")
        if exists and not x.get("has_icon"):
            rep.err(f"items.json（id={x['id']}）", f"有图标文件 assets/{rel}，但 has_icon 不是 true")

    if "sources" not in d:
        notes.append("缺少 sources.json，跳过“图标都记了来源”的检查")
        return
    listed = [a["path"] for a in d["sources"]["assets"]]
    dup_ids("sources.json assets", listed, rep)
    for p in listed:
        if not (assets_dir / p).is_file():
            rep.err("sources.json assets", f"记了来源但文件不存在：assets/{p}")
    on_disk = {p.relative_to(assets_dir).as_posix() for p in assets_dir.rglob("*") if p.is_file()} if assets_dir.is_dir() else set()
    for p in sorted(on_disk - set(listed)):
        rep.err("sources.json assets", f"文件没有记来源：assets/{p}")


def is_site_data(data_dir):
    """data_dir 是不是正式数据目录 site/data（相对路径按当前目录算；Windows 上不分大小写、正反斜杠）。"""
    norm = lambda p: os.path.normcase(str(Path(p).resolve()))
    return norm(data_dir) == norm(SITE / "data")


def main(argv=None):
    ap = argparse.ArgumentParser(description="校验 site/data 下的数据文件")
    ap.add_argument("--data-dir", type=Path, default=SITE / "data")
    ap.add_argument("--assets-dir", type=Path, default=SITE / "assets")
    ap.add_argument("--check-assets", action="store_true", help="另查图标文件是否齐全、是否都记了来源")
    ap.add_argument("--dye-complete", action="store_true",
                    help="查 flowers.json 的每个花色在 dye.json 里都有染发条目（校验 site/data 时默认就查）")
    args = ap.parse_args(argv)
    dye_complete = args.dye_complete or is_site_data(args.data_dir)
    sys.stdout.reconfigure(encoding="utf-8")  # Windows 控制台默认编码打不出中文

    schemas, registry = load_schemas(SITE / "data" / "schema")
    rep, notes, d = Report(), [], {}
    for name in FILES:
        p = args.data_dir / f"{name}.json"
        if not p.is_file():
            notes.append(f"没有 {name}.json，未检查")
            continue
        try:
            d[name] = json.loads(p.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            rep.err(f"{name}.json", f"不是合法 JSON：{e}")
            continue
        before = len(rep.errors)
        check_schema(name, d[name], schemas, registry, rep)
        if len(rep.errors) > before:
            del d[name]  # 结构不对的文件不再做引用检查，免得报一串连带错误
            notes.append(f"{name}.json 没通过 schema，跳过它的引用检查")

    check_refs(d, rep, notes)
    check_prices(d, rep)
    check_dye(d, rep, notes, dye_complete)
    if args.check_assets:
        check_assets(d, args.assets_dir, rep, notes)

    for n in notes:
        print(f"提示：{n}")
    for e in rep.errors:
        print(f"错误：{e}")
    print(f"共检查 {len(d)} 个文件，{len(rep.errors)} 个错误。")
    return 1 if rep.errors else 0


if __name__ == "__main__":
    sys.exit(main())
