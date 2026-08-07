/* Views. One render function per screen, all driven from state; nothing here
 * mutates the save directly except through state.js. Event handling is
 * delegated from a single listener on the root so re-rendering never leaks
 * listeners.
 */

import * as state from "./state.js";
import * as battle from "./battle.js";
import { drawDragon } from "./dragon.js";

let game = null;
let root = null;
let view = { name: "hall", uid: null };
let fight = null;
let toast = "";

export function init(data, rootEl) {
  game = data;
  root = rootEl;
  root.addEventListener("click", onClick);
  render();
}

function say(message) {
  toast = message;
}

function portrait(dragon, size = 180) {
  const stage = state.stageFor(dragon.age);
  const palette = state.paletteFor(dragon);
  return (
    `<svg class="portrait" viewBox="0 0 340 330" width="${size}" height="${Math.round(size * 0.97)}" ` +
    `role="img" aria-label="${game.dragons[dragon.species].name}, ${stage.name}">` +
    drawDragon(170, 300, stage.render, palette) +
    `</svg>`
  );
}

function speciesPortrait(speciesId, age, size = 150) {
  return portrait({ species: speciesId, age }, size);
}

function header() {
  const save = state.current();
  const rite = save.rite
    ? `<span class="pill pill-on">Rite earned</span>`
    : `<span class="pill">Rite locked</span>`;
  return `
    <header class="topbar">
      <h1>Dragon Tamer</h1>
      <div class="stats">
        <span title="Your age. One real day is one year.">Age ${state.playerAge()}</span>
        <span title="Meat tames dragons and ages them.">Meat ${save.meat}</span>
        ${rite}
      </div>
      <nav>
        <button data-nav="hall" class="${view.name === "hall" ? "on" : ""}">Hall</button>
        <button data-nav="wilds" class="${view.name === "wilds" ? "on" : ""}">Wilds</button>
        <button data-nav="quests" class="${view.name === "quests" ? "on" : ""}">Quests</button>
      </nav>
    </header>`;
}

function starterPicker() {
  const starters = Object.values(game.dragons).filter((d) => d.starter);
  return `
    <section>
      <h2>Choose your first dragon</h2>
      <p class="lede">You are ${state.playerAge()}. The elders say a tamer's first dragon
      chooses them as much as the other way round.</p>
      <div class="grid">
        ${starters
          .map(
            (d) => `
          <article class="card">
            ${speciesPortrait(d.id, 1)}
            <h3>${d.name}</h3>
            <p class="type type-${d.type}">${game.types[d.type].name}</p>
            <button data-pick="${d.id}">Take ${d.name}</button>
          </article>`
          )
          .join("")}
      </div>
    </section>`;
}

function hallView() {
  const save = state.current();
  if (!save.hall.length) return starterPicker();

  return `
    <section>
      <h2>Your hall</h2>
      <div class="daily">
        <button data-act="hunt" ${state.huntsLeft() ? "" : "disabled"}>
          Hunt (${state.huntsLeft()} left today)
        </button>
        <span class="muted">Types collected: ${state.distinctTypes().size} of 7</span>
      </div>
      <div class="grid">
        ${save.hall.map(dragonCard).join("")}
      </div>
    </section>`;
}

function dragonCard(dragon) {
  const species = game.dragons[dragon.species];
  const stage = state.stageFor(dragon.age);
  const capped = dragon.age >= state.meatCeiling();
  return `
    <article class="card">
      ${portrait(dragon)}
      <h3>${species.name}</h3>
      <p class="type type-${species.type}">${game.types[species.type].name} &middot; ${stage.name} &middot; age ${dragon.age}</p>
      <p class="moves">${dragon.moves.map((m) => game.moves[m].name).join(", ")}</p>
      <div class="row">
        <button data-feed="${dragon.uid}" ${capped ? "disabled" : ""}>Feed 1 meat</button>
        <button data-open="${dragon.uid}">Moves</button>
      </div>
      ${capped ? `<p class="muted small">Will not grow past ${state.meatCeiling()} without the Rite.</p>` : ""}
    </article>`;
}

