#!/usr/bin/env python3
"""Golden-эталон ранжировщика: Python-реализация → `ranking.json`.

Скрипт детерминирован: временная копия fixture-корпуса, `PYTHONHASHSEED=0`,
сортированные ключи JSON, LF. Двойной прогон в двух процессах даёт побайтово
равный файл. Используется Rust-тестами (`text_golden`, `score_golden`,
`select_golden`, `router_classes`).
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import build_index  # noqa: E402
import eval_index  # noqa: E402
from _common import package_template_root  # noqa: E402

FIXTURE_REL = "scripts/ci/tests/fixtures/spec-corpus"
GOLDEN_REL = "scripts/ci/tests/fixtures/golden/ranking.json"
FIXTURE_INDEX_REL = "crates/sdd-mcp/tests/fixtures/index"
FACET_KEYS = ("type", "domain", "subdomain", "capability", "topic", "status", "kind")


def log(level: str, message: str, **fields) -> None:
    details = " ".join(f"{key}={value}" for key, value in fields.items())
    print(f"{level} {message}{' ' + details if details else ''}", file=sys.stdout)


def build_fixture(root: Path) -> dict[str, str]:
    """Собрать индекс фикстуры во временном корне и вернуть файлы."""
    files = build_index.build(root)
    build_index.write(root, files)
    return files


def write_fixture_index(target: Path, files: dict[str, str]) -> None:
    target.mkdir(parents=True, exist_ok=True)
    expected = set()
    for name, content in files.items():
        path = target / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8", newline="\n")
        expected.add(path)
    for path in sorted(target.rglob("*.jsonl")):
        if path not in expected:
            path.unlink()


def round_scores(
    fragments: list[dict],
    keys: set[str],
    weights: dict[str, float],
    idf: dict[str, float],
    limit: int = 20,
) -> list[dict]:
    ranked = sorted(
        ((eval_index.score_fragment(item, keys, weights, idf), item["key"]) for item in fragments),
        key=lambda pair: (-pair[0], pair[1]),
    )
    return [{"key": key, "score": round(score, 9)} for score, key in ranked[:limit] if score > 0]


def case_record(
    bundle: dict,
    case_id: str,
    class_name: str,
    query: str,
    mode: str,
    budget: int,
    chosen: list[str],
    meta: dict,
    filters: dict | None = None,
) -> dict:
    stopwords = bundle["stopwords"]
    terms = set(eval_index.normalize_terms(query, stopwords))
    keys = set(eval_index.query_keys(query, stopwords, bundle["idf"]))
    expanded = eval_index.expand_alias_keys(keys, bundle["aliases"])
    record = {
        "id": case_id,
        "class": class_name,
        "query": query,
        "mode": mode,
        "budget": budget,
        "terms": sorted(terms),
        "stemmed": sorted(eval_index.stem_set(terms)),
        "query_keys": sorted(keys),
        "alias_expanded": sorted(expanded),
        "idf": {term: round(bundle["idf"].get(term, 0.0), 9) for term in sorted(expanded)},
        "scores": round_scores(bundle["fragments"], expanded, bundle["weights"], bundle["idf"]),
        "chosen": chosen,
        "meta": meta,
    }
    if filters is not None:
        record["filters"] = filters
    return record


def id_case(bundle: dict, case_id: str, artifact: str) -> dict:
    budget = bundle["budgets"].get("id", 3)
    chosen = sorted(
        (item for item in bundle["fragments"] if item["artifact"] == artifact),
        key=eval_index.fragment_priority,
    )[:budget]
    return case_record(
        bundle,
        case_id,
        "id",
        artifact,
        "id",
        budget,
        [item["key"] for item in chosen],
        {"mode": "id", "budget": budget, "skipped": 0, "expanded": 0},
    )


def term_cases(bundle: dict, case_id: str, query: str) -> list[dict]:
    records = []
    for mode in ("navigate", "answer"):
        chosen, meta = eval_index._retrieve_single(bundle, query, answer_mode=mode)
        records.append(
            case_record(
                bundle,
                f"{case_id}-{mode}",
                "term",
                query,
                mode,
                meta["budget"],
                [item["key"] for item in chosen],
                {
                    "mode": meta["mode"],
                    "budget": meta["budget"],
                    "skipped": meta["skipped"],
                    "expanded": meta["expanded"],
                },
            )
        )
    return records


def slice_case(bundle: dict, case_id: str, text_query: str) -> dict:
    budget = bundle["budgets"].get("slice", 12)
    slices = bundle["slices"]
    matched = [path for path in slices if path.stem == text_query]
    if not matched:
        keys = set(eval_index.query_keys(text_query, bundle["stopwords"], bundle["idf"]))
        titles = {item["id"]: (item.get("title") or "") for item in bundle["catalog"]}
        scored = []
        for path in slices:
            haystack = f"{path.stem} {titles.get(path.stem, '')}".lower()
            score = sum(1 for key in keys if key in haystack)
            if score:
                scored.append((-score, path.stem, path))
        matched = [sorted(scored)[0][2]] if scored else []
    chosen: list[str] = []
    for path in matched:
        chosen.extend(row["fragment"] for row in eval_index.load_jsonl(path)[:budget] if row.get("fragment"))
    return case_record(
        bundle,
        case_id,
        "slice",
        text_query,
        "slice",
        budget,
        chosen,
        {"mode": "slice", "budget": budget, "skipped": 0, "expanded": 0},
    )


def gaps_case(bundle: dict, case_id: str, query: str) -> dict:
    budget = bundle["budgets"].get("gaps", 10)
    chosen = [
        item
        for item in bundle["gaps"]
        if item.get("type") == query or query.lower() in str(item.get("id", "")).lower()
    ][:budget]
    return case_record(
        bundle,
        case_id,
        "gaps",
        query,
        "gaps",
        budget,
        [item["id"] for item in chosen],
        {"mode": "gaps", "budget": budget, "skipped": 0, "expanded": 0},
    )


def codegen_case(bundle: dict, case_id: str, query: str) -> dict:
    budget = bundle["budgets"].get("codegen", 5)
    keys = set(eval_index.query_keys(query, bundle["stopwords"], bundle["idf"]))

    def codegen_score(item: dict) -> int:
        operation = str(item.get("operation") or "").lower()
        route = str(item.get("route") or "").lower()
        contract = str(item.get("contract") or "").lower()
        return (
            3 * sum(1 for key in keys if key in operation)
            + sum(1 for key in keys if key in route)
            + sum(1 for key in keys if key in contract)
        )

    ranked = sorted(bundle["contracts"], key=lambda item: (-codegen_score(item), item.get("key", "")))
    chosen = [item for item in ranked if codegen_score(item) > 0][:budget]
    return case_record(
        bundle,
        case_id,
        "codegen",
        query,
        "codegen",
        budget,
        [item["key"] for item in chosen],
        {"mode": "codegen", "budget": budget, "skipped": 0, "expanded": 0},
    )


def fragment_case(bundle: dict, case_id: str, key: str) -> dict:
    item = next((value for value in bundle["fragments"] if value["key"] == key), None)
    return case_record(
        bundle,
        case_id,
        "fragment",
        key,
        "fragment",
        1,
        [item["key"]] if item else [],
        {"mode": "fragment", "budget": 1, "skipped": 0, "expanded": 0},
    )


def facet_values(bundle: dict) -> dict[str, object]:
    values: dict[str, object] = {}
    catalog = bundle["catalog"]
    for key in ("type", "domain", "subdomain", "capability", "status"):
        found = sorted({str(item.get(key)) for item in catalog if item.get(key) is not None})
        if found:
            values[key] = found[0]
    topics = sorted({str(topic) for item in catalog for topic in (item.get("topics") or [])})
    if topics:
        values["topic"] = topics[0]
    kinds = sorted({str(item.get("kind")) for item in bundle["fragments"] if item.get("kind")})
    if kinds:
        values["kind"] = kinds[0]
    return values


def facet_case(bundle: dict, case_id: str, key: str, value: object) -> dict:
    limit = bundle["budgets"].get("index", 20)
    if key == "kind":
        artifacts = {item["artifact"] for item in bundle["fragments"] if item.get("kind") == value}
        chosen = [item["id"] for item in bundle["catalog"] if item["id"] in artifacts][:limit]
    elif key == "topic":
        chosen = [item["id"] for item in bundle["catalog"] if value in (item.get("topics") or [])][:limit]
    else:
        chosen = [item["id"] for item in bundle["catalog"] if item.get(key) == value][:limit]
    return case_record(
        bundle,
        case_id,
        "facet",
        str(value),
        "index",
        limit,
        chosen,
        {"mode": "index", "budget": limit, "skipped": 0, "expanded": 0},
        filters={key: value},
    )


def build_cases(repo: Path, bundle: dict) -> list[dict]:
    records: list[dict] = []
    for query in eval_index.load_queries(repo):
        class_name = query["class"]
        text_query = query["query"]
        if class_name == "id":
            records.append(id_case(bundle, query["id"], text_query))
        elif class_name == "term":
            records.extend(term_cases(bundle, query["id"], text_query))
        elif class_name == "slice":
            records.append(slice_case(bundle, query["id"], text_query))
        elif class_name == "gaps":
            records.append(gaps_case(bundle, query["id"], text_query))
        elif class_name == "codegen":
            records.append(codegen_case(bundle, query["id"], text_query))
        else:
            raise SystemExit(f"ERROR неизвестный класс запроса: {class_name}")

    # Один терм: самые «редкие» термы корпуса.
    idf = bundle["idf"]
    for index, term in enumerate(sorted(idf, key=lambda item: (-idf[item], item))[:3], start=1):
        records.extend(term_cases(bundle, f"single-{index}", term))

    # Точный фрагмент.
    fragments = sorted(bundle["fragments"], key=lambda item: item["key"])
    if fragments:
        records.append(fragment_case(bundle, "fragment-key", fragments[0]["key"]))

    # Фасеты каталога.
    for key, value in facet_values(bundle).items():
        records.append(facet_case(bundle, f"facet-{key}", key, value))

    # Длинный вопрос: >64 уникальных термов (лимит tokenize).
    long_query = "оформление заказа " + " ".join(f"термин{index}" for index in range(80))
    records.extend(term_cases(bundle, "long-64", long_query))

    # KI-018: запрос без дефиса находит дефисный терм индекса.
    for case_id, text_query in (
        ("compound-billing", "billing service"),
        ("compound-ru", "бизнес правила"),
        ("compound-stopword", "бизнес и правила"),
        ("compound-three-parts", "2026 11 20"),
        ("compound-control", "billing"),
    ):
        records.extend(term_cases(bundle, case_id, text_query))
    return records


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Golden-эталон ранжировщика")
    parser.add_argument("--repo", default=str(package_template_root()))
    parser.add_argument("--out", default=None)
    parser.add_argument("--fixture-index", default=None)
    args = parser.parse_args(argv)
    repo = Path(args.repo).resolve()
    out = Path(args.out).resolve() if args.out else repo / GOLDEN_REL
    fixture_index = Path(args.fixture_index).resolve() if args.fixture_index else repo / FIXTURE_INDEX_REL

    temp = Path(tempfile.mkdtemp(prefix="sdd-golden-"))
    try:
        root = temp / "corpus"
        shutil.copytree(repo / FIXTURE_REL, root)
        files = build_fixture(root)
        write_fixture_index(fixture_index, files)
        bundle = eval_index.load_index_bundle(root)
        records = build_cases(repo, bundle)
        payload = {
            "schema": 1,
            "generator": "scripts/ci/dump_ranking_golden.py",
            "corpus": FIXTURE_REL,
            "corpus_sha256": json.loads(files["meta.json"])["corpus_sha256"],
            "budgets": bundle["budgets"],
            "stopwords": sorted(bundle["stopwords"]),
            "weights": {key: bundle["weights"][key] for key in sorted(bundle["weights"])},
            "topics": sorted(bundle["topics"]),
            "fragments": len(bundle["fragments"]),
            "cases": records,
        }
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(
            json.dumps(payload, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
            encoding="utf-8",
            newline="\n",
        )
        log(
            "INFO",
            "golden",
            queries=len(records),
            classes=len({record["class"] for record in records}),
            corpus_sha256=payload["corpus_sha256"],
        )
    finally:
        shutil.rmtree(temp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
