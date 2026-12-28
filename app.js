import * as db from './db.js';
import { call, connection, setConnection, sync } from './sync.js';
import {
  CATEGORIES, PAYMENTS, choices, connectLink, dateOf, esc, groupByDate, monthTotal, parseAmount, peso,
  readConnectLink, showDate, showTime, timeOf, typeAmount, validUrl,
} from './logic.js';

const view = document.querySelector('#view'), toastBox = document.querySelector('#toast');
let expenses = [], draft = null, stream = null, syncError = '', syncing = false, lastRoute = null, renderId = 0;

const STEPS = [
  { field: 'name', ask: 'What was the expense?', type: 'text', hint: 'Lunch at Jollibee' },
  { field: 'amount', ask: 'How much was it?', type: 'amount' },
  { field: 'category', ask: 'What category?', type: 'pick', options: () => choices(CATEGORIES, expenses, 'category'), hint: 'Type a category' },
  { field: 'payment', ask: 'How did you pay?', type: 'pick', options: () => choices(PAYMENTS, expenses, 'payment'), hint: 'Type a mode of payment' },
  { field: 'photo', ask: 'Add a picture?', type: 'photo' },
];

const go = hash => { location.hash = hash; };
const replace = hash => { history.replaceState(null, '', hash); render(); };
function toast(text) {
  toastBox.textContent = text;
  toastBox.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => toastBox.classList.remove('on'), 3500);
}

// ---------- Screens ----------

function syncNote() {
  const waiting = expenses.filter(t => t.waiting).length;
  if (!connection()) return `<a class="note" href="#/settings"><b>Google Sheets is not connected yet.</b> Expenses are saved on this device until you connect. Tap to set up.</a>`;
  if (syncError) return `<button class="note bad" data-act="sync"><b>Not synced${waiting ? `, ${waiting} waiting` : ''}.</b> ${esc(syncError)} Tap to try again.</button>`;
  if (syncing) return `<p class="status">Syncing with Google Sheets…</p>`;
  return `<p class="status">${waiting ? `${waiting} waiting to sync` : 'Synced with Google Sheets'}</p>`;
}

function home() {
  const now = new Date(), today = dateOf(now);
  return `<div class="home">
    <header><h1>${now.toLocaleDateString('en-US', { month: 'long' })}</h1><p class="total">${peso(monthTotal(expenses, today.slice(0, 7)))}</p>
    <p class="muted">${peso(monthTotal(expenses, today))} today</p></header>
    <button class="add" data-act="start"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add expense</button>
    ${syncNote()}</div>`;
}

function step(n) {
  const s = STEPS[n], value = s.type === 'amount' ? typeAmount(String(draft.amount ?? '')).text : draft[s.field] ?? '';
  let body;
  if (s.type === 'photo') {
    body = `${draft.photo ? `<img class="preview" src="${esc(draft.photo)}" alt="Your picture">` : ''}
      <div class="row"><button class="soft" data-act="camera">${draft.photo ? 'Retake' : 'Use camera'}</button>
      <label class="soft">Choose picture<input type="file" accept="image/*" data-file hidden></label></div>
      ${draft.photo ? '<button class="plain" data-act="no-photo">Remove picture</button>' : ''}
      <input type="file" accept="image/*" capture="environment" data-file id="native-camera" hidden>
      <dl class="mini"><div><dt>${esc(draft.name)}</dt><dd>${peso(draft.amount)}</dd></div><div><dt>${esc(draft.category)}</dt><dd>${esc(draft.payment)}</dd></div></dl>
      <button class="main" data-act="save">${draft.photo ? 'Save expense' : 'Save without a picture'}</button>`;
  } else if (s.type === 'pick') {
    const options = s.options(), typed = value && !options.includes(value);
    body = `<div class="picks">${options.map(o => `<button data-pick="${esc(o)}" aria-pressed="${o === value}">${esc(o)}</button>`).join('')}
      <button data-act="other" aria-expanded="${!!typed}">Others…</button></div>
      <form class="other" data-form="step" ${typed ? '' : 'hidden'}><input name="v" aria-label="${s.hint}" placeholder="${s.hint}" value="${typed ? esc(value) : ''}" maxlength="60" autocomplete="off"><button class="main">Next</button></form>`;
  } else {
    body = `<form data-form="step"><div class="field ${s.type}">${s.type === 'amount' ? '<span aria-hidden="true">₱</span>' : ''}
      <input name="v" aria-label="${s.ask}" value="${esc(value)}" autocomplete="off" ${s.type === 'amount' ? 'inputmode="decimal" data-amount placeholder="0.00"' : `maxlength="120" placeholder="${s.hint}"`} autofocus></div>
      <p class="error" role="alert"></p><button class="main">Next</button></form>`;
  }
  return `<div class="step"><div class="top"><button class="plain" data-act="back">Back</button><span class="muted">${n + 1} of ${STEPS.length}</span><button class="plain" data-act="cancel">Cancel</button></div>
    <div class="bar" aria-hidden="true">${STEPS.map((_, i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>
    <h1>${s.ask}</h1>${body}</div>`;
}

