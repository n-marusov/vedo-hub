"""Регрессионные тесты baseline-метрик eval: ранжирование и цитирование."""

from __future__ import annotations

import importlib.util
import json
import shutil
import sys
from pathlib import Path

import pytest

CI_DIR = Path(__file__).resolve().parents[1]
FIXTURE = CI_DIR / "tests" / "fixtures" / "spec-corpus"
sys.path.insert(0, str(CI_DIR))

import _common  # noqa: E402
import build_index  # noqa: E402
import eval_index  # noqa: E402
import fragment_model  # noqa: E402


def test_citation_tokens_use_index_measure():
    """KI-012: eval считает индексную меру, а не бюджетную оценку модели."""
    assert _common.citation_tokens({"tokens": 300, "index_tokens": 120}) == 120
    assert _common.citation_tokens({"tokens": 300}) == 300
    assert _common.citation_tokens({}) == 0


def _query(payload: dict, query_id: str) -> dict:
    return next(item for item in payload["queries"] if item["id"] == query_id)


def test_baseline_score_ranks_by_occurrences():
    keys = {"заказ"}
    rare = "заказ"
    frequent = "заказ " * 5
    assert eval_index.baseline_score("term", "заказ", keys, frequent) > eval_index.baseline_score(
        "term", "заказ", keys, rare
    )
    assert eval_index.baseline_score("id", "REQ-FR-x", keys, rare) == 0
    assert eval_index.baseline_score("id", "REQ-FR-x", keys, "id: REQ-FR-x\n", "REQ-FR-y") > 500


def test_expect_targets_resolve_fragment_lines():
    model = fragment_model.build_model(FIXTURE)
    targets = eval_index.resolve_expect_targets(model, ["REQ-FR-orders.create.submit#header"])
    assert targets[0]["path"] == "specs/fun-req/REQ-FR-orders.create.submit.yaml"
    assert targets[0]["lines"][0] == 1


def test_baseline_cites_expected_fragment_and_gap():
    queries = eval_index.load_queries(CI_DIR.parents[1])
    payload = eval_index.run_baseline(FIXTURE, queries)
    exact = _query(payload, "q01")
    assert exact["matched"] == len(exact["expect"])
    assert "specs/fun-req/REQ-FR-orders.create.submit.yaml" in exact["hits"]
    gap = _query(payload, "q19")
    assert gap["matched"] == len(gap["expect"])


def test_stem_matches_inflections():
    assert eval_index.stem("входящие") == eval_index.stem("входящих")
    assert eval_index.stem("локальный") == eval_index.stem("локальном")
    assert eval_index.stem("REQ-FR-x") == "REQ-FR-x"


def test_alias_expansion_uses_glossary():
    aliases = [{"term": "Заказ", "aliases": ["order"], "ids": ["REQ-FR-orders.create.submit"]}]
    expanded = eval_index.expand_alias_keys({"заказы"}, aliases)
    assert {"заказы", "заказ", "order"} <= expanded


def test_normalize_terms_drops_stopwords_and_splits_hyphens():
    terms = eval_index.normalize_terms("p95-задержка для оформления заказа", {"для"})
    assert "p95" in terms
    assert "задержка" in terms
    assert "для" not in terms


def test_retrieval_terms_keeps_compound_and_parts():
    assert eval_index.retrieval_terms("business-rules", set()) == ["business", "business-rules", "rules"]
    assert eval_index.normalize_terms("business-rules", set()) == ["business", "rules"]
    assert eval_index.retrieval_terms("бизнес-правила", {"бизнес"}) == ["бизнес-правила", "правила"]


def _vocab(*terms: str) -> set[str]:
    return {eval_index.stem(term) for term in terms}


def test_compound_terms_synthesizes_spaced_query():
    assert eval_index.compound_terms("business rules", set(), _vocab("business-rules")) == ["business-rules"]


def test_compound_terms_uses_stopword_filtered_sequence():
    assert eval_index.compound_terms("бизнес и правила", {"и"}, _vocab("бизнес-правила")) == ["бизнес-правила"]


def test_compound_terms_keeps_stopword_part_from_raw_sequence():
    assert eval_index.compound_terms("кол во", {"во"}, _vocab("кол-во")) == ["кол-во"]


def test_compound_terms_ignores_symbol_runs():
    assert eval_index.compound_terms("a -- b", set(), _vocab("a-b")) == ["a-b"]


def test_compound_terms_respects_max_parts():
    vocabulary = _vocab("one-two-three-four", "one-two-three-four-five")
    assert eval_index.compound_terms("one two three four five", set(), vocabulary) == ["one-two-three-four"]


