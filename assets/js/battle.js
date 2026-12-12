/* Battle engine.
 *
 * Deliberately free of DOM and of game state: everything comes in as
 * arguments and comes out as a plain object, so the whole thing is testable
 * in isolation and the UI just renders whatever it is handed.
 *
 * Age doubles as level. A dragon that has eaten well is a dragon that hits
 * hard, which is what ties the meat economy to the fighting.
 */

export function statsFor(species, age) {
  const scale = 1 + age / 50;
  return {
    hp: Math.round(species.base.hp * (1 + age / 30)),
    atk: Math.round(species.base.atk * scale),
    def: Math.round(species.base.def * scale),
    spd: Math.round(species.base.spd * scale),
  };
}

/** A Titan's stats are multiplied by rules.titan_stat_bonus. */
export function isTitan(game, age) {
  return age >= game.rules.titan_age;
}

export function makeCombatant(game, speciesId, age, moveIds, name) {
  const species = game.dragons[speciesId];
  const stats = statsFor(species, age);
  if (isTitan(game, age)) {
    for (const k of Object.keys(stats)) stats[k] = Math.round(stats[k] * game.rules.titan_stat_bonus);
  }
  return {
    speciesId,
    name: name || species.name,
    type: species.type,
    age,
    moves: moveIds.slice(),
    stats,
    hp: stats.hp,
    maxHp: stats.hp,
  };
}

function effectiveness(game, attackType, defenceType) {
  return game.effectiveness[attackType]?.[defenceType] ?? 1;
}

/** Resolve one attack. Returns {damage, missed, crit, multiplier, hits, drain, recoil}. */
export function resolveAttack(game, attacker, defender, moveId, rng = Math.random) {
  const move = game.moves[moveId];
  const rules = game.rules.battle;
  const result = { move, damage: 0, missed: false, crit: false, multiplier: 1, hits: 1, drain: 0, recoil: 0 };

  if (move.effect !== "sure_hit" && rng() * 100 > move.accuracy) {
    result.missed = true;
    return result;
  }
  if (move.power === 0) return result; // status move, no damage yet

  result.multiplier = effectiveness(game, move.type, defender.type);
  result.crit = rng() < rules.crit_chance;
  result.hits = move.effect === "multi" ? 2 + Math.floor(rng() * 3) : 1;

  const stab = move.type === attacker.type ? 1.5 : 1;
  let total = 0;
  for (let i = 0; i < result.hits; i++) {
    const base =
      (((2 * attacker.age) / 5 + 2) * move.power * attacker.stats.atk) / (defender.stats.def * 50) + 2;
    let dmg = base * result.multiplier * stab * (0.85 + rng() * 0.15);
    if (result.crit) dmg *= rules.crit_multiplier;
    total += Math.max(1, Math.round(dmg));
  }
  result.damage = total;

  if (move.effect === "drain") result.drain = Math.round(total / 2);
  if (move.effect === "recoil") result.recoil = Math.round(total / 3);
  return result;
}

export function applyAttack(attacker, defender, result) {
  defender.hp = Math.max(0, defender.hp - result.damage);
  if (result.drain) attacker.hp = Math.min(attacker.maxHp, attacker.hp + result.drain);
  if (result.recoil) attacker.hp = Math.max(0, attacker.hp - result.recoil);
}

export function describe(attacker, defender, result) {
  if (result.missed) return `${attacker.name} used ${result.move.name} — it missed.`;
  if (result.move.power === 0) return `${attacker.name} used ${result.move.name}.`;
  const parts = [`${attacker.name} used ${result.move.name}`];
  if (result.hits > 1) parts.push(`hit ${result.hits} times`);
  if (result.crit) parts.push("a critical hit");
  if (result.multiplier > 1) parts.push("it's devastating");
  else if (result.multiplier < 1) parts.push("it barely lands");
  parts.push(`${result.damage} damage`);
  let line = parts.join(" — ") + ".";
  if (result.drain) line += ` ${attacker.name} drains ${result.drain}.`;
  if (result.recoil) line += ` ${attacker.name} takes ${result.recoil} in recoil.`;
  if (defender.hp === 0) line += ` ${defender.name} is down.`;
  return line;
}

/** Opponent AI: pick the move with the best expected damage. Not clever, but fair. */
export function chooseMove(game, attacker, defender) {
  let best = attacker.moves[0];
  let bestScore = -1;
  for (const id of attacker.moves) {
    const move = game.moves[id];
    const score =
      move.power *
      (move.accuracy / 100) *
      effectiveness(game, move.type, defender.type) *
      (move.type === attacker.type ? 1.5 : 1);
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

export function firstMover(a, b, rng = Math.random) {
  if (a.stats.spd === b.stats.spd) return rng() < 0.5 ? a : b;
  return a.stats.spd > b.stats.spd ? a : b;
}

/** Build a wild opponent scaled near the player's dragon. */
export function makeWild(game, playerAge, rng = Math.random) {
  // Mentor dragons belong to dojo masters and never roam the wilds.
  const pool = Object.values(game.dragons).filter((d) => !d.mentor);
  const species = pool[Math.floor(rng() * pool.length)];
  const age = Math.max(1, Math.round(playerAge * (0.8 + rng() * 0.5)));
  const moves = species.learnset
    .filter((e) => age >= e.age)
    .map((e) => e.move)
    .slice(-game.rules.battle.move_slots);
  return makeCombatant(game, species.id, age, moves, `Wild ${species.name}`);
}
