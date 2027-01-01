'use strict';
// The gate: one dot per link read in the last look, one slip for the waiting draft, a barrier that
// only rises for a yes. Wide screens run left to right, phones top to bottom.
// biome-ignore lint/correctness/noUnusedVariables: global, called from the other page scripts
function createGate(root, caption) {
  const bgCanvas = $('.g-bg', root);
  const fgCanvas = $('.g-fg', root);
  const slip = $('.g-slip', root);
  const slipKind = $('.g-slip-k', slip);
  const slipTitle = $('.g-slip-t', slip);
  const slipStamp = $('.g-slip-s', slip);
  const slipFrom = $('.g-slip-f', slip);
  const labels = $('.g-labels', root);

  const PITCH = 8;
  const PER_ROW = 20;
  let data = { sources: [], waiting: null, replay: null, sent: 0, looked: false, loaded: false };
  let L = null;
  let dots = [];
  let scene = null;
  let b = null;
  let f = null;
  let letGo = null;
  let time = 0;
  let previous = 0;
  let frame = 0;
  let onScreen = true;
  let signature = '';

  // seeded, so a resize does not reshuffle the story
  let seed = 1;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  function blockHeight(count) {
    return 22 + Math.max(1, Math.ceil((count || 0) / PER_ROW)) * PITCH + 12;
  }

  function layout(W) {
    const vertical = W < 760;
    const sources = [];
    if (!vertical) {
      // the piles sit just above the belt that carries them away
      const tall = data.sources.reduce((sum, s) => sum + blockHeight(s.count), 0);
      const beltY = Math.max(300, tall + 24);
      let y = beltY - 14 - tall;
      for (const s of data.sources) {
        sources.push({ ...s, x: 4, y });
        y += blockHeight(s.count);
      }
      const H = beltY + 108;
      const slipW = Math.round(Math.min(300, Math.max(222, W * 0.255)));
      const slipH = 142;
      const pivot = { x: Math.round(W * 0.795), y: beltY - 56 };
      const armLen = Math.round(Math.min(232, Math.max(150, W * 0.2)));
      const belt = { x0: 186, x1: W - 58, y: beltY };
      const stop = { x: pivot.x - armLen + 26 - slipW / 2, y: beltY - slipH / 2 - 4 };
      const kept = { x: Math.max(belt.x0 + slipW / 2 + 4, stop.x - 160), y: stop.y };
      return {
        W,
        H,
        vertical,
        sources,
        belt,
        pivot,
        armLen,
        slipW,
        slipH,
        stop,
        kept,
        inbox: { x: W - 54, y: beltY - 52 },
        postFoot: beltY + 48,
      };
    }
    let y = 4;
    for (let i = 0; i < data.sources.length; i += 2) {
      const pair = data.sources.slice(i, i + 2);
      pair.forEach((s, j) => {
        sources.push({ ...s, x: 16 + j * Math.floor((W - 24) / 2), y });
      });
      y += Math.max(...pair.map((s) => blockHeight(s.count))) - 2;
    }
    const srcH = Math.max(y, 40);
    const x = Math.round(W * 0.45);
    const armY = srcH + 300;
    const H = armY + 186;
    const slipW = Math.round(Math.min(248, W - 130));
    const slipH = 136;
    const pivot = { x: Math.min(x + slipW / 2 + 28, W - 34), y: armY };
    const stop = { x, y: armY - 9 - slipH / 2 };
    return {
      W,
      H,
      vertical,
      sources,
      slipW,
      slipH,
      stop,
      pivot,
      armLen: pivot.x - (x - slipW / 2) + 16,
      belt: { x, y0: srcH + 14, y1: H - 74 },
      kept: { x, y: stop.y - 84 },
      inbox: { x, y: H - 58 },
      postFoot: armY + 46,
    };
  }

  function makeDots() {
    seed = 7;
    const list = [];
    L.sources.forEach((s) => {
      for (let k = 0; k < (s.count || 0); k++) {
        list.push({
          source: s.name,
          k,
          home: { x: s.x + (k % PER_ROW) * PITCH, y: s.y + 22 + Math.floor(k / PER_ROW) * PITCH },
        });
      }
    });
    if (!list.length) return list;

    let kept = null;
    if (data.waiting) {
      const own = list.filter((d) => d.source === data.waiting.source);
      const pool = own.length ? own : list;
      kept = pool[Math.floor(pool.length / 2)];
      kept.kept = true;
    }
    const order = list
      .map((d) => [random(), d])
      .sort((a, c) => a[0] - c[0])
      .map((p) => p[1]);
    // fallen dots lie scattered, one free cell each: a drift, not a chart
    const taken = new Set();
    const scatter = (from, to, bottom, rows) => {
      const columns = Math.max(1, Math.floor((to - from) / PITCH));
      for (let tries = 0; ; tries++) {
        const column = Math.floor(random() * columns);
        const row = Math.floor(random() ** 1.6 * (rows + Math.floor(tries / 12)));
        const key = `${from}:${column}:${row}`;
        if (taken.has(key)) continue;
        taken.add(key);
        return { x: from + column * PITCH + (row % 2) * 4, y: bottom - row * 7 };
      }
    };
    order.forEach((d, rank) => {
      d.rank = rank / order.length;
      d.release = d.kept ? 2 : d.rank * 2.8;
      if (d.kept) return;
      if (!L.vertical) {
        const from = L.belt.x0 + 24;
        const to = L.kept.x + 30;
        d.drop = from + random() * (to - from);
        d.rest = scatter(L.belt.x0 + 30, L.kept.x + 90, L.H - 10, 5);
      } else {
        d.drop = L.belt.y0 + 8 + random() * 82;
        const right = rank % 2 === 1;
        const from = right ? L.belt.x + 56 : 8;
        const to = right ? L.W - 12 : L.belt.x - 58;
        d.rest = scatter(from, to, L.H - 10, right ? 5 : 10);
      }
    });
    return list;
  }

  function paintScene() {
    const { W, H, vertical, belt } = L;
    const out = document.createElement('canvas');
    out.width = Math.ceil(W / PX);
    out.height = Math.ceil(H / PX);
    const g = out.getContext('2d');
    const layer = (hex, paint) => g.drawImage(ditherLayer(W, H, hex, paint), 0, 0);
    const rect = (hex, x, y, w, h) => {
      g.fillStyle = hex;
      g.fillRect(
        Math.round(x / PX),
        Math.round(y / PX),
        Math.max(1, Math.round(w / PX)),
        Math.max(1, Math.round(h / PX)),
      );
    };

    const pine = (c, x, foot, h) => {
      c.beginPath();
      for (let i = 0; i < 3; i++) {
        const top = foot - h + i * h * 0.24;
        const half = h * (0.14 + i * 0.07);
        c.moveTo(x, top);
        c.lineTo(x + half, top + h * 0.42);
        c.lineTo(x - half, top + h * 0.42);
      }
      c.fill();
    };
    const lampGlow = (lx, ly, foot, spread) => {
      layer('#FFC75A', (c, tone) => {
        const cone = c.createLinearGradient(0, ly, 0, foot);
        cone.addColorStop(0, tone(0.34));
        cone.addColorStop(1, tone(0.05));
        c.fillStyle = cone;
        c.beginPath();
        c.moveTo(lx - 6, ly);
        c.lineTo(lx + 6, ly);
        c.lineTo(lx + spread, foot);
        c.lineTo(lx - spread, foot);
        c.fill();
        const halo = c.createRadialGradient(lx, ly, 2, lx, ly, 36);
        halo.addColorStop(0, tone(0.8));
        halo.addColorStop(1, tone(0));
        c.fillStyle = halo;
        c.fillRect(lx - 36, ly - 36, 72, 72);
      });
      rect('#06140F', lx - 2, ly, 4, foot - ly);
      rect('#06140F', lx - 9, ly - 10, 18, 4);
      rect('#FFC75A', lx - 6, ly - 6, 12, 10);
      rect('#F6F3E7', lx - 9, ly - 14, 18, 4);
    };
    const moon = (mx, my) => {
      layer('#C9DCD2', (c, tone) => {
        const light = c.createRadialGradient(mx - 8, my - 6, 2, mx, my, 22);
        light.addColorStop(0, tone(1));
        light.addColorStop(1, tone(0.45));
        c.fillStyle = light;
        c.beginPath();
        c.arc(mx, my, 20, 0, Math.PI * 2);
        c.fill();
        c.globalCompositeOperation = 'destination-out';
        c.beginPath();
        c.arc(mx + 11, my - 7, 18, 0, Math.PI * 2);
        c.fill();
      });
    };

    if (!vertical) {
      const horizon = belt.y - 12;
      moon(W * 0.64, 40);
      layer('#235041', (c, tone) => {
        const hill = c.createLinearGradient(0, horizon - 110, 0, horizon);
        hill.addColorStop(0, tone(0.55));
        hill.addColorStop(1, tone(0.04));
        c.fillStyle = hill;
        c.beginPath();
        c.moveTo(188, horizon);
        c.bezierCurveTo(W * 0.3, horizon - 60, W * 0.42, horizon - 30, W * 0.55, horizon - 58);
        c.bezierCurveTo(W * 0.7, horizon - 130, W * 0.82, horizon - 60, W, horizon - 96);
        c.lineTo(W, horizon);
        c.fill();
      });
      layer('#2F6450', (c, tone) => {
        c.fillStyle = tone(0.8);
        [
          [0.58, 74],
          [0.605, 52],
          [0.72, 92],
          [0.745, 62],
          [0.968, 120],
          [0.995, 82],
        ].forEach(([p, h]) => {
          pine(c, W * p, belt.y + 6, h);
        });
      });
      lampGlow(W * 0.885, Math.max(60, belt.y - 226), belt.y, 78);
      // snow under the belt
      layer('#41755F', (c, tone) => {
        const ground = c.createLinearGradient(0, belt.y + 30, 0, H);
        ground.addColorStop(0, tone(0.3));
        ground.addColorStop(0.3, tone(0.06));
        ground.addColorStop(1, tone(0));
        c.fillStyle = ground;
        c.fillRect(0, belt.y + 30, W, H - belt.y - 30);
      });
      rect('#06140F', belt.x0, belt.y, belt.x1 - belt.x0, 14);
      rect('#8FAE9F', belt.x0, belt.y, belt.x1 - belt.x0, 2);
      for (let x = belt.x0 + 40; x < belt.x1; x += 128) rect('#2F6450', x, belt.y + 22, 4, 20);
      rect('#F6F3E7', L.pivot.x - L.armLen - 6, belt.y + 4, 4, 8);
    } else {
      moon(36, belt.y0 + 34);
      layer('#2F6450', (c, tone) => {
        c.fillStyle = tone(0.75);
        [
          [18, 0.5, 66],
          [40, 0.52, 46],
          [W - 20, 0.44, 80],
          [W - 44, 0.45, 50],
        ].forEach(([x, p, h]) => {
          pine(c, x, belt.y0 + (L.pivot.y - belt.y0) * p * 1.6, h);
        });
      });
      lampGlow(W - 26, L.pivot.y - 250, L.pivot.y - 120, 26);
      layer('#41755F', (c, tone) => {
        const ground = c.createLinearGradient(0, H - 70, 0, H);
        ground.addColorStop(0, tone(0));
        ground.addColorStop(1, tone(0.2));
        c.fillStyle = ground;
        c.fillRect(0, H - 70, W, 70);
      });
      rect('#06140F', belt.x - 32, belt.y0, 64, belt.y1 - belt.y0);
      rect('#8FAE9F', belt.x - 34, belt.y0, 2, belt.y1 - belt.y0);
      rect('#8FAE9F', belt.x + 32, belt.y0, 2, belt.y1 - belt.y0);
      rect('#8FAE9F', belt.x - 40, belt.y0, 80, 4);
      rect('#F6F3E7', belt.x - 32, L.pivot.y + 14, 64, 4);
    }
    return out;
  }

  function place(cls, x, y, ...kids) {
    const node = el('div', { class: cls }, ...kids);
    node.style.left = x + 'px';
    node.style.top = y + 'px';
    labels.append(node);
    return node;
  }

  function build() {
    const W = Math.floor(root.clientWidth);
    if (!W) return;
    L = layout(W);
    root.style.height = L.H + 'px';
    b = sizeCanvas(bgCanvas, W, L.H);
    f = sizeCanvas(fgCanvas, W, L.H);
    scene = paintScene();
    dots = makeDots();
    slip.style.width = L.slipW + 'px';
    slip.style.height = L.slipH + 'px';

    labels.textContent = '';
    for (const s of L.sources) {
      const failed = s.count == null;
      const node = place(
        'g-src' + (failed ? ' off' : ''),
        s.x,
        s.y,
        el('span', { text: s.name }),
        el('b', { text: failed ? 'no answer' : String(s.count) }),
      );
      node.style.width = (L.vertical ? (W - 40) / 2 : 160) + 'px';
    }
    // nothing is claimed before the state has arrived
    const inboxNote = data.loaded ? data.sent + ' sent' : '';
    if (L.vertical)
      place(
        'g-note g-inbox',
        L.inbox.x + 46,
        L.inbox.y - 14,
        el('b', { text: 'Inbox' }),
        el('span', { text: inboxNote }),
      );
    else
      place(
        'g-note g-inbox mid',
        L.inbox.x - 4,
        L.belt.y + 24,
        el('b', { text: 'Inbox' }),
        el('span', { text: inboxNote }),
      );
    if (L.vertical)
      place(
        'g-note g-rule',
        14,
        L.pivot.y + 22,
        el('span', { text: 'Opens only' }),
        el('span', { text: 'for a yes' }),
      );
    else
      place(
        'g-note g-rule',
        L.pivot.x + 18,
        L.belt.y + 24,
        el('span', { text: 'Opens only for a yes' }),
      );
    letGo = null;
    const gone = dots.filter((d) => !d.kept).length;
    if (data.waiting && gone) {
      letGo = L.vertical
        ? place(
            'g-note g-gone',
            14,
            L.H - 62 - Math.ceil(gone / 8) * 4,
            el('span', { text: gone + ' let go' }),
          )
        : place(
            'g-note g-gone',
            L.belt.x0 + 24,
            L.belt.y + 24,
            el('span', { text: gone + ' let go' }),
          );
    }
    draw();
  }

  // Seconds per act: replay the last yes, read and keep one, wait, clear the road.
  const acts = () => ({
    replay: data.replay ? 7.4 : 0,
    read: 7.4,
    hold: 9,
    clear: 2.8,
  });

  function now() {
    if (!data.waiting) return { act: 'idle', t: 0 };
    const all = acts();
    let t = time % (all.replay + all.read + all.hold + all.clear);
    for (const act of ['replay', 'read', 'hold', 'clear']) {
      if (t < all[act]) return { act, t };
      t -= all[act];
    }
    return { act: 'hold', t: 0 };
  }

  const lerp = (a, c, u) => ({ x: a.x + (c.x - a.x) * u, y: a.y + (c.y - a.y) * u });
  const bezier = (a, c, d, u) => lerp(lerp(a, c, u), lerp(c, d, u), u);

  // Where one link's dot is, u seconds into the reading act.
  function travel(d, u) {
    if (u < d.release) return { ...d.home, state: 'lit' };
    let s = u - d.release;
    const { belt, vertical } = L;
    const entry = vertical ? { x: belt.x, y: belt.y0 + 4 } : { x: belt.x0 + 6, y: belt.y - 6 };
    const corner = vertical ? { x: entry.x, y: d.home.y } : { x: entry.x + 4, y: d.home.y };
    if (s < 0.8) return { ...bezier(d.home, corner, entry, ease(s / 0.8)), state: 'lit' };
    s -= 0.8;
    const axis = vertical ? 'y' : 'x';
    const speed = vertical ? 120 : 210;
    const end = d.kept ? L.kept[axis] : d.drop;
    const ride = Math.max(0.01, (end - entry[axis]) / speed);
    if (s < ride) return { ...entry, [axis]: entry[axis] + s * speed, state: 'lit' };
    if (d.kept) return null; // it has become the slip
    s = (s - ride) / 0.8;
    if (s >= 1) return { ...d.rest, state: 'gone' };
    const off = { ...entry, [axis]: d.drop };
    const lip = vertical ? { x: d.rest.x, y: off.y } : { x: off.x + 18, y: off.y - 10 };
    return { ...bezier(off, lip, d.rest, s * s * 0.4 + s * 0.6), state: s > 0.3 ? 'gone' : 'lit' };
  }

  function drawDot(x, y, colour, size = 2) {
    b.fillStyle = colour;
    b.fillRect(Math.round(x / PX), Math.round(y / PX), size, size);
  }

  function drawDots(act, t) {
    const LIT = '#F6F3E7';
    const GONE = '#7FA897';
    const SLOT = '#2C5B49';
    for (const d of dots) {
      const chosen = d.kept ? '#FFC75A' : LIT;
      if (act === 'idle') drawDot(d.home.x, d.home.y, GONE);
      else if (act === 'replay') drawDot(d.home.x, d.home.y, LIT);
      else if (act === 'read' || act === 'hold') {
        const p = travel(d, act === 'read' ? t : 99);
        if (!p || p.x !== d.home.x || p.y !== d.home.y) drawDot(d.home.x, d.home.y, SLOT, 1);
        if (p) drawDot(p.x, p.y, p.state === 'gone' ? GONE : chosen, d.kept ? 3 : 2);
      } else {
        // clearing: the drift melts and the piles fill again, one dot at a time
        const u = t / 2.4;
        if (d.rank < u) drawDot(d.home.x, d.home.y, LIT);
        else {
          drawDot(d.home.x, d.home.y, SLOT, 1);
          if (!d.kept && d.rank > u * 1.6) drawDot(d.rest.x, d.rest.y, GONE);
        }
      }
    }
  }

  function showSlip(kind, draft, at, scale = 1, opacity = 1, stamp = '') {
    if (!draft || opacity <= 0) {
      slip.style.visibility = 'hidden';
      return;
    }
    if (slip.dataset.kind !== kind) {
      slip.dataset.kind = kind;
      slipKind.textContent =
        kind === 'waiting' ? 'Waiting for a yes' : ('Last yes ' + day(draft.decided_at)).trim();
      slipTitle.textContent = draft.issue_title || draft.title || '';
      slipFrom.textContent = draft.source ? 'From ' + draft.source : '';
    }
    slipStamp.textContent = stamp;
    slip.style.visibility = 'visible';
    slip.style.opacity = opacity;
    slip.style.transform = `translate(${Math.round(at.x - L.slipW / 2)}px, ${Math.round(at.y - L.slipH / 2)}px) scale(${scale})`;
  }

  function drawFront(angle, sent) {
    f.clearRect(0, 0, fgCanvas.width, fgCanvas.height);
    drawBarrier(f, { x: L.pivot.x, y: L.pivot.y, len: L.armLen, angle, ground: L.postFoot });

    // the inbox: a mailbox with one paper edge per yes
    const X = Math.round(L.inbox.x / PX);
    const Y = Math.round(L.inbox.y / PX);
    const rect = (colour, x, y, w, h) => {
      f.fillStyle = colour;
      f.fillRect(x, y, w, h);
    };
    if (!L.vertical) rect('#06140F', X - 4, Y + 18, 8, Math.round(L.belt.y / PX) - Y - 18);
    // round-topped mailbox with snow on it; the flag is up once something was sent
    for (let row = 0; row < 40; row++) {
      const half = row < 14 ? Math.round(Math.sqrt(1 - ((14 - row) / 15) ** 2) * 24) : 24;
      rect('#06140F', X - half, Y - 21 + row, half * 2, 1);
      if (row > 1 && row < 38) rect('#4C8A72', X - half + 2, Y - 21 + row, half * 2 - 4, 1);
      if (row < 6) rect('#F6F3E7', X - half, Y - 22 + row, half * 2, 1);
    }
    rect('#06140F', X - 15, Y - 4, 30, 5);
    rect('#F6F3E7', X - 15, Y + 1, 30, 1);
    if (sent) {
      rect('#06140F', X + 22, Y - 20, 2, 24);
      rect('#E5452F', X + 24, Y - 20, 9, 7);
    }
  }

  function draw() {
    if (!L) return;
    const { act, t } = now();
    b.clearRect(0, 0, bgCanvas.width, bgCanvas.height);
    b.drawImage(scene, 0, 0);

    // belt marks move only while something travels
    const moving = act === 'replay' || act === 'read';
    const shift = moving ? (time * 60) % 24 : 0;
    b.fillStyle = '#2F6450';
    const { belt } = L;
    if (L.vertical) {
      for (let y = belt.y0 + 6 + shift; y < belt.y1 - 8; y += 24)
        b.fillRect(Math.round(belt.x / PX) - 1, Math.round(y / PX), 2, 4);
    } else {
      for (let x = belt.x0 + 6 + shift; x < belt.x1 - 8; x += 24)
        b.fillRect(Math.round(x / PX), Math.round((belt.y + 7) / PX), 4, 1);
    }
    drawDots(act, t);

    let angle = 0;
    let sent = data.sent;
    let gone = 0;
    if (act === 'replay') {
      // t: ride 0-2.2, wait, rise 3-4.2, pass 4.2-6.2, fall from 6.2
      if (t < 6.2) angle = 1.43 * ease((t - 3) / 1.2);
      else angle = barrierFall(t - 6.2);
      if (t < 4.2)
        showSlip(
          'yes',
          data.replay,
          lerp(L.kept, L.stop, ease(t / 2.2)),
          1,
          Math.min(1, t / 0.5),
          t > 2.5 ? 'yes' : '',
        );
      else {
        const u = ease((t - 4.2) / 2);
        const into = { x: L.inbox.x - (L.vertical ? 0 : 30), y: L.inbox.y };
        showSlip(
          'yes',
          data.replay,
          lerp(L.stop, into, u),
          u < 0.25 ? 1 : 1 - (u - 0.25) * 1.15,
          u < 0.8 ? 1 : (1 - u) / 0.2,
          'yes',
        );
      }
      if (t < 6.2) sent = Math.max(0, sent - 1);
    } else if (act === 'read') {
      // the fall of the last bounce carries over into the next act
      if (data.replay) angle = barrierFall(t + 1.2);
      const kept = dots.find((d) => d.kept);
      const born = kept
        ? kept.release +
          0.8 +
          Math.max(
            0.01,
            (L.vertical ? L.kept.y - L.belt.y0 - 4 : L.kept.x - L.belt.x0 - 6) /
              (L.vertical ? 120 : 210),
          )
        : 2;
      const grow = ease((t - born) / 0.7);
      const roll = ease((t - born - 0.9) / 1.6);
      showSlip(
        'waiting',
        t > born ? data.waiting : null,
        lerp(L.kept, L.stop, roll),
        0.12 + 0.88 * grow,
        grow,
      );
      gone = ease((t - 4.5) / 1);
    } else if (act === 'hold') {
      showSlip('waiting', data.waiting, L.stop);
      gone = 1;
    } else if (act === 'clear') {
      showSlip('waiting', data.waiting, L.stop, 1, 1 - t / 1.2);
      gone = 1 - t / 1;
    } else {
      showSlip('waiting', null);
    }
    if (letGo) letGo.style.opacity = Math.max(0, gone);
    drawFront(angle, sent);
  }

  function tick(stamp) {
    time += previous ? Math.min(0.1, (stamp - previous) / 1000) : 0;
    previous = stamp;
    draw();
    frame = requestAnimationFrame(tick);
  }

  // Animate only when there is something to watch.
  function run() {
    const wanted = onScreen && !document.hidden && data.waiting;
    if (wanted && !frame) {
      previous = 0;
      frame = requestAnimationFrame(tick);
    } else if (!wanted && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }

  function say() {
    const read = data.sources.reduce((sum, s) => sum + (s.count || 0), 0);
    let text;
    if (data.waiting) {
      text = read
        ? `${read} links read in the last look. One kept. It waits at the barrier.`
        : 'One draft waits at the barrier.';
    } else if (data.looked) {
      text = `${read} links read in the last look. Nothing is waiting: the road is empty and the barrier stays down.`;
    } else {
      text = 'No look yet. The road is empty and the barrier is down.';
    }
    caption.textContent = text;
  }

  function update(state) {
    const look = state.last_look;
    data = {
      // shortcut: at most 200 dots per source (feeds return 10 to 40), shrink the pitch if one grows past that
      sources: (look?.sources || []).map((s) => ({
        name: String(s.name),
        count: s.count == null ? null : Math.min(200, Math.max(0, s.count | 0)),
      })),
      looked: Boolean(look),
      loaded: true,
      waiting: state.waiting || null,
      replay: state.history.find((h) => h.choice === 'yes') || null,
      sent: state.history.filter((h) => h.choice === 'yes').length,
    };
    const next = JSON.stringify([data.loaded, data.sources, data.waiting?.id, data.sent]);
    if (next !== signature) {
      signature = next;
      time = 0;
      slip.dataset.kind = '';
      build();
    }
    say();
    run();
  }

  let width = 0;
  new ResizeObserver(() => {
    if (root.clientWidth !== width) {
      width = root.clientWidth;
      build();
    }
  }).observe(root);
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    run();
  }).observe(root);
  document.addEventListener('visibilitychange', run);
  // labels and slip use web fonts
  document.fonts.ready.then(draw);
  build();

  return { update };
}
