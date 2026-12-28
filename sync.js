// Talks to the Apps Script inside the user's own Google Sheet.
import * as db from './db.js';
import { time24 } from './logic.js';

const KEY = 'expense-connection';
export const connection = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const setConnection = c => c ? localStorage.setItem(KEY, JSON.stringify(c)) : localStorage.removeItem(KEY);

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
  if (!out.ok) throw new Error(out.error || 'Google Sheets reported a problem.');
  return out;
}

let running = null, again = false;
/** Sends waiting expenses, then reads the sheet. Calls made while one is running share one extra round. */
export function sync(changed) {
  if (!connection()) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false;
      for (const t of (await db.all()).filter(t => t.waiting)) {
        const { waiting, order, ...expense } = t;
        const photo = t.hasPhoto ? await db.getPhoto(t.id) : null;
        const { photoUrl } = await call('add', { expense, photo });
        await db.put({ ...expense, photoUrl, order: Number.MAX_SAFE_INTEGER });
        await changed();
      }
      const { rows } = await call('list');
      await db.replaceSent(rows.map((r, i) => ({ ...r, amount: Number(r.amount) || 0, time: time24(r.time), hasPhoto: !!r.photoUrl, order: i })));
      await changed();
    } while (again);
  })().finally(() => { running = null; });
  return running;
}
