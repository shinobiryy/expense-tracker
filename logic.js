// Pure helpers, no page or network access. Tested in tests/.
export const CATEGORIES = ['Food', 'Bills', 'Motor', 'Car'];
export const PAYMENTS = ['GCash', 'Cash', 'BPI', 'EastWest CC', 'UnionBank CC', 'Salmon', 'Atome'];

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** "₱1,250.50" -> 1250.5, or null when it is not a positive amount. */
export function parseAmount(text) {
  const t = String(text).replace(/[₱,\s]/g, '');
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n < 1e10 ? n : null;
}

/** Adds commas while an amount is typed, and says where the cursor belongs afterwards. */
export function typeAmount(text, caret = text.length) {
  const clean = s => s.replace(/[^\d.]/g, '').replace(/\./g, (dot, at, all) => all.indexOf('.') === at ? dot : '');
  const raw = clean(text), [whole, cents] = raw.split('.');
  const digits = whole.replace(/^0+(?=\d)/, ''), kept = digits.slice(0, 10);
  const out = kept.replace(/\B(?=(\d{3})+$)/g, ',') + (cents === undefined ? '' : '.' + cents.slice(0, 2));
  let left = Math.max(0, clean(text.slice(0, caret)).length - (whole.length - digits.length)), at = 0;
  while (left > 0 && at < out.length) if (out[at++] !== ',') left--;
  return { text: out, caret: at };
}

export const peso = n => '₱' + Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const two = n => String(n).padStart(2, '0');
export const dateOf = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const timeOf = d => `${two(d.getHours())}:${two(d.getMinutes())}`;

/** Sheet times look like "2:05 PM"; the app keeps "14:05". */
export function time24(text) {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?m?\.?$/i.exec(String(text ?? '').trim());
  if (!m) return '';
  let h = Number(m[1]);
  if (m[3]) h = h % 12 + (m[3].toLowerCase() === 'p' ? 12 : 0);
  return `${two(h)}:${m[2]}`;
}

export function showTime(t) {
  const m = /^(\d\d):(\d\d)$/.exec(t || '');
  return m ? `${Number(m[1]) % 12 || 12}:${m[2]} ${Number(m[1]) < 12 ? 'AM' : 'PM'}` : '';
}

export function showDate(date, today = dateOf(new Date()), long = false) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date || '');
  if (!m) return date || 'No date';
  const d = new Date(+m[1], m[2] - 1, +m[3]);
  if (long) return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const [y, mo, da] = today.split('-').map(Number);
  if (date === today) return 'Today';
  if (date === dateOf(new Date(y, mo - 1, da - 1))) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(+m[1] !== y && { year: 'numeric' }) });
}

/** Newest first. Within one minute, the later sheet row (or the unsent entry) comes first. */
export const newestFirst = list => [...list].sort((a, b) =>
  (b.date || '').localeCompare(a.date || '') || (b.time || '').localeCompare(a.time || '') || (b.order ?? Infinity) - (a.order ?? Infinity) || 0);

export function groupByDate(list) {
  const groups = [];
  for (const t of newestFirst(list)) {
    if (groups.at(-1)?.date !== t.date) groups.push({ date: t.date, items: [], total: 0 });
    groups.at(-1).items.push(t);
    groups.at(-1).total += t.amount;
  }
  return groups;
}

export const monthTotal = (list, month) => list.filter(t => t.date?.startsWith(month)).reduce((s, t) => s + t.amount, 0);

/** The standard choices, then ones typed before, without repeats that differ only by case. */
export function choices(standard, list, field) {
  const out = [...standard], seen = new Set(standard.map(s => s.toLowerCase()));
  for (const t of newestFirst(list)) {
    const v = t[field]?.trim();
    if (v && !seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); out.push(v); }
    if (out.length >= standard.length + 12) break;
  }
  return out;
}

export const validUrl = u => /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/.test(u);

const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
export const connectLink = (base, { url, passcode }) => `${base}#/connect/${b64(JSON.stringify([url, passcode]))}`;
export function readConnectLink(text) {
  try {
    const [url, passcode] = JSON.parse(unb64(/#\/connect\/([\w-]+)/.exec(text)[1]));
    return validUrl(url) && typeof passcode === 'string' ? { url, passcode } : null;
  } catch { return null; }
}
