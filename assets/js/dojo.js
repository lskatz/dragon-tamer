/* Sunforge Dojo: the pure parts of the training.
 *
 * No DOM and no save access, like battle.js. Everything the master says lives
 * in _data/dojo.yml; this module scores the quiz, picks the sparring partner
 * and fills the placeholders in the script.
 */

import * as battle from "./battle.js";

/** The order of the training for a brand-new tamer. */
export const NEW_FLOW = [
  "welcome", "quiz", "chosen", "moves", "types",
  "practice", "practice_won", "world", "titan", "graduate",
];

/** The order for a tamer who already has dragons: no quiz, no new starter. */
export const RETURN_FLOW = [
  "returning", "moves", "types",
  "practice", "practice_won", "world", "titan", "graduate",
];

export const TITLES = {
  welcome: "Welcome",
  returning: "Welcome",
  quiz: "What kind of tamer are you?",
  chosen: "Your first dragon",
  moves: "Lesson 1 · Moves",
  types: "Lesson 2 · Types",
  practice: "Lesson 3 · Practice fight",
  practice_won: "Lesson 3 · Practice fight",
  world: "Lesson 4 · Meat, taming and growing",
  titan: "Lesson 5 · The Titan",
  graduate: "Graduation",
};

export function starterForType(game, type) {
  return Object.values(game.dragons).find((d) => d.starter && d.type === type);
}

/**
 * Answers are starter type ids in the order given. Most picks wins; a tie goes
 * to whichever tied type was picked most recently.
 */
export function scoreQuiz(answers) {
  const count = new Map();
  const last = new Map();
  answers.forEach((t, i) => {
    count.set(t, (count.get(t) || 0) + 1);
    last.set(t, i);
  });
  let best = null;
  for (const [t, n] of count) {
    const b = count.get(best) ?? -1;
    if (n > b || (n === b && last.get(t) > last.get(best))) best = t;
  }
  return best;
}

/** The species a dragon of `type` spars against: one its type beats. */
export function sparringFor(game, type) {
  const named = game.dojo.sparring[type];
  if (named) return named;
  const beaten = game.types[type].strong_against || [];
  const pool = Object.values(game.dragons).filter((d) => !d.mentor && !d.starter);
  return (pool.find((d) => beaten.includes(d.type)) || pool[0]).id;
}

export function makeSparring(game, speciesId, age) {
  const species = game.dragons[speciesId];
  const moves = species.learnset
    .filter((e) => age >= e.age)
    .map((e) => e.move)
    .slice(-game.rules.battle.move_slots);
  return battle.makeCombatant(game, speciesId, age, moves, `Sparring ${species.name}`);
}

/** The hall dragon a returning tamer trains with: their starter if they have one. */
export function trainingDragon(game, hall) {
  return hall.find((d) => game.dragons[d.species].starter) || hall[0] || null;
}

/** A script section as a list of {say, show} pages. */
export function pages(game, section) {
  return (game.dojo.script[section] || []).map((p) => (typeof p === "string" ? { say: p } : p));
}

const article = (word) => (/^[aeiou]/i.test(word) ? "an " : "a ") + word;

/** Everything a script line may mention. `dragon` is a hall dragon or null. */
export function vars(game, dragon) {
  const v = {
    master: game.dojo.master,
    school: game.dojo.school,
    mentor: game.dragons[game.dojo.mentor_dragon].name,
    titan_age: game.rules.titan_age,
    ceiling: game.rules.growth.ceiling_without_rite,
    win_meat: game.rules.meat.per_battle_win,
    loss_meat: game.rules.meat.per_battle_loss,
  };
  if (dragon) {
    const species = game.dragons[dragon.species];
    const sparring = game.dragons[sparringFor(game, species.type)];
    v.dragon = species.name;
    v.type = game.types[species.type].name.toLowerCase();
    v.a_type = article(v.type);
    v.first_move = game.moves[dragon.moves[0]].name;
    v.sparring = `Sparring ${sparring.name}`;
    v.sparring_type = game.types[sparring.type].name.toLowerCase();
  }
  return v;
}

/** Replace {name} placeholders; unknown ones are left as written. */
export function fill(text, v) {
  return text.replace(/\{(\w+)\}/g, (match, key) => (key in v ? String(v[key]) : match));
}
