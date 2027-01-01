'use strict';
// Everything in state.json is untrusted: text goes through textContent, links through safeHref.
// biome-ignore lint/correctness/noUnusedVariables: global, called from the other page scripts
const $ = (sel, root = document) => root.querySelector(sel);

function el(tag, attrs, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null) continue;
    if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value);
  }
  node.append(...kids.filter((kid) => kid != null && kid !== false));
  return node;
}

function safeHref(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

// biome-ignore lint/correctness/noUnusedVariables: global, called from the other page scripts
function link(url, text, cls) {
  const href = safeHref(url);
  return href
    ? el('a', { href, class: cls, rel: 'noopener noreferrer', text })
    : el('span', { class: cls, text });
}

// biome-ignore lint/correctness/noUnusedVariables: global, called from the other page scripts
function day(iso) {
  const date = new Date(iso);
  return iso && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
    : '';
}

// biome-ignore lint/correctness/noUnusedVariables: global, called from the other page scripts
async function getState() {
  const res = await fetch('/state.json', { cache: 'no-store', signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('state ' + res.status);
  const state = await res.json();
  state.history = Array.isArray(state.history) ? state.history : [];
  return state;
}

// No polling: a visitor must not keep the Sprite awake. Refetch only when the tab comes back.
// biome-ignore lint/correctness/noUnusedVariables: global, called from the other page scripts
function onReturn(fn) {
  let seen = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || Date.now() - seen < 60000) return;
    seen = Date.now();
    fn();
  });
}
