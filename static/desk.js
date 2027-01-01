'use strict';
const view = $('#view');
const msg = $('#msg');
const canvas = $('#bar');
let busy = false;
let dirty = false;
let watching = false;

// --- the barrier above the slip ---
let angle = 0;
let ctx = null;
let width = 0;

function drawStrip() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const road = canvas.height - 3;
  ctx.fillStyle = '#06140F';
  ctx.fillRect(0, road, canvas.width, 3);
  ctx.fillStyle = '#8FAE9F';
  ctx.fillRect(0, road, canvas.width, 1);
  drawBarrier(ctx, { x: width - 34, y: 196, len: Math.min(width - 90, 190), angle, ground: 256 });
}

function sizeStrip() {
  const next = canvas.parentElement.clientWidth;
  if (next === width) return;
  width = next;
  ctx = sizeCanvas(canvas, width, 260);
  drawStrip();
}

function moveBarrier(open) {
  return new Promise((done) => {
    let start = null;
    const step = (stamp) => {
      start ??= stamp;
      const t = (stamp - start) / 1000;
      angle = open ? 1.43 * ease(t / 1.2) : barrierFall(t);
      drawStrip();
      if (t < (open ? 1.2 : 2)) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function post(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

const NO_ANSWER = 'The Sprite did not answer.';

// --- views ---
function skeleton(label) {
  return el(
    'div',
    { class: 'slip-face sheet skeleton', role: 'img', 'aria-label': label },
    el('i'),
    el('i'),
    el('i'),
    el('i'),
    el('i'),
  );
}

function inboxRepo(url) {
  const href = safeHref(url);
  return (href && new URL(href).pathname.split('/').slice(1, 3).join('/')) || 'the inbox';
}

function draftView(state) {
  const w = state.waiting;
  const title = el('input', { id: 'title', type: 'text', required: '', autocomplete: 'off' });
  const body = el('textarea', { id: 'body', rows: '11', 'aria-describedby': 'body-hint' });
  const comment = el('textarea', { id: 'comment', rows: '2', 'aria-describedby': 'comment-hint' });
  title.value = w.issue_title || '';
  body.value = w.issue_body || '';
  function counter(field, limit) {
    const count = el('span', { class: 'hint' });
    const update = () => {
      count.textContent = ` (${Array.from(field.value).length}/${limit})`;
    };
    field.addEventListener('input', update);
    update();
    return count;
  }
  const yes = el(
    'button',
    { type: 'button', class: 'yes-btn' },
    el('span', { 'aria-hidden': 'true', text: '\u2191' }),
    'Yes, open the issue',
  );
  const no = el(
    'button',
    { type: 'button', class: 'no-btn' },
    el('span', { 'aria-hidden': 'true', text: '\u00d7' }),
    'No, drop it',
  );
  const warning = w.error || (state.last_look && state.last_look.error);
  const form = el(
    'form',
    { class: 'slip-face sheet' },
    warning ? el('p', { class: 'warn', text: warning }) : null,
    el('p', { class: 'slip-meta', text: [w.source, day(w.at)].filter(Boolean).join(', ') }),
    el('p', {}, link(w.url, w.title, 'kept')),
    el('p', { text: w.why }),
    el('label', { for: 'title' }, 'Issue title', counter(title, 120)),
    title,
    el('label', { for: 'body' }, 'Issue text', counter(body, 4000)),
    body,
    el('p', {
      class: 'hint',
      id: 'body-hint',
      text: 'Posted exactly like this in ' + inboxRepo(state.inbox_url),
    }),
    el('label', { for: 'comment' }, 'Comment (optional)', counter(comment, 500)),
    comment,
    el('p', {
      class: 'hint',
      id: 'comment-hint',
      text: 'Private. The agent reads it before its next pick.',
    }),
    el('p', {
      class: 'hint',
      text: 'Yes opens an issue; it installs or runs nothing. No creates no issue and records your answer.',
    }),
    el('div', { class: 'actions' }, yes, no),
  );
  // Enter in a field must never answer for him.
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('input', () => {
    dirty = true;
  });
  const decide = async (choice) => {
    if (busy || (choice === 'yes' && !form.reportValidity())) return;
    busy = true;
    const lock = (on) => {
      yes.disabled = no.disabled = on;
      for (const field of [title, body, comment]) field.readOnly = on;
    };
    lock(true);
    msg.replaceChildren(choice === 'yes' ? 'Opening the issue...' : 'Dropping it...');
    let answer;
    try {
      answer = await post('/decide', {
        id: w.id,
        choice,
        issue_title: title.value,
        issue_body: body.value,
        comment: comment.value,
      });
    } catch {
      answer = { data: { error: NO_ANSWER } };
    }
    if (answer.ok) {
      answer.data.history ||= [];
      const entry = answer.data.history.find((h) => h.id === w.id);
      const url = choice === 'yes' && entry && safeHref(entry.result_url);
      msg.replaceChildren(
        choice === 'yes' ? 'Issue opened.' : 'Dropped.',
        url ? link(url, 'Open the issue') : '',
      );
      window.scrollTo({ top: 0 });
      if (choice === 'yes') {
        await moveBarrier(true);
        form.classList.add('leaving');
        await pause(1200);
        await moveBarrier(false);
      } else {
        form.classList.add('dropped');
        await pause(900);
      }
      busy = false;
      render(answer.data);
    } else if (answer.status === 409) {
      busy = false;
      await refresh();
      msg.replaceChildren('Already answered.');
    } else {
      busy = false;
      lock(false);
      msg.replaceChildren((answer.data.error || NO_ANSWER) + ' Your edits are still here.');
      msg.scrollIntoView({ block: 'nearest' });
    }
  };
  yes.addEventListener('click', () => decide('yes'));
  no.addEventListener('click', () => decide('no'));
  return form;
}

function emptyView(state) {
  const button = el('button', { type: 'button', text: 'Look now' });
  button.addEventListener('click', async () => {
    button.disabled = true;
    msg.replaceChildren();
    try {
      const { status, ok, data } = await post('/look', {});
      if (ok) {
        data.history ||= [];
        render(data);
        return;
      }
      if (status === 409) await refresh();
      msg.replaceChildren(data.error || NO_ANSWER);
    } catch {
      msg.replaceChildren(NO_ANSWER);
    }
    button.disabled = false;
  });
  const error = state.last_look && state.last_look.error;
  return el(
    'section',
    { class: 'nothing' },
    el('h2', { text: 'Nothing is waiting.' }),
    button,
    error ? el('p', { text: 'Last look: ' + error }) : null,
  );
}

async function watch() {
  if (watching) return;
  watching = true;
  const until = Date.now() + 240000;
  for (;;) {
    await pause(2000);
    try {
      const state = await getState();
      if (!state.looking) {
        watching = false;
        render(state);
        if (state.waiting) msg.replaceChildren('A draft is ready.');
        return;
      }
    } catch {
      /* keep trying until the deadline */
    }
    if (Date.now() > until) break;
  }
  watching = false;
  view.replaceChildren();
  msg.replaceChildren('Still looking after 4 minutes. Reload the page later.');
}

function past(history) {
  $('#past').hidden = !history.length;
  $('#past ul').replaceChildren(
    ...history.map((h) =>
      el(
        'li',
        { class: 'stub slip-face' },
        el('span', {
          class: 'stamp ' + (h.choice === 'yes' ? 'yes' : 'no'),
          text: h.choice === 'yes' ? 'Yes' : 'No',
        }),
        el(
          'div',
          { class: 'stub-text' },
          el('strong', { text: h.issue_title || h.title }),
          el('span', {
            class: 'slip-meta',
            text: [h.source, day(h.decided_at || h.at)].filter(Boolean).join(', '),
          }),
          h.comment ? el('p', { class: 'comment', text: h.comment }) : null,
        ),
        h.choice === 'yes' && safeHref(h.result_url)
          ? link(h.result_url, 'Open the issue', 'open')
          : null,
      ),
    ),
  );
}

function render(state) {
  dirty = false;
  const inbox = safeHref(state.inbox_url);
  if (inbox) $('#inbox').href = inbox;
  past(state.history);
  if (state.looking) {
    view.replaceChildren(
      el('p', { class: 'reading', text: 'Reading the feeds...' }),
      skeleton('Reading the feeds'),
    );
    watch();
  } else {
    view.replaceChildren(state.waiting ? draftView(state) : emptyView(state));
  }
}

async function refresh() {
  try {
    render(await getState());
  } catch (error) {
    console.warn(error);
    const again = el('button', { type: 'button', text: 'Reload' });
    again.addEventListener('click', () => location.reload());
    view.replaceChildren(
      el(
        'section',
        { class: 'nothing' },
        el('h2', { text: 'The Sprite did not answer. Reload the page.' }),
        again,
      ),
    );
  }
}

new ResizeObserver(sizeStrip).observe(canvas.parentElement);
sizeStrip();
// a phone tab left overnight must not offer yesterday's draft, but never at the cost of his edits
onReturn(() => {
  if (!busy && !dirty && !watching) refresh();
});
refresh();
