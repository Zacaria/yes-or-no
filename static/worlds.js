'use strict';
const W = 30,
  H = 22,
  BURN = 4,
  TICK = 260,
  SANDBOX_CUT = { x0: 16, y0: 0, x1: 17, y1: H - 1 };
const WORLD = { yes: 'cut', no: 'whole' };

/* ---------- pure functions: no DOM down to the next banner (the tests run this part in Node) ---------- */

// Every roll is a pure hash of (seed, a, b, c): no shared RNG stream, so worlds differ only where the cut makes them.
function hash(a, b, c, d) {
  let h = 2166136261;
  for (const v of [a, b, c, d]) {
    h = Math.imul(h ^ v, 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 1274126177);
  }
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const inRect = (r, x, y) => !!r && x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

// Rows of T (tree), . (ground), ~ (water), like `forest` in a saved record.
function makeForest(seed) {
  return Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (_, x) =>
      (x - 7) ** 2 / 7 + (y - 16) ** 2 / 3 < 1 ? '~' : hash(seed, x, y, 1) < 0.76 ? 'T' : '.',
    ).join(''),
  );
}

// Returns the same shape as a world of a saved record (docs/contract.md). No ignite: the unlit forest.
function simulate(grid, seed, ignite, cut) {
  const state = new Uint8Array(W * H),
    age = new Uint8Array(W * H),
    fire = []; // state: 1 tree, 2 burning
  let trees = 0,
    felled = 0,
    burned = 0;
  grid.forEach((row, y) => {
    [...row].forEach((c, x) => {
      if (c !== 'T') return;
      trees++;
      if (inRect(cut, x, y)) felled++;
      else state[y * W + x] = 1;
    });
  });
  const catchFire = (list) => {
    const got = [];
    for (const j of list)
      if (state[j] === 1) {
        state[j] = 2;
        got.push(j);
      }
    fire.push(got);
    burned += got.length;
  };
  if (ignite) catchFire([ignite[1] * W + ignite[0]]);
  while (state.includes(2)) {
    const lit = [];
    for (let i = 0; i < W * H; i++)
      if (state[i] === 2) {
        const x = i % W,
          y = (i / W) | 0,
          a = age[i];
        const tryAt = (nx, ny, p, salt) => {
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) return;
          const j = ny * W + nx;
          if (state[j] === 1 && hash(seed, i * 7 + salt, j, a) < p) lit.push(j);
        };
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++)
            if (dx || dy)
              tryAt(
                x + dx,
                y + dy,
                (dx > 0 ? 0.34 : dx < 0 ? 0.07 : 0.17) * (dx && dy ? 0.7 : 1),
                1,
              );
        for (let k = 3; k <= 4; k++)
          tryAt(x + k, y + ((hash(seed, i, k, a + 9) * 3) | 0) - 1, 0.004, k); // embers
      }
    for (let i = 0; i < W * H; i++) if (state[i] === 2 && ++age[i] >= BURN) state[i] = 0;
    catchFire(lit);
  }
  return { trees, cut: felled, burned, standing: trees - felled - burned, fire };
}

// The nearest tree that stands in both worlds, as [x, y].
function snap(grid, x, y, cut) {
  let best = null,
    bd = Infinity;
  grid.forEach((row, j) => {
    [...row].forEach((c, i) => {
      const d = (i - x) ** 2 + (j - y) ** 2;
      if (c === 'T' && !inRect(cut, i, j) && d < bd) {
        bd = d;
        best = [i, j];
      }
    });
  });
  return best;
}

function countsAt(world, tick) {
  const burned = world.fire.slice(0, tick + 1).reduce((n, cells) => n + cells.length, 0);
  return { standing: world.trees - world.cut - burned, burned, cut: world.cut };
}
const burning = (world, tick) => tick < world.fire.length - 1;