def test_query_keys_matches_retrieval_terms_without_vocabulary():
    assert eval_index.query_keys("business-rules") == eval_index.retrieval_terms("business-rules")


def test_query_keys_uses_idf_vocabulary():
    keys = eval_index.query_keys("business rules", vocabulary=_vocab("business-rules"))
    assert "business-rules" in keys
    assert "business" in keys
    assert "rules" in keys


def test_query_keys_without_compound_in_vocabulary():
    keys = eval_index.query_keys("business rules", vocabulary=_vocab("business", "rules"))
    assert keys == ["business", "rules"]


def test_compound_cases_fixture():
    path = CI_DIR / "tests" / "fixtures" / "compound_cases.json"
    cases = json.loads(path.read_text(encoding="utf-8"))
    assert cases
    for case in cases:
        # `vocabulary` — ключи IDF, то есть уже стемы: сырой терм молча дал бы [].
        assert all(
            eval_index.stem(term) == term for term in case["vocabulary"]
        ), case["name"]
        assert eval_index.compound_terms(
            case["text"], set(case["stopwords"]), set(case["vocabulary"])
        ) == case["expected"], case["name"]


def test_idf_penalizes_frequent_terms():
    fragments = [
        {"terms": ["заказ", "общий"]},
        {"terms": ["заказ"]},
        {"terms": ["редкий"]},
    ]
    idf = eval_index.build_idf(fragments)
    assert idf[eval_index.stem("редкий")] > idf[eval_index.stem("заказ")]


def test_kind_weights_boost_criteria_over_description():
    keys = {"заказ"}
    weights = {"criterion": 3.0, "description": 1.0}
    criterion = {"kind": "criterion", "terms": ["заказ"], "preview": "заказ"}
    description = {"kind": "description", "terms": ["заказ"], "preview": "заказ"}
    assert eval_index.score_fragment(criterion, keys, weights) > eval_index.score_fragment(description, keys, weights)


def test_contract_supplies_stopwords_and_weights(tmp_path):
    (tmp_path / "specs").mkdir()
    (tmp_path / "specs" / "_contract.yaml").write_text(
        "eval_stopwords: [для, не]\n"
        "eval_weights: {header: 4, description: 0}\n",
        encoding="utf-8",
    )
    assert eval_index.load_stopwords(tmp_path) == {"для", "не"}
    weights = eval_index.load_weights(tmp_path)
    assert weights["header"] == 4.0
    assert weights["description"] == eval_index.DEFAULT_WEIGHTS["description"]


def test_load_budgets_from_contract(tmp_path):
    (tmp_path / "specs").mkdir()
    (tmp_path / "specs" / "_contract.yaml").write_text(
        "schema: 1\ntype: ROOT\ndir: specs\nfragments: {strategy: markdown, units: [{kind: header}]}\n"
        "links: {readme: README.md, protocol: AGENTS.md, index: index/README.md, generator: x.py}\n"
        "eval_budgets: {term: 7, gaps: 4, index: 7, unknown: 99}\n",
        encoding="utf-8",
    )
    budgets = eval_index.load_budgets(tmp_path)
    assert budgets["term"] == 7
    assert budgets["gaps"] == 4
    assert budgets["index"] == 7
    assert budgets["impact"] == eval_index.FRAGMENT_BUDGET["impact"] == 20
    assert "unknown" not in budgets


def test_load_budgets_defaults_cover_index_and_impact(tmp_path):
    budgets = eval_index.load_budgets(tmp_path)
    assert budgets["index"] == 20
    assert budgets["impact"] == 20


def test_answer_mode_keeps_two_fragments_per_artifact():
    ranked = [
        {"artifact": "A", "key": "A#header", "kind": "header"},
        {"artifact": "A", "key": "A#f1", "kind": "criterion"},
        {"artifact": "A", "key": "A#ac-1", "kind": "criterion"},
        {"artifact": "B", "key": "B#header", "kind": "header"},
    ]
    chosen, skipped = eval_index.select_fragments(ranked, 8, per_artifact=2)
    assert [item["key"] for item in chosen] == ["A#header", "A#f1", "B#header"]
    assert skipped == 1
    navigated, skipped_nav = eval_index.select_fragments(ranked, 5, per_artifact=1)
    assert [item["key"] for item in navigated] == ["A#header", "B#header"]
    assert skipped_nav == 2


