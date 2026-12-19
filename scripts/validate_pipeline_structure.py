from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))

from pipeline_contract import lifecycle_state, validate_contract
from content_store import resolve_source
from artifact_refs import check_deliverable_source, sha256, reference_cycles
from node_paths import node_output, node_page, NODES_DIR, load_record, node_dir_name
from identity_coverage import validate_rules as check_identity_rules
from pipeline_status import check_status, node_trigger


ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "pipeline.json"
REQUIRED_DIRECTORIES = ("data", "output", "artifacts")


def check_layers(nodes: list[dict]) -> list[str]:
    """layer = 最长上游链长度；目录前缀 NN. 必须等于 layer；上游必须在更低层。"""
    errors: list[str] = []
    by_id = {node["id"]: node for node in nodes}
    depth: dict[str, int] = {}

    def resolve(node_id: str, trail: tuple[str, ...]) -> int:
        if node_id in trail:
            raise ValueError(" -> ".join((*trail, node_id)))
        if node_id not in depth:
            ups = [resolve(up, (*trail, node_id)) for up in by_id[node_id].get("upstream", []) if up in by_id]
            depth[node_id] = max(ups, default=-1) + 1
        return depth[node_id]

    try:
        for node_id in by_id:
            resolve(node_id, ())
    except ValueError as cycle:
        return [f"依赖存在环: {cycle}"]

    for node in nodes:
        node_id, layer = node["id"], node.get("layer")
        if node.get("kind") == "container":
            continue
        if layer != depth[node_id]:
            errors.append(f"{node_id}: layer={layer}，按上游计算应为 {depth[node_id]}")
        prefix = node_dir_name(node["path"]).split(".", 1)[0]
        line = node.get("line", "U")
        if line == "U":
            if not (prefix.isdigit() and len(prefix) == 2 and int(prefix) == depth[node_id]):
                errors.append(f"{node_id}: 目录 {node['path']} 的序号前缀应为 {depth[node_id]:02d}.")
            continue
        index = node.get("index")
        if prefix != f"{line}{index}":
            errors.append(f"{node_id}: 目录 {node['path']} 的前缀应为 {line}{index}.")
        for up in node.get("upstream", []):
            up_node = by_id.get(up)
            if up_node and up_node.get("line") == line and not up_node.get("index", 0) < index:
                errors.append(f"{node_id}: 线内序号 {index} 必须大于上游 {up} 的序号")
        if index == 0 and any(by_id[u].get("line") == line for u in node.get("upstream", []) if u in by_id):
            errors.append(f"{node_id}: 枢纽节点 {line}0 不应依赖同线节点")
    hubs = [node for node in nodes if node.get("line", "U") != "U" and node.get("index") == 0]
    numeric_depth = max((depth[n["id"]] for n in nodes if n.get("line", "U") == "U"), default=-1)
    for hub in hubs:
        if hub.get("line") == "M" and hub.get("id") == "model-year-coverage":
            if hub.get("layer") != 3 or set(hub.get("upstream", [])) != {"dimension-library", "structure-review"}:
                errors.append("model-year-coverage: M0必须接在01与02分类审核之后，layer=3")
            continue
        if hub.get("upstream") and depth[hub["id"]] <= numeric_depth:
            errors.append(f"{hub['id']}: 枢纽必须位于所有数字层节点之后")
    return errors


TRIGGER_VALUES = {"auto", "on_demand"}


def check_triggers(payload: dict) -> list[str]:
    """每条线须在 line_triggers 声明 auto/on_demand；auto 节点不得依赖按需节点（否则默认发布会读到未刷新的输入）。"""
    errors: list[str] = []
    nodes = payload.get("nodes", [])
    declared = payload.get("line_triggers", {})
    for line, value in declared.items():
        if value not in TRIGGER_VALUES:
            errors.append(f"line_triggers.{line}={value!r}，只能是 auto 或 on_demand")
    by_id = {node["id"]: node for node in nodes}
    for node in nodes:
        line = node.get("line", "U")
        if line not in declared and "trigger" not in node:
            errors.append(f"{node['id']}: 产线 {line} 未在 line_triggers 声明触发方式")
        if node.get("trigger") not in (None, *TRIGGER_VALUES):
            errors.append(f"{node['id']}: trigger={node['trigger']!r}，只能是 auto 或 on_demand")
        if node_trigger(payload, node) != "auto":
            continue
        for up in node.get("upstream", []):
            if up in by_id and node_trigger(payload, by_id[up]) == "on_demand":
                errors.append(f"{node['id']}: 自动发布节点不得依赖按需节点 {up}")
    return errors