// tick < 0 means unlit.
function sentence(record, tick, choice, sandbox) {
  const { cut, whole } = record.worlds,
    a = cut.standing,
    b = whole.standing;
  if (tick < 0)
    return sandbox
      ? 'Tap a tree on either island. The same one burns on both.'
      : `The dotted line marks the ${cut.cut} trees my agent would cut. The cross marks where the match falls.`;
  if (!choice)
    return burning(cut, tick) || burning(whole, tick)
      ? 'The fire is burning. Yes or no? Answer whenever you like.'
      : `Both fires are out: ${a} trees still stand with the firebreak, ${b} without. Which future do you keep?`;
  if (burning(record.worlds[WORLD[choice]], tick))
    return `You said ${choice}. The other future is gone. Watch your fire burn out.`;
  if (a === b) return 'Draw: both futures leave the same number of trees.';
  const n = Math.abs(a - b);
  return `${(a > b) === (choice === 'yes') ? 'Good call.' : 'Costly call.'} ${a > b ? 'Cutting' : 'Leaving the forest whole'} kept ${n} more ${n === 1 ? 'tree' : 'trees'} standing: ${Math.max(a, b)} against ${Math.min(a, b)}.`;
}

/* ---------- pixel art ---------- */
const GROUND = 0,
  TREE = 1,
  FIRE = 2,
  ASH = 3,
  STUMP = 4,
  WATER = 5;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const mk = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
function sprite(w, h, pix) {
  const c = mk(w, h),
    g = c.getContext('2d');
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const col = pix(x, y, BAYER[(y % 4) * 4 + (x % 4)]);
      if (col) {
        g.fillStyle = col;
        g.fillRect(x, y, 1, 1);
      }
    }
  return c;
}
const shade = (x, w, d, cols) =>
  cols[Math.max(0, Math.min(cols.length - 1, ((x / w) * (cols.length - 1) + d) | 0))];
const trunk = (x, y, h) => (x === 4 && y >= h - 3 ? '#4a2f22' : null);
const TREES = [
  sprite(9, 13, (x, y, d) =>
    y < 11 && Math.abs(x - 4) <= ((y % 4) + y / 3) * 0.8
      ? shade(x, 8, d, ['#92b3a5', '#597e78', '#405d61', '#2b414b'])
      : trunk(x, y, 13),
  ),
  sprite(9, 13, (x, y, d) =>
    (x - 4) ** 2 / 15 + (y - 5) ** 2 / 24 < 1
      ? shade(x + y * 0.4, 11, d, ['#a0aabf', '#697896', '#495974', '#303d52'])
      : trunk(x, y, 13),
  ),
  sprite(9, 13, (x, y, d) =>
    (x - 4) ** 2 / 11 + (y - 6) ** 2 / 31 < 1
      ? shade(x, 8, d, ['#cda49e', '#996f79', '#704f63', '#493949'])
      : trunk(x, y, 13),
  ),
];
const ASHES = sprite(9, 13, (x, y, d) =>
  (x === 4 && y > 4) || (y === 7 && x === 3) || (y === 6 && x === 2) || (y === 9 && x === 5)
    ? '#171313'
    : y > 10 && Math.abs(x - 4) < 4 && d < 0.4
      ? '#8d8178'
      : null,
);
const STUMPS = sprite(9, 13, (x, y) =>
  y === 10 && x > 2 && x < 6 ? '#e8c48a' : y > 10 && x > 2 && x < 6 ? '#7a4e31' : null,
);
const FLAMES = [0, 1, 2, 3].map((f) =>
  sprite(9, 15, (x, y, d) => {
    const t = (14 - y) / 14,
      sway = Math.sin(f * 1.57 + y * 0.7) * t * 1.8,
      r = Math.abs(x - 4 - sway),
      half = 4.2 * (1 - t) + (y > 11 ? -1 : 0.3);
    return r < half && d > t - 0.55
      ? r < half * 0.35 && t < 0.45
        ? '#eac99a'
        : r < half * 0.7
          ? '#de965f'
          : '#b95d43'
      : null;
  }),
);

const ground = (c, d, x) =>
  c === WATER
    ? d < 0.3
      ? '#a4c9c6'
      : '#456679'
    : c === ASH || c === FIRE
      ? d < 0.4
        ? '#4a3b34'
        : '#2a2322'
      : c === STUMP
        ? d < 0.5
          ? '#c59a62'
          : '#a67c4e'
        : d < 0.25 + x / 90
          ? '#485f70'
          : '#324655';

const ISO = {
  w: (W + H) * 4 + 8,
  h: (W + H) * 2 + 28,
  pos: (x, y) => [(x - y + H) * 4 + 4, (x + y) * 2 + 14],
  pick: (px, py) => {
    const a = (px - 4) / 4 - H,
      b = (py - 14) / 2;
    return [(a + b) / 2, (b - a) / 2];
  },
};

/* ---------- state ---------- */
const $ = (s) => document.querySelector(s);
const view = $('#view'),
  ctx = view.getContext('2d'),
  stage = $('#stage'),
  panel = $('#panel');
