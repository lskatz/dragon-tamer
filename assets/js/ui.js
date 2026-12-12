/* Views. One render function per screen, all driven from state; nothing here
 * mutates the save directly except through state.js. Event handling is
 * delegated from a single listener on the root so re-rendering never leaks
 * listeners.
 *
 * Keyboard: any button with a `data-key` attribute can be pressed from the
 * keyboard. One document-level listener finds the button for the key and
 * clicks it, so every shortcut goes through exactly the same code as a click.
 */

import * as state from "./state.js";
import * as battle from "./battle.js";
import * as dojoLib from "./dojo.js";
import { drawDragon } from "./dragon.js";

let game = null;
let root = null;
let view = { name: "hall", uid: null };
let fight = null; // a fight in the wilds
let dojo = null; // training in progress: {flow, step, page, answers, dragonUid, fight}
let toast = "";

export const KEYS = [
  ["1 – 4", "Use the move in that slot (and answer the quiz)"],
  ["Enter / Space", "Next, or continue after a fight"],
  ["T", "Tame a wild dragon you just beat"],
  ["H", "Hall"],
  ["W", "Wilds"],
  ["Q", "Quests"],
  ["D", "Dojo"],
  ["Esc", "Back, or skip the training"],
];

export function init(data, rootEl) {
  game = data;
  root = rootEl;
  root.addEventListener("click", onClick);
  document.addEventListener("keydown", onKey);
  if (!state.current().hall.length) startTraining("new");
  render();
}

function say(message) {
  toast = message;
}

/* ---------- small building blocks ---------- */

const kbd = (k) => `<kbd>${k}</kbd>`;

/** A button with an optional keyboard shortcut shown as a hint. */
function btn(label, attrs, key, cls = "") {
  const keyAttr = key ? ` data-key="${key.toLowerCase()}"` : "";
  const hint = key ? kbd(key === "escape" ? "Esc" : key === "enter" ? "Enter" : key.toUpperCase()) + " " : "";
  return `<button ${attrs}${keyAttr}${cls ? ` class="${cls}"` : ""}>${hint}${label}</button>`;
}

/** Largest render scale of any stage; the portrait frame is sized against it. */
const maxScale = () => Math.max(...game.stages.map((s) => s.render.scale));

function portrait(dragon, size = 180, tight = false) {
  const stage = state.stageFor(dragon.age);
  const palette = state.paletteFor(dragon);
  // Zoom in on smaller stages, but only partly, so growing up still reads as
  // getting bigger. The largest stage fills the whole 340 x 330 frame.
  // `tight` crops to the dragon itself, for fights and lessons.
  const ratio = stage.render.scale / maxScale();
  const k = tight ? Math.max(0.42, ratio) : 0.55 + 0.45 * ratio;
  const box = [183 - 170 * k, 300 - 305 * k, 340 * k, 330 * k].map((n) => n.toFixed(1)).join(" ");
  return (
    `<svg class="portrait" viewBox="${box}" width="${size}" height="${Math.round(size * 0.97)}" ` +
    `role="img" aria-label="${game.dragons[dragon.species].name}, ${stage.name}">` +
    drawDragon(170, 300, stage.render, palette) +
    `</svg>`
  );
}

function stageLabel(age) {
  const stage = state.stageFor(age);
  return state.isTitan(age) ? `<span class="pill pill-titan">${stage.name}</span>` : stage.name;
}

function header() {
  const save = state.current();
  const rite = save.rite
    ? `<span class="pill pill-on">Rite earned</span>`
    : `<span class="pill">Rite locked</span>`;
  const tab = (name, label, key) => btn(label, `data-nav="${name}"`, key, view.name === name ? "on" : "");
  return `
    <header class="topbar">
      <h1>Dragon Tamer</h1>
      <div class="stats">
        <span title="Your age. One real day is one year.">Age ${state.playerAge()}</span>
        <span title="Meat tames dragons and ages them.">Meat ${save.meat}</span>
        ${rite}
      </div>
      <nav>
        ${tab("hall", "Hall", "h")}
        ${tab("wilds", "Wilds", "w")}
        ${tab("quests", "Quests", "q")}
        ${tab("dojo", "Dojo", "d")}
      </nav>
    </header>`;
}

