// Talks to the Apps Script inside the user's own Google Sheet.
import * as db from './db.js';
import { applyOps, byOther, time24 } from './logic.js';

const KEY = 'expense-connection';
export const connection = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const setConnection = c => c ? localStorage.setItem(KEY, JSON.stringify(c)) : localStorage.removeItem(KEY);

const older = () => Object.assign(new Error('The script in your sheet is an older version.'), { outdated: true });

export async function call(action, data = {}, c = connection()) {
  let res;
  try {
    // A plain-text body avoids a CORS preflight, which Apps Script cannot answer.
    res = await fetch(c.url, { method: 'POST', body: JSON.stringify({ ...data, action, passcode: c.passcode }), signal: AbortSignal.timeout(90000) });
  } catch {
    throw new Error(navigator.onLine === false ? 'You are offline.' : 'Could not reach your Google Sheet. Check your internet, and that the script is deployed with access set to "Anyone".');
  }
  let out;
  try { out = JSON.parse(await res.text()); } catch { throw new Error('Google sent an unexpected answer. Check the web app link.'); }
  if (out.error === 'Unknown action.') throw older();
  if (!out.ok) throw new Error(out.error || 'Google Sheets reported a problem.');
  return out;
}

// The user's own categories and modes of payment: what the sheet has, plus changes not sent yet.
const LISTS = 'expense-lists';
const stored = () => { try { return JSON.parse(localStorage.getItem(LISTS)) || { base: {}, ops: [] }; } catch { return { base: {}, ops: [] }; } };
const store = s => localStorage.setItem(LISTS, JSON.stringify(s));
export const lists = () => { const s = stored(); return applyOps(s.base, s.ops); };
export const changeList = (field, name, add, month) => { const s = stored(); s.ops.push({ field, name, add, month }); store(s); };

// The budget in the user's Salary Strat tab, when the script is set up for it: { from, end, budget, other, cell, columns } or { error }.
const SALARY = 'expense-salary';
export const salary = () => { try { return connection() && JSON.parse(localStorage.getItem(SALARY)); } catch { return null; } };
function storeSalary(s) {
  if (!s) return localStorage.removeItem(SALARY);
  localStorage.setItem(SALARY, JSON.stringify(s.error ? { ...salary(), error: s.error } : s)); // Keep the last numbers next to a problem.
}

async function syncLists(base) {
  const { ops } = stored();
  if (!base) { if (ops.length) await call('lists', {}); return; } // An older script: this reports it.
  if (ops.length) { base = applyOps(base, ops); await call('lists', { lists: base }); }
  store({ base, ops: stored().ops.slice(ops.length) });
}

// Where expenses were added, by ID, until the sheet has it. Sent after the expense, so a slow or missing location never holds it up.
const PLACES = 'expense-places';
const places = () => { try { return JSON.parse(localStorage.getItem(PLACES)) || {}; } catch { return {}; } };
export function setPlace(id, place) {
  const all = places();
  if (place) all[id] = place; else delete all[id];
  localStorage.setItem(PLACES, JSON.stringify(all));
}

async function sendPlaces() {
  const kept = new Map((await db.all()).map(t => [t.id, t]));
  for (const [id, place] of Object.entries(places())) {
    if (kept.get(id)?.waiting === true) continue; // Not in the sheet yet.
    if (kept.has(id)) await call('place', { id, place });
    setPlace(id);
  }
}

async function send(t) {
  if (t.waiting === 'delete') { await call('delete', { id: t.id }); return db.remove(t.id); }
  const { waiting, order, rev, ...expense } = t;
  const photo = t.hasPhoto && (waiting === true || t.photoEdit === 'new') ? await db.getPhoto(t.id) : null;
  const proof = t.hasProof && (waiting === true || t.proofEdit === 'new') ? await db.getPhoto(db.proofOf(t.id)) : null;
  Object.assign(expense, { paidBy: t.paidBy || 'Me', settledDate: t.settledDate || '', settledTime: t.settledTime || '', split: t.split || '' });
  const out = await call(waiting === true ? 'add' : 'update', { expense, photo, proof });
  if (out.missing) return db.remove(t.id);
  // Scripts before version 3 do not know who paid, and before version 8 nothing about a split. Keep that here until the script is updated.
  const partly = (!(out.version >= 3) && byOther(t)) || (!(out.version >= 8) && !!t.split);
  await db.settle(t, out, partly);
  if (partly) throw older();
}

let running = null, again = false;
/** Sends waiting changes, then reads the sheet. Calls made while one is running share one extra round. */
export function sync(changed) {
  if (!connection()) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    let outdated;
    // With an older script in the sheet, adding and reading still work.
    const attempt = async work => { try { await work(); } catch (e) { if (!e.outdated) throw e; outdated = e; } };
    do {
      again = false;
      // A deletion is held for a moment, so it can be undone.
      for (const t of (await db.all()).filter(t => t.waiting && !(t.hold > Date.now()))) { await attempt(() => send(t)); await changed(); }
      await attempt(sendPlaces);
      const { rows, lists, salary: found } = await call('list');
      storeSalary(found);
      await db.replaceSent(rows.map((r, i) => ({ ...r, amount: Number(r.amount) || 0, time: time24(r.time), hasPhoto: !!r.photoUrl, settledTime: time24(r.settledTime), hasProof: !!r.proofUrl, order: i })));
      await attempt(() => syncLists(lists));
      await changed();
    } while (again);
    if (outdated) throw outdated;
  })().finally(() => { running = null; });
  return running;
}
