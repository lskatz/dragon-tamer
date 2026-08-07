/* Procedural dragon renderer.
 *
 * One parts system drives every dragon in the game. Size and battle wear both
 * come from the stage `render` block in _data/stages.yml; colour comes from the
 * type palette in _data/types.yml. Adding a species costs zero art.
 *
 * drawDragon() returns an SVG fragment string positioned so the feet land on
 * `groundY` and the body is centred on `cx`.
 */

const SCAR_OFFSETS = [
  [-6, -12, 13, 7],
  [24, 3, 9, -6],
  [9, 9, 11, 5],
  [null, null, 0.7, 0.5], // head scar, resolved against head coords
  [-13, 4, 8, 8],
  [22, -13, 7, 6],
  [3, -16, 10, 4],
];

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * factor);
  const g = Math.round(((n >> 8) & 255) * factor);
  const b = Math.round((n & 255) * factor);
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

function horn(bx, by, len, thickness, colour) {
  const tx = bx - len * 0.72;
  const ty = by - len;
  return (
    `<path fill="${colour}" d="M${bx - thickness} ${by}` +
    `Q${bx - len * 0.55} ${by - len * 0.5} ${tx} ${ty}` +
    `Q${bx + len * 0.1} ${by - len * 0.42} ${bx + thickness} ${by + thickness * 0.4}Z"/>`
  );
}

function wing(sx, sy, w, tears, fill, boneColour) {
  let d =
    `M${sx} ${sy}L${sx - 7 * w} ${sy - 36 * w}L${sx - 3 * w} ${sy - 60 * w}` +
    `Q${sx + 13 * w} ${sy - 50 * w} ${sx + 27 * w} ${sy - 40 * w}` +
    `Q${sx + 20 * w} ${sy - 26 * w} ${sx + 32 * w} ${sy - 13 * w}` +
    `Q${sx + 20 * w} ${sy - 4 * w} ${sx + 19 * w} ${sy + 7 * w}` +
    `Q${sx + 9 * w} ${sy + 4 * w} ${sx} ${sy}Z`;

  // Tears are extra subpaths punched out with evenodd, so they are real holes
  // rather than shapes painted in the background colour.
  for (let i = 0; i < tears; i++) {
    const ax = sx + (24 - i * 5) * w;
    const ay = sy + (-38 + i * 13) * w;
    d += `M${ax} ${ay}L${ax - 7 * w} ${ay + 3 * w}L${ax - w} ${ay + 9 * w}Z`;
  }

  return (
    `<path fill="${fill}" fill-rule="evenodd" d="${d}"/>` +
    `<path stroke="${boneColour}" stroke-width="${1.6 * w}" fill="none" ` +
    `d="M${sx} ${sy}L${sx - 3 * w} ${sy - 60 * w}` +
    `M${sx} ${sy}L${sx + 27 * w} ${sy - 40 * w}` +
    `M${sx} ${sy}L${sx + 32 * w} ${sy - 13 * w}"/>`
  );
}

function leg(x, groundY, bodyY, s, colour, clawColour) {
  let out =
    `<ellipse cx="${x}" cy="${bodyY + 7 * s}" rx="${12 * s}" ry="${15 * s}" fill="${colour}"/>` +
    `<path stroke="${colour}" stroke-width="${9 * s}" stroke-linecap="round" fill="none" ` +
    `d="M${x} ${bodyY + 16 * s}Q${x - 4 * s} ${groundY - 16 * s} ${x + 3 * s} ${groundY - 6 * s}"/>` +
    `<path fill="${colour}" d="M${x - 6 * s} ${groundY - 7 * s}L${x + 13 * s} ${groundY - 6 * s}` +
    `L${x + 13 * s} ${groundY}L${x - 6 * s} ${groundY}Z"/>`;
  for (let i = 0; i < 3; i++) {
    const y = groundY - 5 * s + i * 2.2 * s;
    out += `<path fill="${clawColour}" d="M${x + 13 * s} ${y}L${x + 20 * s} ${y + 2 * s}L${x + 13 * s} ${y + 3.6 * s}Z"/>`;
  }
  return out;
}