def check_outputs(nodes: list[dict]) -> list[str]:
    """outputs 只列已存在的稳定交付物；未产出的必须写入 pending。"""
    return [
        f"{node['id']}: {node['path']}/output/{name} 不存在（未产出的请移到 pending）"
        for node in nodes
        for name in node.get("outputs", [])
        if not (node_output(ROOT, node) / name).is_file()
    ]


PUBLIC_SUFFIXES = {".csv", ".json"}


def check_public_outputs(nodes: list[dict]) -> list[str]:
    """对外发布清单必须显式登记，且只能取本节点已登记、可发布类型的交付物。"""
    errors: list[str] = []
    for node in nodes:
        if "public_outputs" not in node:
            errors.append(f"{node['id']}: pipeline.json 缺少 public_outputs（不对外发布写 []）")
            continue
        outputs = set(node.get("outputs", []))
        for name in node["public_outputs"]:
            if name not in outputs:
                errors.append(f"{node['id']}: public_outputs 的 {name} 不在 outputs")
            elif Path(name).suffix.lower() not in PUBLIC_SUFFIXES:
                errors.append(f"{node['id']}: public_outputs 的 {name} 不是可发布类型（{'/'.join(sorted(PUBLIC_SUFFIXES))}）")
    return errors


VERSION_SUFFIX = re.compile(r"-\d{8}_\d{2,}(?=\.[^.]+$)")


def check_release_naming(nodes: list[dict]) -> list[str]:
    """artifact 内文件带 -YYYYMMDD_NN 后缀（未变化的交付物引用更早批次，后缀可早于 manifest 版本）；
    output/ 使用去后缀的稳定文件名，内容与来源 artifact 一致。"""
    errors: list[str] = []
    for node in nodes:
        base = ROOT / node["path"]
        manifest_path = node_output(ROOT, node) / "manifest.json"
        if not manifest_path.is_file():
            continue
        manifest = load_record(manifest_path, ROOT)
        if not (ROOT / manifest.get("artifact", "") / "manifest.json").is_file():
            errors.append(f"{node['id']}: 发布批次 {manifest.get('artifact')} 缺少 manifest.json")
        for item in manifest.get("deliverables", []):
            problem = check_deliverable_source(ROOT, manifest, item)
            if problem:
                errors.append(f"{node['id']}: {problem}")
                continue
            out_file = node_output(ROOT, node) / item["file"]
            if out_file.is_file() and sha256(out_file) != sha256(resolve_source(ROOT, item["artifact_file"])):
                errors.append(f"{node['id']}: output/{item['file']} 与 {item['versioned_file']} 内容不一致")
        for path in node_output(ROOT, node).rglob("*"):
            if VERSION_SUFFIX.search(path.name):
                errors.append(f"{node['id']}: output/ 不得带 artifact 后缀: {path.name}")
    return errors


def check_final_products(products: list[dict], nodes: list[dict]) -> list[str]:
    errors: list[str] = []
    paths = {node["id"]: node["path"] for node in nodes}
    for product in products:
        node_id = product.get("node")
        if node_id not in paths:
            errors.append(f"最终产物 {product.get('name')}: 未知节点 {node_id}")
            continue
        for name in product.get("files", []):
            if not (node_output(ROOT, next(n for n in nodes if n['id'] == node_id)) / name).is_file():
                errors.append(f"最终产物 {product['name']}: {paths[node_id]}/output/{name} 不存在")
    return errors


def _as_list(value: str | list[str] | None) -> list[str]:
    if value is None:
        return []
    return [value] if isinstance(value, str) else list(value)


