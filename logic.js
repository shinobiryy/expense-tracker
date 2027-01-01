// Pure helpers, no page or network access. Tested in tests/.
export const CATEGORIES = ['Food', 'Bills', 'Gas'];
export const PAYMENTS = ['GCash', 'Cash', 'BPI', 'EastWest CC', 'UnionBank CC', 'Salmon', 'Atome'];

export const PEOPLE = ['Me', 'Nicole'];

/** Paid by someone else, and still to be paid back. An expense without a name was paid by me. */
export const byOther = t => !!t.paidBy?.trim() && t.paidBy.trim().toLowerCase() !== 'me';
export const isOwed = t => byOther(t) && !t.settledDate;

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

/** Amounts on screen. With the eye closed they are only stars. */
export const privacy = { on: false };
export const money = n => privacy.on ? '******' : peso(n);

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

const lower = s => s.trim().toLowerCase();

/** Applies additions and removals to the user's changes: { category: { added, removed }, payment: ... }. */
export function applyOps(lists, ops) {
  const out = {};
  for (const f of ['category', 'payment']) out[f] = { added: [...lists?.[f]?.added || []], removed: [...lists?.[f]?.removed || []] };
  const budgets = structuredClone(lists?.budgets || {}), names = { ...lists?.names };
  for (const { field, name, add, month } of ops) {
    const l = out[field], key = lower(name);
    // The budget of one category, from this month on: an amount, 0 for none, or 'auto'. Three years back is plenty.
    if (field === 'budgets') { budgets[key] = Object.fromEntries(Object.entries({ ...budgets[key], [month]: add }).sort().slice(-36)); continue; }
    // Another name for a category on screen. Empty goes back to its own.
    if (field === 'names') { if (add) names[key] = add; else delete names[key]; continue; }
    if (!l) continue; // From an earlier version.
    l.added = l.added.filter(n => lower(n) !== key);
    l.removed = l.removed.filter(n => n !== key);
    if (add) l.added.push(name.trim()); else l.removed.push(key);
  }
  if (Object.keys(budgets).length) out.budgets = budgets;
  if (Object.keys(names).length) out.names = names;
  return out;
}

/** The standard choices, ones the user added, then ones used before. Leaves out what the user removed. */
export function choices(standard, list, field, { added = [], removed = [] } = {}) {
  const out = [], seen = new Set(removed);
  for (const v of [...standard, ...added, ...newestFirst(list).map(t => t[field]?.trim())]) {
    if (!v || seen.has(lower(v))) continue;
    seen.add(lower(v));
    out.push(v);
    if (out.length >= 60) break;
  }
  return out;
}

/** The standard categories always stay, because each has its own column in the Salary Strat tab. */
export const categoriesOf = ({ added = [] } = {}) => choices(CATEGORIES, [], 'category', { added });
export const isStandard = name => CATEGORIES.some(c => lower(c) === lower(name));

/** The names given to categories. Only what is on screen changes: the sheet and the budgets keep the original, so nothing gets lost. */
export const labels = { of: {} };
export const labelOf = name => labels.of[lower(name || '')] || name || '';
/** "Food budget", but not "Personal budget budget". */
export const budgetTitle = name => /budget$/i.test(labelOf(name)) ? labelOf(name) : `${labelOf(name)} budget`;
/** The category that already uses this name, as its original or its new one. */
export const nameTaken = (text, categories, except) => categories.find(c => c !== except && [c, labelOf(c)].some(n => lower(n) === lower(text)));

/** The expenses of one category. An empty name means everything. */
export const inCategory = (list, name) => name ? list.filter(t => lower(t.category || '') === lower(name)) : list;

/** What the app fills in from a receipt. `unsure` names what the receipt did not show, so that the person looks there first. */
export function fromReceipt(r, now, payments, categories = CATEGORIES) {
  const tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 120), listed = (list, s) => list.find(o => lower(o) === lower(tidy(s))) || '';
  const today = dateOf(now), store = tidy(r.store), item = tidy(r.item), total = Number(r.total);
  // One item: its description. More than one: the store.
  const name = r.item_count === 1 ? item || store : store || item;
  const amount = total > 0 && total < 1e10 ? typeAmount(total.toFixed(2).replace(/\.00$/, '')).text : '';
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(r.date), real = m && m[1] >= '2000' && dateOf(new Date(+m[1], m[2] - 1, +m[3])) === r.date && r.date <= today;
  const date = real ? r.date : today, time = /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) ? r.time : date === today ? timeOf(now) : '';
  const category = listed(categories, r.category), payment = listed(payments, r.payment);
  const unsure = [!name && 'name', !amount && 'amount', !real && 'date', !category && 'category', !payment && 'payment'].filter(Boolean);
  return { name, amount, date, time, category, payment, unsure };
}

