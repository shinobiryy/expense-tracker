import * as db from './db.js';
import { call, changeList, connection, lists, salary, setConnection, setPlace, sync } from './sync.js';
import {
  budgetMonth, budgetOf, budgetSpan, budgetTitle, connectCode, labelOf, labels, nameTaken, categoriesOf, chosenBudget, inCategory, isStandard, KINDS, PAYMENTS, PEOPLE, byOther, isOwed, choices, dateOf, dayNote, esc, fromReceipt, groupByDate, newestFirst, parseAmount, period, periodName, peso,
  readConnectLink, search, shift, showDate, showTime, sum, timeOf, toDate, typeAmount, validUrl, money, privacy, weekSpan, within,
  chatFacts, noSpendPlan, counted, finishSplit, fromChat, iOwe, isSplit, myShare, oweMe, othersIn, shareOf, sharesNow, splitOf, splitText, standing,
} from './logic.js';
import { roll } from './roll.js';
import { checkNow, watchUpdates } from './update.js';
import { icon, iconFor } from './icons.js';
import { dashboard, listen, place } from './dashboard.js';

const $ = s => document.querySelector(s), view = $('#view'), sheet = $('#sheet'), toastBox = $('#toast');
const wide = matchMedia('(min-width: 960px)');
let expenses = [], draft = null, stream = null, syncError = '', outdated = false, syncing = false, lastRoute = null, renderId = 0, painted = '', query = '';
const HOLD = 6000; // How long a deletion can be undone, in milliseconds.
let today = dateOf(new Date());
// What the PC overview shows, and what the transactions list shows. An empty kind means everything.
const shown = { kind: 'day', date: today, table: false }, filter = { kind: '', date: today, category: '' };
// Just added: listed at once, but counted in the totals only when the numbers roll.
const held = new Set();
let holdTimer = null, rolling = null;
privacy.on = localStorage.getItem('expense-private') === '1';
const eyeButton = () => `<button class="eye" id="eye" data-act="privacy" aria-label="${privacy.on ? 'Show' : 'Hide'} amounts" title="${privacy.on ? 'Show' : 'Hide'} amounts">${icon(privacy.on ? 'eyeOff' : 'eye')}</button>`;
const menuButton = `<button class="menu-button" data-act="menu">Menu</button>`; // Not visible: for screen readers. Everyone else swipes.

const STEPS = [
  { field: 'name', ask: 'What was the expense?', type: 'text', hint: 'Lunch at Jollibee' },
  { field: 'amount', ask: 'How much was it?', type: 'amount' },
  { field: 'category', ask: 'What category?', type: 'pick', options: () => optionsOf('category'), fixed: true },
  { field: 'payment', ask: 'How did you pay?', type: 'pick', options: () => optionsOf('payment'), hint: 'Type a mode of payment' },
  { field: 'paidBy', ask: 'Who paid?', type: 'pick', options: () => optionsOf('paidBy'), hint: 'Type a name' },
  { field: 'split', ask: 'Split with others?', type: 'split' },
  { field: 'photo', ask: 'Add a picture?', type: 'photo' },
];
// After a receipt was read: the same questions with the answers filled in, one at a time.
const CHECK = [
  { field: 'amount', ask: 'Is this the total?', blank: 'How much was it?', type: 'amount' },
  { field: 'name', ask: 'What did you buy?', type: 'text', hint: 'Lunch at Jollibee' },
  { field: 'date', ask: 'Which day should it count on?', type: 'date' },
  ...STEPS.filter(s => s.type === 'pick' || s.type === 'split'),
  { type: 'review' },
];
const steps = () => draft?.receipt ? CHECK : STEPS;
const LOADING = ['Sending your picture', 'Finding the store name', 'Reading the small print', 'Adding up the centavos', 'Looking for the date', 'Squinting at the faded ink', 'Double-checking the total', 'Matching your categories', 'Smoothing out the wrinkles', 'Almost there'];
const TIPS = ['Swipe the amount on the home screen to the left to see one category.', 'Swipe an expense to the left to edit or delete it.', 'Lay the receipt flat, in good light, for the best result.', 'Tap the eye on the home screen to hide your amounts.', 'What you don’t spend today is shared over the days that remain.', 'Swipe to the right on the home screen to open the menu.'];

// Drawn at once, inside the tap, so that phones open the keyboard for the next question.
const optionsOf = field => field === 'category' ? categoriesOf(lists().category) : choices({ payment: PAYMENTS, paidBy: PEOPLE }[field], expenses, field, lists()[field]);
const same = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

// The sections of the home screen: everything together (an empty name) and each category. The main one comes first, and the app opens with it.
let section = null, ownBudget = false, renaming = false, leaving = false;
const MAIN = 'expense-main', mainSection = () => optionsOf('category').find(c => same(c, localStorage.getItem(MAIN))) || '';
const sections = () => { const first = mainSection(); return [first, ...['', ...optionsOf('category')].filter(c => c !== first)]; };
const sectionNow = () => { const all = sections(); return all.find(c => section !== null && same(c, section)) ?? all[0]; };
// On an iPhone a swipe from the edge goes back like on a website, and no setting turns that off. Opened from the Home Screen, the app
// therefore keeps its own list of pages and gives the browser none to go back to.
const iosApp = navigator.standalone === true, trail = [];
const go = hash => { if (iosApp) { trail.push(location.hash || '#/'); replace(hash); } else { history.pushState(null, '', hash); render(); } };
const goBack = () => { if (iosApp) replace(trail.pop() ?? '#/'); else history.back(); };
const replace = hash => { history.replaceState(null, '', hash); render(); };
function toast(text, undo) {
  toastBox.textContent = text;
  toastBox.classList.toggle('undo', !!undo);
  if (undo) {
    const b = document.createElement('button');
    b.textContent = 'Undo';
    b.onclick = () => { toastBox.classList.remove('on'); undo(); };
    toastBox.append(b);
  }
  toastBox.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => toastBox.classList.remove('on'), undo ? HOLD : 3500);
}

const OTHER = '\u2026other', ACTS = 156, MANAGE = { payments: 'payment' };
let menuOpen = false, visited = false;
// Opened from the Home Screen of an iPhone or iPad.
document.documentElement.classList.toggle('ios-app', iosApp);
const { theme } = window, edges = document.querySelectorAll('meta[name=theme-color]');


// ---------- Screens ----------

/** Only things that need attention. The quiet state is in syncStatus. */
function syncNote() {
  const waiting = expenses.filter(t => t.waiting).length;
  if (!connection()) return `<a class="note" href="#/settings"><span><b>Connect Google Sheets</b>Expenses are saved only on this device for now.</span>${icon('right')}</a>`;
  if (outdated) return `<a class="note" href="#/guide"><span><b>Update the script in your sheet</b>Some of your changes are kept only on this device until you do. Tap to see how.</span>${icon('right')}</a>`;
  if (syncError) return `<button class="note bad" data-act="sync"><span><b>Not synced${waiting ? `, ${waiting} waiting` : ''}</b>${esc(syncError)} Tap to try again.</span></button>`;
  if (salary()?.error) return `<button class="note bad" data-act="sync"><span><b>Not logged in Salary Strat</b>${esc(salary().error)} Your expenses are safe in the Expenses tab. Tap to try again.</span></button>`;
  return '';
}

function showSyncStatus() {
  const waiting = expenses.filter(t => t.waiting).length;
  const text = !connection() ? 'Saved on this device' : syncing ? 'Syncing…' : syncError || outdated ? 'Not synced' : waiting ? `${waiting} waiting to sync` : 'Synced with Google Sheets';
  document.querySelectorAll('[data-sync]').forEach(el => { if (el.textContent !== text) el.textContent = text; });
  // On the phone's home screen, speak up only when something is not in the sheet yet.
  const quiet = view.querySelector('.today [data-sync]');
  if (quiet) quiet.hidden = text.startsWith('Synced') || text.startsWith('Syncing');
}

const splitNote = s => `Split by ${s.people}, ${s.mine ? 'my share' : 'full amount'}`;
/** Whether everyone is paid back: green when it is settled, red when I owe, yellow when others owe me. */
const flag = t => { const s = standing(t); return s ? `<span class="flag ${s.kind}">${s.done ? icon('check') : ''}<span>${esc(s.text)}</span></span>` : ''; };

/** A list of expenses. `dated` shows the day in each row, for lists that are not grouped by day. */
function rows(list, dated, current) {
  return `<ul class="rows">${list.map(t => `<li data-id="${esc(t.id)}" ${isOwed(t) ? 'class="owed"' : ''}><div class="acts"><button data-act="edit">${icon('edit')}Edit</button><button class="danger" data-act="delete">${icon('trash')}Delete</button></div><a draggable="false" id="t-${esc(t.id)}" href="#/t/${encodeURIComponent(t.id)}" ${t.id === current ? 'aria-current="true"' : ''}><span class="tile">${iconFor(t.category)}</span>
    <span class="what"><b>${esc(t.name)}</b><small>${esc([labelOf(t.category), t.payment].filter(Boolean).join(' · '))}</small>${byOther(t) || splitOf(t) ? `<small>${esc([byOther(t) && `${t.paidBy} paid`, splitOf(t) && splitNote(splitOf(t))].filter(Boolean).join(' · '))}</small>` : ''}${flag(t)}</span>
    <span class="much"><b>${money(t.amount)}</b><small>${t.waiting ? 'Waiting to sync' : dated ? esc([showDate(t.date), showTime(t.time)].filter(Boolean).join(', ')) : showTime(t.time)}</small></span></a></li>`).join('')}</ul>`;
}

const linked = () => salary()?.budget !== undefined;
const budgetFor = (name, list = expenses) => budgetOf(name, { budgets: lists().budgets, salary: salary() }, list, today);
const budgetName = arg => { try { return optionsOf('category').find(c => same(c, decodeURIComponent(arg || ''))); } catch { return ''; } };
const budgetLink = name => `#/budget/${encodeURIComponent(name)}`;

/** Saves a budget from this month on. Undo puts back what there was. */
function setBudget(name, value, text) {
  const { start } = budgetMonth(today), before = chosenBudget(lists().budgets, name, today);
  changeList('budgets', name, value, start); render(); runSync();
  toast(text, before === value ? undefined : () => { changeList('budgets', name, before, start); painted = ''; render(); runSync(); });
}

/** How much of a budget is left, with a bar that fills up: for today when it is shared over the days, otherwise for the month. */
function budgetBar(name, counted) {
  const b = budgetFor(name, counted), key = esc(`${name}${today}`);
  if (!b) return `<a class="budget none" href="${budgetLink(name)}">Set a monthly budget</a>`;
  if (b.stale) return `<a class="budget none" href="#/guide">Update the script in your sheet to see this budget</a>`;
  const left = b.byDay ? b.left : b.monthLeft, over = left < 0, used = b.byDay ? b.used : b.monthUsed;
  return `<a class="budget${over ? ' over' : ''}" href="${budgetLink(name)}"><span class="between"><span><b data-roll="left${key}">${money(Math.abs(left))}</b> ${over ? 'over budget' : 'left'} ${b.byDay ? 'today' : `until ${monthDay(shift('day', b.end, -1))}`}</span><small>of ${money(b.byDay ? b.daily : b.amount)}</small></span>
    <span class="meter"><i data-bar="${key}" data-width="${privacy.on ? 0 : Math.round(used * 1000) / 10}"></i></span></a>`;
}

