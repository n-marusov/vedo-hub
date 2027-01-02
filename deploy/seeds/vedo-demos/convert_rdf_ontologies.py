#!/usr/bin/env python3
"""Convert pinned Brick and QUDT RDF releases into VEDO seed ontology JSON.

The dev seed runs in a Node-only container, so Brick (Turtle) and QUDT
(Turtle) are converted here into the normalized `{classes, properties,
individuals}` shape consumed by `deploy/seeds/dev/seed.mjs`.

Usage (from the repository root):

    uv run --with rdflib python deploy/seeds/vedo-demos/convert_rdf_ontologies.py

Sources and licenses:
- Brick Schema v1.5.0 (Brick-only.ttl), BSD-3-Clause,
  https://github.com/BrickSchema/Brick/releases/tag/v1.5.0
- QUDT v3.5.5 (schema + unit/quantitykind/dimensionvector/constant/prefix
  vocabularies), CC BY 4.0, https://qudt.org/ + https://github.com/qudt/qudt-public-repo
"""

from __future__ import annotations

import html
import json
import re
import tempfile
import urllib.request
from pathlib import Path

from rdflib import Graph, Literal, Namespace, RDF, RDFS, OWL, URIRef

OUT_DIR = Path(__file__).resolve().parent

BRICK_VERSION = "1.5.0"
BRICK_URL = (
    "https://github.com/BrickSchema/Brick/releases/download/v1.5.0/Brick-only.ttl"
)
QUDT_VERSION = "3.5.5"
QUDT_BASE = (
    "https://raw.githubusercontent.com/qudt/qudt-public-repo/v3.5.5/src/main/rdf/"
)
QUDT_FILES = [
    "schema/SCHEMA_QUDT.ttl",
    "schema/SCHEMA_QUDT-DATATYPE.ttl",
    "vocab/unit/VOCAB_QUDT-UNITS-ALL.ttl",
    "vocab/quantitykinds/VOCAB_QUDT-QUANTITY-KINDS-ALL.ttl",
    "vocab/dimensionvectors/VOCAB_QUDT-DIMENSION-VECTORS.ttl",
    "vocab/constants/VOCAB_QUDT-CONSTANTS.ttl",
    "vocab/prefixes/VOCAB_QUDT-PREFIXES.ttl",
]

BRICK = Namespace("https://brickschema.org/schema/Brick#")
BRICK_TAG = Namespace("https://brickschema.org/schema/BrickTag#")
QUDT = Namespace("http://qudt.org/schema/qudt/")
UNIT = Namespace("http://qudt.org/vocab/unit/")
QUANTITY_KIND = Namespace("http://qudt.org/vocab/quantitykind/")
DIMENSION_VECTOR = Namespace("http://qudt.org/vocab/dimensionvector/")
CONSTANT = Namespace("http://qudt.org/vocab/constant/")
PREFIX = Namespace("http://qudt.org/vocab/prefix/")
SKOS = Namespace("http://www.w3.org/2004/02/skos/core#")
DCTERMS = Namespace("http://purl.org/dc/terms/")
XSD = Namespace("http://www.w3.org/2001/XMLSchema#")

PREFIX_MAP = {
    str(QUDT): "qudt:",
    str(UNIT): "unit:",
    str(QUANTITY_KIND): "quantitykind:",
    str(DIMENSION_VECTOR): "dimensionvector:",
    str(CONSTANT): "constant:",
    str(PREFIX): "prefix:",
    str(BRICK): "brick:",
    str(BRICK_TAG): "tag:",
    str(SKOS): "skos:",
    str(DCTERMS): "dcterms:",
    "http://purl.org/dc/elements/1.1/": "dc:",
    str(XSD): "xsd:",
    str(RDFS): "rdfs:",
    str(OWL): "owl:",
    str(RDF): "rdf:",
}


def fetch(url: str, destination: Path) -> None:
    request = urllib.request.Request(url, headers={"User-Agent": "vedo-seed-converter"})
    with urllib.request.urlopen(request, timeout=120) as response:
        destination.write_bytes(response.read())


def local_id(uri: URIRef | str) -> str:
    value = str(uri)
    for namespace, prefix in PREFIX_MAP.items():
        if value.startswith(namespace):
            return prefix + value[len(namespace) :]
    return value


def local_name(uri: URIRef | str) -> str:
    value = str(uri).rstrip("/#")
    return re.split(r"[#/]", value)[-1]


