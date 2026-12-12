#!/usr/bin/env python3
"""Compile _data/*.yml into assets/data/game.json.

The browser makes exactly one request for game data. Everything the client
needs is precomputed here, including the full type effectiveness matrix, so
the JS never has to derive it.

Exits non-zero if validation fails, which is what makes CI a real gate.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import validate

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "data" / "game.json"


def effectiveness_matrix(types: list[dict]) -> dict[str, dict[str, float]]:
    """Expand `strong_against` into a full attacker -> defender lookup."""
    ids = [t["id"] for t in types]
    strong = {t["id"]: set(t.get("strong_against", [])) for t in types}
    matrix: dict[str, dict[str, float]] = {}
    for attacker in ids:
        row = {}
        for defender in ids:
            if defender in strong[attacker]:
                row[defender] = 2.0
            elif attacker in strong[defender]:
                row[defender] = 0.5
            else:
                row[defender] = 1.0
        matrix[attacker] = row
    return matrix


def build(data_dir: Path, out_path: Path) -> dict:
    data = validate.load(data_dir)
    errors = validate.run_all(data)
    if errors:
        for err in errors:
            print(f"error: {err}", file=sys.stderr)
        raise SystemExit(f"{len(errors)} validation error(s); refusing to build")

    payload = {
        "schema": 1,
        "version": validate.read_version(),
        "rules": data["rules"],
        "types": {t["id"]: t for t in data["types"]},
        "effectiveness": effectiveness_matrix(data["types"]),
        "moves": {m["id"]: m for m in data["moves"]},
        "dragons": {d["id"]: d for d in data["dragons"]},
        "stages": data["stages"],
        "quests": data["quests"],
        "dojo": data["dojo"],
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=1, sort_keys=True)
        handle.write("\n")
    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=validate.DATA_DIR)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()

    payload = build(args.data_dir, args.out)
    size = args.out.stat().st_size
    print(
        f"wrote {args.out.relative_to(ROOT)} "
        f"({size:,} bytes): {len(payload['dragons'])} dragons, "
        f"{len(payload['moves'])} moves, {len(payload['types'])} types"
    )


if __name__ == "__main__":
    main()