function transactions() {
  const groups = groupByDate(expenses);
  return `<h1>Transactions</h1>${syncNote()}${groups.length ? groups.map(g => `<section class="day"><h2><span>${esc(showDate(g.date))}</span><span>${peso(g.total)}</span></h2><ul>
    ${g.items.map(t => `<li><a href="#/t/${encodeURIComponent(t.id)}"><span class="what"><b>${esc(t.name)}</b><small>${esc([t.category, t.payment].filter(Boolean).join(', '))}${t.hasPhoto ? ', with picture' : ''}</small></span>
    <span class="much"><b>${peso(t.amount)}</b><small>${t.waiting ? 'Waiting to sync' : showTime(t.time)}</small></span></a></li>`).join('')}</ul></section>`).join('')
    : '<p class="empty">No expenses yet. The ones you add will be listed here.</p>'}`;
}

function detail(id) {
  const t = expenses.find(t => t.id === id);
  if (!t) return `<div class="top"><button class="plain" data-act="list">Back</button></div><p class="empty">This expense is no longer in your sheet.</p>`;
  const rows = [['Date', showDate(t.date, undefined, true)], ['Time', showTime(t.time)], ['Category', t.category], ['Paid with', t.payment],
    ['Google Sheets', t.waiting ? 'Waiting to sync' : 'Saved']];
  return `<div class="top"><button class="plain" data-act="list">Back</button></div>
    <article class="receipt"><h1>${esc(t.name)}</h1><p class="total">${peso(t.amount)}</p>
    <dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v || 'Not set')}</dd></div>`).join('')}</dl>
    ${t.hasPhoto ? '<div id="photo"><p class="muted">Loading picture…</p></div>' : ''}</article>`;
}

function settings(link) {
  const c = connection(), from = link && readConnectLink(link);
  if (c && !from) return `<h1>Settings</h1>${syncNote()}
    <section class="panel"><h2>Google Sheets</h2><p>This device is connected.</p>
    <button class="soft" data-act="sync">Sync now</button> <button class="soft" data-act="copy">Copy link for another device</button>
    <p class="muted">The link contains your passcode. Send it only to yourself. On an iPhone, paste it into the app you opened from the Home Screen.</p>
    <button class="plain" data-act="disconnect">Disconnect this device</button></section>`;
  return `<h1>Connect Google Sheets</h1>
    <form class="panel" data-form="connect"><p>${from ? 'Connect this device to your sheet? Continue only if this link is your own.' : 'Do the one-time setup in your sheet first, then enter the two things from it here.'}</p>
    <label>Web app link, or the link copied from your other device<input name="url" value="${esc(from?.url)}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <label>Passcode<input name="passcode" type="password" value="${esc(from?.passcode)}" autocomplete="off"></label>
    <p class="error" role="alert"></p><button class="main">Connect</button>
    ${from ? '' : '<p><a href="https://github.com/shinobiryy/expense-tracker#connect-your-google-sheet" target="_blank" rel="noopener">How to set up the sheet</a></p>'}</form>`;
}

function render() {
  stopCamera();
  const route = location.hash.slice(1) || '/', [, page, arg] = route.split('/');
  const current = ++renderId;
  if (page === 'add') {
    const n = Number(arg);
    if (!draft || !STEPS[n]) return replace('#/');
    // A reload or a jump forward cannot skip a question.
    const missing = STEPS.slice(0, n).findIndex(s => !draft[s.field]);
    if (missing >= 0) return replace(`#/add/${missing}`);
    view.innerHTML = step(n);
  } else if (page === 'transactions') view.innerHTML = transactions();
  else if (page === 't') { const id = decodeURIComponent(arg || ''); view.innerHTML = detail(id); loadPhoto(id, current); }
  else if (page === 'settings') view.innerHTML = settings();
  else if (page === 'connect') view.innerHTML = settings(route.replace(/^/, '#'));
  else view.innerHTML = home();
  document.body.classList.toggle('asking', page === 'add');
  const tab = { transactions: 1, t: 1, settings: 2, connect: 2 }[page] ?? 0;
  document.querySelectorAll('#tabs a').forEach((a, i) => i === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (route !== lastRoute) { scrollTo(0, 0); (view.querySelector('[autofocus]') || view).focus(); }
  lastRoute = route;
}

