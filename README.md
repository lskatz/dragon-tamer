# Dragon Tamer

A browser game about raising dragons on meat and fighting them one on one.
Static site, no server, no framework, no build step for the frontend.

**Live:** https://lskatz.github.io/dragon-tamer

## The loop

You start at age 10 — the prologue covers years 0 through 9 — at **Sunforge
Dojo**, where the master, The Solar One, and his galaxy dragon Solar Smasher
greet you. A short "what kind of tamer are you?" quiz decides which of the four
starters you get, and five lessons teach the controls, moves, types, a practice
fight, meat and taming. Every real calendar day advances your age by one year. Meat is
the only currency: it tames wild dragons and it ages the ones you already have,
one meat per year. Meat comes from winning battles, a daily allowance, hunting,
and quest rewards.

Dragons cap at age 30 until you complete all three trials and earn the **Rite of
the Grandbeast**. After that, meat keeps working, and at 150 a dragon awakens
as a **Titan**: rock armour, a crown of horns, a glow from within, and every
stat multiplied by `titan_stat_bonus` (1.25).

| Stage | Ages |
|---|---|
| Baby | 0–14 |
| Teen | 15–29 |
| Adult | 30–99 |
| Grandbeast | 100–149 |
| Titan | 150+ |

Age doubles as level: an older dragon has better stats, so feeding is the same
action as levelling up.

## Controls

| Key | Action |
|---|---|
| `1`–`4` | Use the move in that slot (and answer the dojo quiz) |
| `Enter` / `Space` | Next, or continue after a fight |
| `T` | Tame a wild dragon you just beat |
| `H` `W` `Q` `D` | Hall, Wilds, Quests, Dojo |
| `Esc` | Back, or skip the training |

Any button with a `data-key` attribute is pressable from the keyboard; one
listener in `ui.js` finds the button and clicks it, so a shortcut can never do
something the button would not.

## Getting it running

```sh
make setup     # pip install -r requirements.txt, then bundle install
make test      # TAP suite over the content files
make build     # validate _data/ and compile assets/data/game.json
make serve     # http://127.0.0.1:4000/dragon-tamer/
```

`assets/data/game.json` is generated and gitignored. If the page says "the hall
is cold", you skipped `make build`.

## How it fits together

```
_data/*.yml           all game content — the only place to add dragons or moves
tools/validate.py     the content rules, one function per rule
tools/build_data.py   validates, then compiles _data/ -> assets/data/game.json
tools/test_data.py    TAP runner over the same rules
assets/js/dragon.js   procedural SVG renderer (no sprite assets at all)
assets/js/state.js    save, calendar clock, meat economy, quests
assets/js/battle.js   pure battle engine — no DOM, no state, fully testable
assets/js/dojo.js     quiz scoring, sparring partner, script placeholders (pure)
assets/js/ui.js       views and event delegation
assets/js/main.js     fetch data, hydrate, hand off
```

The build step exists so a typo fails CI instead of shipping a dragon that
can't attack. `tools/validate.py` enforces, among other things: every learnset
move exists and matches the dragon's own type, every dragon has a move at age 1,
exactly four starters of four different types, and stage boundaries that agree
with the numbers in `rules.yml`.

### Adding a dragon

Append to `_data/dragons.yml` and run `make test`. No art required — the
renderer builds every dragon from the same parts, tinted by type and
proportioned by life stage. Battle wear (scars, torn wings, extra horns, armour
plating, a lit eye) is driven by numbers in `_data/stages.yml`, so a grandbeast
looks like a veteran without anyone drawing one.

### The dojo

Everything The Solar One says, the quiz and the sparring partners live in
`_data/dojo.yml`. Each quiz answer names a starter type; the most-picked type
wins and ties go to the most recent pick. The validator checks that every
starter can be reached, that each sparring partner is weak to its starter, and
that the script only uses known placeholders. Solar Smasher is marked
`mentor: true` in `dragons.yml`, which keeps it out of the wilds and lets it
carry its own palette (with `stars: true` for the galaxy hide).

Saves from before 1.1.0 keep all their progress: `state.js` adds the missing
`dojo` block when it loads them, and players who already own dragons see a
one-time invitation with a Skip button.

### Versioning

`VERSION` holds the game version (shown in the page footer) and `CHANGELOG.md`
says what changed. Bump the minor number for features, the patch number for
fixes.

### Balance

Every tunable number lives in `_data/rules.yml`. Change it there, not in the JS.

## Type chart

Two rings plus three cross-links, small enough to memorise:

- `fire > earth > wind > water > fire`
- `fighting > darkness > gravity > fighting`
- plus `fire > darkness`, `fighting > earth`, `gravity > water`

Strong is 2×, the reverse is 0.5×, everything else 1×. The full matrix is
expanded at build time from `strong_against` in `_data/types.yml`.

## Deployment

`.github/workflows/deploy.yml` runs three jobs: `content` (TAP suite plus data
compile, uploading `game.json` as an artifact), `build` (Jekyll, with a check
that the data file survived), and `deploy` (Pages, main branch only). Pull
requests run the first two and stop, so a broken content file can never reach
the site.

**Rollback:** re-run the last good `deploy` workflow from the Actions tab, or
`git revert` the offending commit and push — Pages redeploys from main.

## Renamed from the original design notes

Two names collided and had to be resolved. Both are one-line changes in
`_data/` if you want them back:

- The starter dragon **Water Cannon** became **Aquacannon**, because Water
  Cannon is also a water move.
- The wind move **Swift Kick** became **Gale Kick**, because Swift Kick was
  also listed as a fighting move. The fighting version kept the name.

## Open design questions

- **Relearning.** Forgetting is currently permanent within a slot but the move
  can be relearned later for free, since the learnset is deterministic by age.
  If forgetting should cost something, add a `relearn_cost_meat` to
  `rules.yml` and gate it in `state.learnMove`.
- **Status moves.** `mind_control` is defined with `effect: confuse` but the
  engine only implements `recoil`, `drain`, `multi` and `sure_hit`. It
  currently does nothing.
- **The `teach_move` quest** counts any move learned beyond the one a starter
  hatched with. If it should specifically require a forget-swap, tighten
  `save.flags.taughtStarterMove`.
- **PvP.** Pages is static, so there is no server. Exportable dragon codes
  would allow asynchronous battles against a friend's saved dragon.
- **Meat abundance.** All four faucets are on. If growth feels too fast, the
  daily allowance is the first dial to turn down.