// ---------- Splitting ----------

const cleanNames = names => (names || []).map(n => String(n ?? '').replace(/[,\s]+/g, ' ').trim().slice(0, 40)).filter(Boolean);
export const isSplit = split => split?.people > 1;
/** What each person pays. */
export const shareOf = (total, people) => Math.max(1, Math.round(total * 100 / people)) / 100;
/** What counts in the spending: my share or everything. */
export const counted = (total, split) => isSplit(split) && split.mine ? shareOf(total, split.people) : total;

/** How a split is kept in the sheet, readable for people too. Empty when it is not split. */
export const splitText = (total, split) => {
  if (!isSplit(split)) return '';
  const names = cleanNames(split.names).slice(0, split.people - 1);
  return `${peso(total)} split by ${split.people}${names.length ? ` with ${names.join(', ')}` : ''}, counting ${split.mine ? 'my share' : 'the full amount'}`;
};

/** The split of an expense: { total, people, names, mine }, or null. After the amount was changed by hand in the sheet, the total follows it. */
export function splitOf(t) {
  const m = /^₱?([\d,]+(?:\.\d+)?) split by (\d+)(?: with (.+))?, counting (my share|the full amount)$/.exec(t.split || '');
  if (!m || !(m[2] > 1)) return null;
  const s = { total: Number(m[1].replace(/,/g, '')), people: Number(m[2]), names: m[3] ? m[3].split(', ') : [], mine: m[4] === 'my share' };
  if (Math.abs(counted(s.total, s) - t.amount) >= .005) s.total = s.mine ? Math.round(t.amount * s.people * 100) / 100 : t.amount;
  return s;
}

// ---------- Assistant ----------

/** An expense the assistant prepared, checked before it is shown. Null when it cannot be used. `amount` is the total before a split. */
export function fromChat(x, now, payments, categories) {
  const tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 120), today = dateOf(now), name = tidy(x?.name), amount = Math.round(Number(x?.amount) * 100) / 100;
  if (!name || !(amount > 0 && amount < 1e10)) return null;
  const real = /^\d{4}-\d\d-\d\d$/.test(x.date) && x.date >= '2000' && dateOf(toDate(x.date)) === x.date && x.date <= today, date = real ? x.date : today;
  const people = Number(x.split_people), whole = Number.isInteger(people) && people > 1 && people <= 20;
  return {
    name, amount, date, time: date === today ? timeOf(now) : '',
    category: categories.find(c => [c, labelOf(c)].some(n => lower(n) === lower(tidy(x.category)))) || '',
    payment: payments.find(p => lower(p) === lower(tidy(x.payment))) || '',
    paidBy: tidy(x.paid_by).slice(0, 60) || 'Me',
    split: whole ? { people, names: cleanNames(Array.isArray(x.split_names) ? x.split_names : []).slice(0, people - 1), mine: x.count !== 'full' } : { people: 1 },
  };
}

/** What is left of a budget per day after 0, 1, 2... days without spending, worked out here for the assistant. A day with spending cannot be a no-spend day anymore. */
export function noSpendPlan({ monthLeft, days, today }) {
  const from = today > 0 ? 'tomorrow' : 'today', open = today > 0 ? days - 1 : days;
  if (!(monthLeft > 0) || open < 1) return '';
  const rows = Array.from({ length: open }, (_, n) => `${n} days: ${(Math.floor(monthLeft * 100 / (open - n) + 1e-6) / 100).toFixed(2)} per day for ${open - n} days`);
  return `if nothing is spent for a number of days starting ${from}, the rest of the budget allows: ${rows.join('; ')}`;
}