const imgs = { yes: mk(ISO.w, ISO.h), no: mk(ISO.w, ISO.h) };
let sandbox = false,
  recorded = null,
  failed = false,
  record = null,
  maps = null;
let seed = 7,
  cur = snap(makeForest(7), 6, 10, SANDBOX_CUT);
let tick = -1,
  choice = null,
  chosenAt = 0,
  clock = 0,
  frame = 0,
  lastDraw = 0,
  raf = 0,
  rects = {},
  width = 0;

const aim = () => (sandbox ? cur : record.gestures[0].ignite);
const grown = (ignite) => {
  const forest = makeForest(seed);
  return {
    seed,
    forest,
    cut: SANDBOX_CUT,
    gestures: [{ tick: 0, ignite }],
    worlds: {
      whole: simulate(forest, seed, ignite, null),
      cut: simulate(forest, seed, ignite, SANDBOX_CUT),
    },
  };
};

function load(next) {
  record = next;
  maps = null;
  if (!next) return;
  maps = {};
  for (const k of ['yes', 'no']) {
    const base = new Uint8Array(W * H),
      at = new Int16Array(W * H).fill(-1);
    next.forest.forEach((row, y) => {
      [...row].forEach((c, x) => {
        base[y * W + x] =
          c === '~'
            ? WATER
            : c !== 'T'
              ? GROUND
              : k === 'yes' && inRect(next.cut, x, y)
                ? STUMP
                : TREE;
      });
    });
    next.worlds[WORLD[k]].fire.forEach((cells, t) => {
      for (const i of cells) at[i] = t;
    });
    maps[k] = { base, at };
  }
}

function reset() {
  clearInterval(clock);
  tick = -1;
  choice = null;
  load(sandbox ? grown(null) : recorded);
  ui();
}
function strike() {
  if (tick >= 0 || !record) return;
  if (sandbox) load(grown(cur));
  const end = Math.max(record.worlds.cut.fire.length, record.worlds.whole.fire.length) - 1;
  tick = 0;
  clock = setInterval(() => {
    if (++tick >= end) clearInterval(clock);
    ui();
  }, TICK);
  ui();
}
function decide(c) {
  if (tick < 0 || choice) return;
  choice = c;
  chosenAt = performance.now();
  ui();
  $('#go').focus({ preventScroll: true });
}

const set = (el, text) => {
  if (el.textContent !== text) el.textContent = text;
};
function ui() {
  panel.classList.toggle('loading', !record);
  for (const [k, id] of [
    ['yes', '#cy'],
    ['no', '#cn'],
  ]) {
    const el = $(id),
      n = record && countsAt(record.worlds[WORLD[k]], tick);
    for (const dd of el.querySelectorAll('dd')) set(dd, n ? String(n[dd.dataset.k]) : '–');
    el.classList.toggle('gone', !!choice && choice !== k);
    $('#' + k).disabled = tick < 0 || !!choice;
  }
  set(
    $('#go'),
    tick < 0 ? 'Strike the match' : sandbox ? 'Pick another tree' : 'Replay the recording',
  );
  $('#go').disabled = !record;
  $('#fresh').hidden = !sandbox;
  $('#fail').hidden = sandbox || !failed;
  $('#why').hidden = sandbox || !recorded;
  set(
    $('#lede'),
    sandbox
      ? 'This forest grows in your browser, with a fixed firebreak two columns wide. Pick a tree to light.'
      : recorded
        ? `My agent wants to cut ${recorded.worlds.cut.cut} trees before the fire. Strike the match and watch both answers burn.`
        : failed
          ? ' '
          : '',
  );
  set($('#status'), record ? sentence(record, tick, choice, sandbox) : '');
  lastDraw = 0;
}