async function loadPhoto(id, current) {
  const t = expenses.find(t => t.id === id);
  if (!t?.hasPhoto) return;
  let html;
  try {
    let data = await db.getPhoto(id);
    if (!data) { data = (await call('photo', { id })).photo; await db.putPhoto(id, data); }
    html = `<img src="${esc(data)}" alt="Picture of ${esc(t.name)}">`;
  } catch (e) { html = `<p class="error">The picture could not be loaded. ${esc(e.message)}</p>`; }
  if (current === renderId) document.querySelector('#photo').innerHTML = html;
}

// ---------- Data ----------

/** Redraws only screens that show stored data, so typing is never interrupted. */
async function refresh() {
  expenses = await db.all();
  if (/^#?\/?(transactions|t\/.*)?$/.test(location.hash) || (location.hash === '#/settings' && connection())) render();
}

async function runSync() {
  if (!connection()) return;
  syncing = true; syncError = '';
  await refresh();
  try { await sync(refresh); } catch (e) { syncError = e.message; }
  syncing = false;
  await refresh();
}

function answer(value) {
  const n = Number(location.hash.split('/')[2]);
  draft[STEPS[n].field] = value;
  go(`#/add/${n + 1}`);
}

async function save(button) {
  button.disabled = true;
  const now = new Date(), { photo, ...fields } = draft;
  try {
    await db.add({ id: crypto.randomUUID(), date: dateOf(now), time: timeOf(now), ...fields, hasPhoto: !!photo, waiting: true, order: now.getTime() }, photo);
  } catch {
    button.disabled = false;
    return toast('Could not save on this device. Check that it has free space.');
  }
  draft = null;
  toast('Expense saved');
  replace('#/');
  navigator.storage?.persist?.();
  await refresh();
  runSync();
}

// ---------- Pictures ----------

function shrink(source, width, height) {
  const scale = Math.min(1, 1600 / Math.max(width, height)), canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}

async function usePicture(file) {
  const url = URL.createObjectURL(file), img = new Image();
  img.src = url;
  try { await img.decode(); if (draft) { draft.photo = shrink(img, img.naturalWidth, img.naturalHeight); render(); } }
  catch { toast('That file could not be opened as a picture.'); }
  URL.revokeObjectURL(url);
}

function stopCamera() {
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  document.querySelector('#camera')?.remove();
}

async function openCamera() {
  const at = renderId;
  let s;
  try { s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } } }); }
  catch (e) {
    toast(e.name === 'NotAllowedError' ? 'Camera access is blocked. Allow it for this site, or choose a picture.' : 'No camera found here. You can choose a picture instead.');
    if (matchMedia('(pointer: coarse)').matches) document.querySelector('#native-camera')?.click();
    return;
  }
  // The person may have left this step while the permission question was open.
  if (at !== renderId) return s.getTracks().forEach(t => t.stop());
  stopCamera();
  stream = s;
  document.body.insertAdjacentHTML('beforeend', `<div id="camera" role="dialog" aria-label="Camera"><video autoplay playsinline muted></video>
    <div><button class="plain" data-act="close-camera">Cancel</button><button class="shutter" data-act="snap" aria-label="Take picture"></button><span></span></div></div>`);
  document.querySelector('#camera video').srcObject = s;
  document.querySelector('.shutter').focus();
}