/** What the assistant may know: totals worked out here, because a language model adds up badly, and the latest expenses. No locations or pictures. */
export function chatFacts(list, now, budgets = []) {
  const today = dateOf(now), flat = s => String(s || '').replace(/[\s|]+/g, ' ').trim(), amount = n => n.toFixed(2);
  const parts = (items, field) => breakdown(items, field).map(g => `${flat(field === 'category' ? labelOf(g.name) : g.name)} ${amount(g.total)}`).join(', ');
  const line = (label, items) => `${label}: ${amount(sum(items))} in ${items.length} expenses${items.length ? ` (${parts(items, 'category')}; paid with ${parts(items, 'payment')})` : ''}`;
  const of = (kind, n) => within(list, period(kind, shift(kind, today, n)));
  const out = [`Now: ${toDate(today).toLocaleDateString('en-US', { weekday: 'long' })} ${today} ${timeOf(now)}. Weeks start on Sunday. Budget months run from the 14th to the 13th.`, '', 'TOTALS',
    line('Today', of('day', 0)), line('Yesterday', of('day', -1)), line('This week', of('week', 0)), line('Last week', of('week', -1)), line('This year', of('year', 0)), line('Everything', list)];
  for (let n = 0; n > -12; n--) { const items = of('month', n); if (items.length || !n) out.push(line(`${periodName('month', shift('month', today, n))}${n ? '' : ' (this month)'}`, items)); }
  const days = []; for (let n = 0; n > -31; n--) { const items = of('day', n); if (items.length) days.push(`${shift('day', today, n)} ${amount(sum(items))}`); }
  out.push(`By day, last 31 days: ${days.join(', ') || 'nothing'}`, '', 'BUDGETS', ...(budgets.length ? budgets : ['None']), '');
  const owed = list.filter(isOwed);
  out.push(`NOT SETTLED YET (others paid, to be paid back): ${owed.length ? breakdown(owed, 'paidBy').map(g => `${flat(g.name)} ${amount(g.total)}`).join(', ') : 'nothing'}`, '');
  out.push(`LATEST EXPENSES, newest first, at most 300 of ${list.length}: date time | name | amount that counts | category | paid with | notes`);
  for (const t of newestFirst(list).slice(0, 300)) out.push([`${t.date} ${t.time || ''}`.trim(), flat(t.name), amount(t.amount), flat(labelOf(t.category)), flat(t.payment), [byOther(t) && `${flat(t.paidBy)} paid, ${isOwed(t) ? 'not settled' : 'settled'}`, splitOf(t) && flat(t.split)].filter(Boolean).join('; ')].join(' | '));
  return out.join('\n');
}

/** What choosing this day means for the totals, for a receipt from another day. */
export function dayNote(date, today) {
  const { start, end } = budgetMonth(today);
  if (date === today) return 'Counts in today’s spending and this month’s budget';
  return date >= start && date < end ? 'Counts in this month’s budget, not in today’s spending' : 'Won’t count in this month’s budget';
}

export const validUrl = u => /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/.test(u);