def labelize(name: str) -> str:
    spaced = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", " ", name)
    spaced = spaced.replace("_", " ").replace("-", " ")
    return re.sub(r"\s+", " ", spaced).strip() or name


def clean_text(value: str) -> str:
    text = html.unescape(re.sub(r"<[^>]+>", " ", value))
    return re.sub(r"\s+", " ", text).strip()


def pick_literal(graph: Graph, subject, predicates) -> str | None:
    candidates: list[tuple[int, str]] = []
    for predicate in predicates:
        for obj in graph.objects(subject, predicate):
            if not isinstance(obj, Literal):
                continue
            text = clean_text(str(obj))
            if not text:
                continue
            lang = (obj.language or "").lower()
            rank = 0 if lang in ("", "en") else 1
            if text not in [item[1] for item in candidates]:
                candidates.append((rank, text))
    if not candidates:
        return None
    candidates.sort(key=lambda item: item[0])
    return candidates[0][1]


def xsd_type_of(literal: Literal) -> str | None:
    datatype = literal.datatype
    if datatype is None:
        return None
    value = str(datatype)
    if value.startswith(str(XSD)):
        suffix = value[len(str(XSD)) :]
        return {"decimal": "float"}.get(suffix, suffix)
    return None


def literal_value(literal: Literal) -> str:
    if isinstance(literal.toPython(), bool):
        return "true" if literal.toPython() else "false"
    return str(literal)


def add_property(properties: dict[str, dict], prop_id: str, label: str, prop_type: str):
    if prop_id in properties:
        return
    properties[prop_id] = {
        "id": prop_id,
        "label": labelize(label),
        "type": prop_type,
        "domains": [],
        "ranges": [],
    }


def add_annotation(target: dict, property_iri: str, value: str):
    annotations = target.setdefault("annotations", [])
    record = {"propertyIri": property_iri, "value": value}
    if record not in annotations:
        annotations.append(record)


def is_deprecated(graph: Graph, subject, extra_predicate=None) -> bool:
    for predicate in (OWL.deprecated, extra_predicate):
        if predicate is None:
            continue
        for obj in graph.objects(subject, predicate):
            if str(obj).lower() == "true":
                return True
    return False


def class_depth(
    class_id: str, parents: dict[str, list[str]], cache: dict[str, int]
) -> int:
    if class_id in cache:
        return cache[class_id]
    parent_list = parents.get(class_id, [])
    if not parent_list:
        cache[class_id] = 0
        return 0
    depth = 1 + max(class_depth(parent, parents, cache) for parent in parent_list)
    cache[class_id] = depth
    return depth