export function drawDragon(cx, groundY, r, palette) {
  const s = r.scale;
  const body = palette.body;
  const light = palette.light;
  const accent = palette.accent;
  const dark = shade(body, 0.72);
  const scarColour = "#f0e6d2";

  const bodyY = groundY - 40 * s;
  const haunchX = cx - 21 * s;
  const haunchR = 22 * s;
  const chestX = cx + 20 * s;
  const chestR = 16.5 * s;
  const w = r.wing * s;
  const neckLen = 40 * r.neck * s;
  const headR = 14 * r.head * s;
  const headX = chestX + 9 * s + neckLen * 0.62;
  const headY = bodyY - neckLen * 0.92 - headR * 0.45;
  const shoulderX = chestX - s;
  const shoulderY = bodyY - chestR * 0.75;

  let o = `<ellipse cx="${cx}" cy="${groundY + 2}" rx="${haunchR * 2.1}" ry="${6.5 * s}" fill="rgba(40,50,34,.26)"/>`;

  // tail
  o +=
    `<path fill="${dark}" d="M${haunchX - haunchR * 0.2} ${bodyY - 7 * s}` +
    `Q${cx - haunchR * 2.2} ${bodyY - 4 * s} ${cx - haunchR * 2.85} ${bodyY - 30 * s}` +
    `L${cx - haunchR * 2.5} ${bodyY - 24 * s}` +
    `Q${cx - haunchR * 1.8} ${bodyY + 9 * s} ${haunchX - haunchR * 0.2} ${bodyY + 11 * s}Z"/>`;
  if (r.blade) {
    o +=
      `<path fill="${accent}" d="M${cx - haunchR * 2.78} ${bodyY - 28 * s}` +
      `L${cx - haunchR * 3.3} ${bodyY - 44 * s}L${cx - haunchR * 2.35} ${bodyY - 31 * s}Z"/>`;
  }

  o += wing(shoulderX - 6 * s, shoulderY + 2 * s, w * 0.9, r.tears, shade(light, 0.62), shade(body, 0.5));
  o += leg(cx - 4 * s, groundY, bodyY, s, dark, shade(accent, 0.8));

  // torso: three overlapping shapes in one colour read as a single silhouette
  o += `<ellipse cx="${haunchX}" cy="${bodyY}" rx="${haunchR}" ry="${haunchR * 0.94}" fill="${body}"/>`;
  o += `<ellipse cx="${chestX}" cy="${bodyY - 3 * s}" rx="${chestR}" ry="${chestR * 1.02}" fill="${body}"/>`;
  o +=
    `<path fill="${body}" d="M${haunchX} ${bodyY - haunchR * 0.95}L${chestX} ${bodyY - chestR * 0.98}` +
    `L${chestX} ${bodyY + chestR * 0.95}L${haunchX} ${bodyY + haunchR * 0.9}Z"/>`;

  // belly plates
  o +=
    `<path fill="${accent}" d="M${haunchX - haunchR * 0.3} ${bodyY + haunchR * 0.72}` +
    `Q${cx} ${bodyY + haunchR * 1.12} ${chestX + chestR * 0.5} ${bodyY + chestR * 0.5}` +
    `L${chestX + chestR * 0.35} ${bodyY - chestR * 0.2}` +
    `Q${cx} ${bodyY + haunchR * 0.42} ${haunchX - haunchR * 0.35} ${bodyY + haunchR * 0.2}Z"/>`;
  for (let i = 0; i < 5; i++) {
    const px = haunchX + i * (chestX - haunchX) * 0.22;
    o +=
      `<path stroke="${shade(accent, 0.78)}" stroke-width="${1.3 * s}" fill="none" ` +
      `d="M${px} ${bodyY + haunchR * 0.35}Q${px + 3 * s} ${bodyY + haunchR * 0.72} ${px} ${bodyY + haunchR * 0.95}"/>`;
  }

  if (r.armor) {
    o +=
      `<path fill="${shade(body, 0.82)}" stroke="${accent}" stroke-width="${1.4 * s}" ` +
      `d="M${chestX - chestR * 0.2} ${bodyY - chestR * 0.95}L${chestX + chestR * 0.95} ${bodyY - chestR * 0.35}` +
      `L${chestX + chestR * 0.8} ${bodyY + chestR * 0.55}L${chestX - chestR * 0.3} ${bodyY + chestR * 0.35}Z"/>`;
    o +=
      `<ellipse cx="${shoulderX - 3 * s}" cy="${shoulderY + 5 * s}" rx="${11 * s}" ry="${9 * s}" ` +
      `fill="${shade(body, 0.7)}" stroke="${accent}" stroke-width="${1.3 * s}"/>`;
  }

  o += leg(cx + 9 * s, groundY, bodyY, s, body, accent);

  // spine spikes
  for (let i = 0; i < r.spikes; i++) {
    const f = r.spikes === 1 ? 0.5 : i / (r.spikes - 1);
    const sx = haunchX - haunchR * 0.55 + f * (chestX - haunchX + haunchR * 0.9);
    const sy = bodyY - (haunchR * 0.98 - f * (haunchR - chestR));
    const h = (4.5 + r.horn * 7) * s * (0.55 + 0.45 * Math.sin(f * Math.PI));
    o += `<path fill="${accent}" d="M${sx} ${sy + 2 * s}L${sx - 2.5 * s} ${sy - h}L${sx + 4.5 * s} ${sy + s}Z"/>`;
  }

  // neck
  o +=
    `<path fill="${body}" d="M${chestX - 2 * s} ${bodyY - chestR * 0.8}` +
    `Q${headX - headR * 2.2} ${headY - headR * 0.1} ${headX - headR * 0.8} ${headY + headR * 0.35}` +
    `L${headX - headR * 0.1} ${headY + headR * 1.25}` +
    `Q${headX - headR * 1.4} ${headY + headR * 1.4} ${chestX + chestR * 0.95} ${bodyY - chestR * 0.05}Z"/>`;

  o += wing(shoulderX + 4 * s, shoulderY - 2 * s, w, r.tears, light, shade(body, 0.62));

  // head
  o += `<ellipse cx="${headX}" cy="${headY}" rx="${headR * 1.2}" ry="${headR * 0.96}" fill="${body}"/>`;
  o +=
    `<path fill="${body}" d="M${headX + headR * 0.3} ${headY - headR * 0.5}` +
    `Q${headX + headR * 2.15} ${headY - headR * 0.25} ${headX + headR * 2.1} ${headY + headR * 0.45}` +
    `Q${headX + headR * 1.3} ${headY + headR * 0.95} ${headX + headR * 0.2} ${headY + headR * 0.85}Z"/>`;
  o +=
    `<path stroke="${shade(body, 0.6)}" stroke-width="${1.3 * s}" fill="none" ` +
    `d="M${headX + headR * 0.4} ${headY + headR * 0.5}` +
    `Q${headX + headR * 1.4} ${headY + headR * 0.62} ${headX + headR * 2.05} ${headY + headR * 0.42}"/>`;

  if (r.armor) {
    for (let i = 0; i < 3; i++) {
      const tx = headX + headR * (0.75 + i * 0.42);
      o += `<path fill="#f4efe2" d="M${tx} ${headY + headR * 0.56}L${tx + headR * 0.2} ${headY + headR * 0.56}L${tx + headR * 0.1} ${headY + headR * 0.86}Z"/>`;
    }
  }

  // ear frill
  o +=
    `<path fill="${shade(light, 0.72)}" d="M${headX - headR * 0.85} ${headY - headR * 0.15}` +
    `L${headX - headR * 2.1 - 6 * s} ${headY - headR * 0.55}L${headX - headR * 1.9 - 4 * s} ${headY + headR * 0.15}` +
    `L${headX - headR * 2.15 - 7 * s} ${headY + headR * 0.55}L${headX - headR * 0.8} ${headY + headR * 0.55}Z"/>`;

  const hornLen = (9 + r.horn * 13) * s;
  o += horn(headX - headR * 0.35, headY - headR * 0.62, hornLen, 2.6 * s, accent);
  if (r.horn_count > 1) {
    o += horn(headX - headR * 0.72, headY - headR * 0.32, hornLen * 0.66, 2.1 * s, shade(accent, 0.85));
  }
  if (r.horn_count > 2) {
    o += horn(headX - headR * 0.05, headY - headR * 0.72, hornLen * 0.5, 1.8 * s, shade(accent, 0.9));
    o +=
      `<ellipse cx="${headX - headR * 0.35 - hornLen * 0.3}" cy="${headY - headR * 0.62 - hornLen * 0.42}" ` +
      `rx="${4.2 * s}" ry="${2.6 * s}" fill="none" stroke="#e8d9a8" stroke-width="${1.8 * s}"/>`;
  }

  if (r.eye === "soft") {
    o += `<circle cx="${headX + headR * 0.5}" cy="${headY - headR * 0.1}" r="${headR * 0.3}" fill="#fff"/>`;
    o += `<circle cx="${headX + headR * 0.58}" cy="${headY - headR * 0.08}" r="${headR * 0.16}" fill="#20201e"/>`;
  } else {
    const iris = r.eye === "glow" ? "#ffca55" : "#f2dfa8";
    o += `<ellipse cx="${headX + headR * 0.52}" cy="${headY - headR * 0.1}" rx="${headR * 0.34}" ry="${headR * 0.22}" fill="${iris}"/>`;
    o += `<ellipse cx="${headX + headR * 0.56}" cy="${headY - headR * 0.1}" rx="${headR * 0.07}" ry="${headR * 0.19}" fill="#20201e"/>`;
    o += `<path fill="${shade(body, 0.72)}" d="M${headX + headR * 0.1} ${headY - headR * 0.52}L${headX + headR} ${headY - headR * 0.3}L${headX + headR * 0.1} ${headY - headR * 0.25}Z"/>`;
  }

  for (let i = 0; i < Math.min(r.scars, SCAR_OFFSETS.length); i++) {
    const [ox, oy, dx, dy] = SCAR_OFFSETS[i];
    const x = ox === null ? headX - headR : cx + ox * s;
    const y = oy === null ? headY + headR * 0.1 : bodyY + oy * s;
    const lx = ox === null ? dx * headR : dx * s;
    const ly = oy === null ? dy * headR : dy * s;
    o +=
      `<path stroke="${scarColour}" stroke-width="${1.7 * s}" stroke-linecap="round" opacity=".75" ` +
      `fill="none" d="M${x} ${y}l${lx} ${ly}"/>`;
  }

  return o;
}

/** Render one dragon into an <svg> element, filling its viewBox. */
export function renderInto(svg, stageRender, palette, opts = {}) {
  const cx = opts.cx ?? 170;
  const groundY = opts.groundY ?? 300;
  svg.innerHTML = drawDragon(cx, groundY, stageRender, palette);
}