const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
export const connectLink = (base, { url, passcode }) => `${base}#/connect/${b64(JSON.stringify([url, passcode]))}`;
/** The same without an address, to paste in the settings of another device. */
export const connectCode = c => connectLink('', c).split('/').pop();
export function readConnectLink(text) {
  try {
    const [url, passcode] = JSON.parse(unb64(/(?:#\/connect\/|^\s*)([\w-]+)\s*$/.exec(text)[1]));
    return validUrl(url) && typeof passcode === 'string' ? { url, passcode } : null;
  } catch { return null; }
}

// ---------- Periods, for the breakdown ----------

export const KINDS = ['day', 'week', 'month', 'year'];
export const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const plus = (s, days) => { const d = toDate(s); d.setDate(d.getDate() + days); return dateOf(d); };

/** The period that holds `date`: start is included, end is not. Weeks start on Sunday. */
export function period(kind, date) {
  const d = toDate(date), y = d.getFullYear(), m = d.getMonth();
  if (kind === 'day') return { start: date, end: plus(date, 1) };
  if (kind === 'week') { const start = plus(date, -d.getDay()); return { start, end: plus(start, 7) }; }
  if (kind === 'month') return { start: dateOf(new Date(y, m, 1)), end: dateOf(new Date(y, m + 1, 1)) };
  return { start: `${y}-01-01`, end: `${y + 1}-01-01` };
}

/** The first day of the period `n` steps away. */
export function shift(kind, date, n) {
  const { start } = period(kind, date), d = toDate(start);
  if (kind === 'day') return plus(start, n);
  if (kind === 'week') return plus(start, 7 * n);
  if (kind === 'month') return dateOf(new Date(d.getFullYear(), d.getMonth() + n, 1));
  return `${d.getFullYear() + n}-01-01`;
}

const fmt = (d, o) => d.toLocaleDateString('en-US', o);
export function periodName(kind, date) {
  const { start, end } = period(kind, date), d = toDate(start);
  if (kind === 'day') return fmt(d, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  if (kind === 'month') return fmt(d, { month: 'long', year: 'numeric' });
  if (kind === 'year') return String(d.getFullYear());
  return `Week ending ${fmt(toDate(plus(end, -1)), { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

/** The first and last day of a week, as "Dec 27, 2026 – Jan 2, 2027". */
export function weekSpan(date) {
  const { start, end } = period('week', date), d = toDate(start), last = toDate(plus(end, -1)), sameYear = last.getFullYear() === d.getFullYear();
  return `${fmt(d, { month: 'short', day: 'numeric', ...(!sameYear && { year: 'numeric' }) })} – ${fmt(last, { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

export const within = (list, { start, end }) => list.filter(t => t.date >= start && t.date < end && /^\d{4}-\d\d-\d\d$/.test(t.date));
export const sum = list => list.reduce((s, t) => s + t.amount, 0);

/** The columns of the chart: hours of a day, days of a week or month, months of a year. */
export function buckets(kind, date, list) {
  const { start, end } = period(kind, date), inside = within(list, { start, end }), out = [];
  const push = (label, name, items, open) => out.push({ label, name, open, total: sum(items), count: items.length });
  if (kind === 'day') {
    for (let h = 0; h < 24; h++) push(`${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`, `${showTime(two(h) + ':00')} to ${showTime(two(h) + ':59')}`, inside.filter(t => t.time && Number(t.time.slice(0, 2)) === h));
  } else if (kind === 'year') {
    for (let m = 1; m <= 12; m++) { const s = `${start.slice(0, 4)}-${two(m)}`, d = toDate(`${s}-01`); push(fmt(d, { month: 'short' }), fmt(d, { month: 'long', year: 'numeric' }), inside.filter(t => t.date.startsWith(s)), `${s}-01`); }
  } else {
    for (let s = start; s < end; s = plus(s, 1)) { const d = toDate(s); push(kind === 'week' ? fmt(d, { weekday: 'short' }) : String(d.getDate()), fmt(d, { weekday: 'long', month: 'long', day: 'numeric' }), inside.filter(t => t.date === s), s); }
  }
  return out;
}

/** Totals per category or mode of payment, largest first. "food" and "Food" count as one. */
export function breakdown(list, field) {
  const groups = new Map(), all = sum(list);
  for (const t of list) {
    const name = t[field]?.trim() || 'Not set', key = name.toLowerCase();
    const g = groups.get(key) || { name, total: 0, count: 0 };
    g.total += t.amount; g.count++;
    groups.set(key, g);
  }
  return [...groups.values()].map(g => ({ ...g, share: all ? g.total / all : 0 })).sort((a, b) => b.total - a.total);
}

/** The period before. A period still running is compared only up to the same point, so the comparison is fair. */
export function previousTotal(kind, date, list, now = new Date()) {
  const cur = period(kind, date), before = period(kind, shift(kind, date, -1)), running = dateOf(now) >= cur.start && dateOf(now) < cur.end;
  let items = within(list, before);
  if (running) {
    const cut = new Date(toDate(before.start).getTime() + (now - toDate(cur.start))), limit = `${dateOf(cut)}T${timeOf(cut)}`;
    items = items.filter(t => `${t.date}T${t.time || '00:00'}` <= limit);
  }
  return { total: sum(items), running };
}

/** Days of the period that have already happened, for the daily average. */
export function daysSoFar(kind, date, today = dateOf(new Date())) {
  const { start, end } = period(kind, date), stop = today >= start && today < end ? plus(today, 1) : end;
  return Math.round((toDate(stop) - toDate(start)) / 864e5);
}

/** Round axis steps: 0, 500, 1,000... */
export function ticks(max) {
  if (!(max > 0)) return [0];
  const rough = max / 4, unit = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 2.5, 5, 10].find(s => s * unit >= rough) * unit;
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step);
}

// ---------- Budget ----------

export const BUDGET_DAY = 14;

/** The budget month that holds `date`: from the 14th up to and including the 13th. `end` is not included. */
export function budgetMonth(date) {
  const d = toDate(date), m = d.getMonth() - (d.getDate() < BUDGET_DAY ? 1 : 0);
  return { start: dateOf(new Date(d.getFullYear(), m, BUDGET_DAY)), end: dateOf(new Date(d.getFullYear(), m + 1, BUDGET_DAY)) };
}

export function budgetSpan(date) {
  const { start, end } = budgetMonth(date), d = toDate(start), last = toDate(plus(end, -1)), o = { month: 'short', day: 'numeric' };
  return `${fmt(d, { ...o, ...(d.getFullYear() !== last.getFullYear() && { year: 'numeric' }) })} – ${fmt(last, { ...o, year: 'numeric' })}`;
}

const cents = n => Math.round(n * 100);

/** What is left of a budget: for the whole month, and for today when it is shared equally over the days left, today included.
    So anything not spent yesterday is spread over the remaining days, and overspending is too. `other`: spent this month without the app. */
function share(amount, items, date, end, other = 0) {
  const month = cents(sum(items)) + cents(other), today = cents(sum(items.filter(t => t.date === date)));
  const days = Math.round((toDate(end) - toDate(date)) / 864e5), open = cents(amount) - (month - today), daily = Math.max(0, Math.floor(open / days));
  return { amount, days, daily: daily / 100, today: today / 100, left: (daily - today) / 100, spent: month / 100, monthLeft: (open - today) / 100, used: daily ? Math.min(1, today / daily) : 1, monthUsed: Math.max(0, Math.min(1, month / cents(amount))) };
}

/** What someone else paid uses a budget only once it is settled, on that day. */
const settledOnly = list => list.filter(t => !isOwed(t)).map(t => byOther(t) ? { ...t, date: t.settledDate } : t);

/** Which column of the Salary Strat tab a category goes to. The script in the sheet does the same. */
export const columnOf = category => ({ bills: 'J', gas: 'N' }[lower(category || '')] || 'P');

/** What the person chose for a category: an amount, 0 for none, or 'auto'. It continues in later months until it is changed. */
export function chosenBudget(budgets, name, date) {
  const own = budgets?.[lower(name)] || {}, { start } = budgetMonth(date), key = Object.keys(own).filter(k => k <= start).sort().at(-1);
  return key ? own[key] : 'auto';
}

/** The budget of one category, or null when there is none. Automatic ones come from the Salary Strat tab.
    `byDay`: shared over the days, as only Food is. `stale`: the script in the sheet does not send this one yet. */
export function budgetOf(name, { budgets, salary }, list, date) {
  const chosen = chosenBudget(budgets, name, date), daily = lower(name) === 'food';
  if (chosen !== 'auto') {
    const { start, end } = budgetMonth(date);
    return chosen > 0 ? { ...share(chosen, within(settledOnly(inCategory(list, name)), { start, end }), date, end), byDay: daily, end } : null;
  }
  if (!isStandard(name) || salary?.budget === undefined) return null;
  const col = columnOf(name), found = salary.columns?.[col] || (col === 'P' ? salary : null);
  if (!found) return { stale: true };
  const now = columnToday({ from: salary.from, end: salary.end, ...found }, col, list, date);
  return now && { ...now, byDay: daily, auto: true, cell: found.cell };
}

/** One column of the Salary Strat tab. Entries typed there by hand are in `other`; the app adds what it logged or still has to send. */
function columnToday({ from, end, budget, other }, col, list, date) {
  list = settledOnly(list).filter(t => columnOf(t.category) === col);
  // On the 14th, before the sheet was reached, the new month starts with the same budget.
  if (date >= end) { ({ start: from, end } = budgetMonth(date)); other = 0; }
  const counted = t => t.waiting === true || (t.logged || '').startsWith('waiting') || (t.logged?.[0] === col && /^\d/.test(t.logged.slice(1)));
  return budget > 0 ? { ...share(budget, within(list, { start: from, end }).filter(counted), date, end, other), end } : null;
}

export const search = (list, q) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter(t => { const s = `${t.name} ${labelOf(t.category)} ${t.payment} ${byOther(t) ? `${t.paidBy} ${isOwed(t) ? 'unsettled' : 'settled'}` : ''} ${splitOf(t) ? `split ${splitOf(t).names.join(' ')}` : ''}`.toLowerCase(); return words.every(w => s.includes(w)); });
};