const monthDay = date => new Date(`${date}T12:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** The budget of one category: automatic or an amount of your own, and what is left of it. */
function budgetPage(name) {
  const b = budgetFor(name), chosen = chosenBudget(lists().budgets, name, today), { start, end } = budgetMonth(today), last = monthDay(shift('day', end, -1));
  const canAuto = isStandard(name) && linked(), auto = canAuto && chosen === 'auto' && !ownBudget, title = esc(labelOf(name)), data = `data-name="${esc(name)}"`;
  const line = (label, value, bad) => `<div><dt>${label}</dt><dd${bad ? ' class="bad"' : ''}>${value}</dd></div>`;
  const left = (n, label) => n < 0 ? line('Over by', money(-n), true) : line(label, money(n));
  return `<div class="top"><button class="round" data-act="leave" aria-label="Back">${icon('left')}</button></div><header class="page-head between"><h1>${esc(budgetTitle(name))}</h1><button class="round" id="rename" data-act="rename" aria-expanded="${renaming}" aria-label="Change the name">${icon('edit')}</button></header><section class="manage budget-page">
    ${renaming ? `<form data-form="rename" ${data} class="rename"><label for="category-name">Name of this category</label><div class="add-item"><input id="category-name" name="v" value="${title}" placeholder="${esc(name)}" maxlength="24" autocomplete="off"><button class="main">Save</button></div><p class="error" role="alert"></p></form>` : ''}
    ${canAuto ? `<div class="segments" role="group" aria-label="Where the budget comes from"><button id="auto-budget" data-act="auto-budget" ${data} aria-pressed="${auto}">Automatic</button><button id="own-budget" data-act="own-budget" aria-pressed="${!auto}">My own amount</button></div>` : ''}
    ${auto ? b?.stale ? `<a class="note" href="#/guide"><span><b>Update the script in your sheet</b>The script there does not send this budget yet. Tap to see how.</span>${icon('right')}</a>` : `<p class="muted">${budgetSpan(today)}. ${b ? `Follows your Salary Strat tab, where cell ${esc(b.cell)} shows what is left.` : 'There is no budget for this in your Salary Strat tab.'}</p>`
      : `<form data-form="budget" ${data}><label for="budget-amount">Budget for each month, from the 14th to the 13th</label>
    <div class="add-item"><input id="budget-amount" name="v" data-amount inputmode="decimal" autocomplete="off" placeholder="₱0.00" value="${chosen > 0 && !privacy.on ? typeAmount(String(chosen)).text : ''}"><button class="main">Save</button></div>
    <p class="error" role="alert"></p></form>`}
    ${b && !b.stale && !(ownBudget && chosen === 'auto') ? `${b.byDay ? `<h2>Today</h2><dl class="lines">${line('Budget for today', money(b.daily))}${line('Spent today', money(b.today))}${left(b.left, 'Left for today')}</dl>` : ''}
    <h2>This budget month</h2><dl class="lines">${line('Budget', money(b.amount))}${line(`Spent since ${monthDay(start)}`, money(b.spent))}${left(b.monthLeft, 'Left')}${line('Days left, with today', b.days)}</dl>` : ''}
    <p class="muted small">${same(name, 'Food') ? `What is left is shared equally over the days until ${last}. Whatever you don’t spend today is added to the days that remain, and if you spend more, those days get less.` : `The home screen shows what is left until ${last}.`} What someone else paid counts from the day you settle it.${auto ? ' Entries you typed in the sheet yourself count too.' : ' Your own amount continues every month until you change it.'}${linked() && !isStandard(name) ? ` In Salary Strat, ${title} is logged in the personal expenses column, so it also lowers an automatic ${esc(budgetTitle('Food'))}.` : ''}</p>
    ${chosen > 0 && !canAuto ? `<button class="plain" data-act="no-budget" ${data}>Remove budget</button>` : ''}
    ${isStandard(name) ? '' : `<button class="soft danger delete-category" data-act="remove-category" ${data}>${icon('trash')}Delete ${title}</button><p class="muted small">Past expenses keep this category.</p>`}</section>`;
}

const chips = (names, picked, act, all, label) => `<div class="chips" role="group" aria-label="${label}">${names.map(n => `<button data-act="${act}" data-name="${esc(n)}" id="${act}-${esc(n.toLowerCase().replace(/\s+/g, '-'))}" aria-pressed="${n === picked}">${esc(n ? labelOf(n) : all)}</button>`).join('')}</div>`;

function categoryCard() {
  const about = name => { const b = budgetFor(name); return !b ? 'No budget' : b.stale ? 'Automatic, needs the new script' : `${money(b.amount)} a month${b.auto ? ', automatic' : ''}`; };
  return `<section class="card"><h2>Categories and budgets</h2><p class="muted small">Each category is a section on the home screen. Tap one to set its budget or change its name.</p>
    <ul class="items links">${optionsOf('category').map(n => `<li><a href="${budgetLink(n)}"><span class="tile">${iconFor(n)}</span><span class="what"><b>${esc(labelOf(n))}</b><small>${about(n)}</small></span>${icon('right')}</a></li>`).join('')}</ul>
    <div data-field="category"><form data-form="list" class="add-item"><input id="new-item" name="v" aria-label="New category" placeholder="New category" maxlength="24" autocomplete="off"><button class="main">Add</button></form><p class="error" role="alert"></p></div></section>`;
}

const mainCard = () => `<section class="card"><h2>Main section</h2><p class="muted small">The home screen opens with this one. Kept on this device.</p>${chips(['', ...optionsOf('category')], mainSection(), 'main-section', 'Overall', 'Main section').replace('chips', 'chips wrap')}</section>`;

/** What saving this means for the budgets. */
function countNote(d) {
  if (byOther(d) && !d.settledDate) return `${esc(d.paidBy)} paid. It is logged in your budget once you settle it`;
  const b = budgetFor(d.category), { start, end } = budgetMonth(today);
  if (!b || b.stale) return 'Counts in your spending';
  if (b.byDay) return dayNote(d.date, today);
  return d.date >= start && d.date < end ? `Counts in this month’s ${esc(budgetTitle(d.category))}` : `Won’t count in this month’s ${esc(budgetTitle(d.category))}`;
}

/** One section on a phone: what was spent today, this week and this month. A category also has its budget. */
function sectionPage(name, counted, current) {
  const list = inCategory(counted, name), of = kind => sum(within(list, period(kind, today))), key = esc(`${name}${today}`), total = of('day');
  const also = (kind, label) => `<a href="#/transactions/${kind}" data-cat="${esc(name)}"><span>${label}</span><b data-roll="${kind}${key}">${money(of(kind))}</b></a>`;
  return `<div class="page" ${current ? '' : 'inert'}><h1>${name ? `${esc(labelOf(name))} spent today` : 'Spent today'}</h1>
    <p class="huge${privacy.on ? ' stars' : ''}" data-fit="${privacy.on ? '₱10,000.00' : peso(total)}" data-roll="day${key}">${money(total)}</p>
    ${name ? budgetBar(name, counted) : ''}<div class="also${name ? '' : ' large'}">${also('week', 'This week')}${also('month', 'This month')}</div></div>`;
}

function home() {
  const counted = expenses.filter(t => !held.has(t.id)), all = sections(), current = sectionNow(), at = all.indexOf(current);
  if (wide.matches) return dashboard(inCategory(counted, current), shown, `${syncNote()}${chips(all, current, 'section', 'Overall', 'Section')}${current ? `<section class="card budget-card">${budgetBar(current, counted)}</section>` : ''}`, rows, eyeButton(), current);
  const list = newestFirst(inCategory(expenses, current)), now = list.filter(t => t.date === today), earlier = list.filter(t => t.date !== today).slice(0, 5), on = current ? ` on ${esc(labelOf(current))}` : '';
  return `<section class="today">${menuButton}<a class="eye ask" href="#/chat" aria-label="Ask AI" title="Ask AI">${icon('chat')}</a>${eyeButton()}
    <div class="pages"><div class="track" data-at="${at}">${all.map(name => sectionPage(name, counted, name === current)).join('')}</div></div>
    <div class="under"><div class="dots" role="group" aria-label="Section">${all.map(name => `<button data-act="section" data-name="${esc(name)}" aria-label="${esc(labelOf(name) || 'Overall')}" aria-pressed="${name === current}"></button>`).join('')}</div><p class="small sync" data-sync></p></div></section>
    ${syncNote()}
    <section class="recent"><h2>${current ? `${esc(labelOf(current))} today` : 'Today'}</h2><div class="scroll">${now.length ? rows(now) : `<p class="card muted">Nothing spent${on} yet today.</p>`}
    ${earlier.length ? `<div class="between"><h2>Earlier</h2><a href="#/transactions" data-cat="${esc(current)}">See all</a></div>${rows(earlier, true)}` : ''}</div></section>`;
}

function step(n) {
  const list = steps(), s = list[n], receipt = draft.receipt, value = s.type === 'amount' ? typeAmount(Number(draft.amount || 0).toFixed(2).replace(/\.00$/, '')).text.replace(/^0$/, '') : draft[s.field] ?? '';
  let body;
  if (s.type === 'date') body = dayChoice();
  else if (s.type === 'split') body = `<form data-form="split"><div id="split">${splitChoice()}</div><p class="error" role="alert"></p><button class="main">Continue</button></form>`;
  else if (s.type === 'review') return review();
  else if (s.type === 'photo') {
    body = `${draft.photo ? `${frame(draft.photo, 'Your picture')}<button class="plain" data-act="no-photo">Remove picture</button>` : ''}
      <div class="picks"><button data-act="camera"><span class="tile">${icon('camera')}</span>${draft.photo ? 'Retake' : 'Use camera'}</button>
      <button data-act="choose"><span class="tile">${icon('image')}</span>Choose picture</button></div>
      <input type="file" accept="image/*" data-file id="choose-file" hidden><input type="file" accept="image/*" capture="environment" data-file id="native-camera" hidden>
      <dl class="lines"><div><dt>Expense</dt><dd>${esc(draft.name)}</dd></div><div><dt>Amount</dt><dd>${peso(draft.amount)}</dd></div><div><dt>Category</dt><dd>${esc(labelOf(draft.category))}</dd></div><div><dt>Paid with</dt><dd>${esc(draft.payment)}</dd></div><div><dt>Paid by</dt><dd>${esc(draft.paidBy)}</dd></div>${isSplit(draft.split) ? `<div><dt>Split</dt><dd>${esc(splitSummary(draft))}</dd></div><div><dt>Counts as</dt><dd>${peso(counted(draft.amount, draft.split))}</dd></div>` : ''}${paybackNow(draft) ? `<div><dt>Paid back</dt><dd>${esc(paybackNow(draft))}</dd></div>` : ''}</dl>
      <button class="main" data-act="save">${draft.photo ? 'Save expense' : 'Save without a picture'}</button>`;
  } else if (s.type === 'pick') {
    const options = s.options(), typed = value && !options.includes(value);
    body = `<div class="picks">${options.map(o => `<button data-pick="${esc(o)}" aria-pressed="${o === value}"><span class="tile">${iconFor(o, s.field)}</span>${esc(s.field === 'category' ? labelOf(o) : o)}</button>`).join('')}
      ${s.fixed ? '' : `<button data-act="other" aria-expanded="${!!typed}"><span class="tile">${icon('plus')}</span>Others</button>`}</div>
      ${s.fixed ? '' : `<form class="other" data-form="step" ${typed ? '' : 'hidden'}><input name="v" aria-label="${s.hint}" placeholder="${s.hint}" value="${typed ? esc(value) : ''}" maxlength="60" autocomplete="off"><button class="main">Next</button></form>`}
      ${receipt && value && !typed ? '<button class="main go-on" data-act="keep">Continue</button>' : ''}`;
  } else {
    body = `<form data-form="step">${s.type === 'amount'
      ? `<label class="amount"><span aria-hidden="true">₱</span><input name="v" aria-label="${s.ask}" value="${value}" autocomplete="off" inputmode="decimal" data-amount placeholder="0" ${receipt && value ? '' : 'autofocus'}></label>`
      : `<input name="v" aria-label="${s.ask}" value="${esc(value)}" autocomplete="off" maxlength="120" placeholder="${s.hint}" ${receipt && value ? '' : 'autofocus'}>`}
      <p class="error" role="alert"></p><button class="main">${receipt ? 'Continue' : 'Next'}</button></form>`;
  }
  return `<div class="panel"><div class="top"><button class="round" data-act="back" aria-label="Back">${icon('left')}</button>
    <div class="bar" role="img" aria-label="Question ${n + 1} of ${list.length}">${list.map((_, i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>
    <button class="round" data-act="cancel" aria-label="Cancel">${icon('close')}</button></div>
    <h1 id="ask">${s.blank && !value ? s.blank : s.ask}</h1>${receipt && !receipt.typed && ['amount', 'name', 'category', 'payment'].includes(s.field) ? origin(s.field) : ''}${body}</div>`;
}

const splitSummary = d => !isSplit(d.split) ? 'Not split' : d.split.shares ? `${d.split.people} people, my share ${peso(myShare(d.amount, d.split))}` : `${d.split.people} people, ${peso(shareOf(d.amount, d.split.people))} each`;

/** The draft as it will be saved, to say who still owes whom. */
const paybackNow = d => standing({ amount: counted(d.amount, d.split), split: splitText(d.amount, d.split), paidBy: d.paidBy, settledDate: d.settledDate })?.text;

/** People an expense was shared with or paid by before, to tap instead of type. Whoever paid this one comes first. */
const friends = () => choices(byOther(draft) ? [draft.paidBy.trim(), ...PEOPLE.slice(1)] : PEOPLE.slice(1), [], 'x', { added: newestFirst(expenses).flatMap(t => [...(splitOf(t)?.names || []), ...(byOther(t) ? [t.paidBy.trim()] : [])]), removed: ['me'] }).slice(0, 9);

const face = name => `<i class="face" aria-hidden="true">${name ? esc(name.trim().split(/\s+/).slice(0, 2).map(w => [...w][0]).join('').toUpperCase()) : icon('person')}</i>`;
const totalNow = () => typeof draft.amount === 'number' ? draft.amount : parseAmount(draft.amount) || 0;

/** What is being chosen about the split, until Continue or Save. */
function party() {
  const s = draft.split, old = isSplit(s);
  return draft.parting ||= { exact: !!(old && s.shares), mine: !old || s.mine, own: '', others: old ? othersIn(s, totalNow()).map((o, i) => ({ name: o.name === `Person ${i + 2}` ? '' : o.name, typed: o.name === `Person ${i + 2}`, share: s.shares ? typeAmount(o.share.toFixed(2)).text : '', paid: o.paid })) : [] };
}

/** With whom, who pays what, and who already paid whom back. Nobody chosen means that it is not split. */
function splitChoice() {
  const p = party(), total = totalNow(), now = sharesNow(p, total), other = byOther(draft), payer = esc((draft.paidBy || '').trim());
  const has = n => p.others.some(o => same(o.name, n)), typed = p.exact ? (key, value, n, who) => `<label class="part-amount"><span aria-hidden="true">₱</span><input data-share="${key}" aria-label="Amount of ${who}" inputmode="decimal" autocomplete="off" value="${esc(value)}" placeholder="${typeAmount(n.toFixed(2)).text}"></label>` : (key, value, n) => `<b class="num">${peso(n)}</b>`;
  const pair = (act, label, list) => `<div class="segments" role="group" aria-label="${label}">${list.map(([v, on, text]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${on}"><span>${text}</span></button>`).join('')}</div>`;
  const row = (o, i) => { const who = esc(o.name || `Person ${i + 2}`); return `<li>${face(o.name)}<div class="what">${o.typed ? `<input class="part-name" data-part="${i}" aria-label="Name of person ${i + 2}" placeholder="Person ${i + 2}" value="${esc(o.name)}" maxlength="40" autocomplete="off">` : `<b>${who}</b>`}
      ${other ? same(o.name, draft.paidBy) ? '<small>Paid the bill</small>' : '' : `<button type="button" class="tick" data-act="part-paid" data-i="${i}" aria-pressed="${!!o.paid}">${icon('check')}Paid you</button>`}</div>
      ${typed(i, o.share, now.others[i], who)}<button type="button" class="drop" data-act="part-drop" data-i="${i}" aria-label="Remove ${who}">${icon('close')}</button></li>`; };
  return `<div class="who" role="group" aria-label="Split with">${friends().map(n => `<button type="button" data-act="friend" data-name="${esc(n)}" aria-pressed="${has(n)}">${face(n)}<span>${esc(n)}</span></button>`).join('')}
      <button type="button" data-act="part-add" ${p.others.length > 18 ? 'disabled' : ''}><i class="face add" aria-hidden="true">${icon('plus')}</i><span>Someone else</span></button></div>
    ${p.others.length ? `<section class="split-card">${pair('split-how', 'How to split', [['', !p.exact, 'Equally'], ['1', p.exact, 'Exact amounts']])}
      <ul class="parts"><li>${face('')}<div class="what"><b>You</b>${other ? '' : '<small>Paid the bill</small>'}</div>${typed('own', p.own, now.own, 'you')}<span class="drop"></span></li>${p.others.map(row).join('')}</ul>
      ${p.exact ? '<p class="muted small">Type the amounts you know. The rest is shared equally.</p>' : ''}<p class="error" id="split-off" role="status">${offNote(now)}</p></section>`
    : `<p class="muted small alone">${other ? `Not split: ${payer} paid all of this for you.` : 'Not split. Tap everyone who shares this with you.'}</p>`}
    ${other ? `<section class="split-card payback"><h2>Have you paid ${payer} back?</h2><p class="muted small">You owe <b data-mine>${peso(p.others.length ? now.own : total)}</b></p>${pair('paid-other', `Paid ${payer} back`, [['', !draft.settledDate, 'Not yet'], ['1', !!draft.settledDate, 'Yes, already paid']])}</section>` : ''}
    ${p.others.length && !(other && p.mine) ? `<h2>What counts in your spending?</h2>${pair('split-count', 'What counts in your spending', [['1', p.mine, `My share<b data-mine>${peso(now.own)}</b>`], ['', !p.mine, `Full amount<b>${peso(total)}</b>`]]).replace('segments', 'segments tall')}` : ''}`;
}

const offNote = ({ off }) => !off ? '' : off > 0 ? `${peso(off)} is not assigned yet` : `${peso(-off)} more than the total`;

/** Redraws only the choices, so the page does not move. */
function redrawSplit(focus) {
  $('#split').innerHTML = splitChoice();
  const error = $('#split').parentNode.querySelector(':scope > .error');
  if (error) error.textContent = '';
  if (focus) $('#split').querySelector(focus)?.focus({ preventScroll: true });
}

/** While an amount is typed, only the numbers around it change, so the keyboard stays. */
function recount() {
  const now = sharesNow(party(), totalNow());
  for (const i of sheet.querySelectorAll('[data-share]')) i.placeholder = typeAmount((i.dataset.share === 'own' ? now.own : now.others[i.dataset.share]).toFixed(2)).text;
  for (const b of sheet.querySelectorAll('[data-mine]')) b.textContent = peso(now.own);
  $('#split-off').textContent = offNote(now);
}

/** Says whether an answer came from the receipt, so the person knows where to look twice. */
const origin = field => draft.receipt.unsure.includes(field) ? '<p class="origin missing">Not on the receipt</p>' : `<p class="origin">${icon('check')}From your receipt</p>`;

/** A picture in a frame of its own shape, standing or lying. Tapping it shows it large. */
const frame = (src, alt) => `<button type="button" class="shot" data-act="zoom" aria-label="Show the picture large"><img src="${esc(src)}" alt="${esc(alt)}"></button>`;

const longDay = date => toDate(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', ...(date.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) });

/** The day on the receipt, today, or another one. */
function dayChoice() {
  const { receipt, date } = draft, own = receipt.date && receipt.date !== today, other = date && date !== today && date !== receipt.date;
  const card = (day, name, title) => `<button class="day-card" data-act="use-day" data-day="${day}" aria-pressed="${date === day}"><span class="tile">${icon(name)}</span><span class="what"><small>${title}</small><b>${longDay(day)}</b><small>${dayNote(day, today)}</small></span></button>`;
  return `${receipt.date || receipt.typed ? '' : '<p class="origin missing">No date on the receipt</p>'}<div class="day-cards">${own ? card(receipt.date, 'bills', 'Date on the receipt') : ''}${card(today, 'calendar', receipt.date === today ? 'Today, as on the receipt' : 'Log it today')}
    <button class="day-card" data-act="other" aria-expanded="${!!other}"><span class="tile">${icon('edit')}</span><span class="what"><b>Another day</b></span></button></div>
    <form class="other" data-form="day" ${other ? '' : 'hidden'}><input type="date" name="v" aria-label="Another day" max="${today}" value="${other ? date : ''}"><p class="error" role="alert"></p><button class="main">Continue</button></form>`;
}

/** The last step, laid out like a checkout: the total with the receipt, the details, and the button near the thumb. */
function review() {
  const d = draft, total = peso(d.amount), long = total.length > 11 ? ' long' : '';
  const names = { amount: ['Amount', 'cash'], name: ['Expense', 'tag'], date: ['Date', 'calendar'], category: ['Category', 'list'], payment: ['Paid with', 'card'], paidBy: ['Paid by', 'person'], split: ['Split', 'people'] };
  const line = (s, n) => `<button data-act="revise" data-n="${n}">${icon(names[s.field][1])}<span>${names[s.field][0]}</span><b>${esc(s.field === 'amount' ? total : s.field === 'date' ? showDate(d.date, today) : s.field === 'category' ? labelOf(d.category) : s.field === 'split' ? splitSummary(d) : d[s.field])}</b>${icon('right')}</button>`;
  return `<div class="panel checkout"><div class="top"><button class="round" data-act="back" aria-label="Back">${icon('left')}</button><h1 id="ask">Review expense</h1><button class="round" data-act="cancel" aria-label="Cancel">${icon('close')}</button></div>
    <section class="bill"><div><small>Total amount</small><p class="bill-total${long}">${total}</p><p class="bill-name">${esc(d.name)}</p></div>
    ${d.photo ? `<button class="receipt-thumb" data-act="zoom" aria-label="View the receipt"><span class="shot"><img src="${esc(d.photo)}" alt="Your receipt"></span><small>${icon('search')}View</small></button>` : ''}</section>
    <h2>Details</h2><div class="review">${CHECK.map((s, n) => s.field ? line(s, n) : '').join('')}</div>
    <p class="counts">${icon('gauge')}${isSplit(d.split) ? `${d.split.mine ? 'Your share' : 'The full amount'}, ${peso(counted(d.amount, d.split))}, counts. ` : ''}${countNote(d)}.</p>${paybackNow(d) ? `<p class="counts">${icon('people')}${esc(paybackNow(d))}.</p>` : ''}
    <div class="pay-bar"><p class="${long}"><small>Total</small><b>${total}</b></p><button class="main" data-act="save">Save expense</button></div>${FILES}</div>`;
}

function listing(current) {
  const groups = groupByDate(search(inCategory(filter.kind ? within(expenses, period(filter.kind, filter.date)) : expenses, filter.category), query));
  if (!groups.length) return `<p class="card muted">${query ? 'Nothing matches your search.' : expenses.length ? `Nothing was spent${filter.category ? ` on ${esc(labelOf(filter.category))}` : ''}${filter.kind ? ` in this ${filter.kind}` : ' yet'}.` : 'No expenses yet. The ones you add will be listed here.'}</p>`;
  const total = `<div class="period-total"><p class="hero">${money(sum(groups.flatMap(g => g.items)))}</p><p class="muted">${filter.kind === 'week' ? `${weekSpan(filter.date)}, ` : ''}${groups.reduce((n, g) => n + g.items.length, 0)} expense${groups.length === 1 && groups[0].items.length === 1 ? '' : 's'}</p></div>`;
  return (filter.kind || filter.category ? total : '') + groups.map(g => `<section class="day"><h2><span>${esc(showDate(g.date))}</span><span class="num">${money(g.total)}</span></h2>${rows(g.items, false, current)}</section>`).join('');
}

function periodFilter() {
  const { kind, date } = filter, range = kind && period(kind, date), later = kind && expenses.some(t => t.date >= range.end);
  return `<div class="period"><div class="segments" role="group" aria-label="Show">${['', ...KINDS].map(k => `<a id="show-${k || 'all'}" href="#/transactions${k && `/${k}`}" ${k === kind ? 'aria-current="true"' : ''}>${k ? k[0].toUpperCase() + k.slice(1) : 'All'}</a>`).join('')}</div>
    ${kind ? `<div class="stepper"><button id="tx-earlier" data-act="tx-shift" data-n="-1" aria-label="Previous ${kind}">${icon('left')}</button>
    <label class="when">${icon('calendar')}<b>${range.start === today && kind === 'day' ? 'Today' : periodName(kind, date)}</b><input type="date" id="tx-date" aria-label="Go to date" value="${date}"></label>
    <button id="tx-later" data-act="tx-shift" data-n="1" aria-label="Next ${kind}" ${range.end > today && !later ? 'disabled' : ''}>${icon('right')}</button></div>` : ''}</div>`;
}

function transactions(current) {
  const list = `<header class="page-head">${menuButton}<div class="between"><h1>Transactions</h1>${expenses.length ? eyeButton() : ''}</div></header>${syncNote()}${periodFilter()}
    ${chips(['', ...optionsOf('category')], filter.category, 'tx-category', 'All categories', 'Category')}
    ${expenses.length ? `<label class="search">${icon('search')}<input type="search" id="search" aria-label="Search transactions" placeholder="Search" value="${esc(query)}" autocomplete="off"></label>` : ''}
    <div id="list" class="scroll">${listing(current)}</div>`;
  if (!wide.matches) return list;
  return `<div class="split"><div>${list}</div><aside aria-label="Details">${current ? detail(current) : '<p class="blank muted">Choose a transaction to see its details.</p>'}</aside></div>`;
}

function detail(id) {
  const t = expenses.find(t => t.id === id), back = wide.matches ? '' : `<div class="top"><button class="round" data-act="list" aria-label="Back to transactions">${icon('left')}</button></div>`;
  if (!t) return `${back}<p class="blank muted">This expense is no longer in your sheet.</p>`;
  const split = splitOf(t);
  const lines = [['Date', showDate(t.date, undefined, true)], ['Time', showTime(t.time)], ['Category', labelOf(t.category)], ['Paid with', t.payment], ['Paid by', t.paidBy || 'Me'],
    ...(byOther(t) ? isOwed(t) ? [['Settled', 'Not yet']] : [['Settled date', showDate(t.settledDate, undefined, true)], ['Settled time', showTime(t.settledTime)]] : []),
    ...(split ? [['Full amount', money(split.total)], ['Counts as', split.mine ? 'My share' : 'Full amount']] : []),
    ...(t.location ? [['Location', t.location]] : []),
    ['Google Sheets', t.waiting ? 'Waiting to sync' : 'Saved']];
  return `${back}<article class="detail${isOwed(t) ? ' owed' : ''}"><span class="tile large">${iconFor(t.category)}</span><h1>${esc(t.name)}</h1><p class="hero">${money(t.amount)}</p>${flag(t)}
    ${split ? splitCard(t, split) : ''}${isOwed(t) ? `<section class="split-card payback" data-id="${esc(t.id)}"><h2>Have you paid ${esc(t.paidBy)} back?</h2><p class="muted small">You owe ${money(iOwe(t))}</p><button class="main" data-act="settle">${icon('check')}Yes, mark as paid</button></section>` : ''}
    <dl class="lines">${lines.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v || 'Not set')}</dd></div>`).join('')}</dl>
    <div class="buttons" data-id="${esc(t.id)}">${byOther(t) && !isOwed(t) ? `<button class="soft" data-act="settle">${icon('check')}${t.hasProof ? 'Edit settlement' : 'Add proof'}</button>` : ''}<button class="soft" data-act="edit">${icon('edit')}Edit</button><button class="soft danger" data-act="delete">${icon('trash')}Delete</button></div>
    ${byOther(t) && t.settledDate && t.hasProof ? '<h2>Proof of settlement</h2><div id="proof" class="photo"><p class="muted">Loading picture…</p></div>' : ''}
    ${t.hasPhoto ? `${t.hasProof ? '<h2>Expense picture</h2>' : ''}<div id="photo" class="photo"><p class="muted">Loading picture…</p></div>` : ''}</article>`;
}

/** Everyone in the split with their part. Those who owe me can be ticked off here. */
function splitCard(t, s) {
  const other = byOther(t), all = othersIn(s, s.total), left = oweMe(t);
  const mine = other ? isOwed(t) ? 'Not paid back yet' : `Paid ${esc(t.paidBy)} back` : 'Paid the bill';
  const row = (o, i) => `<li>${face(o.name)}<div class="what"><b>${esc(o.name)}</b>${other ? same(o.name, t.paidBy) ? '<small>Paid the bill</small>' : '' : `<small>${o.paid ? `Paid you ${esc(showDate(o.paid).replace(/^(Today|Yesterday)$/, d => d.toLowerCase()).replace(/^(?=[A-Z])/, 'on '))}` : 'Owes you'}</small>`}</div><b class="num">${money(o.share)}</b>${other ? '' : `<button class="tick only" id="paid-${i}" data-act="paid-back" data-name="${esc(o.name)}" aria-pressed="${!!o.paid}" aria-label="${esc(o.name)} paid you">${icon('check')}</button>`}</li>`;
  return `<section class="split-card" data-id="${esc(t.id)}"><div class="between"><h2>Split by ${s.people}</h2><span class="muted small">${other ? '' : left.length ? 'Tap the circle when paid' : 'Everyone paid you'}</span></div>
    <ul class="parts"><li>${face('')}<div class="what"><b>You</b><small>${mine}</small></div><b class="num">${money(myShare(s.total, s))}</b>${other ? '' : '<span class="tick only ghost"></span>'}</li>${all.map(row).join('')}</ul>
    ${left.length > 1 ? '<button class="soft wide" id="paid-all" data-act="paid-back" data-name="">Everyone paid me</button>' : ''}</section>`;
}

/** Take, choose or remove one picture. Used for the expense itself and for the proof of a settlement. */
function pictureField(d) {
  const any = (d.hasPhoto && !d.photoEdit) || d.photo;
  return `<div class="picture">${any ? `<div id="edit-photo" class="photo">${d.photo ? frame(d.photo, 'Your picture') : '<p class="muted">Loading picture…</p>'}</div>` : ''}
    <div class="buttons"><button type="button" class="soft" data-act="camera">${icon('camera')}${any ? 'Retake' : 'Camera'}</button><button type="button" class="soft" data-act="choose">${icon('image')}Choose picture</button>${any ? '<button type="button" class="plain" data-act="no-photo">Remove picture</button>' : ''}</div></div>
    <input type="file" accept="image/*" data-file id="choose-file" hidden><input type="file" accept="image/*" capture="environment" data-file id="native-camera" hidden>`;
}

/** Marks what someone else paid as paid back, with the date, the time and a picture as proof. */
function settleForm(t) {
  const d = draft;
  return `<div class="panel"><div class="top"><button class="round" data-act="cancel" aria-label="Cancel">${icon('close')}</button><h1 id="ask">Settle with ${esc(t.paidBy)}</h1><span class="round ghost"></span></div>
    <form data-form="settle" class="edit"><div class="center"><p class="hero">${peso(iOwe(t))}</p><p class="muted">${esc(t.name)}</p></div>
    <div class="two"><label>Date settled<input type="date" name="date" value="${esc(d.date)}"></label><label>Time settled<input type="time" name="time" value="${esc(d.time)}"></label></div>
    <h2 class="proof-title">Proof of settlement</h2><p class="muted small">Optional. You can also add it later.</p>
    ${pictureField(d)}
    <p class="error" role="alert"></p><button class="main">${t.settledDate ? 'Save changes' : 'Mark as settled'}</button>
    ${t.settledDate ? '<button type="button" class="plain wide" data-act="unsettle">Mark as not settled</button>' : ''}</form></div>`;
}

const FILES = '<input type="file" accept="image/*" data-file id="choose-file" hidden><input type="file" accept="image/*" capture="environment" data-file id="native-camera" hidden>';
const paper = `<svg class="paper" viewBox="0 0 120 150" aria-hidden="true"><path class="sheet" d="M14 6h92v134l-11.500-8-11.500 8-11.500-8-11.500 8-11.500-8-11.500 8-11.500-8-11.500 8z"/><path class="ink" d="M40 28h40M28 50h34M78 50h14M28 66h26M78 66h14M28 82h38M78 82h14"/><path class="ink total" d="M28 106h22M66 106h26"/></svg>`;

/** Add receipt: take a picture and wait while it is read. The answers are then checked one by one. */
function receiptPage() {
  const { stage, error } = draft.receipt;
  const source = main => `<div class="source"><button class="${main ? 'main' : 'soft'}" data-act="camera">${icon('camera')}${main ? 'Take a photo' : 'New photo'}</button><button class="soft" data-act="choose">${icon('image')}Choose from gallery</button></div>${FILES}`;
  const body = {
    pick: () => `<div class="scan-card">${paper}<i class="corner"></i><i class="corner"></i><i class="corner"></i><i class="corner"></i></div>
      <h1 id="ask">Add a receipt</h1><p class="muted lead">Take one clear photo. The store, total and date are filled in for you to check.</p>${source(true)}<p class="muted small fine">Read by Google Gemini. Nothing is saved until you confirm.</p>`,
    reading: () => `<div class="loading">${paper}<h1 id="ask" role="status">Reading your receipt</h1><p class="loading-line" aria-hidden="true">${LOADING[0]}</p><div class="progress"><i></i></div><p class="muted small loading-tip"><b>Did you know?</b> ${TIPS[Math.floor(Math.random() * TIPS.length)]}</p></div>`,
    failed: () => `<div class="failed"><span class="tile large">${icon('bills')}</span><h1 id="ask">That receipt didn’t go through</h1><p class="muted lead" role="alert">${esc(error)}</p><button class="main" data-act="read-again">Try again</button><button class="soft" data-act="type-receipt">Enter the details myself</button>${source(false)}</div>`,
  }[stage]();
  return `<div class="panel receipt ${stage}"><div class="top"><span class="round ghost"></span><button class="round" data-act="cancel" aria-label="Cancel">${icon('close')}</button></div>${body}</div>`;
}

let loadingTimer = null;
/** The bar slows down as it goes, because nobody knows how long the answer takes. It reaches the end only with the answer. */
function playLoading() {
  const since = performance.now() - draft.receipt.at, bar = sheet.querySelector('.progress i'), line = sheet.querySelector('.loading-line');
  bar.animate([{ transform: 'scaleX(.04)' }, { transform: 'scaleX(.45)', offset: .12 }, { transform: 'scaleX(.75)', offset: .35 }, { transform: 'scaleX(.94)' }], { duration: 30000, fill: 'forwards' }).currentTime = since;
  clearInterval(loadingTimer);
  let at = Math.min(LOADING.length - 1, Math.floor(since / 1700));
  line.textContent = LOADING[at];
  loadingTimer = setInterval(() => {
    if (!line.isConnected || at >= LOADING.length - 1) return clearInterval(loadingTimer);
    line.textContent = LOADING[++at];
    if (!calm.matches) line.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'ease-out' });
  }, 1700);
}

/** Fills the bar, so the next screen does not cut it off halfway. */
async function finishLoading() {
  clearInterval(loadingTimer);
  const bar = sheet.querySelector('.progress i'), line = sheet.querySelector('.loading-line');
  if (!bar) return;
  line.textContent = 'Got it';
  const from = getComputedStyle(bar).transform;
  bar.animate([{ transform: from }, { transform: 'scaleX(1)' }], { duration: 380, easing: 'ease-out', fill: 'forwards' });
  await new Promise(ok => setTimeout(ok, 560));
}

/** All fields of one expense on one page. Typing is kept in the draft, so a new picture does not lose it. */
function editor() {
  const d = draft, pick = (field, label) => {
    const options = [...optionsOf(field)], value = d[field];
    if (value && !options.includes(value)) options.push(value);
    return `<label>${label}<select name="${field}">${value ? '' : '<option value="">Not set</option>'}${options.map(o => `<option value="${esc(o)}" ${o === value ? 'selected' : ''}>${esc(field === 'category' ? labelOf(o) : o)}</option>`).join('')}${field === 'category' ? '</select></label>' : `<option value="${OTHER}">Others…</option></select></label>
      <input name="${field}Other" aria-label="Other ${label.toLowerCase()}" placeholder="Type it here" maxlength="60" autocomplete="off" hidden>`}`;
  };
  return `<div class="panel"><div class="top"><button class="round" data-act="cancel" aria-label="Cancel">${icon('close')}</button><h1 id="ask">Edit expense</h1><span class="round ghost"></span></div>
    <form data-form="edit" class="edit"><label class="amount"><span aria-hidden="true">₱</span><input name="amount" aria-label="Amount" value="${esc(d.amount)}" autocomplete="off" inputmode="decimal" data-amount placeholder="0"></label>
    <label>Expense<input name="name" value="${esc(d.name)}" maxlength="120" autocomplete="off"></label>
    ${pick('category', 'Category')}${pick('payment', 'Mode of payment')}${pick('paidBy', 'Who paid')}
    <h2>Split with others</h2><div id="split">${splitChoice()}</div>
    <div class="two"><label>Date<input type="date" name="date" value="${esc(d.date)}"></label><label>Time<input type="time" name="time" value="${esc(d.time)}"></label></div>
    ${pictureField(d)}
    <p class="error" role="alert"></p><button class="main">Save changes</button></form></div>`;
}

/** The page where modes of payment are added and removed. */
function manage(field) {
  const items = optionsOf(field), one = 'mode of payment';
  return `<header class="page-head">${menuButton}<h1>Modes of payment</h1></header>${syncNote()}
    <div class="manage" data-field="${field}"><form data-form="list" class="add-item"><input id="new-item" name="v" aria-label="New ${one}" placeholder="New ${one}" maxlength="60" autocomplete="off"><button class="main">Add</button></form>
    <p class="error" role="alert"></p>
    <ul class="items">${items.map(n => { const used = expenses.filter(t => t[field]?.trim().toLowerCase() === n.toLowerCase()).length; return `<li><span class="tile">${iconFor(n, field)}</span><span class="what"><b>${esc(n)}</b><small>${used ? `${used} ${used === 1 ? 'expense' : 'expenses'}` : 'Not used yet'}</small></span><button class="round" data-act="remove-item" data-name="${esc(n)}" aria-label="Delete ${esc(n)}">${icon('trash')}</button></li>`; }).join('')}</ul>
    <p class="muted small">Deleting one only removes the button. Past expenses keep it.</p></div>`;
}

/** Light or dark, and the color. Kept on this device only. */
function look() {
  const pick = (kind, value, inside) => `<button data-act="look" data-kind="${kind}" data-value="${value}" aria-pressed="${theme[kind] === value}">${inside}</button>`;
  return `<section class="card look"><h2>Appearance</h2>
    <div class="segments" role="group" aria-label="Light or dark">${Object.entries(theme.modes).map(([v, name]) => pick('mode', v, name)).join('')}</div>
    <h3>Color</h3><div class="swatches" role="group" aria-label="Color">${Object.entries(theme.colors).map(([v, name]) => pick('color', v, `<i data-color="${v}">${icon('check')}</i>${name}`)).join('')}</div></section>`;
}

const placeCard = () => `<section class="card look"><h2>Location</h2><p class="muted small">Saves where you are when you add an expense, in the Location column of your sheet. Kept on this device.</p>
    <div class="segments" role="group" aria-label="Save location">${[['on', 'On'], ['off', 'Off']].map(([v, name]) => `<button data-act="location" data-value="${v}" aria-pressed="${placeOn() === (v === 'on')}">${name}</button>`).join('')}</div></section>`;

const waitingNow = () => { const n = expenses.filter(t => t.waiting).length; return n ? `${n} ${n === 1 ? 'expense' : 'expenses'}` : ''; };

let script = ''; // Loaded with the guide, because an iPhone copies only right after a tap.
async function loadScript() { try { const r = await fetch('google/Code.gs'); if (r.ok) script = await r.text(); } catch { /* The button says so. */ } }

/** How to put the script in the sheet, or a newer one. */
function guide() {
  const list = items => `<ol>${items.map(t => `<li>${t}</li>`).join('')}</ol>`, copy = '<button class="main" data-act="copy-script">Copy the script</button>';
  const update = `<section class="card guide"><h2>Update the script</h2><p class="muted small">Your link and your passcode stay the same.</p>${list(['On a PC, open the sheet with your expenses and choose <b>Extensions &gt; Apps Script</b>.', 'Copy your own values from near the top and keep them: <b>PASSCODE</b>, and <b>SALARY_SHEET</b> and <b>GEMINI_KEY</b> if you filled them in.', 'Replace all the code with the script below, and put your own values back. Press <b>Ctrl+S</b>.', 'Choose <b>Deploy &gt; Manage deployments</b>, click the pencil, set <b>Version</b> to <b>New version</b>, and click <b>Deploy</b>.'])}${copy}</section>`;
  const first = `<section class="card guide"><h2>Set up your sheet</h2><p class="muted small">Once, on a PC.</p>${list(['Open your Google Sheet and choose <b>Extensions &gt; Apps Script</b>.', 'Delete the code there and paste the script below.', 'Near the top, replace <b>CHANGE-ME</b> with a passcode of at least 8 characters. Keep the quote marks. Press <b>Ctrl+S</b>.', 'Choose <b>Deploy &gt; New deployment</b>, click the gear, and choose <b>Web app</b>.', 'Set <b>Execute as</b> to <b>Me</b> and <b>Who has access</b> to <b>Anyone</b>. Click <b>Deploy</b>.', 'Click <b>Authorize access</b> and choose your account. Google warns about your own script: click <b>Advanced</b>, then <b>Go to</b> your project, then <b>Allow</b>.', 'Copy the <b>Web app URL</b>, and enter it with your passcode in Settings here.'])}${copy}</section>`;
  return `<div class="top"><button class="round" data-act="leave" aria-label="Back">${icon('left')}</button></div><div class="settings">${connection() ? update : first}</div>`;
}

const updateCard = () => '<section class="card form"><h2>App updates</h2><div class="buttons"><button class="soft" data-act="check-update">Check for updates</button></div></section>';

function settings(link) {
  const c = connection(), from = link && readConnectLink(link);
  if (c && !from) return `<header class="page-head">${menuButton}<h1>Settings</h1></header>${syncNote()}
    <div class="settings">${categoryCard()}${mainCard()}${placeCard()}${look()}
    <section class="card form"><h2>Google Sheets</h2><p class="muted" data-sync></p>
    <div class="buttons"><button class="soft" data-act="sync">Sync now</button><button class="soft" data-act="copy">Copy code for another device</button></div>
    <p class="muted small">Paste the code in Settings on the other device. It contains your passcode, so send it only to yourself.</p>
    ${leaving ? `<p>Disconnect this device?${waitingNow() ? ` ${waitingNow()} not sent yet will stay on this device.` : ''} You need the link and passcode to connect again.</p><div class="buttons"><button class="soft danger" data-act="disconnect-now">Disconnect</button><button class="soft" data-act="stay">Cancel</button></div>` : '<button class="plain" data-act="disconnect">Disconnect this device</button>'}</section>${updateCard()}</div>`;
  return `<header class="page-head">${menuButton}<h1>${from ? 'Connect Google Sheets' : 'Settings'}</h1></header>
    <div class="settings"><form class="card form" data-form="connect">${from ? '' : '<h2>Connect Google Sheets</h2>'}<p>${from ? 'Connect this device to your sheet? Continue only if this link is your own.' : 'Do the one-time setup in your sheet first, then enter the two things from it here.'}</p>
    <label>Web app link, or the code copied from your other device<input name="url" value="${esc(from?.url)}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <label>Passcode<input name="passcode" type="password" value="${esc(from?.passcode)}" autocomplete="off"></label>
    <p class="error" role="alert"></p><button class="main">Connect</button>
    ${from ? '' : '<p><a href="#/guide">How to set up the sheet</a></p>'}</form>${from ? '' : categoryCard() + mainCard() + placeCard() + look() + updateCard()}</div>`;
}

// ---------- Rolling numbers after adding an expense ----------

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Half a second after the home screen is back, the new amount is counted and the totals roll. */
function holdThenRoll() {
  if (!held.size || holdTimer) return;
  holdTimer = setTimeout(() => {
    holdTimer = null;
    // Somewhere else by now? Then it waits for the next visit to the home screen.
    if ((location.hash.slice(1) || '/') !== '/' || document.hidden) return;
    if (!privacy.on && !calm.matches) rolling = { at: performance.now(), from: new Map([...view.querySelectorAll('[data-roll]')].map(el => [el.dataset.roll, el.textContent])), bars: new Map([...view.querySelectorAll('[data-bar]')].map(el => [el.dataset.bar, el.style.width])) };
    held.clear();
    render();
  }, 500);
}

/** Also called when the page is redrawn halfway, for example by a sync: the numbers continue where they were. */
function playRoll() {
  if (!rolling || privacy.on) return;
  let left = 0;
  for (const bar of view.querySelectorAll('[data-bar]')) { const was = rolling.bars.get(bar.dataset.bar); if (was) bar.animate([{ width: was }, { width: bar.style.width }], { duration: 1600, easing: 'cubic-bezier(.2, .7, .2, 1)' }).currentTime = performance.now() - rolling.at; }
  for (const el of view.querySelectorAll('[data-roll]')) if (rolling.from.has(el.dataset.roll)) left = Math.max(left, roll(el, rolling.from.get(el.dataset.roll), performance.now() - rolling.at));
  if (!left) rolling = null;
}

/** On a phone the page itself stays put, and only the list in it (or a long page) scrolls. On a PC the window scrolls. */
const scroller = () => wide.matches ? document.scrollingElement : view.querySelector('.scroll') || view;
const places = new Map(); // Where each list was, for coming back from an expense.

/** Draws the page, unless nothing changed. Keeps the keyboard focus and the typing position. */
function paint(html) {
  if (html === painted) return false;
  const old = document.activeElement, id = view.contains(old) && old.id, caret = id === 'search' ? old.selectionStart : null;
  painted = html;
  openRow = null;
  const top = scroller()?.scrollTop;
  view.innerHTML = html;
  view.classList.toggle('fixed', !!view.querySelector('.scroll'));
  if (top) scroller().scrollTop = top;
  place(view);
  playRoll();
  const same = id && document.getElementById(id);
  if (same) { same.focus({ preventScroll: true }); if (caret !== null) same.setSelectionRange(caret, caret); }
  return true;
}

function render() {
  labels.of = lists().names || {};
  if ((location.hash.slice(1) || '/') !== lastRoute) closeViewer();
  const before = lastRoute, at0 = scroller().scrollTop;
  const route = location.hash.slice(1) || '/', [, page, arg] = route.split('/'), moved = route !== lastRoute, asking = page === 'chat' || page === 'add' || page === 'receipt' || page === 'edit' || page === 'settle';
  if (page === 'edit' || page === 'settle') {
    const id = decodeURIComponent(arg || ''), t = expenses.find(t => t.id === id);
    if (!t || (page === 'settle' && !byOther(t))) return replace('#/');
    if (draft?.editing !== id || draft.page !== page) draft = page === 'settle' ? { editing: id, page, date: t.settledDate || dateOf(new Date()), time: t.settledDate ? t.settledTime : timeOf(new Date()), hasPhoto: t.hasProof }
      : { page, paidBy: t.paidBy || 'Me', editing: id, name: t.name, split: splitOf(t) || { people: 1, names: [], mine: true }, amount: typeAmount(t.amount ? String(splitOf(t)?.total ?? t.amount) : '').text, category: t.category, payment: t.payment, date: t.date, time: t.time, settledDate: t.settledDate || '', settledTime: t.settledTime || '', hasPhoto: t.hasPhoto };
    renderId++;
    stopCamera();
    sheet.innerHTML = page === 'settle' ? settleForm(t) : editor();
    fitAmount();
    if (draft.hasPhoto && !draft.photoEdit) loadPhoto(id, renderId, '#edit-photo', page === 'settle');
  } else if (page === 'receipt') {
    if (!draft?.receipt) return replace('#/');
    const n = Number(arg), checking = draft.receipt.stage === 'check';
    if (!checking && arg !== undefined) return replace('#/receipt');
    if (checking) {
      if (arg === undefined || !CHECK[n]) return replace('#/receipt/0');
      const missing = CHECK.slice(0, n).findIndex(s => !draft[s.field]);
      if (missing >= 0) return replace(`#/receipt/${missing}`);
      if (CHECK[n].type === 'review') draft.receipt.revise = false;
    }
    renderId++;
    stopCamera();
    sheet.innerHTML = checking ? step(n) : receiptPage();
    fitAmount();
    if (draft.receipt.stage === 'reading') playLoading();
  } else if (page === 'chat') {
    renderId++;
    stopCamera();
    draft = null;
    if (moved) { sheet.innerHTML = chatPage(); paintChat(); }
  } else if (asking) {
    const n = Number(arg);
    if (!draft || draft.receipt || !STEPS[n]) return replace('#/');
    // A reload or a jump forward cannot skip a question.
    const missing = STEPS.slice(0, n).findIndex(s => !draft[s.field]);
    if (missing >= 0) return replace(`#/add/${missing}`);
    renderId++;
    stopCamera();
    sheet.innerHTML = step(n);
    fitAmount();
  } else {
    stopCamera();
    if (moved) { ownBudget = renaming = leaving = false; if (page === 'guide' && !script) loadScript(); }
    if (page === 'budget' && !budgetName(arg)) return replace('#/settings');
    if (page === 'transactions') filter.kind = KINDS.includes(arg) ? arg : '';
    const id = page === 't' ? decodeURIComponent(arg || '') : '';
    const fresh = paint(page === 'transactions' || (id && wide.matches) ? transactions(id) : id ? detail(id) : page === 'settings' ? settings() : page === 'budget' ? budgetPage(budgetName(arg)) : page === 'guide' ? guide() : MANAGE[page] ? manage(MANAGE[page]) : page === 'connect' ? settings(`#${route}`) : home());
    if (fresh || moved) { renderId++; if (id) { loadPhoto(id, renderId); loadPhoto(id, renderId, '#proof', true); } }
    const at = { transactions: `#/transactions${filter.kind && `/${filter.kind}`}`, settings: '#/settings', connect: '#/settings', payments: '#/payments', budget: '#/settings', guide: '#/settings' }[page === 't' ? 'transactions' : page] || '#/';
    document.querySelectorAll('#nav a').forEach(a => a.getAttribute('href') === at ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  }
  sheet.hidden = !asking;
  if (!asking) sheet.innerHTML = '';
  fitChat();
  if (route === '/') holdThenRoll();
  document.body.classList.toggle('asking', asking);
  document.body.classList.toggle('no-add', page === 'settings' || page === 'connect' || page === 't' || page === 'budget' || page === 'guide' || !!MANAGE[page]);
  setMenu(moved || asking ? false : menuOpen);
  colorEdge();
  showSyncStatus();
  if (moved && before !== null && !/^\/(add|receipt|edit|settle|chat)/.test(before)) places.set(before, at0);
  if (moved) {
    const beside = wide.matches && page === 't' && /^\/(t\/|transactions)/.test(lastRoute || '');
    if (asking) { sheet.scrollTop = 0; (sheet.querySelector('[autofocus]') || sheet).focus(); if (page === 'chat') showLatest(); }
    else if (!beside) { if (!/^\/(add|receipt|edit|settle|chat)/.test(lastRoute || '')) scroller().scrollTop = /^\/t\//.test(before) ? places.get(route) || 0 : 0; if (!view.contains(document.activeElement)) view.focus({ preventScroll: true }); }
  }
  if (moved && lastRoute !== null) visited = true;
  lastRoute = route;
}

// ---------- Side menu on a phone ----------

/** The browser's own bar on top: the start of the gradient on the home screen, otherwise the color of the page or the menu. */
function colorEdge() {
  const home = sheet.hidden && !wide.matches && !!view.querySelector('.today'), green = home && !menuOpen;
  const color = menuOpen ? getComputedStyle($('#nav')).backgroundColor : getComputedStyle(document.documentElement).getPropertyValue(green ? '--top' : '--bg').trim();
  edges.forEach(meta => { meta.content = color; });
  document.documentElement.classList.toggle('green', green);
}

addEventListener('theme', colorEdge);

function setMenu(open) {
  const nav = $('#nav'), had = nav.contains(document.activeElement);
  menuOpen = open && !wide.matches;
  const asking = !sheet.hidden;
  nav.style.transform = $('#scrim').style.opacity = '';
  document.body.classList.toggle('menu', menuOpen);
  colorEdge();
  nav.inert = asking || (!wide.matches && !menuOpen);
  view.inert = $('#add').inert = asking || menuOpen;
  if (menuOpen) nav.querySelector('a').focus({ preventScroll: true });
  else if (had && !wide.matches) view.focus({ preventScroll: true });
}

// In a tab of iPhone Safari the page before this one cannot be taken away, so a touch at the very left edge is kept from the browser.
// The browser then reports no tap either, so a touch that did not move is passed on as one.
const EDGE = 24;
let edgeTap = null;
if (!iosApp && navigator.standalone === false) {
  document.addEventListener('touchstart', e => {
    const { clientX: x, clientY: y } = e.touches[0];
    edgeTap = null;
    if (e.touches.length > 1 || x > EDGE || !e.cancelable || e.target.closest('input, select, textarea')) return;
    e.preventDefault();
    edgeTap = { x, y, target: e.target };
  }, { passive: false });
  document.addEventListener('touchmove', e => { if (edgeTap && Math.hypot(e.touches[0].clientX - edgeTap.x, e.touches[0].clientY - edgeTap.y) > 10) edgeTap = null; }, { passive: true });
  document.addEventListener('touchend', () => { const tap = edgeTap; edgeTap = null; tap?.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
  document.addEventListener('touchcancel', () => { edgeTap = null; });
}

// The menu follows the finger. A swipe may start anywhere, because phones use the very edge to go back.
let swipe = null, openRow = null;
const slide = (li, x) => { li.querySelector('a').style.transform = x ? `translateX(${-x}px)` : ''; li.querySelector('.acts').style.width = `${x}px`; };
function closeRow() { if (openRow) { slide(openRow, 0); openRow.classList.remove('open'); openRow = null; } }
document.addEventListener('touchstart', e => {
  swipe = wide.matches || !sheet.hidden || e.touches.length > 1 || e.target.closest('input, .chips') ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY, from: menuOpen, at: e.timeStamp, row: menuOpen ? null : e.target.closest('.rows li'), top: !!e.target.closest('.today') };
  if (openRow && !openRow.contains(e.target)) closeRow();
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!swipe) return;
  const dx = e.touches[0].clientX - swipe.x, dy = e.touches[0].clientY - swipe.y, nav = $('#nav'), width = nav.offsetWidth;
  if (!swipe.on) {
    if (Math.hypot(dx, dy) < 10) return;
    if (Math.abs(dx) < Math.abs(dy) * 1.2) { swipe = null; return; }
    // On the colored part a swipe goes through the sections. Right on the first one opens the menu.
    if (swipe.top && !(dx > 0 && sectionNow() === sections()[0])) { swipe.on = swipe.track = true; }
    // Left on a row shows Edit and Delete. Right on such a row hides them, and anywhere else opens the menu.
    const row = swipe.row && (dx < 0 || swipe.row === openRow) ? swipe.row : null;
    if (!swipe.track && !row && dx > 0 === swipe.from) { swipe = null; return; }
    swipe.on = true;
    swipe.row = row;
    if (row) { swipe.start = row === openRow ? ACTS : 0; row.classList.add('sliding'); }
    else if (!swipe.track) document.body.classList.add('dragging');
  }
  swipe.dx = dx;
  if (swipe.track) {
    const track = view.querySelector('.track');
    // Past the last one it gives way only a little.
    if (track) track.style.transform = `translateX(${swipe.at0 = -sections().indexOf(sectionNow()) * track.offsetWidth + (dx < 0 && sectionNow() === sections().at(-1) ? dx / 4 : dx)}px)`;
    return;
  }
  if (swipe.row) return slide(swipe.row, Math.max(0, Math.min(ACTS + 20, swipe.start - dx)));
  const shown = Math.max(0, Math.min(1, (swipe.from ? 1 : 0) + dx / width));
  nav.style.transform = `translateX(${(shown - 1) * 100}%)`;
  $('#scrim').style.opacity = shown;
}, { passive: true });
for (const type of ['touchend', 'touchcancel']) document.addEventListener(type, e => {
  if (swipe?.on && swipe.row) {
    const li = swipe.row, open = type === 'touchend' && (swipe.start ? swipe.dx < 40 : swipe.dx < -50);
    li.classList.remove('sliding');
    slide(li, open ? ACTS : 0);
    li.classList.toggle('open', open);
    openRow = open ? li : null;
  } else if (swipe?.track) {
    const all = sections(), at = all.indexOf(sectionNow()), far = Math.abs(swipe.dx) > view.offsetWidth * .25 || Math.abs(swipe.dx) / (e.timeStamp - swipe.at) > .4;
    showSection(all[type === 'touchend' && far ? at - Math.sign(swipe.dx) : at] ?? all[at], swipe.at0);
  } else if (swipe?.on) {
    document.body.classList.remove('dragging');
    const far = Math.abs(swipe.dx) > $('#nav').offsetWidth * .35 || Math.abs(swipe.dx) / (e.timeStamp - swipe.at) > .4;
    setMenu(type === 'touchend' && far ? swipe.dx > 0 : swipe.from);
  }
  swipe = null;
});

/** Goes to a section of the home screen. `from`: how far the finger already moved it, in pixels. */
function showSection(name, from) {
  const track = view.querySelector('.track'), moved = name !== sectionNow();
  from ??= track && -sections().indexOf(sectionNow()) * track.offsetWidth;
  section = name;
  const lists = view.querySelector('.scroll');
  if (moved && lists) lists.scrollTop = 0;
  render();
  const now = view.querySelector('.track');
  if (!now) return;
  const to = -sections().indexOf(name) * now.offsetWidth;
  now.style.transform = `translateX(${-100 * sections().indexOf(name)}%)`;
  if (calm.matches) return;
  now.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: 320, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  if (moved) view.querySelector('.scroll').animate([{ opacity: 0, transform: `translateX(${to < from ? 24 : -24}px)` }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'ease-out' });
}

/** The amount grows from the middle, and gets smaller only when it is very long. */
function fitAmount() {
  const i = sheet.querySelector('[data-amount]');
  if (!i) return;
  i.style.width = `${Math.max(1, i.value.length)}ch`;
  i.parentNode.classList.toggle('long', i.value.length > 9);
}

async function loadPhoto(id, current, into = '#photo', proof = false) {
  const t = expenses.find(t => t.id === id);
  if (!(proof ? t?.hasProof : t?.hasPhoto)) return;
  const key = proof ? db.proofOf(id) : id;
  let html;
  try {
    let data = await db.getPhoto(key);
    if (!data) { data = (await call('photo', { id, which: proof ? 'proof' : 'photo' })).photo; await db.putPhoto(key, data); }
    html = frame(data, `${proof ? 'Proof of settlement for' : 'Picture of'} ${t.name}`);
  } catch (e) { html = `<p class="error">The picture could not be loaded. ${esc(e.message)}</p>`; }
  if (current === renderId && $(into)) $(into).innerHTML = html;
}

// ---------- Data ----------

/** Redraws only screens that show stored data, so typing is never interrupted. */
async function refresh() {
  expenses = (await db.all()).filter(t => t.waiting !== 'delete');
  const typing = [...view.querySelectorAll('#budget-amount, #new-item, #category-name')].some(i => i.value !== i.defaultValue);
  if (typing) return showSyncStatus();
  if (/^#?\/?(transactions(\/\w+)?|t\/.*|payments|budget\/.*)?$/.test(location.hash) || (location.hash === '#/settings' && connection())) render();
  else showSyncStatus();
}

/** After midnight, "today" moves on, also when the app was left open. */
function newDay() {
  const now = dateOf(new Date());
  if (now === today) return;
  for (const s of [shown, filter]) if (s.date === today) s.date = now;
  today = now;
  refresh();
}

async function runSync() {
  if (!connection()) {
    // Never sent, so nothing has to be removed from a sheet.
    for (const t of await db.all()) if (t.waiting === 'delete' && t.was === true && t.hold <= Date.now()) await db.remove(t.id);
    return;
  }
  syncing = true; syncError = '';
  await refresh();
  try { await sync(refresh); outdated = false; } catch (e) { outdated = !!e.outdated; syncError = e.outdated ? '' : e.message; }
  syncing = false;
  await refresh();
}

function answer(value) {
  const [, page, at] = location.hash.split('/'), n = Number(at);
  draft[steps()[n].field] = value;
  // Exact amounts that no longer fit in the new total: back to equal parts.
  if (steps()[n].field === 'amount' && draft.split?.shares && !(myShare(value, draft.split) > 0)) delete draft.split.shares;
  // Changed from the overview: straight back to it.
  if (draft.receipt?.revise) goBack(); else go(`#/${page}/${n + 1}`);
}

/** Something typed that was deleted from the list before comes back to it. */
function remember(field, value) {
  if (value && !optionsOf(field).some(o => o.toLowerCase() === value.toLowerCase())) changeList(field, value, true);
}

/** Uses the spelling that is already in the list: "food" becomes "Food". */
const spelled = (field, value) => optionsOf(field).find(o => o.toLowerCase() === value.toLowerCase()) || value;

function leaveEditor() {
  const id = draft.editing;
  draft = null;
  if (visited) goBack(); else replace(`#/t/${encodeURIComponent(id)}`);
}

function readEditor(form) {
  const before = `${draft.amount}|${draft.paidBy}`;
  for (const f of ['amount', 'name', 'date', 'time']) if (form[f]) draft[f] = form[f].value;
  for (const f of ['category', 'payment', 'paidBy']) {
    if (!form[f]) continue;
    const other = form[`${f}Other`], typing = form[f].value === OTHER;
    if (typing && other.hidden) { other.hidden = false; other.focus(); } else if (!typing && other) other.hidden = true;
    draft[f] = typing ? other.value.trim() : form[f].value;
  }
  if (form.amount && before !== `${draft.amount}|${draft.paidBy}`) redrawSplit();
}

async function saveEdit(form) {
  readEditor(form);
  const { editing: id, page, photo, photoEdit, amount, hasPhoto, split: before, parting, ...rest } = draft, error = form.querySelector(':scope > .error'), value = parseAmount(amount);
  rest.name = rest.name.trim();
  const problem = !value ? ['amount', 'Enter an amount, like 150 or 99.50.'] : !rest.name ? ['name', 'Type what the expense was.'] : !/^\d{4}-\d\d-\d\d$/.test(rest.date) ? ['date', 'Choose a date.']
    : ['category', 'payment', 'paidBy'].map(f => form[f].value === OTHER && !rest[f] && [`${f}Other`, { category: 'Type the category.', payment: 'Type the mode of payment.', paidBy: 'Type who paid.' }[f]]).find(Boolean);
  if (problem) { error.textContent = problem[1]; return form[problem[0]].focus(); }
  const { split, error: wrong } = finishSplit(party(), value);
  if (wrong) { error.textContent = wrong; return $('#split').scrollIntoView({ block: 'center' }); }
  if (byOther(rest)) delete split.paid;
  const now = (await db.all()).find(t => t.id === id && t.waiting !== 'delete');
  if (!now) { toast('This expense is no longer in your sheet.'); return leaveEditor(); }
  for (const f of ['payment']) if (rest[f]) { rest[f] = spelled(f, rest[f]); remember(f, rest[f]); }
  rest.paidBy = spelled('paidBy', rest.paidBy || 'Me');
  // Paid by me after all: there is nothing to settle.
  if (!byOther(rest)) Object.assign(rest, { settledDate: '', settledTime: '', ...(now.hasProof && { hasProof: false, proofEdit: 'removed' }) });
  try {
    await db.update({ ...now, ...rest, amount: counted(value, split), split: splitText(value, split), hasPhoto: photoEdit ? photoEdit === 'new' : now.hasPhoto, ...(photoEdit && { photoEdit }), rev: crypto.randomUUID(), waiting: now.waiting || 'edit' }, photo);
  } catch { return toast('Could not save on this device. Check that it has free space.'); }
  toast('Changes saved');
  await refresh();
  leaveEditor();
  runSync();
}

async function saveSettlement(form, settled = true) {
  if (form) readEditor(form);
  const { editing: id, date, time, photo, photoEdit } = draft;
  if (settled && !/^\d{4}-\d\d-\d\d$/.test(date)) { form.querySelector('.error').textContent = 'Choose the date.'; return form.date.focus(); }
  const now = (await db.all()).find(t => t.id === id && t.waiting !== 'delete');
  if (!now) { toast('This expense is no longer in your sheet.'); return leaveEditor(); }
  const proof = settled && photoEdit ? { hasProof: photoEdit === 'new', proofEdit: photoEdit } : {};
  try {
    await db.update({ ...now, settledDate: settled ? date : '', settledTime: settled ? time : '', ...proof, rev: crypto.randomUUID(), waiting: now.waiting || 'edit' }, null, settled ? photo : null);
  } catch { return toast('Could not save on this device. Check that it has free space.'); }
  toast(settled ? (now.settledDate ? 'Changes saved' : `Settled with ${now.paidBy}`) : 'Marked as not settled');
  await refresh();
  leaveEditor();
  runSync();
}

/** Notes that one person, or everybody when there is no name, paid me back. Or takes it back. */
async function markPaid(id, name, paid) {
  const t = (await db.all()).find(t => t.id === id && t.waiting !== 'delete'), s = t && splitOf(t);
  if (!s) return toast('This expense is no longer in your sheet.');
  const put = async split => {
    const now = (await db.all()).find(t => t.id === id && t.waiting !== 'delete');
    if (!now) return;
    try { await db.update({ ...now, split, rev: crypto.randomUUID(), waiting: now.waiting || 'edit' }); } catch { return toast('Could not save on this device. Check that it has free space.'); }
    await refresh(); runSync();
    return true;
  };
  s.paid = Object.fromEntries(othersIn(s, s.total).map(o => [o.name, !name || o.name === name ? paid && (o.paid || today) : o.paid]).filter(x => x[1]));
  const split = splitText(s.total, s);
  if (await put(split)) toast(!paid ? `${name} has not paid yet` : standing({ ...t, split }).done ? 'Fully settled' : `${name} paid you`, () => put(t.split));
}

async function removeExpense(id) {
  const t = expenses.find(t => t.id === id);
  if (!t) return;
  await db.update({ ...t, waiting: 'delete', was: t.waiting || null, hold: Date.now() + HOLD });
  if (location.hash.startsWith('#/t/')) { if (wide.matches) replace(`#/transactions${filter.kind && `/${filter.kind}`}`); else actions.list(); }
  await refresh();
  const timer = setTimeout(runSync, HOLD + 200);
  toast(`${t.name} deleted`, async () => {
    clearTimeout(timer);
    const now = (await db.all()).find(x => x.id === id);
    if (now?.waiting !== 'delete') return toast('It was already deleted from your sheet.');
    await db.update(t);
    await refresh();
    runSync();
  });
}

/** Sends the picture to the script in the sheet, which asks Gemini, and fills in the form. */
async function readReceipt() {
  const d = draft, { photo } = d;
  d.receipt = { stage: 'reading', at: performance.now() };
  render();
  try {
    const payments = optionsOf('payment'), categories = optionsOf('category'), asked = categories.map(c => isStandard(c) ? c : labelOf(c)), { receipt: r } = await call('receipt', { photo, today, categories: asked, payments });
    if (r) r.category = categories[asked.indexOf(r.category)] || '';
    if (!r?.is_receipt) throw new Error('No receipt could be read in this picture. Try a sharper one.');
    const { unsure, ...found } = fromReceipt(r, new Date(), payments, categories);
    const dated = !unsure.includes('date');
    Object.assign(d, { name: found.name, amount: parseAmount(found.amount), category: found.category, payment: found.payment, paidBy: 'Me', receipt: { stage: 'check', unsure, date: dated ? found.date : '', time: dated ? found.time : '' } });
    if (draft === d && location.hash === '#/receipt') await finishLoading();
  } catch (e) {
    d.receipt = { stage: 'failed', error: e.outdated ? 'The script in your sheet is an older version. Update it first, as described in the guide.' : e.message };
  }
  // The person may have left in the meantime.
  if (draft === d && location.hash === '#/receipt') render();
}

/** Today gets the time of now, and the day on the receipt its own time. Another day has none. */
function chooseDay(day) {
  draft.time = day === today ? (draft.receipt.date === today && draft.receipt.time) || timeOf(new Date()) : day === draft.receipt.date ? draft.receipt.time : '';
  answer(day);
}

const closeViewer = () => document.querySelector('#viewer')?.remove();

/** Where the phone is now: { lat, lng }, or null when that is off, blocked or not found. */
const PLACE = 'expense-location', placeOn = () => localStorage.getItem(PLACE) !== 'off';
let spot = Promise.resolve(null);
function locate(failed) {
  // Asked when an expense is started, so the answer is usually there by the time it is saved.
  spot = !placeOn() || !navigator.geolocation ? Promise.resolve(null) : new Promise(ok => navigator.geolocation.getCurrentPosition(
    p => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), e => { ok(null); failed?.(e); }, { enableHighAccuracy: true, timeout: 30000, maximumAge: 60000 }));
}

/** Keeps a new expense on this device. `amount` is the total, before a split. */
async function store({ amount, split, ...fields }, photo) {
  const where = spot, now = new Date();
  for (const f of ['payment']) { fields[f] = spelled(f, fields[f]); remember(f, fields[f]); }
  fields.paidBy = spelled('paidBy', fields.paidBy);
  // Who paid may have changed after the question about paying back.
  if (byOther(fields)) { if (split?.paid) split = { ...split, paid: undefined }; } else delete fields.settledDate, delete fields.settledTime;
  const id = crypto.randomUUID();
  held.add(id);
  try {
    await db.add({ id, date: dateOf(now), time: timeOf(now), ...fields, amount: counted(amount, split), split: splitText(amount, split), hasPhoto: !!photo, waiting: true, order: now.getTime() }, photo);
  } catch {
    held.delete(id);
    toast('Could not save on this device. Check that it has free space.');
    return false;
  }
  where.then(p => { if (p) { setPlace(id, p); runSync(); } });
  return true;
}

async function save(button) {
  button.disabled = true;
  const { photo, photoEdit, receipt, parting, ...fields } = draft;
  if (!await store(fields, photo)) { button.disabled = false; return; }
  // The new expense must be in sight.
  if (sectionNow() && !same(sectionNow(), fields.category)) section = sections().find(c => c && same(c, fields.category)) || '';
  draft = null;
  toast('Expense saved');
  replace('#/');
  scroller().scrollTop = 0;
  navigator.storage?.persist?.();
  await refresh();
  runSync();
}

// ---------- Assistant ----------

// Kept only while the app is open. Each answer may hold expenses to confirm.
const chat = [];
let thinking = false;
const IDEAS = ['How much did I spend this week?', 'Where does most of my money go?', 'How much budget is left?', 'Add lunch 150, GCash'];

function chatPage() {
  return `<div class="panel chat"><div class="top"><button class="round" data-act="close-chat" aria-label="Back">${icon('left')}</button><h1 id="ask">Ask AI</h1><span class="round ghost"></span></div>
    <div class="talk" role="log"></div>
    <form data-form="chat" class="say"><input name="v" aria-label="Message" placeholder="Ask, or add an expense" maxlength="500" autocomplete="off" enterkeyhint="send" ${wide.matches ? 'autofocus' : ''}><button class="main" aria-label="Send">${icon('send')}</button></form></div>`;
}

function chatCard(x, at, n) {
  const line = (k, v) => `<div><dt>${k}</dt><dd>${esc(v || 'Not set')}</dd></div>`;
  return `<div class="draft-card"><div class="between"><b>${esc(x.name)}</b><b>${peso(x.amount)}</b></div>
    <dl class="lines">${line('Date', showDate(x.date, today))}${line('Category', labelOf(x.category))}${line('Paid with', x.payment)}${line('Paid by', x.paidBy)}${isSplit(x.split) ? line('Split', `${splitSummary(x)}${x.split.names.length ? `, with ${x.split.names.join(', ')}` : ''}`) + line('Counts as', peso(counted(x.amount, x.split))) : ''}</dl>
    ${x.state ? `<p class="muted small">${x.state === 'saved' ? 'Saved' : 'Not added'}</p>` : `<div class="two"><button class="soft" data-act="chat-drop" data-at="${at}" data-n="${n}">Don’t add</button><button class="main" data-act="chat-save" data-at="${at}" data-n="${n}">Save</button></div>`}</div>`;
}

/** Shows the newest message. When an answer is taller than the screen, it starts at the question instead of the end. */
function showLatest() {
  const box = sheet.querySelector('.talk'), asked = box && [...box.querySelectorAll('.person')].pop();
  if (asked) box.scrollTop = Math.min(box.scrollHeight - box.clientHeight, box.scrollTop + asked.getBoundingClientRect().top - box.getBoundingClientRect().top - 8);
}

// The keyboard of a phone covers the page without making it smaller. The chat then takes only the part that can be seen.
const seen = window.visualViewport;
let seenHeight = 0;
function fitChat() {
  const on = !!seen && !!sheet.querySelector('.chat'), height = on ? seen.height : 0, smaller = height < seenHeight;
  sheet.classList.toggle('typing', on && window.innerHeight - height > 120);
  sheet.style.top = on ? `${seen.offsetTop}px` : '';
  sheet.style.height = on ? `${height}px` : '';
  seenHeight = height;
  if (on && smaller) showLatest();
}
seen?.addEventListener('resize', fitChat);
seen?.addEventListener('scroll', fitChat);

function paintChat(latest = true) {
  const box = sheet.querySelector('.talk');
  if (!box) return;
  const at = box.scrollTop;
  box.innerHTML = !connection() ? '<p class="bubble">Connect Google Sheets in <a href="#/settings">Settings</a> first. The assistant works through your own sheet.</p>'
    : `${chat.length ? '' : `<p class="lead muted">Ask about your spending, or tell me what to add.</p><div class="ideas">${IDEAS.map(t => `<button data-act="idea">${t}</button>`).join('')}</div><p class="muted small">Your question and your expenses are sent to Google Gemini. On its free plan, Google may use them to improve its products. Answers can be wrong.</p>`}
      ${chat.map((m, at) => `<div class="bubble ${m.role}${m.bad ? ' bad' : ''}">${esc(m.text)}${m.old ? ' <a href="#/guide">See how</a>' : ''}</div>${(m.cards || []).map((x, n) => chatCard(x, at, n)).join('')}`).join('')}
      ${thinking ? '<div class="bubble assistant wait" role="status" aria-label="Thinking"><i></i><i></i><i></i></div>' : ''}`;
  sheet.querySelector('.say .main').disabled = thinking || !connection();
  box.scrollTop = at;
  if (latest) showLatest();
}

/** The budgets in words, for the assistant. */
const budgetFacts = () => optionsOf('category').map(c => {
  const b = budgetFor(c);
  return b && !b.stale && `${labelOf(c)}: ${b.amount.toFixed(2)} for ${budgetSpan(today)}, spent ${b.spent.toFixed(2)}, left ${b.monthLeft.toFixed(2)}${b.byDay ? `, left for today ${b.left.toFixed(2)}` : ''}, ${b.days} days left with today${noSpendPlan(b) && `. No-spend plan: ${noSpendPlan(b)}`}`;
}).filter(Boolean);

async function askAI(text) {
  if (thinking || !text || !connection()) return;
  chat.push({ role: 'person', text });
  thinking = true; paintChat();
  // Errors are not part of the conversation. What happened to a prepared expense is, so that it is not prepared twice.
  const messages = chat.filter(m => !m.bad).slice(-12).map(m => ({ role: m.role, text: m.text + (m.cards || []).map(x => ` [Prepared: ${x.name} ${x.amount}, ${x.state === 'saved' ? 'saved by the person' : x.state ? 'declined by the person' : 'not confirmed yet'}]`).join('') }));
  try {
    const payments = optionsOf('payment'), categories = optionsOf('category'), now = new Date();
    const { answer: a } = await call('chat', { messages, facts: chatFacts(expenses, now, budgetFacts()), categories: categories.map(labelOf), payments });
    const cards = (Array.isArray(a?.expenses) ? a.expenses : []).slice(0, 8).map(x => fromChat(x, now, payments, categories)).filter(Boolean);
    const reply = String(a?.reply || '').trim() || (cards.length ? 'Check this, then tap Save.' : '');
    if (!reply) throw new Error('There was no answer. Try again.');
    chat.push({ role: 'assistant', text: reply, cards });
  } catch (e) {
    chat.push({ role: 'assistant', bad: true, old: !!e.outdated, text: e.outdated ? 'Update the script in your sheet first.' : e.message });
  }
  thinking = false; paintChat();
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
  try { await img.decode(); if (draft) { draft.photo = shrink(img, img.naturalWidth, img.naturalHeight); draft.photoEdit = 'new'; pictured(); } }
  catch { toast('That file could not be opened as a picture.'); }
  URL.revokeObjectURL(url);
}

/** The first picture of a receipt is read at once. Replacing it later changes only the picture. */
const pictured = () => draft.receipt && draft.receipt.stage !== 'check' ? readReceipt() : render();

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
  draft.photoEdit = 'new';
  pictured();
}

// ---------- Events ----------

const actions = {
  start() { locate(); draft = {}; go('#/add/0'); },
  receipt() {
    if (!connection()) return toast('Connect Google Sheets in Settings first. It is needed to read receipts.');
    locate();
    draft = { receipt: { stage: 'pick' } };
    go('#/receipt');
  },
  'read-again': () => readReceipt(),
  'type-receipt'() { Object.assign(draft, { paidBy: 'Me', receipt: { stage: 'check', typed: true, unsure: [], date: '', time: '' } }); render(); },
  keep() { answer(draft[steps()[Number(location.hash.split('/')[2])].field]); },
  friend(b) {
    const { others } = party(), { name } = b.dataset, at = others.findIndex(o => same(o.name, name));
    if (at >= 0) others.splice(at, 1); else if (others.length < 19) others.push({ name, share: '', paid: '' });
    redrawSplit(`[data-act=friend][data-name="${CSS.escape(name)}"]`);
  },
  'part-add'() { const { others } = party(); others.push({ name: '', typed: true, share: '', paid: '' }); redrawSplit(`[data-part="${others.length - 1}"]`); },
  'part-drop'(b) { party().others.splice(b.dataset.i, 1); redrawSplit('[data-act=part-add]'); },
  'part-paid'(b) { const o = party().others[b.dataset.i]; o.paid = o.paid ? '' : today; redrawSplit(`[data-act=part-paid][data-i="${b.dataset.i}"]`); },
  'split-how'(b) { party().exact = !!b.dataset.v; redrawSplit(`[data-act=split-how][data-v="${b.dataset.v}"]`); },
  'split-count'(b) { party().mine = !!b.dataset.v; redrawSplit(`[data-act=split-count][data-v="${b.dataset.v}"]`); },
  /** I paid the other person back already: on the day of the expense, or the day that was known before. */
  'paid-other'(b) {
    const was = draft.editing && expenses.find(t => t.id === draft.editing), day = draft.editing ? today : draft.date || today;
    draft.settledDate = b.dataset.v ? was?.settledDate || day : '';
    draft.settledTime = b.dataset.v ? was?.settledDate ? was.settledTime : day === today ? timeOf(new Date()) : '' : '';
    redrawSplit(`[data-act=paid-other][data-v="${b.dataset.v}"]`);
  },
  'paid-back'(b) {
    const { id } = b.closest('[data-id]').dataset;
    if (id.startsWith('row-')) return toast('Update the script in your sheet first, then sync.');
    markPaid(id, b.dataset.name, b.getAttribute('aria-pressed') !== 'true');
  },
  'close-chat'() { visited ? goBack() : replace('#/'); },
  idea(b) { askAI(b.textContent); },
  'chat-drop'(b) { chat[b.dataset.at].cards[b.dataset.n].state = 'dropped'; paintChat(false); },
  async 'chat-save'(b) {
    const x = chat[b.dataset.at].cards[b.dataset.n], { state, ...fields } = x;
    if (state) return;
    x.state = 'saved';
    // Where the person is now says nothing about an expense of another day.
    if (x.date === today) locate(); else spot = Promise.resolve(null);
    if (await store(fields)) { toast('Expense saved'); await refresh(); runSync(); } else delete x.state;
    paintChat(false);
  },
  'use-day'(b) { chooseDay(b.dataset.day); },
  revise(b) { draft.receipt.revise = true; go(`#/receipt/${b.dataset.n}`); },
  async rotate() {
    const d = draft, img = new Image();
    img.src = d.photo;
    await img.decode();
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = img.naturalHeight; c.height = img.naturalWidth;
    x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(img, 0, 0);
    d.photo = c.toDataURL('image/jpeg', 0.9);
    if (draft !== d) return;
    render();
    const large = $('#viewer img');
    if (large) large.src = d.photo;
  },
  zoom(b) {
    closeViewer();
    document.body.insertAdjacentHTML('beforeend', `<div id="viewer" role="dialog" aria-modal="true" aria-label="Picture" data-act="unzoom"><button class="round" data-act="unzoom" aria-label="Close">${icon('close')}</button></div>`);
    $('#viewer').append(b.querySelector('img').cloneNode());
    // Before saving, the picture can still be changed here.
    if (sheet.querySelector('.checkout')) $('#viewer').insertAdjacentHTML('beforeend', `<div class="viewer-tools"><button data-act="rotate">${icon('rotate')}Rotate</button><button data-act="retake">${icon('camera')}Retake</button><button data-act="swap">${icon('image')}Replace</button></div>`);
    $('#viewer button').focus();
  },
  unzoom() { closeViewer(); },
  retake() { closeViewer(); openCamera(); },
  swap() { closeViewer(); actions.choose(); },
  back() { goBack(); },
  cancel() { if (draft.editing) return leaveEditor(); draft = null; replace('#/'); },
  edit(b) {
    const { id } = b.closest('[data-id]').dataset;
    if (id.startsWith('row-')) return toast('Update the script in your sheet first, then sync.');
    closeRow();
    go(`#/edit/${encodeURIComponent(id)}`);
  },
  settle(b) {
    const { id } = b.closest('[data-id]').dataset;
    if (id.startsWith('row-')) return toast('Update the script in your sheet first, then sync.');
    go(`#/settle/${encodeURIComponent(id)}`);
  },
  unsettle() { saveSettlement(null, false); },
  delete(b) {
    const { id } = b.closest('[data-id]').dataset;
    if (id.startsWith('row-')) return toast('Update the script in your sheet first, then sync.');
    closeRow();
    removeExpense(id);
  },
  'remove-item'(b) {
    const { field } = b.closest('[data-field]').dataset, { name } = b.dataset;
    changeList(field, name, false);
    render(); $('#new-item').focus({ preventScroll: true });
    const timer = setTimeout(runSync, HOLD);
    toast(`${name} deleted`, () => { clearTimeout(timer); changeList(field, name, true); render(); runSync(); });
  },
  'no-budget'(b) { setBudget(b.dataset.name, 0, 'Budget removed'); },
  'auto-budget'(b) { ownBudget = false; if (chosenBudget(lists().budgets, b.dataset.name, today) === 'auto') render(); else setBudget(b.dataset.name, 'auto', 'The budget now comes from Salary Strat'); },
  'own-budget'() { ownBudget = true; render(); $('#budget-amount').focus(); },
  'remove-category'(b) {
    const { name } = b.dataset;
    changeList('category', name, false);
    if (same(filter.category, name)) filter.category = '';
    actions.leave();
    const timer = setTimeout(runSync, HOLD);
    toast(`${labelOf(name)} deleted`, () => { clearTimeout(timer); changeList('category', name, true); render(); runSync(); });
  },
  async 'check-update'(b) { b.disabled = true; const text = await checkNow(); b.disabled = false; if (text) toast(text); },
  leave() { visited ? goBack() : go('#/settings'); },
  section(b) { showSection(b.dataset.name); },
  'main-section'(b) { localStorage.setItem(MAIN, b.dataset.name); section = null; render(); },
  'tx-category'(b) { filter.category = b.dataset.name; render(); },
  list() { visited ? goBack() : go('#/transactions'); },
  menu() { setMenu(true); },
  privacy() { privacy.on = !privacy.on; localStorage.setItem('expense-private', privacy.on ? '1' : '0'); rolling = null; render(); },
  // Only the marks change, so a half-typed link on the same page stays.
  look(b) {
    const { kind, value } = b.dataset;
    theme.set(kind, value);
    view.querySelectorAll(`[data-act=look][data-kind=${kind}]`).forEach(x => x.setAttribute('aria-pressed', x === b));
  },
  location(b) {
    localStorage.setItem(PLACE, b.dataset.value);
    view.querySelectorAll('[data-act=location]').forEach(x => x.setAttribute('aria-pressed', x === b));
    locate(e => { if (e.code === 1) toast('Location is blocked. Allow it for this app in the settings of your phone or browser.'); });
  },
  'menu-close'() { setMenu(false); },
  'tx-shift'(b) { filter.date = shift(filter.kind, filter.date, Number(b.dataset.n)); render(); },
  other(b) { const f = sheet.querySelector('.other'); f.hidden = false; b.setAttribute('aria-expanded', 'true'); f.v.focus(); },
  choose() { $('#choose-file').click(); },
  kind(b) { shown.kind = b.dataset.kind; render(); },
  shift(b) { shown.date = shift(shown.kind, shown.date, Number(b.dataset.n)); render(); },
  today() { shown.date = today; render(); $('#earlier').focus(); },
  table() { shown.table = !shown.table; render(); },
  'open-column'(b) {
    if (!b.dataset.open) return;
    shown.kind = shown.kind === 'year' ? 'month' : 'day'; shown.date = b.dataset.open;
    render(); $(`#kind-${shown.kind}`).focus({ preventScroll: true });
  },
  camera: openCamera, snap, save, sync: runSync,
  'close-camera': stopCamera,
  'no-photo'() { delete draft.photo; draft.photoEdit = 'removed'; render(); },
  async copy() {
    try { await navigator.clipboard.writeText(connectCode(connection())); toast('Code copied'); } catch { toast('Could not copy. Tap the button again.'); }
  },
  async 'copy-script'() {
    if (!script) { loadScript(); return toast('The script is still loading. Try again in a moment.'); }
    try { await navigator.clipboard.writeText(script); toast('Script copied'); } catch { toast('Could not copy. Tap the button again.'); }
  },
  rename() { renaming = !renaming; render(); if (renaming) $('#category-name').select(); },
  // Asked on the page itself: a question of the browser would show the address of the site.
  disconnect() { leaving = true; render(); $('[data-act=stay]').focus(); },
  stay() { leaving = false; render(); },
  'disconnect-now'() { leaving = false; setConnection(null); syncError = ''; render(); },
};

document.addEventListener('click', e => {
  // A tap on a row that shows its buttons only puts it back.
  if (openRow && !e.target.closest('.acts')) { if (openRow.contains(e.target)) e.preventDefault(); closeRow(); }
  // From a section to the list with only its expenses.
  const link = e.target.closest('a[data-cat]');
  if (link) { filter.category = link.dataset.cat; filter.date = today; }
  // Links in the menu always start from today, and close it even when that page is already open.
  if (e.target.closest('#nav a')) { filter.date = today; filter.category = ''; if (e.target.closest('#nav a').getAttribute('href') === (location.hash || '#/')) { setMenu(false); render(); } }
  const inside = iosApp && !e.defaultPrevented && e.target.closest('a[href^="#/"]')?.getAttribute('href');
  if (inside) { e.preventDefault(); if (inside !== (location.hash || '#/')) go(inside); }
  if (e.target.id === 'tx-date') try { e.target.showPicker(); } catch { /* The phone opens its own picker. */ }
  const b = e.target.closest('[data-act], [data-pick]');
  if (!b) return;
  if (b.dataset.pick !== undefined) answer(b.dataset.pick); else actions[b.dataset.act](b);
});
listen(view);
// No previews, menus or dragging of the links and buttons in the app, because those show the address of the site.
for (const type of ['contextmenu', 'dragstart']) document.addEventListener(type, e => { if (e.target.closest?.('a, button:not(.shot), #nav')) e.preventDefault(); });
// The frame takes the shape of its picture as soon as that is known.
document.addEventListener('load', e => { const box = e.target.parentNode; if (box?.classList?.contains('shot')) { box.style.setProperty('--shape', e.target.naturalWidth / e.target.naturalHeight); box.classList.add('ready'); } }, true);
document.addEventListener('change', e => {
  if (e.target.id === 'jump' || e.target.id === 'tx-date') {
    // Typing a date changes it piece by piece, so wait for a pause.
    clearTimeout(actions.timer);
    const value = e.target.value, target = e.target.id === 'jump' ? shown : filter;
    if (value >= '2000') actions.timer = setTimeout(() => { target.date = value; render(); }, 700);
  } else if (e.target.matches('[data-file]') && e.target.files[0]) usePicture(e.target.files[0]);
});
document.addEventListener('input', e => {
  const i = e.target;
  if (i.dataset.part && draft?.parting) {
    draft.parting.others[i.dataset.part].name = i.value;
    sheet.querySelectorAll('[data-act=friend]').forEach(b => b.setAttribute('aria-pressed', draft.parting.others.some(o => same(o.name, b.dataset.name))));
  }
  if (i.dataset.share && draft?.parting) {
    const { text, caret } = typeAmount(i.value, i.selectionStart), p = draft.parting;
    i.value = text; i.setSelectionRange(caret, caret);
    if (i.dataset.share === 'own') p.own = text; else p.others[i.dataset.share].share = text;
    recount();
  }
  if (i.id === 'search') {
    query = i.value; painted = '';
    const id = /^#\/t\/(.+)/.exec(location.hash)?.[1];
    $('#list').innerHTML = listing(id && decodeURIComponent(id));
  }
  if (!i.matches('[data-amount]')) return;
  const { text, caret } = typeAmount(i.value, i.selectionStart);
  i.value = text;
  fitAmount();
  i.setSelectionRange(caret, caret);
});
// iPhone Safari ignores the no-zoom setting of the page, so the pinch itself is refused.
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('#viewer')) closeViewer(); else if (stream) stopCamera(); else if (menuOpen) setMenu(false); else if (draft) actions.cancel(); else if (location.hash === '#/chat') actions['close-chat'](); } });

