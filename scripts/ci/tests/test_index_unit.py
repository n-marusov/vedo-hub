"""Unit-тесты адаптеров фрагментации и facets на fixture-корпусе."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

CI_DIR = Path(__file__).resolve().parents[1]
FIXTURE = CI_DIR / "tests" / "fixtures" / "spec-corpus"
sys.path.insert(0, str(CI_DIR))

import fragment_model  # noqa: E402
import spec_model  # noqa: E402


@pytest.fixture(scope="module")
def model() -> dict:
    return fragment_model.build_model(FIXTURE)


def fragments_by_key(model: dict) -> dict[str, dict]:
    return {fragment["key"]: fragment for fragment in model["fragments"]}


def test_contracts_match_schema():
    jsonschema = pytest.importorskip("jsonschema")
    import yaml

    schema = json.loads((CI_DIR / "schemas" / "contract.schema.json").read_text(encoding="utf-8"))
    validator = jsonschema.Draft202012Validator(schema)
    paths = sorted((CI_DIR.parents[1] / "specs").rglob("_contract.yaml"))
    assert paths, "контракты каталогов не найдены"
    for path in paths:
        document = yaml.safe_load(path.read_text(encoding="utf-8"))
        errors = sorted(validator.iter_errors(document), key=lambda item: list(item.path))
        assert not errors, f"{path}: {errors[0].message}"


def test_yaml_header_stops_before_source(model):
    fragments = fragments_by_key(model)
    header = fragments["REQ-FR-orders.create.submit#header"]
    source = fragments["REQ-FR-orders.create.submit#refs-source"]
    assert header["lines"][1] < source["lines"][0]
    assert "priority" in "".join(fragment_model.lines_of(FIXTURE / header["path"])[header["lines"][0] - 1 : header["lines"][1]])


def test_acceptance_criteria_are_structural(model):
    fragments = fragments_by_key(model)
    first = fragments["REQ-FR-orders.create.submit#ac-1"]
    second = fragments["REQ-FR-orders.create.submit#ac-2"]
    assert first["lines"][1] < second["lines"][0]
    text = "\n".join(fragment_model.lines_of(FIXTURE / first["path"])[first["lines"][0] - 1 : first["lines"][1]])
    assert "given" in text and "when" in text and "then" in text


def test_business_rule_statement_is_separate(model):
    fragment = fragments_by_key(model)["BR-integrity.order-total#statement"]
    text = "\n".join(fragment_model.lines_of(FIXTURE / fragment["path"])[fragment["lines"][0] - 1 : fragment["lines"][1]])
    assert "Сумма заказа" in text


def test_gherkin_scenario_slug_and_bounds(model):
    fragment = fragments_by_key(model)["US-orders.create.submit#успешная-отправка-заказа"]
    assert fragment["kind"] == "scenario"
    assert fragment["lines"][1] - fragment["lines"][0] >= 3
    assert fragment["terms"]


def test_markdown_heading_section(model):
    fragment = fragments_by_key(model)["ADR-2.ARCH.payment-gateway#решение"]
    assert fragment["kind"] == "heading"
    text = "\n".join(fragment_model.lines_of(FIXTURE / fragment["path"])[fragment["lines"][0] - 1 : fragment["lines"][1]])
    assert text.startswith("## Решение")
    assert "## Последствия" not in text


def test_table_row_fragments(model):
    fragments = fragments_by_key(model)
    assert "known-issues#ki-001" in fragments
    assert "open-questions#tbd-001" in fragments
    assert fragments["vision#g1"]["kind"] == "table-row"


def test_placeholder_rows_are_skipped(model):
    keys = set(fragments_by_key(model))
    assert "vision#событие" not in keys
    assert "vision#фаза" not in keys


def test_use_case_is_block_fragmented(model):
    fragments = fragments_by_key(model)
    header = fragments["UC-orders.create.submit#header"]
    assert header["kind"] == "header"
    assert header["lines"][0] == 1
    assert "UC-orders.create.submit#file" not in fragments
    assert any(
        fragment["artifact"] == "UC-orders.create.submit" and fragment["kind"] == "relationship"
        for fragment in fragments.values()
    )


def test_contract_operations_and_messages(model):
    operations = {item["key"]: item for item in model["operations"]}
    submit = operations["contract-orders-rest#submitOrder"]
    assert submit["method"] == "POST"
    assert submit["route"] == "/orders"
    assert "REQ-FR-orders.create.validate" in submit["requirements"]
    message = operations["contract-orders-events#OrderSubmitted"]
    assert message["method"] == "MESSAGE"
    assert message["route"] == "order.events"


def test_answer_surface_is_indexed(model):
    fragments = fragments_by_key(model)
    for key in (
        "REQ-FR-orders.create.submit#document",
        "REQ-FR-orders.create.submit#f1",
        "REQ-NFR-api.create.latency#nv1",
        "BR-integrity.order-total#pr1",
        "REQ-FR-orders.create.submit#refs-tbd",
    ):
        assert key in fragments, key
    header = fragments["REQ-FR-orders.create.submit#header"]
    text = "\n".join(fragment_model.lines_of(FIXTURE / header["path"])[header["lines"][0] - 1 : header["lines"][1]])
    assert "Заказ создаётся" in text


def test_fact_sources_are_indexed_and_linked(model):
    fragments = fragments_by_key(model)
    assert "BR-integrity.order-total" in fragments["REQ-FR-orders.create.submit#f1"]["refs"]
    assert "REQ-FR-orders.create.submit" in fragments["REQ-NFR-api.create.latency#nv1"]["refs"]
    assert "REQ-FR-orders.create.submit" in fragments["BR-integrity.order-total#pr1"]["refs"]

    import build_index

    edges = {
        tuple(edge[key] for key in ("from", "type", "to"))
        for edge in build_index.derived_edges(model["catalog"], model["fragments"])
    }
    assert ("REQ-FR-orders.create.submit", "references", "BR-integrity.order-total") in edges


def test_proto_contract_operations_and_messages(model):
    operations = {item["key"]: item for item in model["operations"]}
    rpc = operations["contract-orders-grpc#CreateOrder"]
    assert rpc["method"] == "RPC"
    assert rpc["route"] == "Orders"
    message = operations["contract-orders-grpc#CreateOrderReply"]
    assert message["method"] == "MESSAGE"
    keys = set(fragments_by_key(model))
    assert "contract-orders-grpc#contract" in keys
    assert "contract-orders-grpc#CreateOrder" in keys
    assert "contract-orders-grpc#CreateOrderReply" in keys


def test_planned_contract_without_spec_path(model):
    catalog = {item["id"]: item for item in model["catalog"]}
    planned = catalog["contract-orders-planned"]
    assert planned["type"] == "CONTRACT"
    assert planned["path"] is None
    assert planned["fragments"] == []


def test_metadata_facets(model):
    catalog = {item["id"]: item for item in model["catalog"]}
    assert catalog["ADR-2.ARCH.payment-gateway"]["domain"] == "orders"
    assert catalog["ADR-2.ARCH.payment-gateway"]["subdomain"] == "payment"
    assert catalog["UC-orders.create.submit"]["domain"] == "orders"
    assert catalog["REQ-FR-orders.create.submit"]["domain"] == "orders"
    assert catalog["REQ-FR-orders.create.submit"]["subdomain"] == "create"
    assert catalog["REQ-FR-orders.create.submit"]["capability"] == "VF1.1"
    assert "REQ-NFR-api.create.latency" in catalog["REQ-FR-orders.create.submit"]["refs"]


def test_aliases_and_refs(model):
    aliases = {item["term"]: item for item in model["aliases"]}
    assert "order" in aliases["Заказ"]["aliases"]
    assert "REQ-FR-orders.create.submit" in aliases["Заказ"]["ids"]
    catalog = {item["id"]: item for item in model["catalog"]}
    assert "order" in catalog["REQ-FR-orders.create.submit"]["aliases"]


def test_registry_status_reads_named_column():
    import spec_model

    ki = {item["id"]: item for item in spec_model.collect_ki(FIXTURE)}
    tbd = {item["id"]: item for item in spec_model.collect_tbd(FIXTURE)}
    assert ki["KI-001"]["status"] == "open"
    assert tbd["TBD-001"]["status"] == "open"


def test_gaps_mark_unverified_requirement(model):
    gaps = {item["id"]: item for item in model["gaps"]}
    assert gaps["TBD-001"]["type"] == "tbd"
    assert gaps["KI-001"]["type"] == "ki"
    assert gaps["KI-001"]["status"] == "open"
    assert "REQ-FR-orders.create.submit" in gaps["KI-001"]["affects"]
    assert gaps["UNVERIFIED-REQ-FR-orders.create.validate"]["type"] == "unverified"
    assert "UNVERIFIED-REQ-FR-orders.create.submit" not in gaps


def test_c4_dsl_is_indexed(model):
    catalog = {item["id"]: item for item in model["catalog"]}
    assert "workspace" in catalog, "C4 workspace.dsl должен попадать в catalog"
    assert catalog["workspace"]["type"] == "C4"
    fragments = fragments_by_key(model)
    relations = [
        fragment
        for fragment in fragments.values()
        if fragment["artifact"] == "workspace" and fragment["kind"] == "relationship"
    ]
    assert relations, "связи C4 должны быть отдельными фрагментами"
    texts = [
        "\n".join(fragment_model.lines_of(FIXTURE / fragment["path"])[fragment["lines"][0] - 1 : fragment["lines"][1]])
        for fragment in relations
    ]
    assert any("controller -> appLifecycle" in text for text in texts)
    assert any("controller" in fragment["terms"] for fragment in relations)


def test_domain_artifacts_are_indexed(model):
    catalog = {item["id"]: item for item in model["catalog"]}
    assert "domain-events" in catalog, "domain-events.yaml должен попадать в catalog"
    assert catalog["domain-events"]["type"] == "DOMAIN"
    assert "schema" in catalog, "schema.dbml должен попадать в catalog"
    fragments = fragments_by_key(model)
    event_keys = [key for key, fragment in fragments.items() if fragment["artifact"] == "domain-events" and fragment["kind"] == "event"]
    assert event_keys, "события домена должны быть отдельными фрагментами"
    table_keys = [key for key, fragment in fragments.items() if fragment["artifact"] == "schema" and fragment["kind"] == "table"]
    assert table_keys, "таблицы DBML должны быть отдельными фрагментами"
    table = fragments[table_keys[0]]
    text = "\n".join(fragment_model.lines_of(FIXTURE / table["path"])[table["lines"][0] - 1 : table["lines"][1]])
    assert "Table order" in text


def test_dbml_ref_is_indexed(model):
    fragments = fragments_by_key(model)
    refs = [
        fragment
        for fragment in fragments.values()
        if fragment["artifact"] == "schema" and fragment["kind"] == "relationship"
    ]
    assert refs, "DBML Ref должен индексироваться как relationship"
    text = "\n".join(fragment_model.lines_of(FIXTURE / refs[0]["path"])[refs[0]["lines"][0] - 1 : refs[0]["lines"][1]])
    assert "order_line.order_id" in text
    assert "order.id" in text


def test_tokenize_keeps_salient_identifiers():
    from _common import WORD_RE, tokenize

    text = (FIXTURE / "specs" / "c4" / "workspace.dsl").read_text(encoding="utf-8")
    terms = set(tokenize(text))
    assert {"controller", "mdlclient", "lifecycle", "applifecycle"} <= terms

    crowded = "zzSalient " + " ".join(f"aaa{index}" for index in range(80))
    unique = {word.lower() for word in WORD_RE.findall(crowded)}
    assert len(unique) > 64
    assert "zzsalient" in tokenize(crowded)
    assert "zzsalient" not in sorted(unique)[:64], "тест должен ловить алфавитную обрезку"


def test_puml_pseudo_state_and_note_are_indexed(tmp_path: Path):
    path = tmp_path / "state.puml"
    path.write_text(
        "@startuml\n"
        "A --> B : go\n"
        "[*] --> A : start\n"
        "C --> [*] : done\n"
        "note right of B\n"
        "    REQ-FR-api.x.y\n"
        "end note\n"
        "@enduml\n",
        encoding="utf-8",
    )
    fragments = fragment_model._puml_fragments(path, tmp_path, "state")
    by_kind = {}
    for fragment in fragments:
        by_kind.setdefault(fragment["kind"], []).append(fragment)
    assert by_kind["header"][0]["lines"] == [1, 1]
    assert any(fragment["lines"] == [2, 4] for fragment in by_kind["relationship"])
    note = next(fragment for fragment in by_kind["section"] if fragment["lines"] == [5, 7])
    assert "REQ-FR-api.x.y" in note["refs"]


def test_yaml_fragment_excludes_trailing_comments(tmp_path: Path):
    path = tmp_path / "events.yaml"
    path.write_text(
        "# Каталог событий\n"
        "version: 1\n"
        "\n"
        "events:\n"
        "  - name: OrderCreated\n"
        "    trigger: клиент подтвердил\n"
        "    payload: OrderPayload\n"
        "\n"
        "# Правила:\n"
        "# - одно событие — одна запись\n",
        encoding="utf-8",
    )
    fragments = fragment_model._yaml_node_fragments(path, tmp_path, "events")
    header = next(fragment for fragment in fragments if fragment["kind"] == "header")
    event = next(fragment for fragment in fragments if fragment["kind"] == "event")
    assert header["lines"] == [1, 4]
    assert event["lines"] == [5, 7]
    assert "# Правила" not in event["preview"]


def test_puml_metadata_prefers_title_directive(tmp_path: Path):
    path = tmp_path / "diagram.puml"
    path.write_text(
        "@startuml\n"
        "' Контракт: specs/x/_contract.yaml\n"
        "title Доменная модель\n"
        "A --> B : go\n"
        "@enduml\n",
        encoding="utf-8",
    )
    assert spec_model._puml_metadata(path)["title"] == "Доменная модель"


def test_block_end_ignores_braces_in_strings(tmp_path: Path):
    path = tmp_path / "ws.dsl"
    path.write_text(
        'workspace "W" {\n'
        "  model {\n"
        '    a = softwareSystem "Sys v2}" "desc" {\n'
        '      b = container "B" "d" "Go"\n'
        "    }\n"
        "  }\n"
        "}\n",
        encoding="utf-8",
    )
    fragments = fragment_model._dsl_fragments(path, tmp_path, "ws")
    element = next(fragment for fragment in fragments if fragment["key"] == "ws#element-a")
    assert element["lines"] == [3, 5]


def test_index_declaration_without_matches_is_error(tmp_path: Path):
    from _common import Report
    from validate_contract_links import check_index

    report = Report("test")
    check_index(tmp_path, "specs/x/_contract.yaml", {"artifacts": ["*.dsl"]}, report)
    assert report.errors

    optional = Report("test")
    check_index(
        tmp_path,
        "specs/x/_contract.yaml",
        {"artifacts": [{"pattern": "*.dsl", "optional": True}]},
        optional,
    )
    assert not optional.errors


def test_dmn_decision_is_indexed(model):
    catalog = {item["id"]: item for item in model["catalog"]}
    assert "BR-decision.order-discount" in catalog
    assert catalog["BR-decision.order-discount"]["type"] == "BR"
    fragments = fragments_by_key(model)
    decisions = [
        fragment
        for fragment in fragments.values()
        if fragment["artifact"] == "BR-decision.order-discount" and fragment["kind"] == "decision"
    ]
    assert decisions, "DMN decision должен быть отдельным фрагментом"
    text = "\n".join(
        fragment_model.lines_of(FIXTURE / decisions[0]["path"])[
            decisions[0]["lines"][0] - 1 : decisions[0]["lines"][1]
        ]
    )
    assert "OrderDiscount" in text
    assert "10%" in text


def test_puml_floating_note_does_not_swallow_following_content(tmp_path: Path):
    path = tmp_path / "uc.puml"
    path.write_text(
        "@startuml\n"
        "participant A\n"
        "participant B\n"
        'note "floating note" as N1\n'
        "A -> B: hello\n"
        "class Order {\n"
        "  +id: string\n"
        "}\n"
        "@enduml\n",
        encoding="utf-8",
    )
    fragments = fragment_model._puml_fragments(path, tmp_path, "uc")
    by_key = {fragment["key"]: fragment for fragment in fragments}
    assert by_key["uc#note-4"]["lines"] == [4, 4]
    assert any(
        fragment["kind"] == "relationship" and fragment["lines"] == [5, 5]
        for fragment in fragments
    ), "сообщение после плавающей заметки должно индексироваться отдельно"
    assert "uc#table-order" in by_key, "определение после заметки не должно теряться"


def test_puml_inline_and_colored_notes_are_indexed(tmp_path: Path):
    path = tmp_path / "notes.puml"
    path.write_text(
        "@startuml\n"
        "A -> B: go\n"
        "note right of B: REQ-FR-api.x.y\n"
        "hnote over A\n"
        "  REQ-NFR-api.x.y\n"
        "endhnote\n"
        "@enduml\n",
        encoding="utf-8",
    )
    fragments = fragment_model._puml_fragments(path, tmp_path, "notes")
    by_key = {fragment["key"]: fragment for fragment in fragments}
    assert by_key["notes#note-3"]["lines"] == [3, 3]
    assert by_key["notes#note-4"]["lines"] == [4, 6]


def test_dmn_self_closing_decision_is_separate(tmp_path: Path):
    path = tmp_path / "decisions.dmn"
    path.write_text(
        '<?xml version="1.0"?>\n'
        '<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="d">\n'
        '  <decision id="empty" name="Empty"/>\n'
        '  <decision id="discount" name="OrderDiscount">\n'
        "    <decisionTable/>\n"
        "  </decision>\n"
        "</definitions>\n",
        encoding="utf-8",
    )
    fragments = fragment_model._dmn_fragments(path, tmp_path, "dmn")
    by_key = {fragment["key"]: fragment for fragment in fragments}
    assert by_key["dmn#decision-empty"]["lines"] == [3, 3]
    assert by_key["dmn#decision-orderdiscount"]["lines"] == [4, 6]


def test_dbml_named_ref_is_relationship(tmp_path: Path):
    path = tmp_path / "schema.dbml"
    path.write_text(
        "Table users {\n"
        "  id int [pk]\n"
        "}\n"
        "Ref users_orders: users.id < orders.user_id\n",
        encoding="utf-8",
    )
    fragments = fragment_model._dbml_fragments(path, tmp_path, "schema")
    refs = [fragment for fragment in fragments if fragment["kind"] == "relationship"]
    assert refs, "именованный Ref должен индексироваться как relationship"
    assert refs[0]["lines"] == [4, 4]


def test_dsl_relationship_runs_split_by_source(tmp_path: Path):
    path = tmp_path / "ws.dsl"
    path.write_text(
        'workspace "w" {\n'
        "  model {\n"
        '    a -> b "x"\n'
        '    c -> d "y"\n'
        "  }\n"
        "}\n",
        encoding="utf-8",
    )
    fragments = fragment_model._dsl_fragments(path, tmp_path, "ws")
    keys = {fragment["key"] for fragment in fragments if fragment["kind"] == "relationship"}
    assert keys == {"ws#relationships-a", "ws#relationships-c"}


def test_manifest_artifacts_do_not_leak_index_strategy():
    manifest = spec_model.build_manifest(FIXTURE)
    assert manifest["artifacts"], "fixture-корпус должен давать артефакты"
    assert all("strategy" not in item for item in manifest["artifacts"]), (
        "strategy — деталь индекса, в публичный манифест попадать не должна"
    )


def test_contract_schema_enums_match_validator():
    import validate_contract_links as links

    defs = json.loads((CI_DIR / "schemas" / "contract.schema.json").read_text(encoding="utf-8"))["$defs"]
    assert set(defs["fragments"]["properties"]["strategy"]["enum"]) == links.STRATEGIES
    assert set(defs["unit"]["properties"]["kind"]["enum"]) == links.KINDS


def test_index_pattern_escape_is_rejected(tmp_path: Path):
    from _common import Report
    from validate_contract_links import check_index

    report = Report("test")
    check_index(tmp_path, "specs/x/_contract.yaml", {"artifacts": ["../*.md"]}, report)
    assert report.errors
    assert spec_model.index_pattern_matches(tmp_path, "../*.md", ()) == []


def test_malformed_contract_stops_generation(tmp_path: Path):
    contract = tmp_path / "specs" / "x" / "_contract.yaml"
    contract.parent.mkdir(parents=True)
    contract.write_text("a: [", encoding="utf-8")
    with pytest.raises(SystemExit):
        spec_model.load_contracts(tmp_path)


def test_linked_registry_id_still_registers_gap(tmp_path: Path):
    """ID реестра, оформленный ссылкой на свой раздел, остаётся KI-пробелом."""
    specs = tmp_path / "specs"
    specs.mkdir()
    (specs / "known-issues.md").write_text(
        "# Известные проблемы\n\n"
        "| ID | Название | Severity | Затрагивает | Статус | Владелец |\n"
        "|----|----------|----------|-------------|--------|----------|\n"
        "| [`KI-007`](#ki-007-таймаут) | Таймаут шлюза | Minor | — | `open` | — |\n\n"
        "## KI-007: Таймаут шлюза\n",
        encoding="utf-8",
    )
    entries = {item["id"]: item for item in spec_model.collect_ki(tmp_path)}
    assert entries["KI-007"]["status"] == "open"
    gaps = {item["id"]: item for item in fragment_model.collect_gaps(tmp_path, [])}
    assert gaps["KI-007"]["type"] == "ki"