def test_graph_expansion_adds_neighbor_fragments():
    chosen = [{"artifact": "A", "key": "A#header", "kind": "header"}]
    graph = [{"from": "A", "to": "B", "type": "references"}]
    fragments = [
        {"artifact": "A", "key": "A#header", "kind": "header"},
        {"artifact": "B", "key": "B#description", "kind": "description"},
        {"artifact": "B", "key": "B#header", "kind": "header"},
    ]
    added = eval_index.graph_expansion(chosen, graph, fragments, 1)
    assert [item["key"] for item in added] == ["B#header"]


def test_answer_mode_meets_fixture_thresholds(tmp_path):
    root = tmp_path / "corpus"
    shutil.copytree(FIXTURE, root)
    build_index.write(root, build_index.build(root))
    queries = eval_index.load_queries(CI_DIR.parents[1])
    aggregate = eval_index.run_index(root, queries, answer_mode="answer")["aggregate"]
    assert aggregate["term_recall_at_5"] == 1.0
    assert aggregate["exact_citation"] >= 0.95


def test_topics_facet_and_coverage(tmp_path):
    root = tmp_path / "corpus"
    shutil.copytree(FIXTURE, root)
    build_index.write(root, build_index.build(root))
    catalog = {item["id"]: item for item in eval_index.load_jsonl(root / "specs/index/catalog.jsonl")}
    assert catalog["REQ-FR-orders.create.submit"]["topics"] == ["orders", "submit"]
    meta = json.loads((root / "specs/index/meta.json").read_text(encoding="utf-8"))
    assert meta["coverage"]["by_topic"]["orders"] >= 3


def test_plan_query_decomposes_synthesis():
    bundle = {
        "topics": [],
        "stopwords": set(),
        "catalog": [
            {"id": "A", "topics": ["screen"], "type": "FR"},
            {"id": "B", "topics": ["files"], "type": "FR"},
        ],
        "fragments": [
            {"key": "A#header", "artifact": "A", "kind": "header", "terms": ["экран", "кнопка"]},
            {"key": "B#header", "artifact": "B", "kind": "header", "terms": ["файл", "сохранение"]},
        ],
        "slices": [],
    }
    plan = eval_index.plan_query(bundle, "Где кнопка экрана и сохранение файла?")
    assert plan["mode"] == "synthesis"
    assert set(plan["topics"]) == {"files", "screen"}
    assert len(plan["subqueries"]) == 2


def test_plan_query_keeps_single_topic():
    bundle = {
        "topics": [],
        "stopwords": set(),
        "catalog": [{"id": "A", "topics": ["screen"], "type": "FR"}],
        "fragments": [{"key": "A#header", "artifact": "A", "kind": "header", "terms": ["экран", "кнопка"]}],
        "slices": [],
    }
    plan = eval_index.plan_query(bundle, "Где кнопка экрана?")
    assert plan["mode"] == "single"
    assert plan["subqueries"] == ["Где кнопка экрана?"]


def test_rerank_disabled_keeps_lexical_order():
    records = [{"key": "B#header", "preview": "b"}, {"key": "A#header", "preview": "a"}]
    assert eval_index.rerank_records(records, "q", {"enabled": False, "provider": "embedding", "model": "m"}) is records
    assert eval_index.rerank_records(records, "q", {"enabled": True, "provider": "none", "model": None}) is records


def test_rerank_falls_back_without_model(capsys):
    records = [{"key": "A#header", "preview": "a"}]
    result = eval_index.rerank_records(records, "q", {"enabled": True, "provider": "embedding", "model": None})
    assert result is records
    assert "rerank fallback" in capsys.readouterr().err


def test_rerank_falls_back_without_dependency(capsys):
    if importlib.util.find_spec("sentence_transformers") is not None:
        pytest.skip("sentence-transformers установлен")
    records = [{"key": "A#header", "preview": "a"}]
    result = eval_index.rerank_records(
        records, "q", {"enabled": True, "provider": "embedding", "model": "local-model"}
    )
    assert result is records
    assert "dependency-missing" in capsys.readouterr().err


def test_load_rerank_reads_contract(tmp_path):
    (tmp_path / "specs").mkdir()
    (tmp_path / "specs" / "_contract.yaml").write_text(
        "rerank: {enabled: true, provider: nli, model: local-nli}\n", encoding="utf-8"
    )
    assert eval_index.load_rerank(tmp_path) == {"enabled": True, "provider": "nli", "model": "local-nli"}


def test_compare_with_rerank_fallback_passes(tmp_path):
    root = tmp_path / "corpus"
    shutil.copytree(FIXTURE, root)
    build_index.write(root, build_index.build(root))
    assert (
        eval_index.main(
            ["--root", str(root), "--repo", str(CI_DIR.parents[1]), "--mode", "compare", "--rerank", "embedding"]
        )
        == 0
    )