/* ---------- layout and drawing ---------- */
function layout() {
  width = stage.clientWidth;
  const cw = width,
    narrow = cw < 700,
    ratio = ISO.h / ISO.w,
    top = 26,
    gap = 18;
  // wide screens: the height cap keeps the cards in the first screen
  const w = narrow ? cw * 0.8 : Math.min((cw - gap) / 2, Math.max(220, innerHeight * 0.43) / ratio),
    h = w * ratio;
  const ch = Math.round(narrow ? top * 2 + h * 2 + gap : top + h + 40),
    x0 = narrow ? (cw - w) / 2 : (cw - w * 2 - gap) / 2;
  const fw = narrow ? cw : Math.min(cw, (ch - top) / ratio),
    fh = fw * ratio; // the winner grows inside the stage, which never resizes
  rects = {
    yes: { x: x0, y: top, w, h },
    no: narrow ? { x: x0, y: top * 2 + h + gap, w, h } : { x: x0 + w + gap, y: top, w, h },
    full: { x: (cw - fw) / 2, y: narrow ? (ch - fh) / 2 : top, w: fw, h: fh },
  };
  const dpr = devicePixelRatio || 1;
  view.width = Math.round(cw * dpr);
  view.height = Math.round(ch * dpr);
  view.style.height = ch + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  lastDraw = 0;
}

function render(k) {
  const g = imgs[k].getContext('2d'),
    { base, at } = maps[k],
    cut = record.cut;
  const cell = base.map((c, i) =>
    c === TREE && at[i] >= 0 && at[i] <= tick ? (tick - at[i] < BURN ? FIRE : ASH) : c,
  );
  g.clearRect(0, 0, ISO.w, ISO.h);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x,
        [px, py] = ISO.pos(x, y);
      if (x === W - 1 || y === H - 1)
        for (let j = 1; j < 11; j++) {
          g.fillStyle =
            j < 3 ? '#a4c9c6' : BAYER[(j % 4) * 4 + ((x + y) % 4)] < j / 13 ? '#242d3e' : '#566477';
          g.fillRect(px - 4, py + j, 8, 1);
        }
      for (let r = -2; r <= 2; r++) {
        const hw = Math.abs(r) === 2 ? 1 : Math.abs(r) === 1 ? 3 : 5;
        g.fillStyle = ground(cell[i], BAYER[((py + r) % 4) * 4 + ((x + r + 4) % 4)], x);
        g.fillRect(px - hw, py + r, hw * 2, 1);
      }
    }
  // row order is back to front
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x,
        c = cell[i],
        [px, py] = ISO.pos(x, y);
      if (c === TREE) g.drawImage(TREES[(hash(record.seed, x, y, 2) * 3) | 0], px - 4, py - 11);
      else if (c === ASH) g.drawImage(ASHES, px - 4, py - 11);
      else if (c === STUMP) g.drawImage(STUMPS, px - 4, py - 11);
      else if (c === FIRE) {
        g.drawImage(ASHES, px - 4, py - 11);
        g.drawImage(FLAMES[(frame + i) % 4], px - 4, py - 13);
      }
    }
  // proposed cut, dotted around its exact rectangle, over the trees so three of them still show
  const x0 = cut.x0 - 0.5,
    x1 = cut.x1 + 0.5,
    y0 = cut.y0 - 0.5,
    y1 = cut.y1 + 0.5,
    dots = [];
  for (let x = x0; x <= x1; x++) dots.push([x, y0], [x, y1]);
  for (let y = y0 + 1; y < y1; y++) dots.push([x0, y], [x1, y]);
  for (const [color, off] of [
    ['#19222e', 0],
    ['#ffe3a0', -1],
  ]) {
    // drop shadow only: a full halo would hide the small fire next to it
    g.fillStyle = color;
    for (const [x, y] of dots) {
      const [px, py] = ISO.pos(x, y);
      g.fillRect(Math.round(px) + off, Math.round(py) + off, 2, 2);
    }
  }
  // rising embers
  for (let i = 0; i < W * H; i++)
    if (cell[i] === FIRE) {
      const [px, py] = ISO.pos(i % W, (i / W) | 0),
        t = (frame + i * 5) % 12;
      g.fillStyle = t < 6 ? '#d5a574' : '#c77754';
      g.fillRect((px + t / 2 + (i % 3) - 2) | 0, py - 9 - t, 1, 1);
    }
  if (tick < 0) {
    const [px, py] = ISO.pos(...aim()),
      marks = [
        [-6, -1, 4, 2],
        [2, -1, 4, 2],
        [-1, -7, 2, 4],
        [-1, 3, 2, 4],
      ];
    g.fillStyle = '#19222e';
    for (const [dx, dy, w, h] of marks) g.fillRect(px + dx - 1, py + dy - 1, w + 2, h + 2);
    g.fillStyle = '#fff';
    for (const [dx, dy, w, h] of marks) g.fillRect(px + dx, py + dy, w, h);
  }
}

