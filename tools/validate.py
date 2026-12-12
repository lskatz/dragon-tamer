"""Validation rules for the Dragon Tamer content files.

Every check is a function taking the loaded data dict and returning a list of
error strings. An empty list means the check passed. Both the build script and
the TAP test suite consume this module, so a rule only has to be written once.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Callable

import yaml

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "_data"
VERSION_FILE = ROOT / "VERSION"

FILES = {
    "types": "types.yml",
    "moves": "moves.yml",
    "dragons": "dragons.yml",
    "stages": "stages.yml",
    "quests": "quests.yml",
    "rules": "rules.yml",
    "dojo": "dojo.yml",
}

VALID_EFFECTS = {"none", "recoil", "drain", "multi", "sure_hit", "confuse"}
VALID_EYES = {"soft", "slit", "glow"}
VALID_SHOWS = {"mentor", "starter", "moves", "types", "keys"}
SCRIPT_SECTIONS = (
    "welcome", "chosen", "returning", "moves", "types",
    "practice", "practice_won", "world", "titan", "graduate",
)
PLACEHOLDERS = {
    "master", "school", "mentor", "titan_age", "ceiling", "win_meat", "loss_meat",
    "dragon", "type", "a_type", "first_move", "sparring", "sparring_type",
}
PLACEHOLDER = re.compile(r"\{(\w+)\}")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
SEMVER = re.compile(r"^\d+\.\d+\.\d+$")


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
    for d in starters:
        if d.get("mentor"):
            errors.append(f"dragon {d['id']}: a mentor dragon cannot be a starter")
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
        for field in ("plates", "runes"):
            if field in render and not isinstance(render[field], bool):
                errors.append(f"stage {s.get('id')}: render.{field} must be true or false")
    return errors


def check_rules_consistency(data: dict[str, Any]) -> list[str]:
    rules = data["rules"]
    stages = {s["id"]: s for s in data["stages"]}
    errors = []
    if "adult" in stages and stages["adult"]["min_age"] != rules["adult_age"]:
        errors.append("rules.adult_age disagrees with the adult stage min_age")
    if "grandbeast" in stages and stages["grandbeast"]["min_age"] != rules["grandbeast_age"]:
        errors.append("rules.grandbeast_age disagrees with the grandbeast stage min_age")
    if "titan" not in stages:
        errors.append("there is no titan stage")
    elif stages["titan"]["min_age"] != rules["titan_age"]:
        errors.append("rules.titan_age disagrees with the titan stage min_age")
    if rules["titan_age"] <= rules["grandbeast_age"]:
        errors.append("rules.titan_age must come after grandbeast_age")
    if not rules.get("titan_stat_bonus", 0) >= 1:
        errors.append("rules.titan_stat_bonus must be at least 1")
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


def check_mentors(data: dict[str, Any]) -> list[str]:
    """Mentor dragons are display-only: they need a full palette if they
    override one, and the dojo must point at one of them."""
    errors = []
    dragons = {d["id"]: d for d in data["dragons"]}
    for d in data["dragons"]:
        palette = d.get("palette")
        if palette is None:
            continue
        if not d.get("mentor"):
            errors.append(f"dragon {d['id']}: only mentor dragons may override the palette")
        for field in ("body", "light", "accent"):
            if not HEX.match(str(palette.get(field, ""))):
                errors.append(f"dragon {d['id']}: palette.{field} must be a #rrggbb colour")
        if "glow" in palette and not HEX.match(str(palette["glow"])):
            errors.append(f"dragon {d['id']}: palette.glow must be a #rrggbb colour")
    mentor = dragons.get(data["dojo"].get("mentor_dragon"))
    if mentor is None:
        errors.append("dojo.mentor_dragon is not a known dragon")
    elif not mentor.get("mentor"):
        errors.append(f"dojo.mentor_dragon {mentor['id']!r} is not marked mentor: true")
    return errors


def check_dojo(data: dict[str, Any]) -> list[str]:
    dojo = data["dojo"]
    dragons = {d["id"]: d for d in data["dragons"]}
    strong = {t["id"]: set(t.get("strong_against", [])) for t in data["types"]}
    starter_types = {d["type"] for d in data["dragons"] if d.get("starter")}
    errors = []

    for field in ("master", "school"):
        if not isinstance(dojo.get(field), str) or not dojo[field].strip():
            errors.append(f"dojo.{field} is missing")

    quiz = dojo.get("quiz") or []
    if not quiz:
        errors.append("dojo.quiz has no questions")
    picked: set[str] = set()
    for n, q in enumerate(quiz, 1):
        answers = q.get("answers") or []
        if not q.get("ask"):
            errors.append(f"dojo.quiz question {n}: missing ask")
        if len(answers) < 2:
            errors.append(f"dojo.quiz question {n}: needs at least two answers")
        for a in answers:
            if a.get("type") not in starter_types:
                errors.append(f"dojo.quiz question {n}: {a.get('type')!r} is not a starter type")
            if not a.get("text"):
                errors.append(f"dojo.quiz question {n}: an answer has no text")
            picked.add(a.get("type"))
    for t in sorted(starter_types - picked):
        errors.append(f"dojo.quiz: no answer leads to the {t} starter")

    sparring = dojo.get("sparring") or {}
    for t in sorted(starter_types - set(sparring)):
        errors.append(f"dojo.sparring: no sparring dragon for {t}")
    for t, dragon_id in sparring.items():
        d = dragons.get(dragon_id)
        if d is None:
            errors.append(f"dojo.sparring.{t}: unknown dragon {dragon_id!r}")
        elif d.get("mentor"):
            errors.append(f"dojo.sparring.{t}: cannot spar against a mentor dragon")
        elif d["type"] not in strong.get(t, set()):
            errors.append(f"dojo.sparring.{t}: {t} is not strong against {d['type']}")

    script = dojo.get("script") or {}
    for section in SCRIPT_SECTIONS:
        pages = script.get(section)
        if not pages:
            errors.append(f"dojo.script.{section} is missing or empty")
            continue
        for page in pages:
            text = page if isinstance(page, str) else (page or {}).get("say")
            if not isinstance(text, str) or not text.strip():
                errors.append(f"dojo.script.{section}: a page has nothing to say")
                continue
            for name in PLACEHOLDER.findall(text):
                if name not in PLACEHOLDERS:
                    errors.append(f"dojo.script.{section}: unknown placeholder {{{name}}}")
            if isinstance(page, dict) and "show" in page and page["show"] not in VALID_SHOWS:
                errors.append(f"dojo.script.{section}: unknown show {page['show']!r}")
    return errors


def read_version(path: Path = VERSION_FILE) -> str:
    return path.read_text(encoding="utf-8").strip()


def check_version(_data: dict[str, Any]) -> list[str]:
    try:
        version = read_version()
    except OSError as exc:
        return [f"VERSION file unreadable: {exc}"]
    if not SEMVER.match(version):
        return [f"VERSION {version!r} is not MAJOR.MINOR.PATCH"]
    return []


CHECKS: list[tuple[str, Callable[[dict[str, Any]], list[str]]]] = [
    ("ids are unique within each file", check_unique_ids),
    ("every type reference resolves", check_type_references),
    ("move fields are in range", check_move_fields),
    ("learnsets are type-correct and hatchable", check_learnsets),
    ("there are four starters of four types", check_starters),
    ("stages tile the age range cleanly", check_stages),
    ("rules agree with stage boundaries", check_rules_consistency),
    ("quests map to implemented checks", check_quests),
    ("mentor dragons are display-only and wired to the dojo", check_mentors),
    ("the dojo quiz, sparring and script are complete", check_dojo),
    ("VERSION is a semantic version", check_version),
]


def run_all(data: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    for _, fn in CHECKS:
        errors.extend(fn(data))
    return errors