def convert_brick(graph: Graph) -> dict:
    class_uris = {
        c
        for c in graph.subjects(RDF.type, OWL.Class)
        if str(c).startswith(str(BRICK)) and not is_deprecated(graph, c)
    }
    class_ids = {uri: local_id(uri) for uri in class_uris}

    tag_uris = {
        t
        for t in graph.subjects(RDF.type, BRICK.Tag)
        if str(t).startswith(str(BRICK_TAG)) and not is_deprecated(graph, t)
    }
    tag_ids = {uri: local_id(uri) for uri in tag_uris}
    substance_uris = {
        s
        for s in graph.subjects(RDF.type, BRICK.Substance)
        if str(s).startswith(str(BRICK)) and not is_deprecated(graph, s)
    }
    quantity_uris = {
        q
        for q in graph.subjects(RDF.type, BRICK.Quantity)
        if str(q).startswith(str(BRICK)) and not is_deprecated(graph, q)
    }

    classes = []
    for uri in sorted(class_uris, key=lambda item: str(item)):
        label = pick_literal(graph, uri, [RDFS.label]) or labelize(local_name(uri))
        comment = pick_literal(
            graph, uri, [SKOS.definition, RDFS.comment, DCTERMS.description]
        )
        parents = [
            class_ids[parent]
            for parent in graph.objects(uri, RDFS.subClassOf)
            if isinstance(parent, URIRef) and parent in class_ids and parent != uri
        ]
        cls = {"id": class_ids[uri], "label": label}
        if comment:
            cls["comment"] = comment
        if parents:
            cls["parents"] = sorted(set(parents))
        for tag in graph.objects(uri, BRICK.hasAssociatedTag):
            if tag in tag_ids:
                add_annotation(cls, str(BRICK) + "hasAssociatedTag", tag_ids[tag])
        for quantity in graph.objects(uri, BRICK.hasQuantity):
            if quantity in quantity_uris:
                add_annotation(
                    cls, str(BRICK) + "hasQuantity", "quantity:" + local_name(quantity)
                )
        for substance in graph.objects(uri, BRICK.hasSubstance):
            if substance in substance_uris:
                add_annotation(
                    cls,
                    str(BRICK) + "hasSubstance",
                    "substance:" + local_name(substance),
                )
        classes.append(cls)

    property_uris = set()
    for predicate in (
        OWL.ObjectProperty,
        OWL.DatatypeProperty,
        BRICK.EntityProperty,
        BRICK.Relationship,
    ):
        property_uris.update(
            p
            for p in graph.subjects(RDF.type, predicate)
            if str(p).startswith(str(BRICK)) and not is_deprecated(graph, p)
        )

    properties: dict[str, dict] = {}
    for uri in sorted(property_uris, key=lambda item: str(item)):
        prop_id = local_id(uri)
        types = set(graph.objects(uri, RDF.type))
        prop_type = "datatype" if OWL.DatatypeProperty in types else "object"
        label = pick_literal(graph, uri, [RDFS.label]) or labelize(local_name(uri))
        comment = pick_literal(
            graph, uri, [SKOS.definition, RDFS.comment, DCTERMS.description]
        )
        prop = {
            "id": prop_id,
            "label": label,
            "type": prop_type,
            "domains": sorted(
                {
                    class_ids[domain]
                    for domain in graph.objects(uri, RDFS.domain)
                    if domain in class_ids
                }
            ),
            "ranges": sorted(
                {
                    class_ids[range_class]
                    for range_class in graph.objects(uri, RDFS.range)
                    if range_class in class_ids
                }
            ),
        }
        if comment:
            prop["comment"] = comment
        if prop_type == "datatype":
            for range_class in graph.objects(uri, RDFS.range):
                if str(range_class).startswith(str(XSD)):
                    prop["xsdType"] = str(range_class)[len(str(XSD)) :]
        characteristics = {}
        if OWL.FunctionalProperty in types:
            characteristics["functional"] = True
        if OWL.InverseFunctionalProperty in types:
            characteristics["inverse_functional"] = True
        if OWL.TransitiveProperty in types:
            characteristics["transitive"] = True
        if OWL.SymmetricProperty in types:
            characteristics["symmetric"] = True
        if characteristics:
            prop["characteristics"] = characteristics
        properties[prop_id] = prop

    # Annotation properties used to carry Brick class relations as literals.
    for predicate in (BRICK.hasAssociatedTag, BRICK.hasQuantity, BRICK.hasSubstance):
        add_property(
            properties, local_id(predicate), local_name(predicate), "annotation"
        )

    individuals = []
    for uri in sorted(tag_uris, key=lambda item: str(item)):
        individuals.append(
            {
                "id": tag_ids[uri],
                "classId": "brick:Tag",
                "label": pick_literal(graph, uri, [RDFS.label])
                or labelize(local_name(uri)),
            }
        )
    for uri in sorted(substance_uris, key=lambda item: str(item)):
        item = {
            "id": "substance:" + local_name(uri),
            "classId": "brick:Substance",
            "label": pick_literal(graph, uri, [RDFS.label])
            or labelize(local_name(uri)),
        }
        comment = pick_literal(graph, uri, [SKOS.definition, RDFS.comment])
        if comment:
            item["comment"] = comment
        individuals.append(item)
    for uri in sorted(quantity_uris, key=lambda item: str(item)):
        item = {
            "id": "quantity:" + local_name(uri),
            "classId": "brick:Quantity",
            "label": pick_literal(graph, uri, [RDFS.label])
            or labelize(local_name(uri)),
        }
        comment = pick_literal(graph, uri, [SKOS.definition, RDFS.comment])
        if comment:
            item["comment"] = comment
        individuals.append(item)

    return {
        "name": "Brick",
        "revision": f"brick-{BRICK_VERSION}",
        "source": "https://github.com/BrickSchema/Brick/releases/tag/v1.5.0",
        "license": "BSD-3-Clause",
        "classes": classes,
        "properties": sorted(properties.values(), key=lambda item: item["id"]),
        "individuals": individuals,
    }