const ease = (t) => 1 - (1 - t) ** 3;
const lerp = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  w: a.w + (b.w - a.w) * t,
  h: a.h + (b.h - a.h) * t,
});
const blit = (img, r) => ctx.drawImage(img, r.x, r.y, r.w, r.h);
const COLOR = { yes: '#d8b68c', no: '#a4c9c6' };
function plate(text, x, y, c) {
  ctx.font = 'bold 13px ui-monospace,monospace';
  const w = ctx.measureText(text).width + 26;
  ctx.fillStyle = '#19222e';
  ctx.fillRect(x, y, w, 22);
  ctx.strokeStyle = c;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, 20);
  ctx.fillStyle = c;
  ctx.fillRect(x + 7, y + 7, 8, 8);
  ctx.fillStyle = '#e6e4de';
  ctx.fillText(text, x + 20, y + 16);
}
function cutMarker(k, r) {
  // before the strike, names the dotted rectangle
  const [px, py] = ISO.pos(record.cut.x0 - 0.5, record.cut.y0 - 0.5),
    x = r.x + (px / ISO.w) * r.w,
    y = r.y + (py / ISO.h) * r.h;
  ctx.fillStyle = '#ffe3a0';
  ctx.fillRect(x - 1, y - 16, 2, 14);
  plate('cut ' + record.worlds.cut.cut, x - 10, y - 36, '#ffe3a0');
}
function collapse(img, r, t) {
  // the refused world breaks into blocks and falls
  const B = 12,
    sx = r.w / img.width,
    sy = r.h / img.height;
  ctx.save();
  for (let y = 0; y < img.height; y += B)
    for (let x = 0; x < img.width; x += B) {
      const q = Math.max(0, t - hash(record.seed, x, y, 5) * 0.7),
        a = 1 - q * 1.1;
      if (a <= 0) continue;
      ctx.globalAlpha = a;
      const bw = Math.min(B, img.width - x),
        bh = Math.min(B, img.height - y),
        s = 1 - q * 0.5;
      ctx.drawImage(
        img,
        x,
        y,
        bw,
        bh,
        r.x + x * sx + (hash(record.seed, x, y, 6) - 0.5) * q * 60,
        r.y + y * sy + q * q * 260,
        bw * sx * s + 0.5,
        bh * sy * s + 0.5,
      );
    }
  ctx.restore();
}
function placeholder(r) {
  // breathing diamond where an island is about to appear
  const x = r.x + r.w / 2,
    y = r.y + r.h / 2;
  ctx.globalAlpha = 0.7 + 0.3 * Math.sin(frame / 3 + (r === rects.no ? 2 : 0));
  ctx.fillStyle = '#3b5063';
  ctx.beginPath();
  ctx.moveTo(x, r.y + r.h * 0.06);
  ctx.lineTo(r.x + r.w * 0.96, y);
  ctx.lineTo(x, r.y + r.h * 0.94);
  ctx.lineTo(r.x + r.w * 0.04, y);
  ctx.fill();
  ctx.globalAlpha = 1;
}
function draw(now) {
  ctx.clearRect(0, 0, width, parseFloat(view.style.height));
  if (!record) {
    if (!failed) {
      placeholder(rects.yes);
      placeholder(rects.no);
    }
    return;
  }
  const t = choice ? Math.min(1, (now - chosenAt) / 1800) : 0;
  for (const k of ['yes', 'no']) render(k);
  if (!choice) {
    for (const k of ['yes', 'no']) {
      const r = { ...rects[k], y: rects[k].y + Math.sin(frame / 7 + (k === 'no' ? 2 : 0)) * 2 };
      blit(imgs[k], r);
      plate(
        k === 'yes' ? 'YES · firebreak cut' : 'NO · forest left whole',
        r.x,
        r.y - 25,
        COLOR[k],
      );
      if (tick < 0) cutMarker(k, r);
    }
  } else {
    const other = choice === 'yes' ? 'no' : 'yes',
      r = lerp(rects[choice], rects.full, ease(t));
    collapse(imgs[other], rects[other], t * 1.7);
    blit(imgs[choice], r);
    if (t === 1)
      plate('YOUR WORLD · ' + choice.toUpperCase(), Math.max(0, r.x), r.y - 24, COLOR[choice]);
  }
}
function loop(now) {
  raf = requestAnimationFrame(loop);
  if (now - lastDraw < (choice && now - chosenAt < 2000 ? 30 : 110)) return; // slow flicker, smooth collapse
  lastDraw = now;
  frame++;
  draw(now);
}

