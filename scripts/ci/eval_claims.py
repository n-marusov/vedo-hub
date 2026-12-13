#!/usr/bin/env python3
"""Claim-level eval: claim → evidence, support, completeness, fabrication, refusal.

Кейсы — JSON по схеме `scripts/ci/tests/claims/schema.json`. Claim считается
`supported` только при наличии `claim_evidence` с `source` и `anchor`, чей
anchor лексически подтверждён выбранными фрагментами. Claim без evidence —
`missing` + `WARN`, никогда не `supported`. `--judge` opt-in и не делает
сетевых вызовов: без провайдера используется лексическое evidence.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from _common import citation_tokens, package_template_root
import eval_index
import eval_natural
from mcp_client import McpClient

CASES_REL = "scripts/ci/tests/claims/cases"
SCHEMA_REL = "scripts/ci/tests/claims/schema.json"
K_ANSWER = 8
K_NAVIGATE = 5
THRESHOLDS = {"claim_support": 0.8, "fabrication": 0, "refusal_accuracy": 1.0}


def log(level: str, message: str, **fields) -> None:
    details = " ".join(f"{key}={value}" for key, value in fields.items())
    stream = sys.stderr if level in {"WARN", "ERROR"} else sys.stdout
    print(f"{level} {message}{' ' + details if details else ''}", file=stream)


def repo_root() -> Path:
    return Path(__file__).resolve().parents[2]


def classify_claims(case: dict, by_artifact: dict[str, set[str]], stopwords: set[str]) -> list[dict]:
    """Статус каждого ожидаемого claim: supported | missing с причиной."""
    evidence: dict[str, list[dict]] = {}
    for item in case.get("claim_evidence") or []:
        evidence.setdefault(str(item["claim_id"]), []).append(item)
    results = []
    for claim in case.get("expected_claims") or []:
        entries = evidence.get(str(claim["id"])) or []
        if not entries:
            log("WARN", "claim без evidence", claim=claim["id"], case=case["id"])
            results.append(
                {
                    "id": claim["id"],
                    "text": claim["text"],
                    "critical": bool(claim.get("critical")),
                    "status": "missing",
                    "reason": "no-evidence",
                    "evidence": [],
                }
            )
            continue
        matched = None
        for item in entries:
            if eval_natural.anchor_matches(
                {"source": item["source"], "text": item["anchor"]}, by_artifact, stopwords
            ):
                matched = item
                break
        results.append(
            {
                "id": claim["id"],
                "text": claim["text"],
                "critical": bool(claim.get("critical")),
                "status": "supported" if matched else "missing",
                "reason": None if matched else "anchor-not-found",
                "evidence": [matched] if matched else [],
            }
        )
        log("DEBUG", "claim", id=claim["id"], status="supported" if matched else "missing")
    return results


def fabrication_count(claims: list[dict], critical_errors: list[str]) -> list[str]:
    blocked = {value.lower() for value in critical_errors}
    return [
        claim["id"]
        for claim in claims
        if claim["status"] == "supported"
        and (claim["id"].lower() in blocked or claim["text"].lower() in blocked)
    ]


def classify_claims_via_mcp(client: McpClient, case: dict) -> list[dict]:
    """Статусы claim через `specs_verify_claim` (claim = anchor)."""
    evidence: dict[str, list[dict]] = {}
    for item in case.get("claim_evidence") or []:
        evidence.setdefault(str(item["claim_id"]), []).append(item)
    results = []
    for claim in case.get("expected_claims") or []:
        entries = evidence.get(str(claim["id"])) or []
        if not entries:
            results.append(
                {
                    "id": claim["id"],
                    "text": claim["text"],
                    "critical": bool(claim.get("critical")),
                    "status": "missing",
                    "reason": "no-evidence",
                    "evidence": [],
                }
            )
            continue
        matched = None
        for item in entries:
            response = client.structured(
                "specs_verify_claim",
                {
                    "claim": item["anchor"],
                    "source": item["source"],
                    "anchor": item["anchor"],
                },
            )
            if response.get("status") == "supported":
                matched = item
                break
        results.append(
            {
                "id": claim["id"],
                "text": claim["text"],
                "critical": bool(claim.get("critical")),
                "status": "supported" if matched else "missing",
                "reason": None if matched else "anchor-not-found",
                "evidence": [matched] if matched else [],
            }
        )
    return results


def evaluate_case_via_mcp(client: McpClient, case: dict, k: int) -> dict:
    mode = "answer" if k >= K_ANSWER else "navigate"
    structured = client.structured(
        "specs_search", {"query": case["question"], "mode": mode, "budget": k}
    )
    claims = classify_claims_via_mcp(client, case)
    supported = [claim for claim in claims if claim["status"] == "supported"]
    critical = [claim for claim in claims if claim["critical"]]
    critical_supported = [claim for claim in critical if claim["status"] == "supported"]
    fabricated = fabrication_count(claims, list(case.get("critical_errors") or []))
    claim_support = round(len(supported) / len(claims), 4) if claims else 1.0
    completeness = round(len(critical_supported) / len(critical), 4) if critical else 1.0
    refusal_expected = bool(case.get("refusal_expected"))
    refusal_accuracy = 0.0 if (refusal_expected and fabricated) else 1.0
    full_answer = 1.0 if not fabricated and len(supported) == len(claims) else 0.0
    return {
        "id": case["id"],
        "k": k,
        "mode": mode,
        "budget": structured.get("tokens", {}).get("budget", 0),
        "tokens": sum(
            citation_tokens(item) for item in structured.get("citations") or []
        ),
        "claims": claims,
        "supported": len(supported),
        "total": len(claims),
        "claim_support": claim_support,
        "completeness": completeness,
        "fabrication": len(fabricated),
        "refusal_accuracy": refusal_accuracy,
        "full_answer": full_answer,
        "passed": full_answer == 1.0 and len(fabricated) == 0,
    }


def evaluate_case(bundle: dict, case: dict, k: int) -> dict:
    mode = "answer" if k >= K_ANSWER else "navigate"
    chosen, meta = eval_index.retrieve(bundle, case["question"], answer_mode=mode, budget=k)
    by_artifact = eval_natural.texts_by_artifact(bundle, chosen)
    claims = classify_claims(case, by_artifact, bundle["stopwords"])
    supported = [claim for claim in claims if claim["status"] == "supported"]
    critical = [claim for claim in claims if claim["critical"]]
    critical_supported = [claim for claim in critical if claim["status"] == "supported"]
    fabricated = fabrication_count(claims, list(case.get("critical_errors") or []))
    refusal_expected = bool(case.get("refusal_expected"))
    claim_support = round(len(supported) / len(claims), 4) if claims else 1.0
    completeness = round(len(critical_supported) / len(critical), 4) if critical else 1.0
    refusal_accuracy = 0.0 if (refusal_expected and fabricated) else 1.0
    full_answer = 1.0 if not fabricated and len(supported) == len(claims) else 0.0
    if fabricated:
        log("WARN", "fabrication: критичное утверждение поддержано evidence", case=case["id"], claims=",".join(fabricated))
    return {
        "id": case["id"],
        "k": k,
        "mode": mode,
        "budget": meta["budget"],
        "tokens": sum(int(item.get("tokens") or 0) for item in chosen),
        "claims": claims,
        "supported": len(supported),
        "total": len(claims),
        "claim_support": claim_support,
        "completeness": completeness,
        "fabrication": len(fabricated),
        "refusal_accuracy": refusal_accuracy,
        "full_answer": full_answer,
        "passed": full_answer == 1.0 and len(fabricated) == 0,
    }


def aggregate(results: list[dict]) -> dict:
    def mean(values: list[float]) -> float:
        return round(sum(values) / len(values), 4) if values else 0.0

    return {
        "cases": results,
        "aggregate": {
            "cases": len(results),
            "claims": sum(item["total"] for item in results),
            "claim_support": mean([item["claim_support"] for item in results]),
            "completeness": mean([item["completeness"] for item in results]),
            "fabrication": sum(item["fabrication"] for item in results),
            "refusal_accuracy": mean([item["refusal_accuracy"] for item in results]),
            "full_answer": mean([item["full_answer"] for item in results]),
            "tokens": sum(item["tokens"] for item in results),
        },
    }


def markdown(payload: dict) -> str:
    lines = [
        "| case | support | completeness | fabrication | refusal | full |",
        "|---|---|---|---|---|---|",
    ]
    for item in payload["cases"]:
        lines.append(
            f"| {item['id']} | {item['claim_support']} | {item['completeness']} | "
            f"{item['fabrication']} | {item['refusal_accuracy']} | {item['full_answer']} |"
        )
    summary = payload["aggregate"]
    lines.append(
        f"| **итого** | {summary['claim_support']} | {summary['completeness']} | "
        f"{summary['fabrication']} | {summary['refusal_accuracy']} | {summary['full_answer']} |"
    )
    return "\n".join(lines)


def gate_failures(summary: dict) -> list[str]:
    failures = []
    if summary["claim_support"] < THRESHOLDS["claim_support"]:
        failures.append(f"claim_support {summary['claim_support']} < {THRESHOLDS['claim_support']}")
    if summary["fabrication"] > THRESHOLDS["fabrication"]:
        failures.append(f"fabrication {summary['fabrication']} > {THRESHOLDS['fabrication']}")
    if summary["refusal_accuracy"] < THRESHOLDS["refusal_accuracy"]:
        failures.append(f"refusal_accuracy {summary['refusal_accuracy']} < {THRESHOLDS['refusal_accuracy']}")
    return failures


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Claim-level eval по specs/index/")
    parser.add_argument("--root", default=str(package_template_root()))
    parser.add_argument("--cases", default=None)
    parser.add_argument("--k", type=int, default=K_ANSWER)
    parser.add_argument("--judge", action="store_true")
    parser.add_argument("--gate", action="store_true")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--markdown", action="store_true")
    parser.add_argument("--via-mcp", default=None, metavar="BINARY", help="гонять claim-проверки через MCP-процесс")
    args = parser.parse_args(argv)
    if args.k < 1:
        parser.error("--k должен быть >= 1")
    if args.judge:
        log("WARN", "judge opt-in без провайдера: используется лексическое evidence")
    root = Path(args.root).resolve()
    repo = repo_root()
    cases_path = Path(args.cases).resolve() if args.cases else repo / CASES_REL
    schema = eval_natural.load_schema(repo, SCHEMA_REL)
    cases = eval_natural.load_cases(cases_path)
    eval_natural.validate_cases(cases, schema)
    log("INFO", "cases", n=len(cases), k=args.k, path=cases_path.name)
    if args.via_mcp:
        with McpClient(args.via_mcp, root) as client:
            payload = aggregate([evaluate_case_via_mcp(client, case, args.k) for case in cases])
    else:
        bundle = eval_index.load_index_bundle(root)
        payload = aggregate([evaluate_case(bundle, case, args.k) for case in cases])
    summary = payload["aggregate"]
    log(
        "INFO",
        "aggregate",
        claims=summary["claims"],
        support=summary["claim_support"],
        fabrication=summary["fabrication"],
    )
    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    if args.markdown:
        print(markdown(payload))
    if not args.json and not args.markdown:
        for item in payload["cases"]:
            print(
                f"{'OK' if item['passed'] else 'FAIL'} case={item['id']} k={item['k']} "
                f"support={item['claim_support']} completeness={item['completeness']} "
                f"fabrication={item['fabrication']} refusal={item['refusal_accuracy']} full={item['full_answer']}"
            )
    if args.gate:
        failures = gate_failures(summary)
        for failure in failures:
            log("WARN", "threshold missed", detail=failure)
        return 1 if failures else 0
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