def test_compare_passes_on_fixture_index(tmp_path):
    root = tmp_path / "corpus"
    shutil.copytree(FIXTURE, root)
    build_index.write(root, build_index.build(root))
    assert eval_index.main(["--root", str(root), "--repo", str(CI_DIR.parents[1]), "--mode", "compare"]) == 0


def build_intent_fixture(tmp_path: Path) -> Path:
    root = tmp_path / "corpus"
    shutil.copytree(FIXTURE, root)
    build_index.write(root, build_index.build(root))
    return root


def test_intent_goal_selects_vision(tmp_path):
    bundle = eval_index.load_index_bundle(build_intent_fixture(tmp_path))
    chosen, meta = eval_index._retrieve_single(
        bundle, "В чём назначение продукта?", "answer"
    )
    artifacts = [item["artifact"] for item in chosen]
    assert artifacts.count("vision") == 2, artifacts
    assert meta["intents"] == ["goal"]
    assert meta["intent_terms"], meta


def test_intent_definition_requires_overlap(tmp_path):
    bundle = eval_index.load_index_bundle(build_intent_fixture(tmp_path))
    chosen, meta = eval_index._retrieve_single(
        bundle, "Что такое идемпотентность?", "answer"
    )
    assert "glossary" not in [item["artifact"] for item in chosen]
    assert "definition" not in meta.get("intents", [])


def test_intent_disabled_by_empty_contract(tmp_path):
    root = build_intent_fixture(tmp_path)
    (root / "specs/_contract.yaml").write_text(
        "eval_budgets: {answer: 8, navigate: 5}\n"
        "eval_intents:\n"
        "  - name: goal\n"
        "    terms: [зачем]\n"
        "    artifact_types: [VISION]\n",
        encoding="utf-8",
    )
    disable_intents(root)
    text = (root / "specs/_contract.yaml").read_text(encoding="utf-8")
    assert "answer: 8" in text, text
    assert "terms:" not in text, text
    bundle = eval_index.load_index_bundle(root)
    assert bundle["budgets"]["answer"] == 8
    chosen, meta = eval_index._retrieve_single(
        bundle, "В чём назначение продукта?", "answer"
    )
    assert chosen == []
    assert meta.get("intents", []) == []


def disable_intents(root: Path) -> None:
    """Обнулить блок `eval_intents`, не трогая остальной контракт."""
    path = root / "specs/_contract.yaml"
    lines = path.read_text(encoding="utf-8").splitlines()
    output: list[str] = []
    inside = False
    for line in lines:
        if line.startswith("eval_intents:"):
            inside = True
            output.append("eval_intents: []")
            continue
        if inside:
            if line.startswith((" ", "\t")):
                continue
            inside = False
        output.append(line)
    path.write_text("\n".join(output) + "\n", encoding="utf-8")


def test_intent_graph_keeps_per_artifact_cap(tmp_path):
    bundle = eval_index.load_index_bundle(build_intent_fixture(tmp_path))
    chosen, meta = eval_index._retrieve_single(bundle, "Зачем приёмочный?", "answer", 6)
    assert meta["intents"] == ["goal"], chosen
    vision = [item["key"] for item in chosen if item["artifact"] == "vision"]
    assert len(vision) <= 2, vision
    keys = [item["key"] for item in chosen]
    assert len(keys) == len(set(keys)), keys


def test_intent_reported_when_budget_exhausted(tmp_path):
    bundle = eval_index.load_index_bundle(build_intent_fixture(tmp_path))
    chosen, meta = eval_index._retrieve_single(bundle, "Зачем нужна корзина?", "answer", 1)
    assert len(chosen) == 1, chosen
    assert meta["intents"] == ["goal"], meta


def test_intent_fragments_do_not_nest(tmp_path):
    bundle = eval_index.load_index_bundle(build_intent_fixture(tmp_path))
    chosen, _meta = eval_index._retrieve_single(
        bundle, "В чём назначение продукта?", "answer"
    )
    ranges = [
        (item["lines"][0], item["lines"][1])
        for item in chosen
        if item["artifact"] == "vision"
    ]
    assert len(ranges) >= 2, ranges
    for index, (start, end) in enumerate(ranges):
        for other, (left, right) in enumerate(ranges):
            if index != other:
                assert not (start <= left and right <= end), ranges


def test_default_intents_match_contract():
    contract = eval_index.load_contract(CI_DIR.parents[1])
    assert contract.get("eval_intents") == eval_index.DEFAULT_INTENTS
