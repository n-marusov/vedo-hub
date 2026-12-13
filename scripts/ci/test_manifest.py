#!/usr/bin/env python3
"""Self-test манифеста: неизменённая копия корпуса даёт тот же индекс,
изменение артефакта — другой. Ловит недетерминизм и слепоту --check."""

from __future__ import annotations

import json
import shutil
import sys
import tempfile
from pathlib import Path

from _common import default_root, fix_log
from spec_model import build_manifest


def render(manifest: dict) -> str:
    return json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"


def main() -> int:
    root = default_root()
    baseline = render(build_manifest(root))
    fix_log("test_manifest: baseline", bytes=len(baseline))
    with tempfile.TemporaryDirectory() as temp_dir:
        copy = Path(temp_dir) / "repo"
        shutil.copytree(root / "specs", copy / "specs")
        same = render(build_manifest(copy))
        if same != baseline:
            print("FAIL self-test: копия корпуса даёт другой манифест", file=sys.stderr)
            return 1
        artifacts = json.loads(baseline).get("artifacts") or []
        if artifacts:
            target = copy / artifacts[0]["path"]
            target.write_text(target.read_text(encoding="utf-8") + "\n# drift\n", encoding="utf-8")
        else:
            probe = copy / "specs/fun-req/REQ-FR-manifest-probe.yaml"
            probe.parent.mkdir(parents=True, exist_ok=True)
            probe.write_text(
                'id: REQ-FR-manifest-probe\n'
                'title: Probe\n'
                'status: proposed\n'
                'class: "to be"\n'
                'priority: P2\n',
                encoding="utf-8",
            )
        drifted = render(build_manifest(copy))
        if drifted == baseline:
            print("FAIL self-test: изменение артефакта не меняет манифест", file=sys.stderr)
            return 1
    print("OK self-test: копия стабильна, изменение артефакта детектируется")
    return 0


if __name__ == "__main__":
    sys.exit(main())
