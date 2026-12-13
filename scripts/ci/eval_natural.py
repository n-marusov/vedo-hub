#!/usr/bin/env python3
"""Eval естественных вопросов: source / anchor / chain / full по specs/index/.

Кейсы — JSON по схеме `scripts/ci/tests/natural/schema.json`. Встроенный набор
(`tests/natural/cases/`) работает на fixture-корпусе; внешний корпус (например,
VNC) передаётся через `--cases <файл|каталог>` и в репозиторий не коммитится.
K управляет бюджетом: `--k 8` — answer (до 2 фрагментов на артефакт),
`--k 5` — navigate (1 фрагмент на артефакт).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

try:
    import jsonschema
except ImportError:  # pragma: no cover - зависимость из requirements.txt
    print("ERROR eval_natural: требуется jsonschema (scripts/ci/requirements.txt)", file=sys.stderr)
    raise SystemExit(1)

from _common import citation_tokens, package_template_root
import eval_index
from mcp_client import McpClient

CASES_REL = "scripts/ci/tests/natural/cases"
SCHEMA_REL = "scripts/ci/tests/natural/schema.json"
K_ANSWER = 8
K_NAVIGATE = 5


def log(level: str, message: str, **fields) -> None:
    details = " ".join(f"{key}={value}" for key, value in fields.items())
    stream = sys.stderr if level in {"WARN", "ERROR"} else sys.stdout
    print(f"{level} {message}{' ' + details if details else ''}", file=stream)


def load_schema(repo: Path, schema_rel: str = SCHEMA_REL) -> dict:
    path = repo / schema_rel
    if not path.exists():
        log("ERROR", "схема кейсов не найдена", path=schema_rel)
        raise SystemExit(1)
    return json.loads(path.read_text(encoding="utf-8"))


def load_cases(path: Path) -> list[dict]:
    """Загрузить кейсы из файла или каталога `*.json` (детерминированный порядок)."""
    if not path.exists():
        log("ERROR", "кейсы не найдены", path=path.as_posix())
        raise SystemExit(1)
    files = sorted(path.glob("*.json")) if path.is_dir() else [path]
    if not files:
        log("ERROR", "в каталоге нет JSON-кейсов", path=path.as_posix())
        raise SystemExit(1)
    cases: list[dict] = []
    for file in files:
        try:
            payload = json.loads(file.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            log("ERROR", "битый JSON кейса", path=file.name, error=exc)
            raise SystemExit(1)
        entries = payload if isinstance(payload, list) else [payload]
        for entry in entries:
            if not isinstance(entry, dict):
                log("ERROR", "кейс должен быть объектом", path=file.name)
                raise SystemExit(1)
            entry = dict(entry)
            cases.append(entry)
    return cases


def validate_cases(cases: list[dict], schema: dict) -> None:
    """Валидировать кейсы по схеме; ошибка — ERROR и выход."""
    validator = jsonschema.Draft202012Validator(schema)
    for case in cases:
        errors = sorted(validator.iter_errors(case), key=lambda item: list(item.path))
        if errors:
            log("ERROR", "невалидный кейс", case=case.get("id"), error=errors[0].message)
            raise SystemExit(1)


def texts_by_artifact(bundle: dict, chosen: list[dict]) -> dict[str, str]:
    """Текст артефактов, попавших в выдачу: anchor проверяется по источнику."""
    texts: dict[str, str] = {}
    for item in chosen:
        artifact = item["artifact"]
        if artifact in texts:
            continue
        path = bundle["root"] / item["path"]
        try:
            texts[artifact] = path.read_text(encoding="utf-8")
        except OSError:
            continue
    return texts


def anchor_matches(anchor: dict, texts: dict[str, object], stopwords: set[str]) -> bool:
    wanted = eval_index.normalize_terms(str(anchor.get("text") or ""), stopwords)
    if not wanted:
        return False
    values = texts.get(str(anchor.get("source")) or "")
    if isinstance(values, str):
        present = eval_index.stem_set(eval_index.all_terms(values, stopwords))
    else:
        present = eval_index.stem_set(set(values or set()))
    return eval_index.stem_set(wanted) <= present


def rate(matched: int, total: int) -> float:
    return 1.0 if total == 0 else round(matched / total, 4)


def evaluate_case(bundle: dict, case: dict, k: int) -> dict:
    expect = case.get("expect") or {}
    sources = list(expect.get("sources") or [])
    anchors = list(expect.get("anchors") or [])
    chain = list(expect.get("chain") or [])
    full = list(expect.get("full") or sources)
    mode = "answer" if k >= K_ANSWER else "navigate"
    chosen, meta = eval_index.retrieve(bundle, case["question"], answer_mode=mode, budget=k)
    by_artifact = texts_by_artifact(bundle, chosen)
    retrieved = {item["artifact"] for item in chosen}
    stopwords = bundle["stopwords"]

    matched_sources = [source for source in sources if source in retrieved]
    matched_anchors = [anchor for anchor in anchors if anchor_matches(anchor, by_artifact, stopwords)]
    chain_links = list(zip(chain, chain[1:]))
    matched_links = [link for link in chain_links if link[0] in retrieved and link[1] in retrieved]
    matched_full = [source for source in full if source in retrieved]

    result = {
        "id": case["id"],
        "k": k,
        "mode": mode,
        "budget": meta["budget"],
        "expanded": meta["expanded"],
        "chosen": [item["key"] for item in chosen],
        "tokens": sum(int(item.get("tokens") or 0) for item in chosen),
        "sources": rate(len(matched_sources), len(sources)),
        "anchors": rate(len(matched_anchors), len(anchors)),
        "chain": rate(len(matched_links), len(chain_links)),
        "full": rate(len(matched_full), len(full)),
        "missed": {
            "sources": [value for value in sources if value not in retrieved],
            "anchors": [
                f"{anchor.get('source')}:{anchor.get('text')}"
                for anchor in anchors
                if anchor not in matched_anchors
            ],
            "chain": [f"{left}->{right}" for left, right in chain_links if (left, right) not in matched_links],
            "full": [value for value in full if value not in retrieved],
        },
        "passed": len(matched_sources) == len(sources)
        and len(matched_anchors) == len(anchors)
        and len(matched_links) == len(chain_links)
        and len(matched_full) == len(full),
    }
    log("DEBUG", "case", id=result["id"], sources=len(matched_sources), anchors=len(matched_anchors))
    if not result["passed"]:
        missed = ",".join(
            result["missed"]["sources"] + result["missed"]["anchors"] + result["missed"]["full"]
        )
        log("WARN", "missed anchor/source", case=result["id"], target=missed)
    return result


def evaluate_case_via_mcp(client: McpClient, case: dict, k: int) -> dict:
    """Тот же кейс, но source/anchors/chain/full считаются по ответу MCP."""
    expect = case.get("expect") or {}
    sources = list(expect.get("sources") or [])
    anchors = list(expect.get("anchors") or [])
    chain = list(expect.get("chain") or [])
    full = list(expect.get("full") or sources)
    mode = "answer" if k >= K_ANSWER else "navigate"
    structured = client.structured(
        "specs_search", {"query": case["question"], "mode": mode, "budget": k}
    )
    citations = structured.get("citations") or []
    retrieved = {item["artifact"] for item in citations}
    matched_sources = [source for source in sources if source in retrieved]
    matched_anchors = []
    for anchor in anchors:
        verified = client.structured(
            "specs_verify_claim",
            {
                "claim": anchor.get("text") or "",
                "source": anchor.get("source") or "",
                "anchor": anchor.get("text") or "",
            },
        )
        if verified.get("status") == "supported":
            matched_anchors.append(anchor)
    chain_links = list(zip(chain, chain[1:]))
    matched_links = [link for link in chain_links if link[0] in retrieved and link[1] in retrieved]
    matched_full = [source for source in full if source in retrieved]
    result = {
        "id": case["id"],
        "k": k,
        "mode": mode,
        "budget": structured.get("tokens", {}).get("budget", 0),
        "expanded": 0,
        "chosen": [item["key"] for item in citations],
        "tokens": sum(citation_tokens(item) for item in citations),
        "sources": rate(len(matched_sources), len(sources)),
        "anchors": rate(len(matched_anchors), len(anchors)),
        "chain": rate(len(matched_links), len(chain_links)),
        "full": rate(len(matched_full), len(full)),
        "missed": {
            "sources": [value for value in sources if value not in retrieved],
            "anchors": [
                f"{anchor.get('source')}:{anchor.get('text')}"
                for anchor in anchors
                if anchor not in matched_anchors
            ],
            "chain": [f"{left}->{right}" for left, right in chain_links if (left, right) not in matched_links],
            "full": [value for value in full if value not in retrieved],
        },
    }
    result["passed"] = (
        len(matched_sources) == len(sources)
        and len(matched_anchors) == len(anchors)
        and len(matched_links) == len(chain_links)
        and len(matched_full) == len(full)
    )
    return result


def aggregate(results: list[dict]) -> dict:
    def mean(values: list[float]) -> float:
        return round(sum(values) / len(values), 4) if values else 0.0

    return {
        "cases": results,
        "aggregate": {
            "cases": len(results),
            "passed": sum(1 for item in results if item["passed"]),
            "sources": mean([item["sources"] for item in results]),
            "anchors": mean([item["anchors"] for item in results]),
            "chain": mean([item["chain"] for item in results]),
            "full": mean([item["full"] for item in results]),
            "tokens": sum(item["tokens"] for item in results),
        },
    }


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Eval естественных вопросов по specs/index/")
    parser.add_argument("--root", default=str(package_template_root()))
    parser.add_argument("--cases", default=None)
    parser.add_argument("--k", type=int, default=K_ANSWER)
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--via-mcp", default=None, metavar="BINARY", help="гонять запросы через MCP-процесс")
    args = parser.parse_args(argv)
    if args.k < 1:
        parser.error("--k должен быть >= 1")
    root = Path(args.root).resolve()
    repo = Path(__file__).resolve().parents[2]
    cases_path = Path(args.cases).resolve() if args.cases else repo / CASES_REL
    schema = load_schema(repo)
    cases = load_cases(cases_path)
    validate_cases(cases, schema)
    log("INFO", "cases", n=len(cases), k=args.k, path=cases_path.name)
    if args.via_mcp:
        with McpClient(args.via_mcp, root) as client:
            results = [evaluate_case_via_mcp(client, case, args.k) for case in cases]
    else:
        bundle = eval_index.load_index_bundle(root)
        results = [evaluate_case(bundle, case, args.k) for case in cases]
    payload = aggregate(results)
    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        for item in results:
            print(
                f"{'OK' if item['passed'] else 'FAIL'} case={item['id']} k={item['k']} "
                f"source={item['sources']} anchor={item['anchors']} chain={item['chain']} full={item['full']}"
            )
        summary = payload["aggregate"]
        print(
            f"{'OK' if summary['passed'] == summary['cases'] else 'FAIL'} cases={summary['cases']} "
            f"passed={summary['passed']} source={summary['sources']} anchor={summary['anchors']} "
            f"chain={summary['chain']} full={summary['full']}"
        )
    return 0 if payload["aggregate"]["passed"] == payload["aggregate"]["cases"] else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