QUDT_SKIP_PREDICATES = {
    RDF.type,
    RDFS.label,
    RDFS.comment,
    SKOS.prefLabel,
    DCTERMS.description,
    OWL.deprecated,
    QUDT.deprecated,
    QUDT.deprecatedInVersion,
    QUDT.isDefinedBy,
    RDFS.isDefinedBy,
    QUDT.deprecationMitigationMessage,
    DCTERMS.isReplacedBy,
    QUDT.informativeReference,
    QUDT.isoNormativeReference,
    RDFS.seeAlso,
    SKOS.closeMatch,
    SKOS.exactMatch,
    SKOS.related,
    QUDT.wikidataMatch,
    QUDT.dbpediaMatch,
    QUDT.plainTextDescription,
}

QUDT_SKIP_NAMES = {
    "informativeReference",
    "isoNormativeReference",
    "seeAlso",
    "closeMatch",
    "exactMatch",
    "related",
    "wikidataMatch",
    "dbpediaMatch",
    "plainTextDescription",
}


def convert_qudt(graph: Graph) -> dict:
    class_uris = {
        c
        for c in graph.subjects(RDF.type, OWL.Class)
        if str(c).startswith(str(QUDT)) and not is_deprecated(graph, c, QUDT.deprecated)
    }
    class_ids = {uri: local_id(uri) for uri in class_uris}

    parent_map: dict[str, list[str]] = {}
    classes = []
    for uri in sorted(class_uris, key=lambda item: str(item)):
        label = pick_literal(graph, uri, [RDFS.label, SKOS.prefLabel]) or labelize(
            local_name(uri)
        )
        comment = pick_literal(
            graph,
            uri,
            [SKOS.definition, RDFS.comment, DCTERMS.description, QUDT.description],
        )
        parents = [
            class_ids[parent]
            for parent in graph.objects(uri, RDFS.subClassOf)
            if isinstance(parent, URIRef) and parent in class_ids and parent != uri
        ]
        cls = {"id": class_ids[uri], "label": label}
        if comment:
            cls["comment"] = comment
        if parents:
            cls["parents"] = sorted(set(parents))
            parent_map[class_ids[uri]] = sorted(set(parents))
        for alt in graph.objects(uri, SKOS.altLabel):
            if isinstance(alt, Literal):
                add_annotation(cls, str(SKOS) + "altLabel", clean_text(str(alt)))
        classes.append(cls)

    property_uris = set()
    for predicate in (OWL.ObjectProperty, OWL.DatatypeProperty, OWL.AnnotationProperty):
        property_uris.update(
            p
            for p in graph.subjects(RDF.type, predicate)
            if str(p).startswith(str(QUDT))
            and not is_deprecated(graph, p, QUDT.deprecated)
        )

    properties: dict[str, dict] = {}
    for uri in sorted(property_uris, key=lambda item: str(item)):
        prop_id = local_id(uri)
        types = set(graph.objects(uri, RDF.type))
        if OWL.ObjectProperty in types:
            prop_type = "object"
        elif OWL.DatatypeProperty in types:
            prop_type = "datatype"
        else:
            prop_type = "annotation"
        label = pick_literal(graph, uri, [RDFS.label, SKOS.prefLabel]) or labelize(
            local_name(uri)
        )
        comment = pick_literal(
            graph,
            uri,
            [SKOS.definition, RDFS.comment, DCTERMS.description, QUDT.description],
        )
        prop = {
            "id": prop_id,
            "label": label,
            "type": prop_type,
            "domains": sorted(
                {
                    class_ids[domain]
                    for domain in graph.objects(uri, RDFS.domain)
                    if domain in class_ids
                }
            ),
            "ranges": sorted(
                {
                    class_ids[range_class]
                    for range_class in graph.objects(uri, RDFS.range)
                    if range_class in class_ids
                }
            ),
        }
        if comment:
            prop["comment"] = comment
        if prop_type == "datatype":
            for range_class in graph.objects(uri, RDFS.range):
                if str(range_class).startswith(str(XSD)):
                    prop["xsdType"] = str(range_class)[len(str(XSD)) :]
        characteristics = {}
        if OWL.FunctionalProperty in types:
            characteristics["functional"] = True
        if OWL.InverseFunctionalProperty in types:
            characteristics["inverse_functional"] = True
        if OWL.TransitiveProperty in types:
            characteristics["transitive"] = True
        if OWL.SymmetricProperty in types:
            characteristics["symmetric"] = True
        if characteristics:
            prop["characteristics"] = characteristics
        for alt in graph.objects(uri, SKOS.altLabel):
            if isinstance(alt, Literal):
                add_annotation(prop, str(SKOS) + "altLabel", clean_text(str(alt)))
        properties[prop_id] = prop

    def is_qudt_deprecated(subject) -> bool:
        return is_deprecated(graph, subject, QUDT.deprecated)

    def choose_class(types, fallback: str) -> str:
        candidates = [class_ids[t] for t in types if t in class_ids]
        if not candidates:
            return fallback
        cache: dict[str, int] = {}
        return sorted(
            candidates, key=lambda item: (-class_depth(item, parent_map, cache), item)
        )[0]

    def build_individual(uri: URIRef, class_id: str) -> dict:
        item = {
            "id": local_id(uri),
            "classId": class_id,
            "label": pick_literal(graph, uri, [RDFS.label, SKOS.prefLabel])
            or labelize(local_name(uri)),
        }
        comment = pick_literal(
            graph,
            uri,
            [DCTERMS.description, QUDT.description, RDFS.comment, SKOS.definition],
        )
        if comment:
            item["comment"] = comment

        literals = []
        refs = []
        seen_literals = set()
        seen_refs = set()
        for predicate, obj in graph.predicate_objects(uri):
            if predicate in QUDT_SKIP_PREDICATES:
                continue
            name = local_name(predicate)
            if name in QUDT_SKIP_NAMES:
                continue
            prop_id = local_id(predicate)
            if isinstance(obj, Literal):
                value = literal_value(obj)
                key = (prop_id, value)
                if key in seen_literals:
                    continue
                seen_literals.add(key)
                literal_item = {"propertyId": prop_id, "value": value}
                xsd_type = xsd_type_of(obj)
                if xsd_type:
                    literal_item["xsdType"] = xsd_type
                literals.append(literal_item)
                if prop_id not in properties:
                    add_property(properties, prop_id, name, "annotation")
            elif isinstance(obj, URIRef):
                target_id = local_id(obj)
                if target_id in individual_ids:
                    key = (prop_id, target_id)
                    if key in seen_refs:
                        continue
                    seen_refs.add(key)
                    refs.append({"propertyId": prop_id, "targetId": target_id})
                    if prop_id not in properties:
                        add_property(properties, prop_id, name, "object")
        if literals:
            item["literals"] = literals
        if refs:
            item["refs"] = refs
        return item

    unit_uris = {
        s
        for s in graph.subjects(RDF.type, QUDT.Unit)
        if str(s).startswith(str(UNIT)) and not is_qudt_deprecated(s)
    }
    unit_uris.update(
        s
        for s in graph.subjects(RDF.type, QUDT.DerivedUnit)
        if str(s).startswith(str(UNIT)) and not is_qudt_deprecated(s)
    )
    unit_uris.update(
        s
        for s in graph.subjects()
        if str(s).startswith(str(UNIT))
        and not is_qudt_deprecated(s)
        and any(str(o).startswith(str(QUDT)) for o in graph.objects(s, RDF.type))
    )
    quantity_kind_uris = {
        s
        for s in graph.subjects(RDF.type, QUDT.QuantityKind)
        if str(s).startswith(str(QUANTITY_KIND)) and not is_qudt_deprecated(s)
    }
    dimension_vector_uris = {
        s
        for s in graph.subjects()
        if str(s).startswith(str(DIMENSION_VECTOR)) and not is_qudt_deprecated(s)
    }
    prefix_uris = {
        s
        for s in graph.subjects()
        if str(s).startswith(str(PREFIX)) and not is_qudt_deprecated(s)
    }
    constant_uris = {
        s
        for s in graph.subjects()
        if str(s).startswith(str(CONSTANT)) and not is_qudt_deprecated(s)
    }

    individual_ids: set[str] = set()
    for uri in (
        unit_uris
        | quantity_kind_uris
        | dimension_vector_uris
        | prefix_uris
        | constant_uris
    ):
        individual_ids.add(local_id(uri))

    individuals = []
    for uri in sorted(unit_uris, key=lambda item: str(item)):
        class_id = choose_class(graph.objects(uri, RDF.type), "qudt:Unit")
        individuals.append(build_individual(uri, class_id))
    for uri in sorted(quantity_kind_uris, key=lambda item: str(item)):
        individuals.append(build_individual(uri, "qudt:QuantityKind"))
    for uri in sorted(dimension_vector_uris, key=lambda item: str(item)):
        class_id = choose_class(
            graph.objects(uri, RDF.type), "qudt:QuantityKindDimensionVector"
        )
        individuals.append(build_individual(uri, class_id))
    for uri in sorted(prefix_uris, key=lambda item: str(item)):
        class_id = choose_class(graph.objects(uri, RDF.type), "qudt:Prefix")
        individuals.append(build_individual(uri, class_id))
    for uri in sorted(constant_uris, key=lambda item: str(item)):
        class_id = choose_class(graph.objects(uri, RDF.type), "qudt:PhysicalConstant")
        individuals.append(build_individual(uri, class_id))

    # Annotation property used for QUDT alt labels.
    add_property(properties, "skos:altLabel", "altLabel", "annotation")

    return {
        "name": "QUDT",
        "revision": f"qudt-{QUDT_VERSION}",
        "source": "https://github.com/qudt/qudt-public-repo/releases/tag/v3.5.5",
        "license": "CC BY 4.0",
        "classes": classes,
        "properties": sorted(properties.values(), key=lambda item: item["id"]),
        "individuals": individuals,
    }