/* ---------- input ---------- */
function toCell(e) {
  const b = view.getBoundingClientRect(),
    px = e.clientX - b.left,
    py = e.clientY - b.top;
  const r = [rects.yes, rects.no].find(
    (r) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h,
  );
  if (!r) return null;
  const [x, y] = ISO.pick(((px - r.x) / r.w) * ISO.w, ((py - r.y) / r.h) * ISO.h);
  return x > -1 && y > -1 && x < W && y < H ? [x, y] : null;
}
const aimAt = (c) => {
  cur = snap(record.forest, c[0], c[1], SANDBOX_CUT);
  lastDraw = 0;
};
view.addEventListener('click', (e) => {
  const c = sandbox && tick < 0 && toCell(e);
  if (c) {
    aimAt(c);
    strike();
  }
});
view.addEventListener('pointermove', (e) => {
  const c = sandbox && tick < 0 && e.pointerType !== 'touch' && toCell(e);
  if (c) aimAt(c);
});
view.addEventListener('keydown', (e) => {
  if (!sandbox || tick >= 0) return;
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (d) {
    // next tree that way, jumping over gaps and the cut
    for (
      let x = cur[0] + d[0], y = cur[1] + d[1];
      x >= 0 && y >= 0 && x < W && y < H;
      x += d[0], y += d[1]
    )
      if (record.forest[y][x] === 'T' && !inRect(SANDBOX_CUT, x, y)) {
        cur = [x, y];
        lastDraw = 0;
        break;
      }
  } else if (e.key === 'Enter' || e.key === ' ') strike();
  else return;
  e.preventDefault();
});
$('#yes').onclick = () => decide('yes');
$('#no').onclick = () => decide('no');
$('#go').onclick = () => {
  if (tick < 0) return strike();
  reset();
  if (!sandbox) strike();
};
$('#fresh').onclick = () => {
  seed++;
  cur = snap(makeForest(seed), 6, 10, SANDBOX_CUT);
  reset();
};

/* ---------- tabs ---------- */
const TABS = ['recorded', 'sandbox'];
function setTab() {
  sandbox = location.hash === '#sandbox';
  const name = TABS[+sandbox];
  for (const n of TABS) {
    const b = $('#t-' + n);
    b.setAttribute('aria-selected', n === name);
    b.tabIndex = n === name ? 0 : -1;
  }
  panel.setAttribute('aria-labelledby', 't-' + name);
  panel.dataset.tab = name;
  view.setAttribute('role', sandbox ? 'application' : 'img');
  view.setAttribute(
    'aria-label',
    sandbox
      ? 'Two forests, with and without the firebreak. Arrow keys aim, Enter strikes the match.'
      : 'Recorded replay of the same fire in two forests, with and without the firebreak.',
  );
  if (sandbox) view.tabIndex = 0;
  else view.removeAttribute('tabindex');
  reset();
}
TABS.forEach((n, i) => {
  const b = $('#t-' + n);
  b.onclick = () => (location.hash = n);
  b.onkeydown = (e) => {
    const to = { ArrowRight: 1 - i, ArrowLeft: 1 - i, Home: 0, End: 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    location.hash = TABS[to];
    $('#t-' + TABS[to]).focus();
  };
});

async function fetchRecord() {
  failed = false;
  ui();
  try {
    const res = await fetch('/world.json', { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(res.status);
    const d = await res.json();
    if (!d.forest || !d.cut || !d.gestures?.[0] || !d.worlds?.cut?.fire || !d.worlds?.whole?.fire)
      throw new Error('not a record');
    recorded = d;
    $('#why-n').textContent = d.worlds.cut.cut;
    $('#wish').textContent = `“${d.wish}”`;
    $('#answer').textContent = `“${d.why}”`;
  } catch {
    failed = true;
  }
  if (sandbox) ui();
  else reset();
}
$('#retry').onclick = fetchRecord;

addEventListener('hashchange', setTab);
addEventListener('resize', layout);
new ResizeObserver(() => {
  if (stage.clientWidth !== width) layout();
}).observe(stage);
new IntersectionObserver(([e]) => {
  if (!e.isIntersecting) {
    cancelAnimationFrame(raf);
    raf = 0;
  } else if (!raf) raf = requestAnimationFrame(loop);
}).observe(view);
layout();
setTab();
fetchRecord();
