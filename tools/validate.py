"""Validation rules for the Dragon Tamer content files.

Every check is a function taking the loaded data dict and returning a list of
error strings. An empty list means the check passed. Both the build script and
the TAP test suite consume this module, so a rule only has to be written once.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Callable

import yaml

DATA_DIR = Path(__file__).resolve().parent.parent / "_data"

FILES = {
    "types": "types.yml",
    "moves": "moves.yml",
    "dragons": "dragons.yml",
    "stages": "stages.yml",
    "quests": "quests.yml",
    "rules": "rules.yml",
}

VALID_EFFECTS = {"none", "recoil", "drain", "multi", "sure_hit", "confuse"}
VALID_EYES = {"soft", "slit", "glow"}


def load(data_dir: Path = DATA_DIR) -> dict[str, Any]:
    """Read every content file into one dict keyed by the name above."""
    out: dict[str, Any] = {}
    for key, filename in FILES.items():
        path = data_dir / filename
        with path.open(encoding="utf-8") as handle:
            out[key] = yaml.safe_load(handle)
    return out


def check_unique_ids(data: dict[str, Any]) -> list[str]:
    errors = []
    for key in ("types", "moves", "dragons", "stages", "quests"):
        seen: set[str] = set()
        for row in data[key]:
            ident = row.get("id")
            if not ident:
                errors.append(f"{key}: a row is missing an id")
            elif ident in seen:
                errors.append(f"{key}: duplicate id {ident!r}")
            seen.add(ident)
    return errors


def check_type_references(data: dict[str, Any]) -> list[str]:
    known = {t["id"] for t in data["types"]}
    errors = []
    for t in data["types"]:
        for other in t.get("strong_against", []):
            if other not in known:
                errors.append(f"type {t['id']}: unknown strong_against {other!r}")
            if other == t["id"]:
                errors.append(f"type {t['id']}: is strong against itself")
    for m in data["moves"]:
        if m.get("type") not in known:
            errors.append(f"move {m.get('id')}: unknown type {m.get('type')!r}")
    for d in data["dragons"]:
        if d.get("type") not in known:
            errors.append(f"dragon {d.get('id')}: unknown type {d.get('type')!r}")
    return errors


def check_move_fields(data: dict[str, Any]) -> list[str]:
    errors = []
    for m in data["moves"]:
        if m.get("effect") not in VALID_EFFECTS:
            errors.append(f"move {m.get('id')}: bad effect {m.get('effect')!r}")
        if not 0 <= m.get("power", -1) <= 200:
            errors.append(f"move {m.get('id')}: power out of range")
        if not 1 <= m.get("accuracy", 0) <= 100:
            errors.append(f"move {m.get('id')}: accuracy out of range")
    return errors


def check_learnsets(data: dict[str, Any]) -> list[str]:
    """A dragon may only learn moves of its own type, and must be able to
    fight the moment it hatches."""
    moves = {m["id"]: m for m in data["moves"]}
    errors = []
    for d in data["dragons"]:
        entries = d.get("learnset", [])
        if not entries:
            errors.append(f"dragon {d['id']}: empty learnset")
            continue
        ages = [e.get("age") for e in entries]
        if min(ages) != 1:
            errors.append(f"dragon {d['id']}: no move learnable at age 1")
        if ages != sorted(ages):
            errors.append(f"dragon {d['id']}: learnset is not sorted by age")
        for entry in entries:
            move = moves.get(entry.get("move"))
            if move is None:
                errors.append(f"dragon {d['id']}: unknown move {entry.get('move')!r}")
            elif move["type"] != d["type"]:
                errors.append(
                    f"dragon {d['id']}: learns {move['id']!r} "
                    f"({move['type']}) but is {d['type']}"
                )
    return errors


def check_starters(data: dict[str, Any]) -> list[str]:
    starters = [d for d in data["dragons"] if d.get("starter")]
    errors = []
    if len(starters) != 4:
        errors.append(f"expected 4 starters, found {len(starters)}")
    types = [d["type"] for d in starters]
    if len(set(types)) != len(types):
        errors.append(f"starters must all be different types, got {types}")
    return errors


def check_stages(data: dict[str, Any]) -> list[str]:
    stages = data["stages"]
    errors = []
    ages = [s.get("min_age") for s in stages]
    if ages and ages[0] != 0:
        errors.append("first stage must start at age 0")
    if ages != sorted(ages):
        errors.append("stages must be ordered by min_age")
    if len(set(ages)) != len(ages):
        errors.append("two stages share a min_age")
    for s in stages:
        render = s.get("render", {})
        if render.get("eye") not in VALID_EYES:
            errors.append(f"stage {s.get('id')}: bad eye {render.get('eye')!r}")
        for field in ("scale", "head", "neck", "wing", "horn"):
            if not isinstance(render.get(field), (int, float)):
                errors.append(f"stage {s.get('id')}: missing render.{field}")
    return errors


def check_rules_consistency(data: dict[str, Any]) -> list[str]:
    rules = data["rules"]
    stages = {s["id"]: s for s in data["stages"]}
    errors = []
    if "adult" in stages and stages["adult"]["min_age"] != rules["adult_age"]:
        errors.append("rules.adult_age disagrees with the adult stage min_age")
    if "grandbeast" in stages and stages["grandbeast"]["min_age"] != rules["grandbeast_age"]:
        errors.append("rules.grandbeast_age disagrees with the grandbeast stage min_age")
    if rules["growth"]["ceiling_without_rite"] != rules["adult_age"]:
        errors.append("the meat ceiling should sit exactly at adult age")
    return errors


def check_quests(data: dict[str, Any]) -> list[str]:
    known_checks = {"fed_an_adult", "taught_starter_move", "four_distinct_types"}
    errors = []
    for q in data["quests"]:
        if q.get("check") not in known_checks:
            errors.append(f"quest {q.get('id')}: unimplemented check {q.get('check')!r}")
    if len(data["quests"]) != 3:
        errors.append(f"expected 3 quests, found {len(data['quests'])}")
    return errors


CHECKS: list[tuple[str, Callable[[dict[str, Any]], list[str]]]] = [
    ("ids are unique within each file", check_unique_ids),
    ("every type reference resolves", check_type_references),
    ("move fields are in range", check_move_fields),
    ("learnsets are type-correct and hatchable", check_learnsets),
    ("there are four starters of four types", check_starters),
    ("stages tile the age range cleanly", check_stages),
    ("rules agree with stage boundaries", check_rules_consistency),
    ("quests map to implemented checks", check_quests),
]


def run_all(data: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    for _, fn in CHECKS:
        errors.extend(fn(data))
    return errors