def validate(ontology: dict, label: str) -> None:
    class_ids = {c["id"] for c in ontology["classes"]}
    property_ids = {p["id"] for p in ontology["properties"]}
    individual_ids = {i["id"] for i in ontology["individuals"]}
    errors = []
    for cls in ontology["classes"]:
        for parent in cls.get("parents", []):
            if parent not in class_ids:
                errors.append(f"{label}: class {cls['id']} has missing parent {parent}")
    for prop in ontology["properties"]:
        for domain in prop.get("domains", []):
            if domain not in class_ids:
                errors.append(
                    f"{label}: property {prop['id']} has missing domain {domain}"
                )
        for range_id in prop.get("ranges", []):
            if range_id not in class_ids:
                errors.append(
                    f"{label}: property {prop['id']} has missing range {range_id}"
                )
    for individual in ontology["individuals"]:
        if individual["classId"] not in class_ids:
            errors.append(
                f"{label}: individual {individual['id']} has missing class {individual['classId']}"
            )
        for literal in individual.get("literals", []):
            if literal["propertyId"] not in property_ids:
                errors.append(
                    f"{label}: individual {individual['id']} literal uses missing property {literal['propertyId']}"
                )
        for ref in individual.get("refs", []):
            if ref["propertyId"] not in property_ids:
                errors.append(
                    f"{label}: individual {individual['id']} ref uses missing property {ref['propertyId']}"
                )
            if ref["targetId"] not in individual_ids:
                errors.append(
                    f"{label}: individual {individual['id']} ref targets missing {ref['targetId']}"
                )
    if errors:
        raise SystemExit("\n".join(errors[:40]) + f"\n... {len(errors)} errors")
    stats = {
        "classes": len(ontology["classes"]),
        "properties": len(ontology["properties"]),
        "individuals": len(ontology["individuals"]),
        "class_parent_edges": sum(
            len(c.get("parents", [])) for c in ontology["classes"]
        ),
        "class_annotations": sum(
            len(c.get("annotations", [])) for c in ontology["classes"]
        ),
        "property_annotations": sum(
            len(p.get("annotations", [])) for p in ontology["properties"]
        ),
        "individual_literals": sum(
            len(i.get("literals", [])) for i in ontology["individuals"]
        ),
        "individual_refs": sum(len(i.get("refs", [])) for i in ontology["individuals"]),
    }
    print(f"{label}: {stats}")


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="vedo-rdf-") as tmp:
        tmp_dir = Path(tmp)
        brick_path = tmp_dir / "Brick-only.ttl"
        print(f"Downloading Brick v{BRICK_VERSION}...")
        fetch(BRICK_URL, brick_path)
        brick_graph = Graph()
        brick_graph.parse(brick_path, format="turtle")
        brick = convert_brick(brick_graph)
        validate(brick, "brick")
        write_json(OUT_DIR / "brick.json", brick)

        qudt_graph = Graph()
        for relative in QUDT_FILES:
            destination = tmp_dir / Path(relative).name
            print(f"Downloading QUDT v{QUDT_VERSION}: {relative}")
            fetch(QUDT_BASE + relative, destination)
            qudt_graph.parse(destination, format="turtle")
        qudt = convert_qudt(qudt_graph)
        validate(qudt, "qudt")
        write_json(OUT_DIR / "qudt.json", qudt)


def write_json(path: Path, payload: dict) -> None:
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text + "\n", encoding="utf-8")
    print(f"Wrote {path} ({len(text.encode('utf-8')) / 1024:.0f} KiB)")


if __name__ == "__main__":
    main()