function snap() {
  const v = document.querySelector('#camera video');
  if (!v.videoWidth) return;
  draft.photo = shrink(v, v.videoWidth, v.videoHeight);
  render();
}

// ---------- Events ----------

const actions = {
  start() { draft = {}; go('#/add/0'); },
  back() { history.back(); },
  cancel() { draft = null; replace('#/'); },
  list() { go('#/transactions'); },
  other(b) { const f = view.querySelector('.other'); f.hidden = false; b.setAttribute('aria-expanded', 'true'); f.v.focus(); },
  camera: openCamera, snap, save, sync: runSync,
  'close-camera': stopCamera,
  'no-photo'() { delete draft.photo; render(); },
  async copy() {
    const link = connectLink(location.href.split('#')[0], connection());
    try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { prompt('Copy this link:', link); }
  },
  disconnect() {
    const waiting = expenses.filter(t => t.waiting).length;
    if (!confirm(`Disconnect this device from Google Sheets?${waiting ? ` ${waiting} expense(s) have not been sent yet and will stay on this device.` : ''}`)) return;
    setConnection(null); syncError = ''; render();
  },
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act], [data-pick]');
  if (!b) return;
  if (b.dataset.pick !== undefined) answer(b.dataset.pick); else actions[b.dataset.act](b);
});
document.addEventListener('change', e => { if (e.target.matches('[data-file]') && e.target.files[0]) usePicture(e.target.files[0]); });
document.addEventListener('input', e => {
  const i = e.target;
  if (!i.matches('[data-amount]')) return;
  const { text, caret } = typeAmount(i.value, i.selectionStart);
  i.value = text;
  i.setSelectionRange(caret, caret);
});
// iPhone Safari ignores the no-zoom setting of the page, so the pinch itself is refused.
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('keydown', e => { if (e.key === 'Escape') stopCamera(); });

document.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, error = form.querySelector('.error');
  if (form.dataset.form === 'step') {
    const raw = form.v.value.trim(), amount = location.hash === '#/add/1', value = amount ? parseAmount(raw) : raw;
    if (value) return answer(value);
    if (error) error.textContent = amount ? 'Enter an amount, like 150 or 99.50.' : 'Type what the expense was.';
    return form.v.focus();
  }
  const pasted = form.url.value.trim(), c = readConnectLink(pasted) || { url: pasted, passcode: form.passcode.value.trim() };
  if (!validUrl(c.url)) { error.textContent = 'The link should start with https://script.google.com/macros/s/ and end with /exec.'; return; }
  const button = form.querySelector('button');
  button.disabled = true; button.textContent = 'Connecting…'; error.textContent = '';
  try {
    await call('list', {}, c);
    setConnection(c);
    toast('Connected to Google Sheets');
    replace('#/');
    runSync();
  } catch (err) { error.textContent = err.message; button.disabled = false; button.textContent = 'Connect'; }
});

addEventListener('hashchange', render);
addEventListener('online', runSync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) runSync(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

try { expenses = await db.all(); } catch { toast('This browser is blocking storage, so expenses cannot be saved.'); }
render();
runSync();