function movesView() {
  const dragon = state.current().hall.find((d) => d.uid === view.uid);
  if (!dragon) return hallView();
  const species = game.dragons[dragon.species];
  const slots = game.rules.battle.move_slots;
  const full = dragon.moves.length >= slots;
  const learnable = state
    .availableMoves(dragon)
    .filter((m) => !dragon.moves.includes(m));

  return `
    <section>
      <button data-nav="hall" class="back">Back to hall</button>
      <h2>${species.name} &middot; age ${dragon.age}</h2>
      <div class="two-col">
        <div>${portrait(dragon, 220)}</div>
        <div>
          <h3>Known moves (${dragon.moves.length} of ${slots})</h3>
          <ul class="movelist">
            ${dragon.moves
              .map((m) => {
                const move = game.moves[m];
                return `<li><strong>${move.name}</strong>
                  <span class="muted">${move.power || "—"} power &middot; ${move.accuracy}% &middot; ${move.effect}</span>
                  ${
                    view.forgetting
                      ? `<button data-forget="${m}">Forget</button>`
                      : ""
                  }</li>`;
              })
              .join("")}
          </ul>
          <h3>Ready to learn</h3>
          ${
            learnable.length
              ? `<ul class="movelist">${learnable
                  .map((m) => {
                    const move = game.moves[m];
                    return `<li><strong>${move.name}</strong>
                      <span class="muted">${move.power} power &middot; ${move.accuracy}%</span>
                      <button data-learn="${m}">Learn</button></li>`;
                  })
                  .join("")}</ul>`
              : `<p class="muted">Nothing new until this dragon is older.</p>`
          }
          ${
            view.forgetting
              ? `<p class="warn">All ${slots} slots are full. Choose a move to forget in order to learn
                 <strong>${game.moves[view.forgetting].name}</strong>.</p>`
              : ""
          }
        </div>
      </div>
    </section>`;
}

function wildsView() {
  if (!fight) {
    const save = state.current();
    if (!save.hall.length) return `<section><p>Take a starter first.</p></section>`;
    return `
      <section>
        <h2>The wilds</h2>
        <p class="lede">Send a dragon out. Winning brings meat back; a beaten wild dragon
        can be tamed if you can spare the meat.</p>
        <div class="grid">
          ${save.hall
            .map((d) => {
              const species = game.dragons[d.species];
              return `<article class="card">
                ${portrait(d, 150)}
                <h3>${species.name}</h3>
                <p class="type type-${species.type}">age ${d.age}</p>
                <button data-send="${d.uid}">Send out</button>
              </article>`;
            })
            .join("")}
        </div>
      </section>`;
  }

  const { mine, wild, log, over, won } = fight;
  return `
    <section>
      <h2>${mine.name} vs ${wild.name}</h2>
      <div class="arena">
        ${hpBar(mine)}
        ${hpBar(wild)}
      </div>
      ${
        over
          ? `<div class="row">
              ${
                won && !fight.tamed
                  ? `<button data-tame="1">Tame for ${game.dragons[wild.speciesId].tame_cost} meat</button>`
                  : ""
              }
              <button data-act="leave">Back to the wilds</button>
             </div>`
          : `<div class="row">
              ${mine.moves
                .map((m) => `<button data-move="${m}">${game.moves[m].name}</button>`)
                .join("")}
             </div>`
      }
      <ol class="log">${log.map((l) => `<li>${l}</li>`).join("")}</ol>
    </section>`;
}

function hpBar(c) {
  const pct = Math.round((c.hp / c.maxHp) * 100);
  return `
    <div class="fighter">
      <p>${c.name} <span class="muted">age ${c.age} &middot; ${game.types[c.type].name}</span></p>
      <div class="hp"><div class="hp-fill" style="width:${pct}%"></div></div>
      <p class="muted small">${c.hp} / ${c.maxHp}</p>
    </div>`;
}

function questsView() {
  const save = state.current();
  return `
    <section>
      <h2>The Rite of the Grandbeast</h2>
      <p class="lede">Meat stops working at age ${game.rules.growth.ceiling_without_rite}.
      Finish all three trials and it stops stopping.</p>
      <ul class="quests">
        ${game.quests
          .map(
            (q) => `<li class="${save.quests[q.id] ? "done" : ""}">
              <strong>${q.name}</strong>
              <span class="muted">${q.description}</span>
              <span class="reward">${save.quests[q.id] ? "complete" : `+${q.reward_meat} meat`}</span>
            </li>`
          )
          .join("")}
      </ul>
      <button data-act="reset" class="danger">Start over</button>
    </section>`;
}

