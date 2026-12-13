"""validate_data.py 的自测：示例数据应通过，故意写错的示例应报错并指出是哪一条。

用法：python tools/test_validate_data.py   （需要 jsonschema）
每次调用校验脚本都有 60 秒超时。
"""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]
EXAMPLES = SITE / "data" / "examples"
SCRIPT = SITE / "tools" / "validate_data.py"
_spec = importlib.util.spec_from_file_location("validate_data", SCRIPT)
vd = importlib.util.module_from_spec(_spec)  # 直接测里面的小函数（is_site_data）
_spec.loader.exec_module(vd)


def run(data_dir, *extra):
    r = subprocess.run(
        [sys.executable, str(SCRIPT), "--data-dir", str(data_dir), *extra],
        capture_output=True, text=True, encoding="utf-8", timeout=60,
    )
    return r.returncode, r.stdout + r.stderr


class ValidateDataTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.data = self.tmp / "data"
        shutil.copytree(EXAMPLES, self.data)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def edit(self, name, fn):
        p = self.data / f"{name}.json"
        d = json.loads(p.read_text(encoding="utf-8"))
        fn(d)
        p.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")

    def assert_fails(self, *needles, extra=()):
        code, out = run(self.data, *extra)
        self.assertNotEqual(code, 0, out)
        for n in needles:
            self.assertIn(n, out)

    def test_examples_pass(self):
        code, out = run(self.data)
        self.assertEqual(code, 0, out)

    def test_wrong_type(self):
        self.edit("recipes", lambda d: d[0].update(stamina="四十"))
        self.assert_fails("recipes.json [0]（id=番茄龙虾汤）.stamina")

    def test_missing_source(self):
        self.edit("items", lambda d: d[1].pop("source"))
        self.assert_fails("items.json [1]（id=瘦小番茄）", "source")

    def test_license_at_top(self):
        # 本站许可放在顶层 license；挂在 wiki 下面算多写的字段，缺了顶层 license 也报错
        self.edit("sources", lambda d: d["wiki"].update(license="CC BY-NC-SA 4.0"))
        self.assert_fails("sources.json", "license")

    def test_license_required(self):
        self.edit("sources", lambda d: d.pop("license"))
        self.assert_fails("sources.json", "license")

    def test_unknown_field(self):
        self.edit("recipes", lambda d: d[0].update(体力=40))
        self.assert_fails("id=番茄龙虾汤", "体力")

    def test_uncertain_needs_note(self):
        self.edit("recipes", lambda d: d[1].pop("uncertain_note"))
        self.assert_fails("id=梦幻水果烤虾拼盘", "uncertain_note")

    def test_null_parent_needs_uncertain(self):
        self.edit("flowers", lambda d: d[1]["recipes"][0].pop("uncertain"))
        self.assert_fails("id=矮牵牛", "uncertain")

    def test_slot_option_missing_item(self):
        self.edit("recipes", lambda d: d[0]["slots"][1]["options"].append("不存在的虾"))
        self.assert_fails("recipes.json（id=番茄龙虾汤）槽位 2", "物品 id 不存在：不存在的虾")

    def test_flower_parent_missing(self):
        self.edit("flowers", lambda d: d[0]["recipes"][0]["parents"].__setitem__(0, "金"))
        self.assert_fails("flowers.json（id=月季）配方 1", "花色 id 不存在：金")

    def test_guide_cell_not_in_legend(self):
        self.edit("guides", lambda d: d[0]["layouts"][0]["cells"][0].__setitem__(0, "奇异"))
        self.assert_fails("guides.json（id=果王）布局“丰硕”", "格子里的代号不在图例里：奇异")

    def test_guide_rows_uneven(self):
        self.edit("guides", lambda d: d[0]["layouts"][0]["cells"][0].append("A"))
        self.assert_fails("guides.json（id=果王）布局“丰硕”", "各行的格子数不一样")

    def test_guide_empty_needs_meaning(self):
        self.edit("guides", lambda d: d[0].pop("empty"))
        self.assert_fails("guides.json（id=果王）布局“丰硕”", "没有写 empty")

    def test_obtain_island_missing(self):
        self.edit("items", lambda d: d[10]["obtain"].append({"type": "星屿产出", "island": "不存在之屿"}))
        self.assert_fails("items.json（id=苹果）", "星屿 id 不存在：不存在之屿")

    def test_island_output_missing_item(self):
        self.edit("starsea", lambda d: d[0]["islands"][1]["outputs"].append("竹笋"))
        self.assert_fails("starsea.json（id=海滨屿）", "物品 id 不存在：竹笋")

    def test_output_note_not_in_outputs(self):
        self.edit("starsea", lambda d: d[0]["islands"][0]["output_notes"].append({"item": "树胶", "qualifier": "三色"})
                  or d[0]["islands"][0]["outputs"].remove("树胶"))
        self.assert_fails("starsea.json（id=礁石屿）.output_notes", "不在 outputs 里：树胶")

    def test_output_note_only_refs_gone(self):
        # “只见于玩家攻略图”的标记已经去掉；限定词必填
        self.edit("starsea", lambda d: d[0]["islands"][0]["output_notes"].append({"item": "树胶", "only_refs": True}))
        self.assert_fails("starsea.json", "only_refs")

    def test_creatures_four_kinds(self):
        self.edit("starsea", lambda d: d[0]["islands"][0].update(creatures=["海岸生物群"]))
        self.assert_fails("starsea.json [0]（id=H83）.islands.0.creatures.0")

    def test_island_tags_enum(self):
        self.edit("starsea", lambda d: d[0]["islands"][0].update(tags=["首站"]))
        self.assert_fails("starsea.json [0]（id=H83）.islands.0.tags.0")

    def test_order_needs_recommended(self):
        self.edit("starsea", lambda d: d[0]["islands"][1].update(recommended=False))
        self.assert_fails("starsea.json（id=海滨屿）", "recommended 却不是 true")

    def test_order_duplicate(self):
        self.edit("starsea", lambda d: d[0]["islands"][0].update(order=1, recommended=True))
        self.assert_fails("starsea.json（id=H83）推荐顺序", "id 重复：1")

    def test_drift_stars_duplicate(self):
        self.edit("starsea", lambda d: d[1]["islands"].append(dict(d[1]["islands"][0], id="雪原屿", name="雪原屿", no=11)))
        self.assert_fails("starsea.json（id=H84）漂流星编号", "id 重复：10")

    def test_overview_uncertain_not_in_items(self):
        self.edit("starsea", lambda d: d[0]["overview"][1]["uncertain_items"].append({"item": "树胶", "note": "x"}))
        self.assert_fails("starsea.json（id=H83）概览“花卉”.uncertain_items", "不在这一栏的 items 里：树胶")

    def test_overview_uncertain_needs_note(self):
        self.edit("starsea", lambda d: d[0]["overview"][1]["uncertain_items"][0].pop("note"))
        self.assert_fails("starsea.json [0]（id=H83）.overview.1.uncertain_items.0", "note")

    def test_gate_to_unknown_region(self):
        self.edit("starsea", lambda d: d[0]["map"]["gates"][0].update(to="T31"))
        self.assert_fails("starsea.json（id=H83）星门“去塔法”", "通向的星海区 id 不存在：T31")

    def test_gate_bad_field(self):
        self.edit("starsea", lambda d: d[0]["map"]["gates"][0].update(region="T31"))
        self.assert_fails("starsea.json [0]（id=H83）.map.gates.0", "region")
        self.edit("starsea", lambda d: d[0]["map"]["gates"][0].pop("region") and None
                  or d[0]["map"]["gates"][0].update(x=1.2))
        self.assert_fails("starsea.json [0]（id=H83）.map.gates.0.x")

    def test_limited_entry_region_unknown(self):
        self.edit("starsea", lambda d: d[1]["limited"].update(entry_region="T31"))
        self.assert_fails("starsea.json（id=H84）.limited", "入口所在的星海区 id 不存在：T31")

    def test_center_label_ok_unknown_key_rejected(self):
        self.edit("starsea", lambda d: d[0]["map"]["center"].update(name="整备点"))
        self.assert_fails("starsea.json [0]（id=H83）.map.center", "name")

    def test_starsea_map_bad(self):
        # map 是可选字段；写了就要有 aspect（正数）和 center（0～1 的坐标）
        self.edit("starsea", lambda d: d[0]["map"].update(aspect=0))
        self.assert_fails("starsea.json", "map", "aspect")
        self.edit("starsea", lambda d: d[0]["map"].update(aspect=1.9, center={"x": 1.5, "y": 0.5}))
        self.assert_fails("starsea.json", "map", "center")
        self.edit("starsea", lambda d: d[0]["map"].pop("center"))
        self.assert_fails("starsea.json", "center")

    def test_starsea_without_map_ok(self):
        self.edit("starsea", lambda d: d[0].pop("map"))
        code, out = run(self.data)
        self.assertEqual(code, 0, out)

    def test_duplicate_id(self):
        self.edit("recipes", lambda d: d.append(dict(d[0])))
        self.assert_fails("recipes.json", "id 重复：番茄龙虾汤")

    def test_bad_json(self):
        (self.data / "names.json").write_text("[{", encoding="utf-8")
        self.assert_fails("names.json", "不是合法 JSON")

    # ---------------------------------------------------------------- 物品价格 price
    # 示例数据里的物品：[0] 番茄（作物）、[4] 螯龙虾（海岸生物）、[10] 苹果（野果与蘑菇）、[12] 树胶（材料）
    def set_price(self, i, price):
        self.edit("items", lambda d: d[i].update(price=price))

    def test_price_ok(self):
        def fn(d):
            d[0]["price"] = {"sell": 24, "buy": 2, "buy_what": "种子"}
            d[4]["price"] = {"sell_stars": [180, 198, 234]}
            d[10]["price"] = {"sell_stars": [5, 5, 6]}  # 相邻两档相等也算不减
            d[12]["price"] = {"buy": 10, "buy_what": "本体"}  # 只有买价
        self.edit("items", fn)
        code, out = run(self.data)
        self.assertEqual(code, 0, out)

    def test_price_not_positive(self):
        self.set_price(0, {"sell": 0})
        self.assert_fails("items.json [0]（id=番茄）.price.sell")
        self.set_price(0, {"buy": -2, "buy_what": "种子"})
        self.assert_fails("items.json [0]（id=番茄）.price.buy")
        self.set_price(4, {"sell_stars": [180, 0, 234]})
        self.assert_fails("items.json [4]（id=螯龙虾）.price.sell_stars.1")

    def test_price_not_integer(self):
        self.set_price(0, {"sell": "24"})
        self.assert_fails("items.json [0]（id=番茄）.price.sell")
        self.set_price(0, {"sell": 24.5})
        self.assert_fails("items.json [0]（id=番茄）.price.sell")
        # 24.0 能过 schema 的 integer，由校验脚本另查
        self.set_price(0, {"sell": 24.0})
        self.assert_fails("items.json（id=番茄）.price", "价格要写整数")

    def test_price_stars_exactly_three(self):
        self.set_price(4, {"sell_stars": [180, 198]})
        self.assert_fails("items.json [4]（id=螯龙虾）.price.sell_stars")
        self.set_price(4, {"sell_stars": [180, 198, 234, 300]})
        self.assert_fails("items.json [4]（id=螯龙虾）.price.sell_stars")

    def test_price_stars_not_decreasing(self):
        self.set_price(4, {"sell_stars": [198, 180, 234]})
        self.assert_fails("items.json（id=螯龙虾）.price", "不减")

    def test_price_buy_pairs(self):
        self.set_price(0, {"sell": 24, "buy": 2})
        self.assert_fails("items.json [0]（id=番茄）.price", "buy_what")
        self.set_price(0, {"sell": 24, "buy_what": "种子"})
        self.assert_fails("items.json [0]（id=番茄）.price", "buy")
        self.set_price(0, {"buy": 2, "buy_what": "幼苗"})
        self.assert_fails("items.json [0]（id=番茄）.price.buy_what")

    def test_price_seed_only_on_crop(self):
        self.set_price(10, {"sell": 5, "buy": 2, "buy_what": "种子"})
        self.assert_fails("items.json（id=苹果）.price", "只能是作物")

    def test_price_sell_and_stars_not_both(self):
        self.set_price(4, {"sell": 180, "sell_stars": [180, 198, 234]})
        self.assert_fails("items.json [4]（id=螯龙虾）.price")

    def test_price_not_on_group(self):
        # [2] 蔬菜是大类：价格只记在具体物品上
        self.set_price(2, {"sell": 24})
        self.assert_fails("items.json（id=蔬菜）.price", "大类不能有价格")

    def test_price_empty_or_unknown_key(self):
        self.set_price(0, {})
        self.assert_fails("items.json [0]（id=番茄）.price")
        self.set_price(0, {"sell": 24, "sell_label": "最高售价"})
        self.assert_fails("items.json [0]（id=番茄）.price", "sell_label")

    # ---------------------------------------------------------------- 作物的形态要列进作物
    def test_crop_form_missing_group(self):
        # 示例里“番茄”是番茄龙虾汤的槽位大类；[1] 瘦小番茄是它的形态
        self.edit("items", lambda d: d[1].update(groups=["蔬菜"]))
        self.assert_fails("items.json（id=瘦小番茄）", "是作物“番茄”的形态")

    def test_crop_form_not_slot_group_ok(self):
        # 作物不是任何槽位的大类时不查：[9] 梦幻果王草莓的 groups 里没有“草莓”也不算错
        self.edit("items", lambda d: d[9].update(groups=[g for g in d[9]["groups"] if g != "草莓"]))
        code, out = run(self.data)
        self.assertEqual(code, 0, out)

    # ---------------------------------------------------------------- 烹饪提示 cook_warning
    def test_cook_warning_ok(self):
        # [5] 蓝龙虾：没有大类、不是任何槽位的可选食材时可以写（先从槽位里拿掉）
        def fn(d):
            d[5]["cook_warning"] = "烹饪有风险，无法烹饪"
            d[5]["groups"] = []
        self.edit("items", fn)
        self.edit("recipes", lambda d: [s["options"].remove("蓝龙虾") for r in d for s in r["slots"] if "蓝龙虾" in s["options"]])
        code, out = run(self.data)
        self.assertEqual(code, 0, out)

    def test_cook_warning_not_empty(self):
        self.edit("items", lambda d: d[5].update(cook_warning=""))
        self.assert_fails("items.json [5]（id=蓝龙虾）.cook_warning")

    def test_cook_warning_in_group(self):
        self.edit("items", lambda d: d[5].update(cook_warning="烹饪有风险，无法烹饪", groups=["龙虾"]))
        self.assert_fails("items.json（id=蓝龙虾）", "写了 cook_warning（不能做菜），却在食材大类")

    def test_cook_warning_in_slot_options(self):
        # 示例里番茄龙虾汤的“龙虾”槽位列了蓝龙虾
        self.edit("items", lambda d: d[5].update(cook_warning="烹饪有风险，无法烹饪", groups=[]))
        self.assert_fails("recipes.json（id=番茄龙虾汤）槽位 2", "可选食材 蓝龙虾 写了 cook_warning")

    # ---------------------------------------------------------------- 染发 dye.json
    def edit_flower_entry(self, item, fn):
        self.edit("dye", lambda d: fn(next(e for e in d["by_flower"] if e["item"] == item)))

    def test_dye_flower_missing(self):
        self.edit("dye", lambda d: d["by_flower"].append(dict(d["by_flower"][0], item="不存在雏菊")))
        self.assert_fails("dye.json（花色=不存在雏菊）", "花色不存在")

    def test_dye_color_not_in_ten(self):
        self.edit_flower_entry("白雏菊", lambda e: e.update(color="金色"))
        self.assert_fails("dye.json [by_flower]", ".color", "金色")

    def test_dye_hair_order(self):
        self.edit("dye", lambda d: d["hair_colors"].reverse())
        self.assert_fails("dye.json.hair_colors", "要按这个顺序")

    def test_dye_black_is_not_mixing_color(self):
        self.edit("dye", lambda d: d["mixing"]["pairs"][0].update(colors=["白色", "黑色"]))
        self.assert_fails("dye.json [mixing].pairs.0.colors.1")

    def test_dye_pairs_missing(self):
        self.edit("dye", lambda d: d["mixing"]["pairs"].pop())
        self.assert_fails("dye.json.mixing.pairs", "缺少一对：黄色 × 橙色")

    def test_dye_pairs_reversed_duplicate(self):
        # A×B 和 B×A 只写一次：写了反过来的一条（结果不同）也算重复，不对称不可能存下来
        self.edit("dye", lambda d: d["mixing"]["pairs"].append({"colors": ["红色", "白色"], "hair": "黑色"}))
        self.assert_fails("dye.json.mixing.pairs", "重复（A×B 和 B×A 只写一次）：红色 × 白色")

    def test_dye_pair_same_color(self):
        self.edit("dye", lambda d: d["mixing"]["pairs"][0].update(colors=["白色", "白色"]))
        self.assert_fails("dye.json.mixing.pairs", "同一种颜色不算混染", "缺少一对：白色 × 红色")

    def test_dye_count_positive_int(self):
        self.edit_flower_entry("淡粉雏菊", lambda e: e.update(count=0))
        self.assert_fails("dye.json [by_flower]", ".count")
        self.edit_flower_entry("淡粉雏菊", lambda e: e.update(count=2.5))
        self.assert_fails("dye.json [by_flower]", ".count")
        self.edit("dye", lambda d: d["counts"].update(普通=0))
        self.assert_fails("dye.json [counts]")

    def test_dye_count_matches_quality(self):
        self.edit_flower_entry("白雏菊", lambda e: e.update(count=3))
        self.assert_fails("dye.json（花色=白雏菊）", "普通品一份是 30 朵（counts），这里写 3 朵")
        # 改 counts 也查得出来：示例里的紫品都还是 2 朵
        self.edit_flower_entry("白雏菊", lambda e: e.update(count=30))
        self.edit("dye", lambda d: d["counts"].update(紫=4))
        self.assert_fails("dye.json（花色=炽霞帝王花）", "紫品一份是 4 朵")

    def test_dye_counts_four_qualities(self):
        self.edit("dye", lambda d: d["counts"].pop("金"))
        self.assert_fails("dye.json [counts]", "金")
        self.edit("dye", lambda d: d["counts"].update(金=1, 银=1))
        self.assert_fails("dye.json [counts]", "银")

    def test_dye_quality_unknown(self):
        # 示例的朝颜矮牵牛品质是 null：没法核对朵数
        self.edit("dye", lambda d: d["by_flower"].append(
            {"item": "朝颜矮牵牛", "color": "粉色", "count": 3, "source": {"refs": "dying/explore-flowers.jpg"}}))
        self.assert_fails("dye.json（花色=朝颜矮牵牛）", "品质是 None")

    def test_dye_example_rules(self):
        # 示例和正式数据同一套规则：三条短句（不写朵数）+ 带来源的“概率”
        rules = json.loads((self.data / "dye.json").read_text(encoding="utf-8"))["rules"]
        self.assertEqual([r["id"] for r in rules], ["一份", "单色", "混色", "概率"])
        self.assertEqual([r["id"] for r in rules if "source" in r], ["概率"])
        for r in rules[:3]:
            self.assertFalse(any(ch.isdigit() for ch in r["text"]), r["text"])

    def test_dye_rule_source(self):
        # “概率”带来源；来源照通用约定，写错字段也查得出来
        self.edit("dye", lambda d: next(r for r in d["rules"] if r["id"] == "概率").update(source={"img": "x.jpg"}))
        self.assert_fails("dye.json [rules]", "source")

    def test_dye_rule_ids_unique(self):
        self.edit("dye", lambda d: d["rules"].append(dict(d["rules"][0])))
        self.assert_fails("dye.json.rules", "id 重复")

    def test_dye_duplicate_flower(self):
        self.edit("dye", lambda d: d["by_flower"].append(dict(d["by_flower"][0])))
        self.assert_fails("dye.json.by_flower", "id 重复")

    def test_dye_old_fields_rejected(self):
        # 旧结构的字段不再收：by_hair、single、mix、basis、flower_color、mixing.base
        self.edit("dye", lambda d: d.update(by_hair=[]))
        self.assert_fails("dye.json", "by_hair")
        self.edit("dye", lambda d: d.pop("by_hair") and None)
        self.edit_flower_entry("青月季", lambda e: e.update(flower_color="青色"))
        self.assert_fails("dye.json [by_flower]", "flower_color")
        self.edit_flower_entry("青月季", lambda e: e.pop("flower_color") and None)
        self.edit("dye", lambda d: d["mixing"].update(base=[]))
        self.assert_fails("dye.json [mixing]", "base")

    def test_dye_unknown_field(self):
        self.edit_flower_entry("青月季", lambda e: e.update(待确认=True))
        self.assert_fails("dye.json [by_flower]", "待确认")

    def test_dye_uncertain_needs_note(self):
        # 示例里现在没有待确认的条目：临时标一条，不写原因
        self.edit_flower_entry("青月季", lambda e: e.update(uncertain=True))
        self.assert_fails("dye.json [by_flower]", "uncertain_note")

    def test_dye_uncertain_ok_on_any_entry(self):
        self.edit_flower_entry("青月季", lambda e: e.update(uncertain=True, uncertain_note="color：示例"))
        code, out = run(self.data)
        self.assertEqual(code, 0, out)

    def real_data_copy(self):
        """正式数据（site/data 下的 json）复制一份，用来查“每个花色都有条目”（示例不是全量）。"""
        real = self.tmp / "real"
        real.mkdir()
        for p in (SITE / "data").glob("*.json"):
            shutil.copy(p, real / p.name)
        return real

    def test_dye_complete_missing_one(self):
        real = self.real_data_copy()
        code, out = run(real, "--dye-complete")
        self.assertEqual(code, 0, out)
        p = real / "dye.json"
        d = json.loads(p.read_text(encoding="utf-8"))
        d["by_flower"] = [e for e in d["by_flower"] if e["item"] != "白雏菊"]
        p.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
        code, out = run(real, "--dye-complete")
        self.assertNotEqual(code, 0, out)
        self.assertIn("dye.json.by_flower：缺少花色：白雏菊", out)
        self.assertEqual(out.count("缺少花色"), 1, out)

    def test_dye_complete_skipped_on_examples(self):
        # 示例只摘了十几条：默认不查齐全、打印提示；加 --dye-complete 就会报缺
        code, out = run(self.data)
        self.assertEqual(code, 0, out)
        self.assertIn("跳过“每个花色都有染发条目”的检查", out)
        self.assert_fails("缺少花色：", extra=("--dye-complete",))

    def test_dye_complete_by_default_on_site_data(self):
        # 不带 --data-dir：校验正式数据，默认就查染发条目齐全，不打印跳过的提示
        r = subprocess.run([sys.executable, str(SCRIPT)], capture_output=True, text=True, encoding="utf-8", timeout=60)
        out = r.stdout + r.stderr
        self.assertEqual(r.returncode, 0, out)
        self.assertNotIn("跳过“每个花色都有染发条目”的检查", out)

    def test_is_site_data(self):
        # 是不是正式数据目录：正斜杠、反斜杠、大小写、相对路径都认；别的目录不算
        site_data = SITE / "data"
        self.assertTrue(vd.is_site_data(site_data))
        self.assertTrue(vd.is_site_data(str(site_data).replace("\\", "/")))
        self.assertTrue(vd.is_site_data(str(site_data).replace("/", "\\")))
        if sys.platform == "win32":
            self.assertTrue(vd.is_site_data(str(site_data).upper()))
        cwd = os.getcwd()
        try:
            os.chdir(SITE)
            self.assertTrue(vd.is_site_data("data"))
            self.assertTrue(vd.is_site_data("./data/"))
            self.assertFalse(vd.is_site_data("data/examples"))
        finally:
            os.chdir(cwd)
        self.assertFalse(vd.is_site_data(EXAMPLES))
        self.assertFalse(vd.is_site_data(self.data))

    def test_dye_without_flowers_skips(self):
        (self.data / "flowers.json").unlink()
        code, out = run(self.data)
        self.assertEqual(code, 0, out)
        self.assertIn("缺少 flowers.json，跳过 dye.json", out)

    def make_assets(self):
        assets = self.tmp / "assets"
        rels = []
        for r in json.loads((self.data / "recipes.json").read_text(encoding="utf-8")):
            rels.append(f"dishes/{r['id']}.webp")
        for f in json.loads((self.data / "flowers.json").read_text(encoding="utf-8")):
            rels.append(f"flowers/{f['id']}.webp")
            rels += [f"items/{c['name']}.webp" for c in f["colors"]]
        for x in json.loads((self.data / "items.json").read_text(encoding="utf-8")):
            if x.get("has_icon"):
                rels.append(f"items/{x['id']}.webp")
        for rel in rels:
            (assets / rel).parent.mkdir(parents=True, exist_ok=True)
            (assets / rel).write_bytes(b"x")
        self.edit("sources", lambda d: d.update(assets=[{"path": p, "from": "refs", "refs_file": "x.jpg"} for p in rels]))
        return assets

    def test_assets_complete_pass(self):
        assets = self.make_assets()
        code, out = run(self.data, "--check-assets", "--assets-dir", str(assets))
        self.assertEqual(code, 0, out)

    def test_assets_missing_icon(self):
        assets = self.make_assets()
        (assets / "items" / "黑绒月季.webp").unlink()
        self.assert_fails("flowers.json（id=月季）花色 黑绒", "缺图标文件 assets/items/黑绒月季.webp",
                          extra=("--check-assets", "--assets-dir", str(assets)))

    def test_assets_missing_variety_icon(self):
        assets = self.make_assets()
        (assets / "flowers" / "月季.webp").unlink()
        self.assert_fails("flowers.json（id=月季）", "缺图标文件 assets/flowers/月季.webp",
                          extra=("--check-assets", "--assets-dir", str(assets)))

    def test_assets_old_color_path_rejected(self):
        # 旧约定 flowers/<品种>-<花色>.webp 不再认：花色图标只在 items/ 下
        assets = self.make_assets()
        (assets / "items" / "黑绒月季.webp").replace(assets / "flowers" / "月季-黑绒.webp")
        self.assert_fails("缺图标文件 assets/items/黑绒月季.webp", extra=("--check-assets", "--assets-dir", str(assets)))

    def test_assets_item_without_icon_ok(self):
        # 其他物品没有图标不算错（has_icon 不为 true 时）
        assets = self.make_assets()
        self.edit("items", lambda d: [x.pop("has_icon", None) for x in d])
        for x in ("番茄", "苹果"):
            (assets / "items" / f"{x}.webp").unlink()
        self.edit("sources", lambda d: d.update(assets=[a for a in d["assets"] if a["path"] not in ("items/番茄.webp", "items/苹果.webp")]))
        code, out = run(self.data, "--check-assets", "--assets-dir", str(assets))
        self.assertEqual(code, 0, out)

    def test_assets_has_icon_without_file(self):
        assets = self.make_assets()
        (assets / "items" / "番茄.webp").unlink()
        self.assert_fails("items.json（id=番茄）", "has_icon 为 true，但缺图标文件 assets/items/番茄.webp",
                          extra=("--check-assets", "--assets-dir", str(assets)))

    def test_assets_unlisted_file(self):
        assets = self.make_assets()
        (assets / "items" / "露芽.webp").write_bytes(b"x")
        self.assert_fails("items.json（id=露芽）", "文件没有记来源：assets/items/露芽.webp",
                          extra=("--check-assets", "--assets-dir", str(assets)))


if __name__ == "__main__":
    unittest.main()