document.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, error = form.querySelector(':scope > .error') || form.querySelector('.error');
  if (form.dataset.form === 'edit') return saveEdit(form);
  if (form.dataset.form === 'day') {
    const day = form.v.value;
    if (/^\d{4}-\d\d-\d\d$/.test(day) && day <= today) return chooseDay(day);
    error.textContent = day > today ? 'Choose today or an earlier day.' : 'Choose a day.';
    return form.v.focus();
  }
  if (form.dataset.form === 'chat') { const text = form.v.value.trim(); if (!text || thinking) return; form.v.value = ''; return askAI(text); }
  if (form.dataset.form === 'split') {
    const { split, error: wrong } = finishSplit(party(), totalNow());
    if (wrong) { error.textContent = wrong; return error.scrollIntoView({ block: 'center' }); }
    delete draft.parting;
    return answer(split);
  }
  if (form.dataset.form === 'settle') return saveSettlement(form);
  if (form.dataset.form === 'budget') {
    const amount = parseAmount(form.v.value);
    if (!amount) { error.textContent = 'Enter an amount, like 20,000.'; return form.v.focus(); }
    form.v.blur(); painted = ''; ownBudget = false;
    return setBudget(form.dataset.name, amount, 'Budget saved');
  }
  if (form.dataset.form === 'rename') {
    const { name } = form.dataset, label = form.v.value.trim().replace(/\s+/g, ' '), taken = nameTaken(label, optionsOf('category'), name), before = labels.of[name.toLowerCase()] || '';
    if (taken) { error.textContent = `${labelOf(taken)} already uses this name.`; return form.v.focus(); }
    const set = value => { changeList('names', name, value); painted = ''; render(); runSync(); };
    renaming = false; form.v.blur();
    set(label === name ? '' : label);
    return toast('Name saved', () => set(before));
  }
  if (form.dataset.form === 'list') {
    const { field } = form.parentNode.dataset, name = form.v.value.trim(), problem = form.parentNode.querySelector('.error');
    const taken = name && (field === 'category' ? nameTaken(name, optionsOf(field)) : optionsOf(field).find(o => o.toLowerCase() === name.toLowerCase()));
    problem.textContent = !name ? 'Type a name first.' : taken ? field === 'category' && !same(labelOf(taken), name) ? `${labelOf(taken)} already uses this name.` : `${field === 'category' ? labelOf(taken) : taken} is already in the list.` : '';
    if (!name || taken) return form.v.focus();
    if (field === 'category') changeList('names', name, ''); // It may have had another name before it was deleted.
    changeList(field, name, true);
    render(); $('#new-item').value = ''; $('#new-item').focus();
    toast(`${name} added`);
    return runSync();
  }
  if (form.dataset.form === 'step') {
    const raw = form.v.value.trim(), amount = steps()[Number(location.hash.split('/')[2])].type === 'amount', value = amount ? parseAmount(raw) : raw;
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

for (const type of ['input', 'change']) sheet.addEventListener(type, e => { const f = e.target.closest('[data-form=edit], [data-form=settle]'); if (f && draft?.editing && !e.target.matches('[data-file]')) readEditor(f); });
addEventListener('hashchange', render);
wide.addEventListener('change', render);
addEventListener('online', runSync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if ((location.hash.slice(1) || '/') === '/') holdThenRoll(); newDay(); refresh(); runSync(); } });
setInterval(newDay, 30000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

try { expenses = await db.all(); } catch { toast('This browser is blocking storage, so expenses cannot be saved.'); }
render();
runSync();
watchUpdates(toast);
