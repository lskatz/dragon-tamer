/* Save state, the calendar clock, meat economy and quest tracking.
 *
 * The clock is derived, never stored as a counter: player age is always
 * start_age + whole days elapsed since the save was created. That means a
 * closed tab, a clock change or a reinstall can't desynchronise anything, and
 * offline time is accounted for the moment the page loads.
 */

const SAVE_KEY = "dragon-tamer/save/v1";

let game = null; // compiled game.json
let save = null;

export function attachData(data) {
  game = data;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function daysBetween(fromISO, toISO) {
  const ms = Date.parse(toISO + "T00:00:00Z") - Date.parse(fromISO + "T00:00:00Z");
  return Math.max(0, Math.floor(ms / 86400000));
}

function uid() {
  return "d" + Math.random().toString(36).slice(2, 9);
}

export function newSave() {
  return {
    v: 1,
    createdISO: today(),
    lastDailyISO: null,
    huntDate: null,
    huntsUsed: 0,
    meat: 0,
    hall: [],
    quests: { feed_adult: false, teach_move: false, four_types: false },
    rite: false,
    flags: { fedAnAdult: false, taughtStarterMove: false },
    // offered: the dojo has been offered (or taken) — stop showing the invite.
    // graduated: finished the training at least once.
    // practicePaid: the one-time sparring reward has been paid.
    dojo: { offered: false, graduated: false, practicePaid: false },
  };
}

/** Fill in fields added after a save was written, without touching progress. */
function migrate(s) {
  if (!s.dojo) s.dojo = { offered: false, graduated: false, practicePaid: false };
  return s;
}

export function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    save = raw ? JSON.parse(raw) : newSave();
  } catch (err) {
    console.warn("save unreadable, starting fresh", err);
    save = newSave();
  }
  if (save.v !== 1) save = newSave();
  migrate(save);
  return save;
}

export function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch (err) {
    console.warn("could not persist save", err);
  }
}

export function reset() {
  save = newSave();
  persist();
  return save;
}

export function current() {
  return save;
}

export function playerAge() {
  return game.rules.start_age + daysBetween(save.createdISO, today()) * game.rules.years_per_day;
}

/** Grant the once-per-day allowance and reset the hunt counter. */
export function applyDaily() {
  const d = today();
  let granted = 0;
  if (save.lastDailyISO !== d) {
    granted = game.rules.meat.daily_allowance;
    save.meat += granted;
    save.lastDailyISO = d;
  }
  if (save.huntDate !== d) {
    save.huntDate = d;
    save.huntsUsed = 0;
  }
  persist();
  return granted;
}

export function huntsLeft() {
  return Math.max(0, game.rules.meat.hunts_per_day - save.huntsUsed);
}

export function hunt() {
  if (huntsLeft() <= 0) return 0;
  save.huntsUsed += 1;
  // A hunt is a small gamble, not a guaranteed payout.
  const caught = Math.random() < 0.75;
  const gained = caught ? game.rules.meat.per_hunt : 0;
  save.meat += gained;
  persist();
  return gained;
}

export function stageFor(age) {
  let found = game.stages[0];
  for (const s of game.stages) if (age >= s.min_age) found = s;
  return found;
}

export function paletteFor(dragon) {
  const species = game.dragons[dragon.species];
  return species.palette || game.types[species.type].palette;
}

export function isTitan(age) {
  return age >= game.rules.titan_age;
}

/** Moves this dragon is old enough to know, whether equipped or not. */
export function availableMoves(dragon) {
  return game.dragons[dragon.species].learnset
    .filter((e) => dragon.age >= e.age)
    .map((e) => e.move);
}

export function addDragon(speciesId) {
  const species = game.dragons[speciesId];
  const first = species.learnset[0].move;
  const dragon = {
    uid: uid(),
    species: speciesId,
    age: 1,
    moves: [first],
  };
  save.hall.push(dragon);
  checkQuests();
  persist();
  return dragon;
}

export function meatCeiling() {
  return save.rite ? Infinity : game.rules.growth.ceiling_without_rite;
}

/** Feed one meat. Returns a short status string for the UI. */
export function feed(dragonUid) {
  const dragon = save.hall.find((d) => d.uid === dragonUid);
  if (!dragon) return "no such dragon";
  if (save.meat < 1) return "no meat";
  if (dragon.age >= meatCeiling()) {
    return "This dragon will not grow further until you earn the Rite.";
  }
  const wasTitan = isTitan(dragon.age);
  save.meat -= 1;
  dragon.age += game.rules.growth.meat_per_year;
  if (dragon.age >= game.rules.adult_age) save.flags.fedAnAdult = true;
  checkQuests();
  persist();
  if (!wasTitan && isTitan(dragon.age)) {
    const name = game.dragons[dragon.species].name;
    return `Grew to age ${dragon.age}. ${game.dojo.master}'s voice echoes from ${game.dojo.school}: "${name} awakens as a Titan!"`;
  }
  return `Grew to age ${dragon.age}.`;
}

/**
 * Equip a move. With all slots full the caller must name one to forget —
 * that is the whole cost of learning.
 */
export function learnMove(dragonUid, moveId, forgetId) {
  const dragon = save.hall.find((d) => d.uid === dragonUid);
  if (!dragon) return "no such dragon";
  if (dragon.moves.includes(moveId)) return "already known";
  if (!availableMoves(dragon).includes(moveId)) return "too young for that move";

  if (dragon.moves.length >= game.rules.battle.move_slots) {
    if (!forgetId) return "slots full";
    dragon.moves = dragon.moves.filter((m) => m !== forgetId);
  }
  dragon.moves.push(moveId);

  const species = game.dragons[dragon.species];
  if (species.starter && moveId !== species.learnset[0].move) {
    save.flags.taughtStarterMove = true;
  }
  checkQuests();
  persist();
  return `Learned ${game.moves[moveId].name}.`;
}

export function distinctTypes() {
  return new Set(save.hall.map((d) => game.dragons[d.species].type));
}

const CHECKS = {
  fed_an_adult: () => save.flags.fedAnAdult,
  taught_starter_move: () => save.flags.taughtStarterMove,
  four_distinct_types: () => distinctTypes().size >= 4,
};

/** Re-evaluate quests, pay out rewards once, and unlock the Rite. */
export function checkQuests() {
  const newly = [];
  for (const quest of game.quests) {
    if (save.quests[quest.id]) continue;
    if (CHECKS[quest.check]()) {
      save.quests[quest.id] = true;
      save.meat += quest.reward_meat;
      newly.push(quest);
    }
  }
  if (!save.rite && game.quests.every((q) => save.quests[q.id])) {
    save.rite = true;
    newly.push({ id: "rite", name: "The Rite of the Grandbeast", reward_meat: 0 });
  }
  if (newly.length) persist();
  return newly;
}

export function setDojo(fields) {
  Object.assign(save.dojo, fields);
  persist();
}

/** Pay the sparring reward the first time only. Returns the meat paid. */
export function payPractice() {
  if (save.dojo.practicePaid) return 0;
  save.dojo.practicePaid = true;
  save.meat += game.rules.meat.dojo_practice_win;
  persist();
  return game.rules.meat.dojo_practice_win;
}

export function addMeat(n) {
  save.meat += n;
  persist();
}

export function spendMeat(n) {
  if (save.meat < n) return false;
  save.meat -= n;
  persist();
  return true;
}
