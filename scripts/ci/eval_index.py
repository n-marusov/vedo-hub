#!/usr/bin/env python3
"""Оценка retrieval-слоя specs/index/ против baseline «grep + полное чтение».

Baseline моделирует агента без индекса: grep по корпусу (ранжирование по
частоте вхождений), затем полное чтение найденных файлов; цитата считается
точной, если прочитанный файл покрывает строки ожидаемого фрагмента.
Index-режим читает только сгенерированные JSONL-фрагменты в пределах бюджета.
Метрики: доля точных цитат, Recall@5, число обращений к инструментам,
прочитанные строки и токены (len/4).

Пороги хранятся в fixtures baseline-файле (`tests/eval_baseline.json`);
`--mode compare` завершается с кодом 1 при нарушении любого порога.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import math
import re
import sys
from collections.abc import Collection, Iterator
from functools import lru_cache
from pathlib import Path

from _yaml import yaml

from _common import WORD_RE, citation_tokens, package_template_root, tokenize, tokens_of
from fragment_model import build_model
from mcp_client import McpClient

INDEX_DIR = "specs/index"
QUERIES_REL = "scripts/ci/tests/eval_queries.yaml"
BASELINE_REL = "scripts/ci/tests/eval_baseline.json"
FIXTURE_REL = "scripts/ci/tests/fixtures/spec-corpus"
# Токен compound-последовательности: без нижней границы длины (`a` нужен для
# `a-b`), в отличие от `WORD_RE` (`[\\w-]{2,}`) продюсера индекса.
COMPOUND_RUN_RE = re.compile(r"[-\w]+", re.UNICODE)

THRESHOLDS = {
    "id_exact": 1.0,
    "term_recall_at_5": 0.85,
    "exact_citation": 0.95,
    "token_reduction": 0.5,
    "read_reduction": 0.5,
}

FRAGMENT_BUDGET = {
    "id": 3,
    "term": 5,
    "slice": 12,
    "gaps": 10,
    "codegen": 5,
    "navigate": 5,
    "answer": 8,
    "index": 20,
    "impact": 20,
}
DEFAULT_STOPWORDS = frozenset(
    """
    и в во на для по с со не что как при из к от до же ли или а о об у за над под без
    через это все его ее их есть был была были быть
    """.split()
)
DEFAULT_WEIGHTS = {
    "header": 2.0,
    "criterion": 3.0,
    "statement": 3.0,
    "document": 2.0,
    "description": 1.0,
    "refs": 0.5,
    "file": 1.0,
    "element": 3.0,
    "relationship": 3.0,
    "view": 2.0,
    "section": 1.5,
    "table": 3.0,
    "decision": 3.0,
    "event": 3.0,
    "gate": 3.0,
    "threat": 3.0,
}
RERANK_LIMIT = 50
DEFAULT_RERANK = {"enabled": False, "provider": "none", "model": None}
INTENT_NAME_RE = re.compile(r"^[a-z][a-z0-9-]*$")
DEFAULT_INTENTS = [
    {
        "name": "goal",
        "terms": [
            "зачем",
            "почему",
            "назначение",
            "цель",
            "цели",
            "миссия",
            "предназначение",
        ],
        "artifact_types": ["VISION"],
        "kinds": ["heading"],
        "require_overlap": False,
        "max_fragments": 2,
    },
    {
        "name": "definition",
        "terms": ["термин", "определение", "означает", "понятие", "глоссарий", "такое"],
        "artifact_types": ["GLOSSARY"],
        "kinds": ["heading"],
        "require_overlap": True,
        "max_fragments": 1,
    },
]
STEM_SUFFIXES = tuple(
    sorted(
        {
            "ами",
            "ями",
            "ого",
            "его",
            "ыми",
            "ими",
            "ому",
            "ему",
            "ых",
            "их",
            "ая",
            "ое",
            "ые",
            "ие",
            "ый",
            "ий",
            "ой",
            "ем",
            "ом",
            "ам",
            "ям",
            "ах",
            "ях",
            "ов",
            "ев",
            "ей",
            "ии",
            "ия",
            "ью",
            "юю",
            "ую",
            "а",
            "я",
            "ы",
            "и",
            "у",
            "ю",
            "е",
            "о",
            "s",
        },
        key=len,
        reverse=True,
    )
)


@lru_cache(maxsize=None)
def stem(token: str) -> str:
    """Консервативный стеммер для term-скоринга (без внешних зависимостей)."""
    if len(token) < 5 or any(ch.isdigit() for ch in token):
        return token
    for suffix in STEM_SUFFIXES:
        if token.endswith(suffix) and len(token) - len(suffix) >= 4:
            return token[: -len(suffix)]
    return token


def stem_set(values) -> set[str]:
    return {stem(value) for value in values}


def load_contract(root: Path) -> dict:
    """Корневой контракт `specs/_contract.yaml`; пустой mapping при отсутствии."""
    path = root / "specs/_contract.yaml"
    if not path.exists():
        return {}
    try:
        document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    except yaml.YAMLError:
        return {}
    return document if isinstance(document, dict) else {}


def load_budgets(root: Path, contract: dict | None = None) -> dict[str, int]:
    """Бюджеты eval из `specs/_contract.yaml#eval_budgets`; fallback — константы."""
    budgets = dict(FRAGMENT_BUDGET)
    configured = (contract if contract is not None else load_contract(root)).get(
        "eval_budgets"
    )
    if isinstance(configured, dict):
        for key, value in configured.items():
            if key in budgets and isinstance(value, int) and value > 0:
                budgets[key] = value
    return budgets


def load_stopwords(root: Path, contract: dict | None = None) -> set[str]:
    """Стоп-слова из контракта; fallback — встроенный список."""
    configured = (contract if contract is not None else load_contract(root)).get(
        "eval_stopwords"
    )
    if isinstance(configured, list):
        values = {
            item.strip().lower()
            for item in configured
            if isinstance(item, str) and item.strip()
        }
        if values:
            return values
    return set(DEFAULT_STOPWORDS)


def load_weights(root: Path, contract: dict | None = None) -> dict[str, float]:
    """Веса видов фрагментов из контракта; неизвестные виды игнорируются."""
    weights = dict(DEFAULT_WEIGHTS)
    configured = (contract if contract is not None else load_contract(root)).get(
        "eval_weights"
    )
    if isinstance(configured, dict):
        for kind, value in configured.items():
            if (
                isinstance(value, (int, float))
                and not isinstance(value, bool)
                and value > 0
            ):
                weights[str(kind)] = float(value)
            else:
                log("WARN", "eval_weights: вес пропущен", kind=kind, value=value)
    return weights


def load_intents(root: Path, contract: dict | None = None) -> list[dict]:
    """Правила интентов из `specs/_contract.yaml#eval_intents`.

    Отсутствие ключа — встроенные правила, пустой список — маршрутизация
    отключена; невалидное правило пропускается с WARN.
    """
    configured = (contract if contract is not None else load_contract(root)).get(
        "eval_intents"
    )
    if configured is None:
        return [
            {
                "name": rule["name"],
                "terms": list(rule["terms"]),
                "artifact_types": list(rule["artifact_types"]),
                "kinds": list(rule["kinds"]),
                "require_overlap": rule["require_overlap"],
                "max_fragments": rule["max_fragments"],
            }
            for rule in DEFAULT_INTENTS
        ]
    if not isinstance(configured, list):
        log("WARN", "eval_intents: ожидается список правил — маршрутизация отключена")
        return []
    rules: list[dict] = []
    for index, raw in enumerate(configured):
        if not isinstance(raw, dict):
            log(
                "WARN",
                "eval_intents: правило пропущено",
                index=index,
                reason="ожидается mapping",
            )
            continue
        name = raw.get("name")
        if not isinstance(name, str) or not INTENT_NAME_RE.match(name):
            log(
                "WARN",
                "eval_intents: правило пропущено",
                index=index,
                reason="не kebab-case имя",
            )
            continue
        terms = raw.get("terms")
        if (
            not isinstance(terms, list)
            or not terms
            or not all(isinstance(item, str) and item.strip() for item in terms)
        ):
            log("WARN", "eval_intents: правило пропущено", name=name, reason="terms")
            continue
        artifact_types = raw.get("artifact_types")
        if (
            not isinstance(artifact_types, list)
            or not artifact_types
            or not all(
                isinstance(item, str) and item.strip() for item in artifact_types
            )
        ):
            log(
                "WARN",
                "eval_intents: правило пропущено",
                name=name,
                reason="artifact_types",
            )
            continue
        kinds = raw.get("kinds")
        if kinds is None:
            kinds = []
        elif not isinstance(kinds, list) or not all(
            isinstance(item, str) and item.strip() for item in kinds
        ):
            log("WARN", "eval_intents: правило пропущено", name=name, reason="kinds")
            continue
        require_overlap = raw.get("require_overlap", False)
        if not isinstance(require_overlap, bool):
            log(
                "WARN",
                "eval_intents: правило пропущено",
                name=name,
                reason="require_overlap",
            )
            continue
        max_fragments = raw.get("max_fragments", 1)
        if (
            not isinstance(max_fragments, int)
            or isinstance(max_fragments, bool)
            or not 1 <= max_fragments <= 2
        ):
            log(
                "WARN",
                "eval_intents: правило пропущено",
                name=name,
                reason="max_fragments",
            )
            continue
        rules.append(
            {
                "name": name,
                "terms": [item.strip() for item in terms],
                "artifact_types": [item.strip() for item in artifact_types],
                "kinds": [item.strip() for item in kinds],
                "require_overlap": require_overlap,
                "max_fragments": max_fragments,
            }
        )
    log("INFO", "eval_intents", rules=len(rules))
    return rules


def load_rerank(root: Path, contract: dict | None = None) -> dict:
    """Конфиг rerank из `specs/_contract.yaml#rerank`; по умолчанию выключен."""
    config = dict(DEFAULT_RERANK)
    configured = (contract if contract is not None else load_contract(root)).get(
        "rerank"
    )
    if isinstance(configured, dict):
        if isinstance(configured.get("enabled"), bool):
            config["enabled"] = configured["enabled"]
        if configured.get("provider") in {"none", "embedding", "nli"}:
            config["provider"] = configured["provider"]
        model = configured.get("model")
        if isinstance(model, str) and model.strip():
            config["model"] = model.strip()
    return config


def all_terms(text: str, stopwords: set[str] | None = None) -> list[str]:
    """Все термы текста без лимита `tokenize` — для проверки anchor по источнику."""
    stop = DEFAULT_STOPWORDS if stopwords is None else stopwords
    terms = set()
    for token in WORD_RE.findall(text.lower()):
        for part in token.split("-"):
            if len(part) >= 2 and part not in stop:
                terms.add(part)
    return sorted(terms)


def _normalized_parts(tokens: list[str], stop: set[str]) -> Iterator[str]:
    """Части токенов, входящие в нормализованный набор запроса."""
    for token in tokens:
        for part in token.split("-"):
            if len(part) >= 2 and part not in stop:
                yield part


def normalize_terms(text: str, stopwords: set[str] | None = None) -> list[str]:
    """Единая нормализация запроса: дефис → разделитель, стоп-слова отброшены.

    Применяется одинаково к baseline и index, иначе сравнение нечестное.
    """
    stop = DEFAULT_STOPWORDS if stopwords is None else stopwords
    return sorted(set(_normalized_parts(tokenize(text), stop)))


def retrieval_terms(text: str, stopwords: set[str] | None = None) -> list[str]:
    """Нормализация запроса плюс целые дефисные токены (KI-017).

    Продюсер индекса (`WORD_RE = [\\w-]{2,}`) хранит `business-rules` одним
    термом, поэтому запрос должен искать и составную форму, и её части.
    `normalize_terms`/`all_terms` не меняются: они остаются базой для
    `plan_query`, `anchor_matches` и полей `terms`/`stemmed` golden-эталона.
    """
    stop = DEFAULT_STOPWORDS if stopwords is None else stopwords
    tokens = tokenize(text)
    terms = set(_normalized_parts(tokens, stop))
    terms.update(token for token in tokens if "-" in token and token not in stop)
    return sorted(terms)


def _word_runs(text: str) -> list[str]:
    """Токены `[\\w-]+` в порядке появления, lower-case (KI-018).

    Символьные прогоны (`--`) отброшены: они не разрывают соседство слов
    (`a -- b` ≡ `a b`). Длина не ограничена — однобуквенная часть нужна для
    `a-b`; отбор частей делает словарь IDF.
    """
    return [
        run.lower()
        for run in COMPOUND_RUN_RE.findall(text)
        if any(ch.isalnum() for ch in run)
    ]


def _run_sequence(text: str, stop: set[str], keep_stopwords: bool) -> list[str]:
    return [run for run in _word_runs(text) if keep_stopwords or run not in stop]


def _compound_windows(
    sequence: list[str], vocabulary: Collection[str], max_parts: int
) -> set[str]:
    terms: set[str] = set()
    for size in range(2, max_parts + 1):
        if len(sequence) < size:
            continue
        for start in range(len(sequence) - size + 1):
            candidate = "-".join(sequence[start : start + size])
            if stem(candidate) in vocabulary:
                terms.add(candidate)
    return terms


def compound_terms(
    text: str,
    stopwords: set[str] | None = None,
    vocabulary: Collection[str] | None = None,
    max_parts: int = 4,
) -> list[str]:
    """Compound-кандидаты запроса: n-граммы соседних токенов по словарю IDF (KI-018).

    Продюсер индекса хранит `business-rules` целым термом, поэтому запрос
    `business rules` синтезирует дефисную форму. Учитываются исходная
    последовательность (стоп-слово остаётся частью: `кол во` → `кол-во`) и
    последовательность без стоп-слов (`бизнес и правила` → `бизнес-правила`).
    Кандидат попадает в результат только если его стем есть в `vocabulary`
    (ключи `bundle["idf"]`), иначе синтез добавил бы ключ, которого нет в корпусе.
    `vocabulary` — любой контейнер (dict проверяется по ключам), копия не создаётся.
    """
    stop = DEFAULT_STOPWORDS if stopwords is None else stopwords
    vocab: Collection[str] = () if vocabulary is None else vocabulary
    terms = _compound_windows(_run_sequence(text, stop, True), vocab, max_parts)
    terms |= _compound_windows(_run_sequence(text, stop, False), vocab, max_parts)
    return sorted(terms)


def query_keys(
    text: str,
    stopwords: set[str] | None = None,
    vocabulary: Collection[str] | None = None,
) -> list[str]:
    """Ключи term-запроса: `retrieval_terms` плюс синтезированные compound (KI-018)."""
    stop = DEFAULT_STOPWORDS if stopwords is None else stopwords
    keys = set(retrieval_terms(text, stop))
    keys.update(compound_terms(text, stop, vocabulary))
    return sorted(keys)


def log(level: str, message: str, **fields) -> None:
    details = " ".join(f"{key}={value}" for key, value in fields.items())
    stream = sys.stderr if level in {"WARN", "ERROR"} else sys.stdout
    print(f"{level} {message}{' ' + details if details else ''}", file=stream)


def keywords(text: str) -> set[str]:
    return set(tokenize(text))


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def load_queries(repo: Path) -> list[dict]:
    path = repo / QUERIES_REL
    if not path.exists():
        log("ERROR", "файл запросов не найден", path=QUERIES_REL)
        raise SystemExit(1)
    docs = list(yaml.safe_load_all(read_text(path)))
    doc = docs[0] if docs else {}
    queries = doc.get("queries") if isinstance(doc, dict) else None
    if not isinstance(queries, list) or not queries:
        log("ERROR", "eval_queries.yaml: queries должен быть непустым списком")
        raise SystemExit(1)
    for query in queries:
        if not isinstance(query, dict) or not query.get("id") or not query.get("class"):
            log("ERROR", "eval_queries.yaml: запись без id/class", record=query)
            raise SystemExit(1)
    return queries


def corpus_files(root: Path) -> list[Path]:
    specs = root / "specs"
    if not specs.exists():
        log("ERROR", "корпус не найден", root=str(root))
        raise SystemExit(1)
    index_dir = (root / INDEX_DIR).resolve()
    files = []
    for path in sorted(specs.rglob("*")):
        if not path.is_file():
            continue
        if path.resolve().is_relative_to(index_dir):
            continue
        if path.name == "manifest.json":
            continue
        files.append(path)
    return files


def baseline_score(
    class_name: str, text_query: str, keys: set[str], text: str, name: str = ""
) -> int:
    """Ранжирование baseline по числу вхождений, а не по факту совпадения.

    Бинарный скоринг давал равенство «есть ключ / нет ключа»: при tie-break
    по пути файл с сотней вхождений проигрывал алфавитно первому. Частота
    вхождений моделирует `grep` + чтение наиболее релевантного файла.
    Для ID файл-определение (имя = ID, `id: ID`, `# ID`) идёт раньше
    реестров, которые только ссылаются на идентификатор.
    """
    lowered = text.lower()
    if class_name == "id":
        score = lowered.count(text_query.lower())
        if name == text_query:
            score += 1000
        if re.search(
            rf"(?m)^\s*(?:-\s*)?(?:#+\s*|id:\s*){re.escape(text_query)}\b", text
        ):
            score += 500
        return score
    return sum(lowered.count(key) for key in keys)


def resolve_expect_targets(model: dict, expects: list[str]) -> list[dict]:
    """Ожидаемая цитата → файл и диапазон строк (для честного сравнения).

    `artifact#fragment` разрешается через сгенерированные фрагменты; ID
    артефакта — через каталог и реестр пробелов. Неразрешённые значения
    (например, доменные события) остаются с `path=None` и проверяются по
    тексту прочитанных файлов.
    """
    fragments = {item["key"]: item for item in model["fragments"]}
    paths = {item["id"]: item["path"] for item in model["catalog"]}
    for gap in model["gaps"]:
        paths.setdefault(gap["id"], gap["path"])
    targets = []
    for expect in expects:
        artifact = expect.split("#", 1)[0]
        fragment = fragments.get(expect)
        targets.append(
            {
                "expect": expect,
                "artifact": artifact,
                "path": fragment["path"] if fragment else paths.get(artifact),
                "lines": fragment["lines"] if fragment else None,
            }
        )
    return targets


def baseline_covers(target: dict, chosen: list[dict]) -> bool:
    """Прочитан ли ожидаемый фрагмент в baseline-режиме."""
    if target["path"] is None:
        needle = target["expect"].lower()
        return any(needle in entry["text"].lower() for entry in chosen)
    for entry in chosen:
        if entry["rel"] != target["path"]:
            continue
        if target["lines"] is None:
            return True
        start, end = target["lines"]
        return 1 <= start <= end <= entry["lines"]
    return False


def run_baseline(root: Path, queries: list[dict], budgets: dict | None = None) -> dict:
    contract = load_contract(root)
    budgets = budgets or load_budgets(root, contract)
    stopwords = load_stopwords(root, contract)
    files = corpus_files(root)
    model = build_model(root)
    log(
        "INFO",
        "baseline corpus",
        files=len(files),
        root=root.name,
        stopwords=len(stopwords),
    )
    results = []
    for query in queries:
        class_name = query["class"]
        text_query = query["query"]
        expects = list(query.get("expect") or [])
        keys = set(retrieval_terms(text_query, stopwords))
        scored = []
        for path in files:
            text = read_text(path)
            score = baseline_score(class_name, text_query, keys, text, path.stem)
            if score:
                scored.append((score, path, text))
        scored.sort(key=lambda item: (-item[0], item[1].as_posix()))
        budget = budgets.get(class_name, 5)
        chosen = [
            {
                "rel": path.relative_to(root).as_posix(),
                "text": text,
                "lines": text.count("\n") + 1,
            }
            for _, path, text in scored[:budget]
        ]
        lines = sum(entry["lines"] for entry in chosen)
        tokens = sum(tokens_of(entry["text"]) for entry in chosen)
        targets = resolve_expect_targets(model, expects)
        matched = sum(1 for target in targets if baseline_covers(target, chosen))
        missed = [
            target["expect"]
            for target in targets
            if not baseline_covers(target, chosen)
        ]
        result = {
            "id": query["id"],
            "class": class_name,
            "expect": expects,
            "matched": matched,
            "tool_calls": 1 + len(chosen),
            "lines": lines,
            "tokens": tokens,
            "hits": [entry["rel"] for entry in chosen],
            "missed": missed,
        }
        log(
            "INFO",
            f"query={query['id']}",
            mode="baseline",
            recall=result["matched"],
            exact=result["matched"],
            tokens=tokens,
        )
        if missed:
            log("WARN", "baseline missed", target=",".join(missed))
        results.append(result)
    return aggregate(results)


def load_jsonl(path: Path) -> list[dict]:
    if not path.exists():
        log(
            "ERROR", "индекс не найден — запустите build_index.py", path=path.as_posix()
        )
        raise SystemExit(1)
    records = []
    for number, line in enumerate(read_text(path).splitlines(), start=1):
        if not line.strip():
            continue
        try:
            records.append(json.loads(line))
        except json.JSONDecodeError as exc:
            log("ERROR", "битая строка JSONL", path=path.name, line=number, error=exc)
            raise SystemExit(1)
    return records


def expand_alias_keys(keys: set[str], aliases: list[dict]) -> set[str]:
    """Добавить к запросу термины/алиасы глоссария, совпавшие по стему."""
    expanded = set(keys)
    wanted = stem_set(keys)
    for record in aliases:
        term = str(record.get("term") or "").lower()
        values = [term, *[str(item).lower() for item in record.get("aliases") or []]]
        if term and wanted & stem_set(values):
            expanded.update(value for value in values if value)
    return expanded


def score_fragment(
    record: dict,
    keys: set[str],
    weights: dict[str, float] | None = None,
    idf: dict[str, float] | None = None,
) -> float:
    """Term-скор фрагмента: IDF-взвешенные совпадения × вес вида фрагмента."""
    terms = stem_set(record.get("terms") or [])
    preview = stem_set(keywords(str(record.get("preview") or "")))
    wanted = stem_set(keys)
    weight = (weights or DEFAULT_WEIGHTS).get(str(record.get("kind") or ""), 1.0)
    matched_terms = wanted & terms
    matched_preview = wanted & preview
    if idf is not None:
        body = sum(idf.get(term, 0.0) for term in matched_terms)
        preview_score = 0.5 * sum(idf.get(term, 0.0) for term in matched_preview)
    else:
        body = float(3 * len(matched_terms))
        preview_score = float(len(matched_preview))
    return weight * (body + preview_score)


def build_idf(fragments: list[dict]) -> dict[str, float]:
    """IDF по корпусу фрагментов: log((N+1)/(df+1)) + 1."""
    total = max(len(fragments), 1)
    frequency: dict[str, int] = {}
    for record in fragments:
        for term in stem_set(record.get("terms") or []):
            frequency[term] = frequency.get(term, 0) + 1
    return {
        term: math.log((total + 1) / (count + 1)) + 1.0
        for term, count in frequency.items()
    }


def cosine(left, right) -> float:
    """Косинус двух векторов без numpy."""
    dot = sum(float(a) * float(b) for a, b in zip(left, right))
    left_norm = math.sqrt(sum(float(a) ** 2 for a in left))
    right_norm = math.sqrt(sum(float(b) ** 2 for b in right))
    return dot / (left_norm * right_norm) if left_norm and right_norm else 0.0


def rerank_records(
    records: list[dict], question: str, config: dict | None = None
) -> list[dict]:
    """Опциональный rerank top-N; без провайдера/модели — лексический порядок.

    Сетевых вызовов нет: модель обязана быть локальной (`local_files_only`).
    Ошибка провайдера логируется и не меняет порядок.
    """
    config = config or DEFAULT_RERANK
    provider = str(config.get("provider") or "none")
    if provider == "none" or not config.get("enabled"):
        return records
    model = config.get("model")
    if not model:
        log("WARN", "rerank fallback", provider=provider, reason="model-not-configured")
        return records
    candidates = records[:RERANK_LIMIT]
    if provider == "embedding":
        if importlib.util.find_spec("sentence_transformers") is None:
            log(
                "WARN",
                "rerank fallback",
                provider=provider,
                reason="dependency-missing",
            )
            return records
        try:
            from sentence_transformers import SentenceTransformer

            encoder = SentenceTransformer(model, local_files_only=True)
            vectors = encoder.encode(
                [question] + [str(item.get("preview") or "") for item in candidates]
            )
            query, texts = vectors[0], vectors[1:]
            ranked = sorted(
                zip(candidates, texts), key=lambda pair: -cosine(query, pair[1])
            )
        except Exception as exc:  # провайдер обязан иметь fallback
            log(
                "ERROR",
                "rerank provider failure",
                provider=provider,
                error=str(exc).splitlines()[0],
            )
            log("WARN", "rerank fallback", provider=provider, reason="provider-error")
            return records
    elif provider == "nli":
        if importlib.util.find_spec("transformers") is None:
            log(
                "WARN",
                "rerank fallback",
                provider=provider,
                reason="dependency-missing",
            )
            return records
        try:
            from transformers import pipeline

            classifier = pipeline(
                "text-classification", model=model, local_files_only=True
            )
            scored = []
            for item in candidates:
                result = classifier(
                    {"text": question, "text_pair": str(item.get("preview") or "")},
                    truncation=True,
                )[0]
                score = float(result["score"])
                if not str(result["label"]).lower().startswith("entail"):
                    score = 1.0 - score
                scored.append((item, score))
            ranked = sorted(scored, key=lambda pair: -pair[1])
        except Exception as exc:  # провайдер обязан иметь fallback
            log(
                "ERROR",
                "rerank provider failure",
                provider=provider,
                error=str(exc).splitlines()[0],
            )
            log("WARN", "rerank fallback", provider=provider, reason="provider-error")
            return records
    else:
        log("ERROR", "rerank: неизвестный провайдер", provider=provider)
        return records
    log("INFO", "rerank", provider=provider, model=model, candidates=len(candidates))
    return [item for item, _ in ranked] + records[len(candidates) :]


def fragment_priority(item: dict) -> tuple[int, str]:
    """Порядок выдачи фрагментов артефакта по запросу ID."""
    kind = item.get("kind")
    rank = (
        0
        if kind == "header"
        else 1
        if kind in {"contract", "file", "statement", "document"}
        else 2
    )
    return rank, item["key"]


def select_fragments(
    ranked: list[dict],
    budget: int,
    per_artifact: int = 1,
    counts: dict[str, int] | None = None,
) -> tuple[list[dict], int]:
    """Взять фрагменты в бюджет, не более `per_artifact` на артефакт.

    `counts` — уже выбранные фрагменты по артефактам (из graph-expansion).
    Возвращает выбранные записи и число пропущенных дублей артефакта.
    """
    chosen: list[dict] = []
    counts = dict(counts or {})
    skipped = 0
    for item in ranked:
        if len(chosen) >= budget:
            break
        artifact = item["artifact"]
        if counts.get(artifact, 0) >= per_artifact:
            skipped += 1
            continue
        counts[artifact] = counts.get(artifact, 0) + 1
        chosen.append(item)
    return chosen, skipped


def graph_expansion(
    chosen: list[dict],
    graph: list[dict],
    fragments: list[dict],
    budget: int,
    per_artifact: int = 2,
    counts: dict[str, int] | None = None,
) -> list[dict]:
    """Добрать по одному фрагменту связанных артефактов после top-1.

    `counts` — уже выбранные фрагменты по артефактам: артефакт на пределе
    `per_artifact` не добирается, иначе интент-добор и граф вместе выходили бы
    за потолок режима.
    """
    if not chosen or budget <= 0:
        return []
    counts = counts if counts is not None else {}
    known_keys = {item["key"] for item in chosen}
    top = chosen[0]["artifact"]
    neighbors: list[str] = []
    for edge in graph:
        if edge.get("from") == top and edge.get("to"):
            neighbors.append(edge["to"])
        elif edge.get("to") == top and edge.get("from"):
            neighbors.append(edge["from"])
    by_artifact: dict[str, list[dict]] = {}
    for item in fragments:
        by_artifact.setdefault(item["artifact"], []).append(item)
    added: list[dict] = []
    seen: set[str] = set()
    for neighbor in neighbors:
        if len(added) >= budget:
            break
        if neighbor in seen or neighbor == top:
            continue
        seen.add(neighbor)
        count = counts.get(neighbor, 0)
        if count >= per_artifact:
            log(
                "DEBUG",
                "graph-expansion: потолок артефакта",
                artifact=neighbor,
                cap=per_artifact,
            )
            continue
        for item in sorted(by_artifact.get(neighbor, []), key=fragment_priority):
            if item["key"] in known_keys:
                continue
            added.append(item)
            known_keys.add(item["key"])
            counts[neighbor] = count + 1
            break
        else:
            log(
                "WARN", "graph-expansion: у артефакта нет фрагментов", artifact=neighbor
            )
    return added


def intent_expansion(
    bundle: dict,
    top: list[dict],
    keys: set[str],
    counts: dict[str, int],
    remaining: int,
) -> tuple[list[dict], list[str], list[str]]:
    """Целевые фрагменты интентов answer-режима (порт Rust `intent_expansion`).

    Правило действует, когда в запросе есть его сигнальный терм и целевой тип
    присутствует в каталоге. Фрагменты артефакта идут в документном порядке
    `(kind ∈ kinds ? 0 : 1, lines[0], -lines[1], key)`; вложенный в уже
    выбранный диапазон фрагмент пропускается. Добор — не более
    `min(max_fragments, 2)` на артефакт и не более остатка бюджета; возвращает
    фрагменты, имена правил и стемы их сигнальных термов.
    """
    rules = bundle.get("intents") or []
    if not rules:
        return [], [], []
    key_stems = stem_set(keys)
    taken = {item["key"] for item in top}
    ranges: dict[str, list[tuple[int, int]]] = {}
    for item in top:
        ranges.setdefault(item["artifact"], []).append(tuple(item["lines"]))
    by_artifact: dict[str, list[dict]] = {}
    for item in bundle["fragments"]:
        by_artifact.setdefault(item["artifact"], []).append(item)
    chosen: list[dict] = []
    intents: list[str] = []
    intent_terms: list[str] = []
    budget = remaining
    for rule in rules:
        rule_stems = stem_set(rule["terms"])
        if not (rule_stems & key_stems):
            continue
        types = set(rule["artifact_types"])
        targets = [
            record
            for record in bundle["catalog"]
            if str(record.get("type") or "") in types
        ]
        if not targets:
            log(
                "WARN",
                "intent: целевой тип отсутствует",
                rule=rule["name"],
                types=",".join(rule["artifact_types"]),
            )
            continue
        if rule["require_overlap"]:
            query_stems = key_stems - rule_stems
            overlap = any(
                stem(term) in query_stems
                for record in targets
                for fragment in by_artifact.get(record["id"], [])
                for term in fragment.get("terms") or []
            )
            if not overlap:
                log("DEBUG", "intent: нет пересечения", rule=rule["name"])
                continue
        if rule["name"] not in intents:
            intents.append(rule["name"])
        for term in sorted(rule_stems):
            if term not in intent_terms:
                intent_terms.append(term)
        if budget <= 0:
            continue
        target_ids = {record["id"] for record in targets}
        kinds = set(rule["kinds"])
        fragments = [
            fragment
            for fragment in bundle["fragments"]
            if fragment["artifact"] in target_ids and fragment["key"] not in taken
        ]
        fragments.sort(
            key=lambda fragment: (
                0 if not kinds or fragment.get("kind") in kinds else 1,
                fragment["lines"][0],
                -fragment["lines"][1],
                fragment["key"],
            )
        )
        cap = min(int(rule["max_fragments"]), 2)
        added: list[str] = []
        for fragment in fragments:
            if budget <= 0:
                break
            if counts.get(fragment["artifact"], 0) >= cap:
                continue
            start, end = fragment["lines"]
            artifact_ranges = ranges.setdefault(fragment["artifact"], [])
            if any(left <= start and end <= right for left, right in artifact_ranges):
                log(
                    "DEBUG",
                    "intent: вложенный фрагмент",
                    rule=rule["name"],
                    key=fragment["key"],
                )
                continue
            counts[fragment["artifact"]] = counts.get(fragment["artifact"], 0) + 1
            taken.add(fragment["key"])
            artifact_ranges.append((start, end))
            added.append(fragment["key"])
            chosen.append(fragment)
            budget -= 1
        if added:
            log(
                "DEBUG",
                "intent: отобраны фрагменты",
                rule=rule["name"],
                artifacts=",".join(rule["artifact_types"]),
                fragments=",".join(added),
            )
    if intents:
        log(
            "DEBUG",
            "intent: совпали правила",
            stems=len(key_stems),
            rules=",".join(intents),
        )
    return chosen, intents, intent_terms


def load_index_bundle(root: Path, budgets: dict | None = None) -> dict:
    """Загрузить индекс и eval-конфиг один раз для серии запросов."""
    contract = load_contract(root)
    index = root / INDEX_DIR
    fragments = load_jsonl(index / "fragments.jsonl")
    catalog = load_jsonl(index / "catalog.jsonl")
    slices = (
        sorted((index / "slices").glob("*.jsonl"))
        if (index / "slices").exists()
        else []
    )
    return {
        "root": root,
        "budgets": budgets or load_budgets(root, contract),
        "stopwords": load_stopwords(root, contract),
        "weights": load_weights(root, contract),
        "intents": load_intents(root, contract),
        "topics": list(contract.get("topics") or []),
        "rerank": load_rerank(root, contract),
        "impact_policy": contract.get("impact_policy") or {},
        "impact_nodes": int(contract.get("impact_nodes") or 50),
        "fragments": fragments,
        "idf": build_idf(fragments),
        "catalog": catalog,
        "aliases": load_jsonl(index / "aliases.jsonl"),
        "slices": slices,
        "gaps": load_jsonl(index / "gaps.jsonl"),
        "contracts": load_jsonl(index / "contracts.jsonl"),
        "graph": load_jsonl(index / "graph.jsonl"),
    }


def impact_closure(bundle: dict, start_id: str, depth: int = 2) -> dict[str, dict]:
    """Python-эталон change set: та же политика, что в Rust `specs_graph`."""
    from validate_impact import closure as impact_closure_impl

    catalog = {item["id"]: item for item in bundle["catalog"]}
    record = catalog.get(start_id)
    if record is None:
        log("ERROR", "impact: неизвестный стартовый ID", id=start_id)
        raise SystemExit(1)
    return impact_closure_impl(
        {start_id: record},
        catalog,
        bundle["graph"],
        bundle.get("impact_policy") or {},
        depth,
    )


def _retrieve_single(
    bundle: dict,
    text_query: str,
    answer_mode: str = "navigate",
    budget: int | None = None,
) -> tuple[list[dict], dict]:
    """Term-retrieval: нормализация, IDF-скоринг, бюджет, graph-expansion."""
    if answer_mode not in {"navigate", "answer"}:
        log("ERROR", "неизвестный режим ответа", mode=answer_mode)
        raise SystemExit(1)
    keys = set(query_keys(text_query, bundle["stopwords"], bundle["idf"]))
    intent_keys = set(keys)
    keys = expand_alias_keys(keys, bundle["aliases"])
    weights = bundle["weights"]
    idf = bundle["idf"]
    fragments = bundle["fragments"]
    ranked = sorted(
        fragments,
        key=lambda item: (-score_fragment(item, keys, weights, idf), item["key"]),
    )
    scored = [item for item in ranked if score_fragment(item, keys, weights, idf) > 0]
    scored = rerank_records(scored, text_query, bundle.get("rerank"))
    default = bundle["budgets"].get(
        "answer" if answer_mode == "answer" else "navigate", 5
    )
    effective = budget if isinstance(budget, int) and budget > 0 else default
    per_artifact = 2 if answer_mode == "answer" else 1
    direct_budget = min(effective, max(1, (effective + 1) // 2))
    top, skipped = select_fragments(scored, direct_budget, 1)
    counts: dict[str, int] = {}
    for item in top:
        counts[item["artifact"]] = counts.get(item["artifact"], 0) + 1
    intent_items: list[dict] = []
    intents: list[str] = []
    intent_terms: list[str] = []
    if answer_mode == "answer":
        intent_items, intents, intent_terms = intent_expansion(
            bundle, top, intent_keys, counts, effective - len(top)
        )
    chosen_prefix = top + intent_items
    expanded = graph_expansion(
        chosen_prefix,
        bundle["graph"],
        fragments,
        effective - len(chosen_prefix),
        per_artifact,
        counts,
    )
    used = {item["key"] for item in chosen_prefix + expanded}
    rest, rest_skipped = select_fragments(
        [item for item in scored if item["key"] not in used],
        effective - len(chosen_prefix) - len(expanded),
        per_artifact,
        counts,
    )
    meta = {
        "mode": answer_mode,
        "budget": effective,
        "skipped": skipped + rest_skipped,
        "expanded": len(expanded),
        "intents": intents,
        "intent_terms": intent_terms,
    }
    return chosen_prefix + expanded + rest, meta


def topic_profiles(bundle: dict) -> dict[str, set[str]]:
    """Профиль темы: стемы терминов всех фрагментов артефактов с этой темой.

    Если контракт задаёт словарь `topics`, темы вне словаря не маршрутизируются.
    """
    by_id = {item["id"]: item for item in bundle["catalog"]}
    vocabulary = set(bundle.get("topics") or [])
    profiles: dict[str, set[str]] = {}
    for fragment in bundle["fragments"]:
        record = by_id.get(fragment["artifact"]) or {}
        for topic in record.get("topics") or []:
            if vocabulary and str(topic) not in vocabulary:
                continue
            profiles.setdefault(str(topic), set()).update(
                stem_set(fragment.get("terms") or [])
            )
    for topic in profiles:
        profiles[topic].update(stem_set(str(topic).split("-")))
    return profiles


def prune_topics(scores: dict[str, int], profiles: dict[str, set[str]]) -> list[str]:
    """Убрать темы, чей профиль — подмножество более сильной темы.

    Иначе `orders` и `submit` одновременно считаются темами synthesis, хотя
    `submit` — частный срез `orders`.
    """
    ordered = sorted(scores, key=lambda topic: (-scores[topic], topic))
    kept: list[str] = []
    for topic in ordered:
        profile = profiles.get(topic) or set()
        redundant = any(
            other != topic
            and scores.get(other, 0) >= scores[topic]
            and profile <= (profiles.get(other) or set())
            and (profile < (profiles.get(other) or set()) or other < topic)
            for other in scores
        )
        if not redundant:
            kept.append(topic)
    return kept


def plan_query(bundle: dict, question: str) -> dict:
    """Планировщик synthesis-вопросов: темы, срезы UC и подзапросы.

    Совпадение темы — пересечение стемов вопроса с профилем темы. Две и более
    темы означают synthesis: сначала срез по UC, затем добор по подзапросам.
    """
    terms = set(normalize_terms(question, bundle["stopwords"]))
    wanted = stem_set(terms)
    profiles = topic_profiles(bundle)
    scores: dict[str, int] = {}
    for topic, profile in profiles.items():
        overlap = len(wanted & profile)
        if overlap:
            scores[topic] = overlap + (2 if stem(topic) in wanted else 0)
    topics = prune_topics(scores, profiles)[:3]
    if len(topics) < 2:
        log("INFO", "planner", mode="single", topics=",".join(topics) or "-", slices=0)
        return {
            "mode": "single",
            "topics": topics,
            "slices": [],
            "subqueries": [question],
        }

    by_id = {item["id"]: item for item in bundle["catalog"]}
    wanted_topics = set(topics)
    slices: list[str] = []
    for path in bundle["slices"]:
        slice_topics: set[str] = set()
        for row in load_jsonl(path):
            record = by_id.get(row.get("id")) or {}
            slice_topics.update(record.get("topics") or [])
        if slice_topics & wanted_topics:
            slices.append(path.stem)
    if not slices:
        log("WARN", "planner: срез по темам не найден", topics=",".join(topics))
    log(
        "INFO", "planner", mode="synthesis", topics=",".join(topics), slices=len(slices)
    )
    return {
        "mode": "synthesis",
        "topics": topics,
        "slices": sorted(slices)[:2],
        "subqueries": [f"{question} {topic}" for topic in topics],
    }


def merge_records(
    groups: list[list[dict]], per_artifact: int, budget: int
) -> list[dict]:
    """Слить группы фрагментов без дублей и с лимитом на артефакт."""
    chosen: list[dict] = []
    seen: set[str] = set()
    counts: dict[str, int] = {}
    for group in groups:
        for item in group:
            if len(chosen) >= budget:
                return chosen
            if item["key"] in seen:
                continue
            if counts.get(item["artifact"], 0) >= per_artifact:
                continue
            seen.add(item["key"])
            counts[item["artifact"]] = counts.get(item["artifact"], 0) + 1
            chosen.append(item)
    return chosen


def retrieve(
    bundle: dict,
    text_query: str,
    answer_mode: str = "navigate",
    budget: int | None = None,
    plan: bool = False,
) -> tuple[list[dict], dict]:
    """Retrieval с планировщиком: synthesis-вопросы собираются из срезов и тем."""
    planning = (
        plan_query(bundle, text_query)
        if plan
        else {"mode": "single", "topics": [], "slices": [], "subqueries": [text_query]}
    )
    if planning["mode"] != "synthesis":
        return _retrieve_single(bundle, text_query, answer_mode, budget)
    default = bundle["budgets"].get(
        "answer" if answer_mode == "answer" else "navigate", 5
    )
    effective = budget if isinstance(budget, int) and budget > 0 else default
    per_artifact = 2 if answer_mode == "answer" else 1
    by_key = {item["key"]: item for item in bundle["fragments"]}
    groups: list[list[dict]] = []
    for name in planning["slices"]:
        rows = load_jsonl(bundle["root"] / INDEX_DIR / "slices" / f"{name}.jsonl")
        groups.append(
            [by_key[row["fragment"]] for row in rows if row.get("fragment") in by_key]
        )
    for subquery in planning["subqueries"]:
        part, _ = _retrieve_single(bundle, subquery, answer_mode, None)
        groups.append(part)
    chosen = merge_records(groups, per_artifact, effective)
    meta = {
        "mode": answer_mode,
        "budget": effective,
        "skipped": 0,
        "expanded": 0,
        "plan": planning["mode"],
        "topics": planning["topics"],
        "slices": planning["slices"],
    }
    return chosen, meta


def run_index(
    root: Path,
    queries: list[dict],
    budgets: dict | None = None,
    answer_mode: str = "navigate",
    rerank: str | None = None,
    planner: bool = False,
) -> dict:
    bundle = load_index_bundle(root, budgets)
    if rerank and rerank != "none":
        bundle["rerank"] = {**bundle["rerank"], "enabled": True, "provider": rerank}
    budgets = bundle["budgets"]
    stopwords = bundle["stopwords"]
    weights = bundle["weights"]
    idf = bundle["idf"]
    fragments = bundle["fragments"]
    catalog = bundle["catalog"]
    titles = {item["id"]: (item.get("title") or "") for item in catalog}
    slices = bundle["slices"]
    gaps = bundle["gaps"]
    contracts = bundle["contracts"]
    log(
        "INFO",
        "index loaded",
        fragments=len(fragments),
        slices=len(slices),
        gaps=len(gaps),
        contracts=len(contracts),
        graph=len(bundle["graph"]),
        idf_terms=len(bundle["idf"]),
        stopwords=len(bundle["stopwords"]),
    )
    results = []
    for query in queries:
        class_name = query["class"]
        text_query = query["query"]
        expects = list(query.get("expect") or [])
        keys = set(query_keys(text_query, stopwords, idf))
        found: list[str] = []
        cost_tokens = 0
        cost_lines = 0
        budget = budgets.get(class_name, 5)
        if class_name == "id":
            chosen = sorted(
                (item for item in fragments if item.get("artifact") == text_query),
                key=fragment_priority,
            )[:budget]
            found = [item["key"] for item in chosen]
        elif class_name == "term":
            chosen, meta = retrieve(
                bundle, text_query, answer_mode=answer_mode, plan=planner
            )
            if meta["skipped"]:
                log(
                    "WARN",
                    "duplicate-artifact budget exhausted",
                    query=query["id"],
                    skipped=meta["skipped"],
                )
            log(
                "INFO",
                f"query={query['id']}",
                **{
                    "mode": meta["mode"],
                    "budget": meta["budget"],
                    "expanded": meta["expanded"],
                },
            )
            found = []
            for item in chosen:
                found.extend(
                    [item["artifact"], item["key"], *(item.get("terms") or [])]
                )
        elif class_name == "slice":
            matched_slices = [path for path in slices if path.stem == text_query]
            if not matched_slices:
                scored = []
                for path in slices:
                    haystack = f"{path.stem} {titles.get(path.stem, '')}".lower()
                    score = sum(1 for key in keys if key in haystack)
                    if score:
                        scored.append((-score, path.stem, path))
                matched_slices = [sorted(scored)[0][2]] if scored else []
            chosen = []
            for path in matched_slices:
                chosen.extend(load_jsonl(path)[:budget])
                found.append(path.stem)
        elif class_name == "gaps":
            chosen = [
                item
                for item in gaps
                if item.get("type") == text_query
                or text_query in str(item.get("id", "")).lower()
            ][:budget]
            found = [item["id"] for item in chosen]
        elif class_name == "codegen":

            def codegen_score(item: dict) -> int:
                operation = str(item.get("operation") or "").lower()
                route = str(item.get("route") or "").lower()
                contract = str(item.get("contract") or "").lower()
                return (
                    3 * sum(1 for key in keys if key in operation)
                    + sum(1 for key in keys if key in route)
                    + sum(1 for key in keys if key in contract)
                )

            ranked = sorted(
                contracts, key=lambda item: (-codegen_score(item), item.get("key", ""))
            )
            chosen = [item for item in ranked if codegen_score(item) > 0][:budget]
            found = [item["key"] for item in chosen]
        elif class_name == "impact":
            depth = int(query.get("depth") or 2)
            expected = impact_closure(bundle, text_query, depth)
            found = sorted(expected)
            chosen = [{"id": record_id, "tokens": 0} for record_id in found]
        else:
            log(
                "ERROR",
                "неизвестный класс запроса",
                query=query["id"],
                **{"class": class_name},
            )
            raise SystemExit(1)
        cost_tokens = sum(
            int(item.get("tokens") or (len(json.dumps(item, ensure_ascii=False)) // 4))
            for item in chosen
        )
        cost_lines = len(chosen)
        lowered = {value.lower() for value in found}
        matched = sum(1 for expect in expects if expect.lower() in lowered)
        missed = [expect for expect in expects if expect.lower() not in lowered]
        if class_name == "slice" and query.get("roles"):
            roles = {item.get("role") for item in chosen}
            missed.extend(
                f"role:{role}" for role in query["roles"] if role not in roles
            )
        result = {
            "id": query["id"],
            "class": class_name,
            "expect": expects,
            "matched": matched,
            "tool_calls": 2 if chosen else 1,
            "lines": cost_lines,
            "tokens": cost_tokens,
            "hits": found,
            "missed": missed,
        }
        log(
            "INFO",
            f"query={query['id']}",
            mode="index",
            score=round(score_fragment(chosen[0], keys, weights, idf), 3)
            if chosen
            else 0,
            idf_terms=len(idf) if class_name == "term" else 0,
            recall=result["matched"],
            exact=result["matched"],
            tokens=cost_tokens,
        )
        if missed:
            log("WARN", "index missed", target=",".join(missed))
        results.append(result)
    return aggregate(results)


def run_index_via_mcp(
    root: Path,
    queries: list[dict],
    budgets: dict | None = None,
    answer_mode: str = "navigate",
    binary: str = "",
) -> dict:
    """Тот же eval-набор, но через реальный MCP-процесс."""
    bundle = load_index_bundle(root, budgets)
    budgets = bundle["budgets"]
    by_key = {item["key"]: item for item in bundle["fragments"]}
    results = []
    impact_mismatches = 0
    with McpClient(binary, root) as client:
        for query in queries:
            class_name = query["class"]
            text_query = query["query"]
            expects = list(query.get("expect") or [])
            chosen: list[dict] = []
            found: list[str] = []
            roles: set[str] = set()
            if class_name == "term":
                direct, _ = eval_retrieve(bundle, text_query, answer_mode=answer_mode)
                structured = client.structured(
                    "specs_search", {"query": text_query, "mode": answer_mode}
                )
                citations = structured["citations"]
                keys = [item["key"] for item in citations]
                if keys != [item["key"] for item in direct]:
                    log("WARN", "via-mcp chosen mismatch", query=query["id"])
                chosen = citations
                for item in citations:
                    found.extend([item["artifact"], item["key"]])
                    found.extend((by_key.get(item["key"]) or {}).get("terms") or [])
            elif class_name == "id":
                structured = client.structured(
                    "specs_search", {"query": text_query, "mode": "id"}
                )
                citations = structured["citations"]
                chosen = citations
                found = [item["key"] for item in citations]
            elif class_name == "slice":
                structured = client.structured("specs_slice", {"id": text_query})
                rows = structured.get("slice", [])
                chosen = rows
                roles = {row["role"] for row in rows}
                found = sorted({row["slice"] for row in rows})
            elif class_name == "gaps":
                structured = client.structured("specs_gaps", {"type": text_query})
                rows = structured.get("gaps", [])
                chosen = rows
                found = [row["id"] for row in rows]
            elif class_name == "codegen":
                structured = client.structured("specs_contract", {"query": text_query})
                rows = structured.get("contracts", [])
                chosen = rows
                found = [row["key"] for row in rows]
            elif class_name == "impact":
                depth = int(query.get("depth") or 2)
                structured = client.structured(
                    "specs_graph",
                    {
                        "id": text_query,
                        "nodes": True,
                        "depth": depth,
                        "max_nodes": bundle["impact_nodes"],
                    },
                )
                rows = structured.get("nodes", [])
                chosen = rows
                found = [row["id"] for row in rows]
                expected = impact_closure(bundle, text_query, depth)
                for node in sorted(set(expected) - set(found)):
                    impact_mismatches += 1
                    log(
                        "WARN",
                        "via-mcp impact mismatch",
                        query=query["id"],
                        node=node,
                        kind="missing",
                    )
                for node in sorted(set(found) - set(expected)):
                    impact_mismatches += 1
                    log(
                        "WARN",
                        "via-mcp impact mismatch",
                        query=query["id"],
                        node=node,
                        kind="extra",
                    )
            else:
                log(
                    "ERROR",
                    "неизвестный класс запроса",
                    query=query["id"],
                    **{"class": class_name},
                )
                raise SystemExit(1)
            tokens = sum(citation_tokens(item) for item in chosen)
            lowered = {value.lower() for value in found}
            matched = sum(1 for expect in expects if expect.lower() in lowered)
            missed = [expect for expect in expects if expect.lower() not in lowered]
            if class_name == "slice" and query.get("roles"):
                missed.extend(
                    f"role:{role}" for role in query["roles"] if role not in roles
                )
            results.append(
                {
                    "id": query["id"],
                    "class": class_name,
                    "expect": expects,
                    "matched": matched,
                    "tool_calls": 2 if chosen else 1,
                    "lines": len(chosen),
                    "tokens": tokens,
                    "hits": found,
                    "missed": missed,
                }
            )
    impact_cases = [item for item in results if item["class"] == "impact"]
    if impact_cases:
        log(
            "INFO",
            "eval.via_mcp",
            **{
                "class": "impact",
                "cases": len(impact_cases),
                "mismatches": impact_mismatches,
            },
        )
    return aggregate(results)


def eval_retrieve(bundle: dict, text_query: str, answer_mode: str = "navigate"):
    """Прямой эталон для сравнения chosen (термины не через MCP)."""
    return _retrieve_single(bundle, text_query, answer_mode=answer_mode)


def aggregate(results: list[dict]) -> dict:
    def mean(values: list[float]) -> float:
        return round(sum(values) / len(values), 4) if values else 0.0

    id_results = [item for item in results if item["class"] == "id"]
    term_results = [item for item in results if item["class"] == "term"]
    impact_results = [item for item in results if item["class"] == "impact"]
    citation = [
        (item["matched"] / len(item["expect"])) if item["expect"] else 1.0
        for item in results
        if item["class"] != "impact"
    ]
    return {
        "queries": results,
        "aggregate": {
            "queries": len(results),
            "id_exact": mean(
                [
                    item["matched"] / len(item["expect"])
                    for item in id_results
                    if item["expect"]
                ]
            ),
            "term_recall_at_5": mean(
                [
                    item["matched"] / len(item["expect"])
                    for item in term_results
                    if item["expect"]
                ]
            ),
            "impact_parity": mean(
                [
                    item["matched"] / len(item["expect"])
                    for item in impact_results
                    if item["expect"]
                ]
            ),
            "exact_citation": mean(citation),
            "tool_calls": sum(item["tool_calls"] for item in results),
            "lines": sum(item["lines"] for item in results),
            "tokens": sum(item["tokens"] for item in results),
        },
    }


def write_baseline(repo: Path, payload: dict) -> None:
    target = repo / BASELINE_REL
    target.parent.mkdir(parents=True, exist_ok=True)
    record = {
        "schema": 1,
        "generator": "scripts/ci/eval_index.py --write-baseline",
        "corpus": FIXTURE_REL,
        "queries": len(payload["queries"]),
        "aggregate": payload["aggregate"],
        "thresholds": THRESHOLDS,
    }
    target.write_text(
        json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    log(
        "INFO",
        "baseline записан",
        path=BASELINE_REL,
        tokens=record["aggregate"]["tokens"],
    )


def compare(root: Path, baseline: dict, index: dict) -> int:
    base = baseline["aggregate"]
    current = index["aggregate"]
    thresholds = baseline.get("thresholds") or THRESHOLDS
    failures = []
    if current["id_exact"] < thresholds["id_exact"]:
        failures.append(f"id_exact {current['id_exact']} < {thresholds['id_exact']}")
    if current["term_recall_at_5"] < thresholds["term_recall_at_5"]:
        failures.append(
            f"term_recall_at_5 {current['term_recall_at_5']} < {thresholds['term_recall_at_5']}"
        )
    if current["exact_citation"] < thresholds["exact_citation"]:
        failures.append(
            f"exact_citation {current['exact_citation']} < {thresholds['exact_citation']}"
        )
    token_limit = base["tokens"] * (1 - thresholds["token_reduction"])
    if current["tokens"] > token_limit:
        failures.append(f"tokens {current['tokens']} > {token_limit:.0f}")
    calls_limit = base["tool_calls"] * (1 - thresholds["read_reduction"])
    if current["tool_calls"] > calls_limit:
        failures.append(f"tool_calls {current['tool_calls']} > {calls_limit:.0f}")
    log(
        "INFO",
        "aggregate",
        baseline=json.dumps(base, ensure_ascii=False),
        index=json.dumps(current, ensure_ascii=False),
    )
    if failures:
        for failure in failures:
            log("WARN", "threshold missed", detail=failure)
        return 1
    log("OK", "eval: пороги достигнуты")
    return 0


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Оценка retrieval-слоя specs/index/")
    parser.add_argument("--root", default=str(package_template_root() / FIXTURE_REL))
    parser.add_argument("--repo", default=str(package_template_root()))
    parser.add_argument(
        "--mode", choices=("baseline", "index", "compare"), default="compare"
    )
    parser.add_argument(
        "--answer-mode", choices=("navigate", "answer"), default="navigate"
    )
    parser.add_argument("--rerank", choices=("none", "embedding", "nli"), default=None)
    parser.add_argument(
        "--planner", action="store_true", help="включить synthesis-планировщик тем"
    )
    parser.add_argument("--write-baseline", action="store_true")
    parser.add_argument("--json", action="store_true")
    parser.add_argument(
        "--via-mcp",
        default=None,
        metavar="BINARY",
        help="гонять запросы через MCP-процесс",
    )
    parser.add_argument(
        "--class",
        dest="class_name",
        default=None,
        help="фильтр класса запросов (impact и др.)",
    )
    args = parser.parse_args(argv)
    root = Path(args.root).resolve()
    repo = Path(args.repo).resolve()
    queries = load_queries(repo)
    if args.class_name:
        queries = [query for query in queries if query.get("class") == args.class_name]
        if not queries:
            log("WARN", "eval: нет запросов класса", **{"class": args.class_name})
            return 0
    budgets = load_budgets(repo)
    if args.mode == "baseline":
        payload = run_baseline(root, queries, budgets)
        if args.write_baseline:
            write_baseline(repo, payload)
        if args.json:
            print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0
    if args.mode == "index":
        if args.via_mcp:
            payload = run_index_via_mcp(
                root,
                queries,
                budgets,
                answer_mode=args.answer_mode,
                binary=args.via_mcp,
            )
        else:
            payload = run_index(
                root,
                queries,
                budgets,
                answer_mode=args.answer_mode,
                rerank=args.rerank,
                planner=args.planner,
            )
        if args.json:
            print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0
    baseline_path = repo / BASELINE_REL
    if not baseline_path.exists():
        log(
            "ERROR",
            "baseline не найден — выполните --mode baseline --write-baseline",
            path=BASELINE_REL,
        )
        return 1
    baseline = json.loads(read_text(baseline_path))
    baseline_payload = run_baseline(root, queries, budgets)
    if args.via_mcp:
        index_payload = run_index_via_mcp(
            root, queries, budgets, answer_mode=args.answer_mode, binary=args.via_mcp
        )
    else:
        index_payload = run_index(
            root,
            queries,
            budgets,
            answer_mode=args.answer_mode,
            rerank=args.rerank,
            planner=args.planner,
        )
    if args.json:
        print(
            json.dumps(
                {
                    "baseline": baseline_payload["aggregate"],
                    "index": index_payload["aggregate"],
                },
                ensure_ascii=False,
                indent=2,
            )
        )
    return compare(root, baseline, index_payload)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