/* ---------- hall ---------- */

function dojoInvite() {
  const save = state.current();
  if (dojo || save.dojo.offered) return "";
  return `
    <aside class="invite">
      <div class="speech">
        <p class="speaker">${game.dojo.master}</p>
        <p>${game.dojo.school} is open. Come and train with me and ${game.dragons[game.dojo.mentor_dragon].name}:
        I will teach you the keys, the moves, and how to beat any enemy. Or skip it. You can visit later with D.</p>
      </div>
      <div class="row">
        ${btn("Take the training", `data-act="train"`, "enter")}
        ${btn("Skip", `data-act="train-skip"`, "escape")}
      </div>
    </aside>`;
}

function hallView() {
  const save = state.current();
  return `
    ${dojoInvite()}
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
  const capped = dragon.age >= state.meatCeiling();
  return `
    <article class="card${state.isTitan(dragon.age) ? " card-titan" : ""}">
      ${portrait(dragon)}
      <h3>${species.name}</h3>
      <p class="type type-${species.type}">${game.types[species.type].name} &middot; ${stageLabel(dragon.age)} &middot; age ${dragon.age}</p>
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
  const learnable = state
    .availableMoves(dragon)
    .filter((m) => !dragon.moves.includes(m));

  return `
    <section>
      ${btn("Back to hall", `data-nav="hall"`, "escape", "back")}
      <h2>${species.name} &middot; age ${dragon.age}</h2>
      <div class="two-col">
        <div>${portrait(dragon, 220)}</div>
        <div>
          <h3>Known moves (${dragon.moves.length} of ${slots})</h3>
          <ul class="movelist">
            ${dragon.moves
              .map((m, i) => {
                const move = game.moves[m];
                return `<li>${kbd(i + 1)} <strong>${move.name}</strong>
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

/* ---------- fights (wilds and the dojo ring share this) ---------- */

function fighter(c) {
  const pct = Math.round((c.hp / c.maxHp) * 100);
  return `
    <div class="fighter">
      ${portrait({ species: c.speciesId, age: c.age }, 180, true)}
      <p>${c.name} <span class="muted">age ${c.age} &middot; ${game.types[c.type].name}</span></p>
      <div class="hp"><div class="hp-fill" style="width:${pct}%"></div></div>
      <p class="muted small">${c.hp} / ${c.maxHp}</p>
    </div>`;
}

function fightPanel(f, ending) {
  return `
    <div class="arena">
      ${fighter(f.mine)}
      ${fighter(f.wild)}
    </div>
    <div class="row">
      ${
        f.over
          ? ending
          : f.mine.moves.map((m, i) => btn(game.moves[m].name, `data-move="${m}"`, String(i + 1))).join("")
      }
    </div>
    <ol class="log">${f.log.map((l) => `<li>${l}</li>`).join("")}</ol>`;
}

function wildsView() {
  if (!fight) {
    const save = state.current();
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

  const ending =
    (fight.won && !fight.tamed
      ? btn(`Tame for ${game.dragons[fight.wild.speciesId].tame_cost} meat`, `data-tame="1"`, "t")
      : "") + btn("Back to the wilds", `data-act="leave"`, "enter");
  return `
    <section>
      <h2>${fight.mine.name} vs ${fight.wild.name}</h2>
      ${fightPanel(fight, ending)}
    </section>`;
}

/** Shared turn logic. A practice fight cannot be lost: the mentor steps in. */
function takeTurn(f, moveId) {
  const { mine, wild } = f;
  const order = battle.firstMover(mine, wild) === mine ? [mine, wild] : [wild, mine];
  const mentor = game.dragons[game.dojo.mentor_dragon].name;

  for (const attacker of order) {
    if (mine.hp === 0 || wild.hp === 0) break;
    const defender = attacker === mine ? wild : mine;
    const chosen = attacker === mine ? moveId : battle.chooseMove(game, wild, mine);
    const result = battle.resolveAttack(game, attacker, defender, chosen);
    battle.applyAttack(attacker, defender, result);
    f.log.unshift(battle.describe(attacker, defender, result));
    if (f.practice && mine.hp === 0) {
      mine.hp = 1;
      f.log.unshift(`${mentor} pins the sparring dragon with gravity. ${mine.name} hangs on with 1 HP.`);
    }
  }

  if (wild.hp === 0 || mine.hp === 0) {
    f.over = true;
    f.won = wild.hp === 0;
    if (f.practice) {
      const paid = state.payPractice();
      f.log.unshift(
        paid ? `Victory! ${game.dojo.master} hands you ${paid} meat.` : "Victory! The ring falls quiet."
      );
    } else {
      const reward = f.won ? game.rules.meat.per_battle_win : game.rules.meat.per_battle_loss;
      state.addMeat(reward);
      f.log.unshift(
        f.won ? `Victory. You carve ${reward} meat from the field.` : `Defeated. You scrape together ${reward} meat.`
      );
    }
  }
  render();
}

function startFight(dragonUid) {
  const dragon = state.current().hall.find((x) => x.uid === dragonUid);
  const mine = battle.makeCombatant(game, dragon.species, dragon.age, dragon.moves);
  const wild = battle.makeWild(game, dragon.age);
  fight = { mine, wild, log: [`A ${wild.name} blocks the path.`], over: false, won: false, tamed: false };
  view = { name: "wilds" };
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
  state.persist();
  fight.tamed = true;
  fight.log.unshift(`The ${game.dragons[fight.wild.speciesId].name} follows you home.`);
  announceQuests(state.checkQuests());
  render();
}

/* ---------- quests ---------- */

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

/* ---------- the dojo ---------- */

function startTraining(kind) {
  const save = state.current();
  const dragon = kind === "new" ? null : dojoLib.trainingDragon(game, save.hall);
  dojo = {
    flow: kind === "new" ? dojoLib.NEW_FLOW : dojoLib.RETURN_FLOW,
    step: 0,
    page: 0,
    answers: [],
    dragonUid: dragon ? dragon.uid : null,
    fight: null,
  };
  fight = null;
  view = { name: "dojo" };
  enterStep();
}

const phase = () => dojo.flow[dojo.step];
const trainee = () => state.current().hall.find((d) => d.uid === dojo.dragonUid) || null;

function enterStep() {
  dojo.page = 0;
  dojo.fight = null;
  if (phase() === "practice") {
    const d = trainee();
    const species = game.dragons[d.species];
    const foe = dojoLib.makeSparring(game, dojoLib.sparringFor(game, species.type), d.age);
    dojo.fight = {
      mine: battle.makeCombatant(game, d.species, d.age, d.moves),
      wild: foe,
      log: [`${foe.name} steps into the ring.`],
      over: false,
      won: false,
      practice: true,
    };
  }
}

function advance() {
  const p = phase();
  if (p !== "quiz" && p !== "practice" && dojo.page < dojoLib.pages(game, p).length - 1) {
    dojo.page += 1;
    return;
  }
  if (dojo.step >= dojo.flow.length - 1) return finishTraining(true);
  dojo.step += 1;
  enterStep();
}

function skipTraining() {
  if (phase() === "welcome") {
    dojo.step = dojo.flow.indexOf("quiz");
    return enterStep();
  }
  if (phase() === "quiz") return; // the quiz decides the dragon; it cannot be skipped
  finishTraining(false);
}

function finishTraining(completed) {
  state.setDojo(completed ? { offered: true, graduated: true } : { offered: true });
  dojo = null;
  view = { name: "hall" };
  say(
    completed
      ? `You graduated from ${game.dojo.school}. Press D any time to visit.`
      : `You leave ${game.dojo.school}. Press D any time to come back.`
  );
}

function answerQuiz(type) {
  dojo.answers.push(type);
  if (dojo.answers.length < game.dojo.quiz.length) return;
  const species = dojoLib.starterForType(game, dojoLib.scoreQuiz(dojo.answers));
  const dragon = state.addDragon(species.id);
  dojo.dragonUid = dragon.uid;
  state.setDojo({ offered: true });
  say(`${species.name} is yours.`);
  advance();
}

function mentorPortrait(size = 260) {
  const mentor = game.dragons[game.dojo.mentor_dragon];
  const age = game.dojo.mentor_age;
  return `
    <figure class="mentor">
      ${portrait({ species: mentor.id, age }, size)}
      <figcaption>${mentor.name} &middot; ${game.types[mentor.type].name} galaxy dragon &middot; ${state.stageFor(age).name}</figcaption>
    </figure>`;
}

function movesWidget(d) {
  const slots = game.rules.battle.move_slots;
  let out = "";
  for (let i = 0; i < slots; i++) {
    const move = game.moves[d.moves[i]];
    out += move
      ? `<div class="mock">${kbd(i + 1)} <strong>${move.name}</strong>
           <span class="muted small">${move.power} power &middot; ${move.accuracy}% &middot; ${move.effect}</span></div>`
      : `<div class="mock empty">${kbd(i + 1)} <span class="muted">empty slot</span></div>`;
  }
  return `<div class="widget">${portrait(d, 200, true)}<div class="mock-moves">${out}</div></div>`;
}

function typesWidget(d) {
  const mine = d ? game.dragons[d.species].type : null;
  const rows = Object.values(game.types)
    .map(
      (t) => `<li class="${t.id === mine ? "mine" : ""}">
        <span class="type type-${t.id}">${t.name}</span> beats
        ${t.strong_against.map((o) => `<span class="type type-${o}">${game.types[o].name}</span>`).join(" and ")}
      </li>`
    )
    .join("");
  return `<div class="widget"><ul class="typechart">${rows}</ul>
    <p class="small muted">Strong: ×${game.rules.battle.effectiveness.strong} damage. Weak: ×${game.rules.battle.effectiveness.weak}.</p></div>`;
}

function keysWidget() {
  return `<table class="keys">${KEYS.map(([k, what]) => `<tr><td>${kbd(k)}</td><td>${what}</td></tr>`).join("")}</table>`;
}

function widget(show, d) {
  if (show === "starter" && d) return `<div class="widget">${portrait(d, 260, true)}</div>`;
  if (show === "moves" && d) return movesWidget(d);
  if (show === "types") return typesWidget(d);
  if (show === "keys") return `<div class="widget">${keysWidget()}</div>`;
  return mentorPortrait();
}

function speech(text) {
  return `<div class="speech"><p class="speaker">${game.dojo.master}</p><p>${text}</p></div>`;
}

function dojoShell(body) {
  return `
    <section class="dojo">
      <h2>${game.dojo.school} <span class="muted small">&middot; ${dojoLib.TITLES[phase()]}</span></h2>
      ${body}
    </section>`;
}

function quizView() {
  const n = dojo.answers.length;
  const q = game.dojo.quiz[n];
  return dojoShell(`
    <div class="two-col">
      <div>${mentorPortrait(220)}</div>
      <div>
        ${speech(q.ask)}
        <p class="muted small">Question ${n + 1} of ${game.dojo.quiz.length}</p>
        <div class="answers">
          ${q.answers.map((a, i) => btn(a.text, `data-answer="${a.type}"`, String(i + 1))).join("")}
        </div>
      </div>
    </div>`);
}

function practiceView() {
  const d = trainee();
  const v = dojoLib.vars(game, d);
  const line = dojo.fight.over
    ? "Good. Press Enter to continue."
    : dojoLib.fill(dojoLib.pages(game, "practice")[0].say, v);
  return dojoShell(`
    ${speech(line)}
    ${fightPanel(dojo.fight, btn("Continue", `data-act="next"`, "enter"))}
    <div class="row">${btn("Skip training", `data-act="skip"`, "escape", "quiet")}</div>`);
}

function speechView() {
  const p = phase();
  const all = dojoLib.pages(game, p);
  const page = all[dojo.page];
  const d = trainee();
  const last = dojo.step === dojo.flow.length - 1 && dojo.page === all.length - 1;
  const skipLabel = p === "welcome" ? "Skip to the quiz" : "Skip training";
  return dojoShell(`
    <div class="two-col">
      <div>${widget(page.show, d)}</div>
      <div>
        ${speech(dojoLib.fill(page.say, dojoLib.vars(game, d)))}
        <p class="muted small">${dojo.page + 1} / ${all.length}</p>
        <div class="row">
          ${btn(last ? "Enter your hall" : "Next", `data-act="next"`, "enter")}
          ${last ? "" : btn(skipLabel, `data-act="skip"`, "escape", "quiet")}
        </div>
      </div>
    </div>`);
}

/** The dojo when no training is running: replay, controls, and the Titan path. */
function dojoHome() {
  const save = state.current();
  const titanAge = game.rules.titan_age;
  const rows = save.hall
    .map((d) => {
      const name = game.dragons[d.species].name;
      let status;
      if (state.isTitan(d.age)) status = `<span class="pill pill-titan">Titan</span>`;
      else if (d.age >= state.meatCeiling()) status = `${titanAge - d.age} years to go &middot; needs the Rite to keep growing`;
      else status = `${titanAge - d.age} years to go`;
      return `<tr><td>${name}</td><td>age ${d.age}</td><td>${status}</td></tr>`;
    })
    .join("");
  const bonus = Math.round((game.rules.titan_stat_bonus - 1) * 100);
  return `
    <section class="dojo">
      <h2>${game.dojo.school}</h2>
      <div class="two-col">
        <div>${mentorPortrait()}</div>
        <div>
          ${speech(`Welcome back. The ring is always open to you. Train again whenever you like.`)}
          <div class="row">${btn("Replay the training", `data-act="replay"`, "enter")}</div>
          <h3>Keyboard</h3>
          ${keysWidget()}
        </div>
      </div>
      <h3>The road to Titan</h3>
      <p class="lede">A dragon that reaches age ${titanAge} awakens as a Titan: bigger, armored in stone,
      glowing from within, and ${bonus}% stronger in every stat.</p>
      <table class="titans">${rows}</table>
    </section>`;
}

function dojoView() {
  if (!dojo) return dojoHome();
  const p = phase();
  if (p === "quiz") return quizView();
  if (p === "practice") return practiceView();
  return speechView();
}

/* ---------- render and events ---------- */

function render() {
  // No dragons yet means the dojo is the only place to be.
  if (!state.current().hall.length) {
    if (!dojo) startTraining("new");
    view = { name: "dojo" };
  }

  let body = "";
  if (view.name === "hall") body = hallView();
  else if (view.name === "moves") body = movesView();
  else if (view.name === "wilds") body = wildsView();
  else if (view.name === "quests") body = questsView();
  else if (view.name === "dojo") body = dojoView();

  root.innerHTML =
    header() +
    (toast ? `<p class="toast" role="status">${toast}</p>` : "") +
    `<main>${body}</main>` +
    `<footer class="foot muted small">Dragon Tamer v${game.version}</footer>`;
  toast = "";
}

function announceQuests(newly) {
  if (newly.length) say(newly.map((q) => `Completed: ${q.name}.`).join(" "));
}

function onKey(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const tag = event.target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  let key = event.key.toLowerCase();
  if (key === " " || key === "spacebar") key = "enter";
  // Enter and Space already press a focused button; don't press a second one.
  if (key === "enter" && event.target.closest && event.target.closest("button")) return;
  const button = root.querySelector(`button[data-key="${CSS.escape(key)}"]:not(:disabled)`);
  if (!button) return;
  event.preventDefault();
  button.click();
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
  if (d.answer) {
    answerQuiz(d.answer);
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
  if (d.move) {
    const f = view.name === "dojo" ? dojo && dojo.fight : fight;
    if (f && !f.over) takeTurn(f, d.move);
    return;
  }
  if (d.tame) return tame();

  switch (d.act) {
    case "next":
      advance();
      return render();
    case "skip":
      skipTraining();
      return render();
    case "train":
      state.setDojo({ offered: true });
      startTraining("returning");
      return render();
    case "train-skip":
      state.setDojo({ offered: true });
      say(`You can visit ${game.dojo.school} any time. Press D.`);
      return render();
    case "replay":
      startTraining("returning");
      return render();
    case "hunt": {
      const gained = state.hunt();
      say(gained ? `You bring back ${gained} meat.` : "The hunt comes up empty.");
      return render();
    }
    case "leave":
      fight = null;
      return render();
    case "reset":
      if (confirm("Delete this save and start over?")) {
        state.reset();
        fight = null;
        dojo = null;
        startTraining("new");
        say("A new saga begins.");
        render();
      }
      return;
  }
}
