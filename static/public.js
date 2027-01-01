'use strict';
const gate = createGate($('#gate'), $('#caption'));
let loaded = false;

const meta = (draft) => [draft.source, day(draft.at)].filter(Boolean).join(', ');

function waitingSlip(state) {
  const w = state.waiting;
  if (!w) {
    return el('p', {
      class: 'empty',
      text: state.looking
        ? 'It is reading the feeds right now. Reload in a minute.'
        : 'Nothing is waiting. The next look is tomorrow morning.',
    });
  }
  return el(
    'article',
    { class: 'slip' },
    el(
      'div',
      { class: 'slip-face slip-grid' },
      el(
        'div',
        { class: 'slip-from' },
        el('p', { class: 'slip-meta', text: meta(w) }),
        el('h3', { class: 'slip-label', text: 'The link it kept' }),
        el('p', {}, link(w.url, w.title, 'kept')),
        el('h3', { class: 'slip-label', text: 'Why' }),
        el('p', { text: w.why }),
        el(
          'p',
          { class: 'status' },
          el('span', { class: 'stamp wait', text: 'Waiting' }),
          el('span', { text: 'Only its owner can answer.' }),
        ),
      ),
      el(
        'div',
        { class: 'slip-draft' },
        el('h3', { class: 'slip-label', text: 'The issue it drafted' }),
        el('p', { class: 'issue-title', text: w.issue_title }),
        el('pre', { text: w.issue_body }),
      ),
    ),
  );
}

function answer(h) {
  const yes = h.choice === 'yes';
  return el(
    'li',
    { class: 'stub slip-face' },
    el('span', { class: 'stamp ' + (yes ? 'yes' : 'no'), text: yes ? 'Yes' : 'No' }),
    el(
      'div',
      { class: 'stub-text' },
      el('strong', { text: h.issue_title || h.title }),
      el('span', {
        class: 'slip-meta',
        text: [h.source, day(h.decided_at || h.at)].filter(Boolean).join(', '),
      }),
    ),
    yes && safeHref(h.result_url) ? link(h.result_url, 'Open the issue', 'open') : null,
  );
}

function answered(history) {
  if (!history.length) return [el('p', { class: 'empty', text: 'No answer yet.' })];
  const out = [el('ul', { class: 'stubs' }, ...history.slice(0, 6).map(answer))];
  const older = history.slice(6);
  if (older.length) {
    const fold = el(
      'details',
      {},
      el('summary', { text: `Show ${older.length} older` }),
      el('ul', { class: 'stubs' }, ...older.map(answer)),
    );
    fold.open = Boolean($('#answered-body details[open]'));
    out.push(fold);
  }
  return out;
}

function render(state) {
  gate.update(state);
  $('#waiting-body').replaceChildren(waitingSlip(state));
  $('#answered-body').replaceChildren(...answered(state.history));
  const code = safeHref(state.code_url);
  if (code) {
    $('#code').href = code;
    $('#tell').href = $('#tell-top').href = code.replace(/\/$/, '') + '/issues/new';
  }
  const inbox = safeHref(state.inbox_url);
  if (inbox) $('#inbox').href = inbox;
}

async function load() {
  try {
    render(await getState());
    loaded = true;
    $('#failed').hidden = true;
    $('#caption').hidden = false;
    $('#waiting').hidden = $('#answered').hidden = false;
  } catch (error) {
    console.warn(error);
    if (loaded) return; // keep what is already on screen
    $('#failed').hidden = false;
    $('#caption').hidden = true;
    $('#waiting').hidden = $('#answered').hidden = true;
  }
}

// The three small drawings, in the same dithered ink as the gate (drawn on a 160 x 104 grid).
const ART = {
  // links go into a closed box, one slip comes out: nothing else sticks out of it
  tools(c, tone) {
    for (let y = 30; y <= 74; y += 11) {
      c.fillStyle = tone(1);
      c.fillRect(4, y, 6, 6);
      c.fillStyle = tone(0.55);
      c.fillRect(16, y, 18, 6);
    }
    c.fillStyle = tone(0.42);
    c.fillRect(46, 20, 66, 70);
    c.fillStyle = tone(1);
    c.fillRect(46, 20, 66, 6);
    c.fillRect(60, 46, 38, 6);
    c.fillRect(124, 36, 32, 40);
    c.clearRect(130, 44, 20, 4);
    c.clearRect(130, 54, 20, 4);
    c.clearRect(130, 64, 12, 4);
  },
  // the machine on the left, the key apart in a locked case
  key(c, tone) {
    c.fillStyle = tone(0.42);
    c.fillRect(6, 24, 46, 66);
    c.fillStyle = tone(1);
    for (let y = 34; y <= 58; y += 12) c.fillRect(14, y, 30, 4);
    c.fillRect(14, 76, 6, 6);
    c.fillStyle = tone(0.5);
    for (let x = 58; x < 78; x += 8) c.fillRect(x, 56, 4, 4);
    c.lineWidth = 6;
    c.strokeRect(84, 22, 70, 68);
    c.fillStyle = tone(1);
    c.beginPath();
    c.arc(104, 54, 12, 0, Math.PI * 2);
    c.fill();
    c.fillRect(112, 51, 30, 6);
    c.fillRect(130, 57, 5, 9);
    c.fillRect(138, 57, 5, 7);
    c.globalCompositeOperation = 'destination-out';
    c.beginPath();
    c.arc(104, 54, 4, 0, Math.PI * 2);
    c.fill();
  },
  // a window you can look through, beside a shut door with a keyhole
  door(c, tone) {
    c.fillStyle = tone(1);
    c.fillRect(6, 22, 68, 52);
    c.clearRect(12, 28, 56, 40);
    c.fillStyle = tone(0.45);
    c.fillRect(18, 36, 40, 5);
    c.fillRect(18, 46, 44, 5);
    c.fillRect(18, 56, 26, 5);
    c.fillStyle = tone(0.42);
    c.fillRect(100, 12, 48, 80);
    c.fillStyle = tone(1);
    c.fillRect(94, 6, 60, 6);
    c.fillRect(94, 6, 6, 86);
    c.fillRect(148, 6, 6, 86);
    c.beginPath();
    c.arc(134, 50, 6, 0, Math.PI * 2);
    c.fill();
    c.fillRect(131, 50, 6, 16);
    c.fillRect(0, 92, 160, 4);
  },
};

for (const canvas of document.querySelectorAll('[data-art]')) {
  const ctx = sizeCanvas(canvas, 240, 156);
  const art = ditherLayer(240, 156, '#F6F3E7', (c, tone) => {
    c.scale(1.5, 1.5);
    ART[canvas.dataset.art](c, tone);
  });
  ctx.drawImage(art, 0, 0);
}

$('#reload').addEventListener('click', () => location.reload());
onReturn(load);
load();