function render() {
  let body = "";
  if (view.name === "hall") body = hallView();
  else if (view.name === "moves") body = movesView();
  else if (view.name === "wilds") body = wildsView();
  else if (view.name === "quests") body = questsView();

  root.innerHTML =
    header() +
    (toast ? `<p class="toast" role="status">${toast}</p>` : "") +
    `<main>${body}</main>`;
  toast = "";
}

function announceQuests(newly) {
  if (newly.length) say(newly.map((q) => `Completed: ${q.name}.`).join(" "));
}

function onClick(event) {
  const el = event.target.closest("button");
  if (!el) return;
  const d = el.dataset;

  if (d.nav) {
    view = { name: d.nav };
    if (d.nav !== "wilds") fight = null;
    return render();
  }
  if (d.pick) {
    state.addDragon(d.pick);
    say(`${game.dragons[d.pick].name} is yours.`);
    return render();
  }
  if (d.feed) {
    say(state.feed(d.feed));
    announceQuests(state.checkQuests());
    return render();
  }
  if (d.open) {
    view = { name: "moves", uid: d.open };
    return render();
  }
  if (d.learn) {
    const result = state.learnMove(view.uid, d.learn, null);
    if (result === "slots full") view.forgetting = d.learn;
    else {
      view.forgetting = null;
      say(result);
      announceQuests(state.checkQuests());
    }
    return render();
  }
  if (d.forget) {
    say(state.learnMove(view.uid, view.forgetting, d.forget));
    view.forgetting = null;
    announceQuests(state.checkQuests());
    return render();
  }
  if (d.send) return startFight(d.send);
  if (d.move) return takeTurn(d.move);
  if (d.tame) return tame();

  if (d.act === "hunt") {
    const gained = state.hunt();
    say(gained ? `You bring back ${gained} meat.` : "The hunt comes up empty.");
    return render();
  }
  if (d.act === "leave") {
    fight = null;
    return render();
  }
  if (d.act === "reset") {
    if (confirm("Delete this save and start over?")) {
      state.reset();
      view = { name: "hall" };
      fight = null;
      say("A new saga begins.");
      render();
    }
  }
}

function startFight(dragonUid) {
  const dragon = state.current().hall.find((x) => x.uid === dragonUid);
  const mine = battle.makeCombatant(game, dragon.species, dragon.age, dragon.moves);
  const wild = battle.makeWild(game, dragon.age);
  fight = { mine, wild, log: [`A ${wild.name} blocks the path.`], over: false, won: false, tamed: false };
  view = { name: "wilds" };
  render();
}

function takeTurn(moveId) {
  const { mine, wild } = fight;
  const order = battle.firstMover(mine, wild) === mine ? [mine, wild] : [wild, mine];

  for (const attacker of order) {
    if (mine.hp === 0 || wild.hp === 0) break;
    const defender = attacker === mine ? wild : mine;
    const chosen = attacker === mine ? moveId : battle.chooseMove(game, wild, mine);
    const result = battle.resolveAttack(game, attacker, defender, chosen);
    battle.applyAttack(attacker, defender, result);
    fight.log.unshift(battle.describe(attacker, defender, result));
  }

  if (wild.hp === 0 || mine.hp === 0) {
    fight.over = true;
    fight.won = wild.hp === 0;
    const reward = fight.won ? game.rules.meat.per_battle_win : game.rules.meat.per_battle_loss;
    state.addMeat(reward);
    fight.log.unshift(
      fight.won ? `Victory. You carve ${reward} meat from the field.` : `Defeated. You scrape together ${reward} meat.`
    );
  }
  render();
}

function tame() {
  const cost = game.dragons[fight.wild.speciesId].tame_cost;
  if (!state.spendMeat(cost)) {
    say("Not enough meat to tame it.");
    return render();
  }
  const dragon = state.addDragon(fight.wild.speciesId);
  dragon.age = Math.max(1, Math.round(fight.wild.age * 0.5));
  fight.tamed = true;
  fight.log.unshift(`The ${game.dragons[fight.wild.speciesId].name} follows you home.`);
  announceQuests(state.checkQuests());
  render();
}
