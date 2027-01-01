'use strict';
// Low-resolution canvases (1 canvas px = 2 CSS px) thresholded against an 8x8 Bayer matrix.
const PX = 2;
const BAYER = (() => {
  let m = [[0]];
  while (m.length < 8) {
    const n = m.length;
    const next = Array.from({ length: n * 2 }, () => new Array(n * 2));
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        next[y][x] = 4 * m[y][x];
        next[y][x + n] = 4 * m[y][x] + 2;
        next[y + n][x] = 4 * m[y][x] + 3;
        next[y + n][x + n] = 4 * m[y][x] + 1;
      }
    }
    m = next;
  }
  return m.map((row) => row.map((v) => (v + 0.5) / 64));
})();

// biome-ignore lint/correctness/noUnusedVariables: global, called from the other page scripts
function sizeCanvas(canvas, cssW, cssH) {
  canvas.width = Math.ceil(cssW / PX);
  canvas.height = Math.ceil(cssH / PX);
  canvas.style.width = canvas.width * PX + 'px';
  canvas.style.height = canvas.height * PX + 'px';
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

// paint() draws in CSS px; opacity is the tone. The result is one flat colour, dithered.
// biome-ignore lint/correctness/noUnusedVariables: global, called from the other page scripts
function ditherLayer(cssW, cssH, hex, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(cssW / PX);
  canvas.height = Math.ceil(cssH / PX);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.scale(1 / PX, 1 / PX);
  const tone = (a) => `rgba(0,0,0,${a})`;
  ctx.fillStyle = ctx.strokeStyle = tone(1);
  paint(ctx, tone);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let i = 0, p = 0; i < img.data.length; i += 4, p++) {
    const on = img.data[i + 3] / 255 > BAYER[((p / canvas.width) | 0) & 7][(p % canvas.width) & 7];
    img.data.set(on ? [...rgb, 255] : [0, 0, 0, 0], i);
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// A level-crossing barrier. (x, y) is the pivot in CSS px, the arm points left, angle 0 = down (closed).
// biome-ignore lint/correctness/noUnusedVariables: global, called from the other page scripts
function drawBarrier(ctx, { x, y, len, angle, ground }) {
  const X = Math.round(x / PX);
  const Y = Math.round(y / PX);
  const L = Math.round(len / PX);
  const G = Math.round(ground / PX);
  const rect = (colour, rx, ry, w, h) => {
    ctx.fillStyle = colour;
    ctx.fillRect(rx, ry, w, h);
  };
  const open = Math.min(1, Math.max(0, angle / 1.4));

  // post, footing and the snow on it
  rect('#06140F', X - 7, Y - 4, 15, G - Y + 4);
  rect('#8FAE9F', X - 6, Y - 4, 3, G - Y + 4);
  rect('#06140F', X - 11, G - 3, 23, 4);
  rect('#F6F3E7', X - 10, G - 5, 21, 3);

  // signal head: steady red when closed, green when open, never flashing
  // (on the post, under the pivot, so the raised arm never hides it)
  const S = Y + 19;
  rect('#06140F', X - 8, S - 8, 17, 17);
  rect('#8FAE9F', X - 8, S - 9, 17, 1);
  rect(open > 0.5 ? '#5FD98A' : '#E5452F', X - 4, S - 4, 9, 9);
  ctx.fillStyle = open > 0.5 ? '#5FD98A' : '#E5452F';
  for (let dy = -15; dy <= 15; dy++) {
    for (let dx = -15; dx <= 15; dx++) {
      const d = Math.hypot(dx, dy);
      const px = X + dx;
      const py = S + dy;
      if (d > 9 && d < 15 && (15 - d) / 11 > BAYER[py & 7][px & 7]) ctx.fillRect(px, py, 1, 1);
    }
  }

  // arm and counterweight, rasterised pixel by pixel so it stays crisp while it turns
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tail = 20;
  const reach = L + 2;
  for (
    let py = Math.floor(Y - reach * Math.max(sin, 0) - 16);
    py <= Y + Math.ceil(tail * sin) + 16;
    py++
  ) {
    for (let px = Math.floor(X - reach * cos - 14); px <= X + tail + 14; px++) {
      const dx = px - X;
      const dy = py - Y;
      const along = -dx * cos - dy * sin;
      const across = dx * sin - dy * cos;
      let colour = null;
      if (along >= -tail && along <= -tail + 13 && Math.abs(across) <= 10) {
        // counterweight: a cast-iron block with a lit rim
        colour =
          across > 8.5 ? '#F6F3E7' : across > 3 ? '#8FAE9F' : across > -5 ? '#5E8A77' : '#3D6A57';
      } else if (along >= -tail && along <= L) {
        const half = 5.2 - (2 * Math.max(0, along)) / L;
        if (Math.abs(across) <= half) {
          colour = Math.floor((along + 4) / 14) % 2 ? '#F6F3E7' : '#E5452F';
          if (across < -half + 1.4) colour = colour === '#E5452F' ? '#A82C1C' : '#B9C9BF';
        }
        // snow lying on the top edge
        if (
          along > 8 &&
          across > half - 1 &&
          across <= half + 1.2 + Math.sin(along * 0.23) + Math.sin(along * 0.71)
        ) {
          colour = '#FFFFFF';
        }
      }
      if (colour) rect(colour, px, py, 1, 1);
    }
  }
  rect('#06140F', X - 2, Y - 2, 5, 5);
  rect('#F6F3E7', X - 1, Y - 1, 2, 2);
}

// Closing: gravity, then a small damped bounce. tau is seconds since the arm started down.
// biome-ignore lint/correctness/noUnusedVariables: global, called from the other page scripts
function barrierFall(tau, top = 1.43) {
  if (tau < 1.1) return top * (1 - (tau / 1.1) ** 2);
  const b = tau - 1.1;
  return 0.11 * Math.exp(-3.5 * b) * Math.abs(Math.sin(b * Math.PI * 2.4));
}

// biome-ignore lint/correctness/noUnusedVariables: global, called from the other page scripts
const ease = (u) => {
  const v = Math.min(1, Math.max(0, u));
  return v < 0.5 ? 2 * v * v : 1 - 2 * (1 - v) * (1 - v);
};
