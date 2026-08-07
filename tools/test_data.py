#!/usr/bin/env python3
"""TAP-compatible test suite for the content files.

Run directly (`python3 tools/test_data.py`) or under any TAP harness, e.g.
`prove -v --exec python3 tools/test_data.py`.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import build_data  # noqa: E402
import validate  # noqa: E402


class Tap:
    def __init__(self) -> None:
        self.n = 0
        self.failed = 0

    def plan(self, count: int) -> None:
        print(f"1..{count}")

    def ok(self, passed: bool, description: str, diagnostics: list[str] | None = None) -> None:
        self.n += 1
        status = "ok" if passed else "not ok"
        print(f"{status} {self.n} - {description}")
        if not passed:
            self.failed += 1
            for line in diagnostics or []:
                print(f"# {line}")


def main() -> int:
    tap = Tap()
    extra = 3
    tap.plan(len(validate.CHECKS) + extra)

    try:
        data = validate.load()
        tap.ok(True, "content files parse as YAML")
    except Exception as exc:  # noqa: BLE001
        tap.ok(False, "content files parse as YAML", [str(exc)])
        return 1

    for description, fn in validate.CHECKS:
        errors = fn(data)
        tap.ok(not errors, description, errors)

    matrix = build_data.effectiveness_matrix(data["types"])
    symmetric = [
        f"{a} vs {b} is {matrix[a][b]} but {b} vs {a} is {matrix[b][a]}"
        for a in matrix
        for b in matrix[a]
        if matrix[a][b] == 2.0 and matrix[b][a] != 0.5
    ]
    tap.ok(not symmetric, "effectiveness matrix is symmetric", symmetric)

    unused = sorted(
        {m["id"] for m in data["moves"]}
        - {e["move"] for d in data["dragons"] for e in d["learnset"]}
    )
    tap.ok(
        not unused,
        "every move is learnable by at least one dragon",
        [f"orphaned moves: {', '.join(unused)}"] if unused else [],
    )

    return 1 if tap.failed else 0


if __name__ == "__main__":
    sys.exit(main())