def check_code_layout(nodes: list[dict]) -> list[str]:
    """代码集中在 code_dir；节点根目录不放 .py；登记的 tests 目录和 run 脚本必须存在。"""
    errors: list[str] = []
    for node in nodes:
        base = ROOT / node["path"]
        if not base.is_dir():
            continue
        for key in ("code_dir", "run", "tests"):
            if key not in node:
                errors.append(f"{node['id']}: pipeline.json 缺少 {key}（无则写 null 或 []）")
        loose = sorted(path.name for path in base.glob("*.py"))
        if loose:
            errors.append(f"{node['id']}: 节点根目录不得存放脚本，请移入 code_dir：{', '.join(loose)}")
        loose_json = sorted(p.name for p in base.iterdir() if p.is_file() and p.suffix.lower() == ".json")
        if loose_json:
            errors.append(f"{node['id']}: 节点根目录不得存放 JSON：{', '.join(loose_json)}")
        for name in _as_list(node.get("code_dir")):
            if not (base / name).is_dir():
                errors.append(f"{node['id']}: code_dir {name}/ 不存在")
        for name in _as_list(node.get("tests")):
            if not (base / name).is_dir():
                errors.append(f"{node['id']}: tests {name}/ 不存在")
        for command in node.get("run") or []:
            parts = command.split()
            if len(parts) >= 2 and parts[0] == "python" and not (base / parts[1]).is_file():
                errors.append(f"{node['id']}: run 命令引用的脚本不存在：{parts[1]}")
    return errors


def main() -> int:
    payload = json.loads(MANIFEST.read_text(encoding="utf-8"))
    nodes = payload.get("nodes", [])
    errors: list[str] = []
    node_ids = {node.get("id") for node in nodes}

    if not nodes or None in node_ids or len(node_ids) != len(nodes):
        errors.append("pipeline.json 的节点 id 为空或重复")

    governance = payload.get("governance", {})
    owner_id = governance.get("manifest_owner")
    owner_path = governance.get("manifest_owner_path")
    if owner_id != "sku-clustering" or owner_path != f"{NODES_DIR}/Z1.链接运营":
        errors.append(f"pipeline.json 必须登记由统一发货经营节点 {NODES_DIR}/Z1.链接运营（sku-clustering）维护")

    for node in nodes:
        node_id = node["id"]
        project = (ROOT / node["path"]).resolve()
        try:
            project.relative_to(ROOT / NODES_DIR)
        except ValueError:
            errors.append(f"{node_id}: 节点目录必须位于 {NODES_DIR}/ 下：{node['path']}")
            continue
        if not project.is_dir():
            errors.append(f"{node_id}: 项目目录不存在: {node['path']}")
            continue
        if not (project / "AGENTS.md").is_file():
            errors.append(f"{node_id}: 缺少 AGENTS.md")
        required = ("data", "artifacts") if node.get("output_dir") else REQUIRED_DIRECTORIES
        for directory in (("data",) if lifecycle_state(node) else required):
            if not (project / directory).is_dir():
                errors.append(f"{node_id}: 缺少 {directory}/")
        for upstream in node.get("upstream", []):
            if upstream not in node_ids:
                errors.append(f"{node_id}: 未知上游 {upstream}")
            if upstream == node_id:
                errors.append(f"{node_id}: 不得依赖自身")

    errors.extend(validate_contract(nodes))
    if payload.get("html_contract"):
        from node_html import check_reports
        errors.extend(check_reports(ROOT, nodes))
        for node in nodes:
            if not node.get("html_output", "").endswith(".html"):
                errors.append(f"{node['id']}: 缺少统一 HTML 最终结果入口")
    if payload.get("interface_contract", {}).get("format") == "json":
        for node in nodes:
            if any(Path(name).suffix != ".json" for name in node.get("outputs", [])):
                errors.append(f"{node['id']}: 节点数据接口必须为 JSON")
    errors.extend(reference_cycles(ROOT, nodes))
    errors.extend(check_layers(nodes))
    errors.extend(check_triggers(payload))
    errors.extend(check_outputs(nodes))
    errors.extend(check_public_outputs(nodes))
    errors.extend(check_identity_rules(nodes))
    errors.extend(check_release_naming(nodes))
    errors.extend(check_final_products(payload.get("final_products", []), nodes))
    errors.extend(check_code_layout(nodes))
    errors.extend(check_status(ROOT))

    if errors:
        print("流水线结构校验失败：", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 1
    print(f"流水线结构校验通过：{len(nodes)} 个登记项目；活跃节点结构完整，容器/待接入/历史节点按类型校验，状态文件与发布一致。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
