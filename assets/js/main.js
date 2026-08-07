/* Boot: fetch the compiled game data, hydrate state, hand off to the UI.
 * Handles the three states of the request explicitly — a game that silently
 * shows nothing is worse than one that says what went wrong.
 */

import * as state from "./state.js";
import * as ui from "./ui.js";

const root = document.getElementById("app");
const base = window.DT_BASE || "";

async function boot() {
  root.innerHTML = `<p class="loading">Waking the dragons…</p>`;
  try {
    const response = await fetch(`${base}/assets/data/game.json`, { cache: "no-cache" });
    if (!response.ok) throw new Error(`game data returned ${response.status}`);
    const game = await response.json();

    state.attachData(game);
    state.load();
    const granted = state.applyDaily();
    state.checkQuests();

    ui.init(game, root);
    if (granted) console.info(`daily allowance: ${granted} meat`);
  } catch (err) {
    console.error(err);
    root.innerHTML = `
      <div class="error" role="alert">
        <h2>The hall is cold</h2>
        <p>Game data could not be loaded. If you are running locally, build it first:</p>
        <pre>python3 tools/build_data.py</pre>
        <p class="muted">${err.message}</p>
      </div>`;
  }
}

boot();
