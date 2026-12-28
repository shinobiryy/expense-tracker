/**
 * Expense Tracker bridge. Paste this into Extensions > Apps Script of your Google Sheet.
 *
 * 1. Change the passcode below. Use at least 8 characters, not one you use elsewhere.
 * 2. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 */
const PASSCODE = 'CHANGE-ME';

/**
 * Optional: also log every expense in the "Salary Strat" tab of another spreadsheet, and start a new month there on the 14th.
 * Paste the long ID from that spreadsheet's link between the quotes, then run setUpSalaryStrat once from the editor.
 */
const SALARY_SHEET = '';
const SALARY_TAB = 'Salary Strat';

const TAB = 'Expenses';
const PHOTO_FOLDER = 'Expense Tracker Photos';
const VERSION = 4;
const HEADERS = ['Date', 'Time', 'Expense', 'Amount', 'Category', 'Paid with', 'Photo', 'ID', 'Paid by', 'Settled date', 'Settled time', 'Proof', 'Salary Strat'];
const PHOTO = 7, ID = 8, PAID_BY = 9, PROOF = 12, LOGGED = 13; // Column numbers.
const FORMATS = ['yyyy-mm-dd', 'h:mm am/pm', 'General', '#,##0.00', 'General', 'General', 'General', 'General', 'General', 'yyyy-mm-dd', 'h:mm am/pm', 'General', 'General'];

function doGet() {
  return reply_({ ok: true, message: 'The Expense Tracker bridge is running.' });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    if (PASSCODE === 'CHANGE-ME' || PASSCODE.length < 8) throw new Error('Set a passcode of at least 8 characters in the script, then deploy a new version.');
    if (req.passcode !== PASSCODE) throw new Error('Wrong passcode.');
    if (req.action === 'list') {
      const salary = salary_();
      return reply_({ ok: true, rows: listWithIds_(), lists: lists_(), salary: salary });
    }
    if (req.action === 'add') return reply_(add_(req.expense, req.photo, req.proof));
    if (req.action === 'update') return reply_(update_(req.expense, req.photo, req.proof));
    if (req.action === 'delete') return reply_(delete_(req.id));
    if (req.action === 'lists') return reply_({ ok: true, lists: saveLists_(req.lists) });
    if (req.action === 'photo') return reply_({ ok: true, photo: photo_(req.id, req.which) });
    throw new Error('Unknown action.');
  } catch (err) {
    return reply_({ ok: false, error: String(err.message || err) });
  }
}

function reply_(data) {
  data.version = VERSION;
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

/** How many of the columns a sheet from an earlier version already has: 8, 12 or all. */
function columns_(sheet) {
  const has = function (n) { return sheet.getMaxColumns() >= n && sheet.getRange(1, n, 1, 1).getDisplayValues()[0][0] === HEADERS[n - 1]; };
  return has(LOGGED) ? LOGGED : has(PAID_BY) ? PROOF : ID;
}

/** Adds the newer columns, without touching anything you keep to the right. */
function addColumns_(sheet) {
  const had = columns_(sheet), extra = HEADERS.length - had;
  sheet.insertColumnsAfter(had, extra);
  sheet.showColumns(had + 1, extra);
  sheet.getRange(1, had + 1, 1, extra).setValues([HEADERS.slice(had)]).setFontWeight('bold');
}

/** The Expenses tab. Uses the first tab if it is still empty, otherwise adds a new one. */
function sheet_() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = book.getSheetByName(TAB);
  if (!sheet) {
    const first = book.getSheets()[0];
    sheet = first.getLastRow() === 0 ? first.setName(TAB) : book.insertSheet(TAB);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.hideColumns(ID);
  } else if (columns_(sheet) < HEADERS.length) {
    // Two devices may ask at the same time: the columns must be added only once.
    const lock = LockService.getScriptLock();
    const mine = !lock.hasLock();
    if (mine) lock.waitLock(30000);
    try {
      if (columns_(sheet) < HEADERS.length) addColumns_(sheet);
      SpreadsheetApp.flush();
    } finally {
      if (mine) lock.releaseLock();
    }
  }
  return sheet;
}

function list_() {
  const sheet = sheet_();
  const count = sheet.getLastRow() - 1;
  if (count < 1) return [];
  const range = sheet.getRange(2, 1, count, HEADERS.length);
  const shown = range.getDisplayValues();
  const seen = {};
  return range.getValues().map(function (v, i) {
    const s = shown[i];
    // Rows typed or copied by hand have no ID of their own yet.
    const own = s[7] && !seen[s[7]];
    seen[s[7]] = true;
    return { id: own ? s[7] : 'row-' + (i + 2), date: s[0], time: s[1], name: s[2], amount: v[3], category: s[4], payment: s[5], photoUrl: s[6], paidBy: s[8], settledDate: s[9], settledTime: s[10], proofUrl: s[11], logged: s[12] };
  }).filter(function (r) { return r.name || r.amount; });
}

function locked_(work) {
  const lock = LockService.getScriptLock();
  if (lock.hasLock()) return work();
  lock.waitLock(30000);
  try {
    const result = work();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

/** Gives rows typed by hand an ID, so that they can be edited and deleted from the app too. */
function listWithIds_() {
  const isNew = function (r) { return /^row-\d+$/.test(r.id); };
  const rows = list_();
  if (!rows.some(isNew)) return rows;
  return locked_(function () {
    const sheet = sheet_();
    list_().filter(isNew).forEach(function (r) {
      sheet.getRange(Number(r.id.slice(4)), ID, 1, 1).setValues([["'" + Utilities.getUuid()]]);
    });
    SpreadsheetApp.flush();
    return list_();
  });
}

/** The leading apostrophe keeps text as text, so "7-11" does not turn into a date. */
function text_(s) {
  return s ? "'" + s : '';
}

function check_(x) {
  if (!x || !x.id || !x.name || !(x.amount > 0)) throw new Error('The expense is incomplete.');
}

/** The sheet row of an expense, or 0 when it is no longer there. */
function rowOf_(id) {
  const sheet = sheet_();
  const count = sheet.getLastRow() - 1;
  if (!id || count < 1) return 0;
  const at = sheet.getRange(2, ID, count, 1).getDisplayValues().map(function (r) { return r[0]; }).indexOf(id);
  return at < 0 ? 0 : at + 2;
}

function add_(x, photo, proof) {
  check_(x);
  return locked_(function () {
    const sheet = sheet_();
    // The app sends again when it missed the answer. Never write the same expense twice.
    const row = rowOf_(x.id);
    if (row) return write_(row, x, photo, proof);
    const photoUrl = photo ? savePhoto_(x, photo, '') : '';
    const proofUrl = proof ? savePhoto_(x, proof, ' (proof)') : '';
    sheet.appendRow([x.date, x.time, text_(x.name), x.amount, text_(x.category), text_(x.payment), photoUrl, text_(x.id),
      text_(x.paidBy), x.settledDate || '', x.settledTime || '', proofUrl, SALARY_SHEET ? WAITING : '']);
    sheet.getRange(sheet.getLastRow(), 1, 1, HEADERS.length).setNumberFormats([FORMATS]);
    SpreadsheetApp.flush();
    if (SALARY_SHEET) try { logWaiting_(); } catch (err) { console.warn('Not logged yet: ' + err); }
    return { ok: true, photoUrl: photoUrl, proofUrl: proofUrl, logged: logged_(rowOf_(x.id)) };
  });
}

/** Overwrites one row. The pictures change only when the app says so. */
function write_(row, x, photo, proof) {
  const sheet = sheet_();
  // First there: if that fails, nothing changes and the app tries again.
  relog_(row, x);
  sheet.getRange(row, 1, 1, 6).setValues([[x.date, x.time, text_(x.name), x.amount, text_(x.category), text_(x.payment)]]);
  if (x.paidBy !== undefined) sheet.getRange(row, PAID_BY, 1, 3).setValues([[text_(x.paidBy), x.settledDate || '', x.settledTime || '']]);
  sheet.getRange(row, 1, 1, HEADERS.length).setNumberFormats([FORMATS]);
  if (logged_(row).indexOf(WAITING) === 0) { SpreadsheetApp.flush(); try { logWaiting_(); } catch (err) { console.warn('Not logged yet: ' + err); } }
  return {
    ok: true,
    photoUrl: swapPhoto_(sheet.getRange(row, PHOTO, 1, 1), x, x.photoEdit, photo, ''),
    proofUrl: swapPhoto_(sheet.getRange(row, PROOF, 1, 1), x, x.proofEdit, proof, ' (proof)'),
    logged: logged_(row)
  };
}

function swapPhoto_(cell, x, edit, photo, note) {
  const old = cell.getDisplayValues()[0][0];
  if (!edit) return old;
  const url = edit === 'new' && photo ? savePhoto_(x, photo, note) : '';
  cell.setValues([[url]]);
  trashPhoto_(old);
  return url;
}

function update_(x, photo, proof) {
  check_(x);
  return locked_(function () {
    const row = rowOf_(x.id);
    return row ? write_(row, x, photo, proof) : { ok: true, missing: true };
  });
}

function delete_(id) {
  return locked_(function () {
    const row = rowOf_(id);
    if (row) {
      const shown = sheet_().getRange(row, 1, 1, HEADERS.length).getDisplayValues()[0];
      relog_(row, null);
      sheet_().deleteRow(row);
      trashPhoto_(shown[PHOTO - 1]);
      trashPhoto_(shown[PROOF - 1]);
    }
    return { ok: true };
  });
}

/** Your own changes to the categories and modes of payment, shared by all your devices. */
function lists_() {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty('lists') || '{}');
}

function saveLists_(lists) {
  const text = JSON.stringify(lists || {});
  if (text.length > 8000) throw new Error('There are too many categories or modes of payment.');
  PropertiesService.getScriptProperties().setProperty('lists', text);
  return lists;
}

function fileId_(url) {
  const m = /\/d\/([\w-]+)|[?&]id=([\w-]+)/.exec(url || '');
  return m && (m[1] || m[2]);
}

/** Moves a picture to the Drive trash, but only one that this script saved. */
function trashPhoto_(url) {
  try {
    const id = fileId_(url);
    if (!id) return;
    const file = DriveApp.getFileById(id);
    const parents = file.getParents();
    if (parents.hasNext() && parents.next().getName() === PHOTO_FOLDER) file.setTrashed(true);
  } catch (err) {
    console.warn('The old picture was not removed: ' + err);
  }
}

/** Pictures go to a private folder in your Drive. */
function savePhoto_(x, dataUrl, note) {
  const folders = DriveApp.getFoldersByName(PHOTO_FOLDER);
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(PHOTO_FOLDER);
  const name = x.date + ' ' + x.time.replace(':', '') + ' ' + x.name + note + '.jpg';
  return folder.createFile(Utilities.newBlob(Utilities.base64Decode(dataUrl.split(',')[1]), 'image/jpeg', name)).getUrl();
}

function photo_(id, which) {
  const row = list_().filter(function (r) { return r.id === id; })[0];
  const file = row && fileId_(which === 'proof' ? row.proofUrl : row.photoUrl);
  if (!file) throw new Error('This expense has no picture.');
  const blob = DriveApp.getFileById(file).getBlob();
  if (!/^image\//.test(blob.getContentType())) throw new Error('The linked file is not a picture.');
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

// ---------- Salary Strat ----------
// One month is a block of rows in columns B to S. It is found by its labels, not by fixed row numbers, so it may move.

const WAITING = 'waiting', BY_HAND = 'changed by hand';
const COL = { B: 2, D: 4, E: 5, F: 6, J: 10, L: 12, N: 14, P: 16, Q: 17, R: 18, S: 19 };
const WIDTH = COL.S - COL.B + 1, HEIGHT = 94, GAP = 2;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Run this once from the editor. It checks the tab, changes nothing in it, and turns on the daily check for the 14th. */
function setUpSalaryStrat() {
  if (!SALARY_SHEET) throw new Error('Fill in SALARY_SHEET near the top first.');
  const book = SpreadsheetApp.openById(SALARY_SHEET), month = lastMonth_(book);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'everyNight') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('everyNight').timeBased().everyDays(1).atHour(0).inTimezone(book.getSpreadsheetTimeZone()).create();
  console.log('Ready. This month is rows ' + month.start + ' to ' + month.last + ', until ' + month.end + '. The next expense goes to P' + freeRow_(month) +
    '. Budget: ' + month.budget + ', left: ' + month.balance + '. Time zone: ' + book.getSpreadsheetTimeZone() + '.');
}

/** Optional: makes a copy of the whole spreadsheet and starts the next month there, so you can see the result. */
function tryNextMonthOnACopy() {
  const file = DriveApp.getFileById(SALARY_SHEET).makeCopy('TEST COPY of my finances, delete me');
  const book = SpreadsheetApp.openById(file.getId());
  startMonth_(book, lastMonth_(book).end);
  console.log('Look at the tab ' + SALARY_TAB + ' in this copy, then delete the copy: ' + file.getUrl());
}

/** Runs every night, so a missed 14th is caught up the next day. */
function everyNight() {
  locked_(function () { currentMonth_(SpreadsheetApp.openById(SALARY_SHEET)); logWaiting_(); });
}

const iso_ = function (d, book) { return d instanceof Date ? Utilities.formatDate(d, book.getSpreadsheetTimeZone(), 'yyyy-MM-dd') : ''; };
const today_ = function (book) { return iso_(new Date(), book); };
const cents_ = function (n) { return Math.round(Number(n) * 100); };

/** The 14th that is `n` months after the 14th in `date`. */
function fourteenth_(date, n) {
  const p = date.split('-').map(Number), m = p[0] * 12 + p[1] - 1 + n;
  return Math.floor(m / 12) + '-' + ('0' + (m % 12 + 1)).slice(-2) + '-14';
}

/** All months in the tab that have an end date in column D, oldest first. */
function months_(book) {
  const tab = book.getSheetByName(SALARY_TAB);
  if (!tab) throw new Error('There is no tab named ' + SALARY_TAB + '.');
  const titles = tab.getRange(1, COL.E, tab.getLastRow(), 1).getValues(), out = [];
  titles.forEach(function (t, i) { if (/^salary strat/i.test(t[0])) out.push(i + 1); });
  // Only the latest ones can still change.
  return out.slice(-3).map(function (start) { return month_(book, tab, start); }).filter(Boolean);
}

function month_(book, tab, start) {
  const cells = tab.getRange(start, 1, Math.min(HEIGHT + 30, tab.getMaxRows() - start + 1), COL.S).getValues();
  const find = function (col, label) { for (let i = 1; i < cells.length; i++) if (String(cells[i][col - 1]).trim().toLowerCase() === label) return start + i; return 0; };
  const more = find(COL.Q, 'more..'), total = find(COL.Q, 'personal expenses budget balance'), due = find(COL.F, 'days left till next payroll');
  if (!more || !total || !due || !(more < total && total < due)) return null;
  const at = function (row, col) { return cells[row - start][col - 1]; }, end = iso_(at(due, COL.D), book);
  if (!end) return null;
  const last = start + HEIGHT - 1 + (more - start - 32); // Rows added inside the block make it longer.
  return { tab: tab, start: start, more: more, due: due, last: last, end: end, from: fourteenth_(end, -1), budget: Number(at(start + 2, COL.P)) || 0, balance: Number(at(total, COL.P)) || 0, at: at, total: total };
}

function lastMonth_(book) {
  const month = months_(book).pop();
  if (!month) throw new Error('The layout of the tab ' + SALARY_TAB + ' was not recognized, so nothing was written there. It needs the labels "more..", "Personal Expenses Budget Balance" and "days left till next payroll", and a date in column D next to that last one.');
  return month;
}

/** The month of today. Starts it when its 14th has come. */
function currentMonth_(book) {
  const month = lastMonth_(book), today = today_(book);
  return today < month.end ? month : startMonth_(book, today);
}

/** Copies the latest month below itself, empties the entries in the copy, and hides the old one. */
function startMonth_(book, today) {
  const all = months_(book), tab = lastMonth_(book).tab;
  let next = all.pop(), old = all.pop();
  // A copy that still has the old end date was interrupted halfway: finish that one.
  if (!old || old.end !== next.end) {
    old = next;
    const start = old.last + GAP + 1, height = old.last - old.start + 1, missing = start + height - 1 - tab.getMaxRows();
    if (missing > 0) tab.insertRowsAfter(tab.getMaxRows(), missing);
    const target = tab.getRange(start, COL.B, height, WIDTH);
    if (!target.isBlank()) throw new Error('The next month needs rows ' + start + ' to ' + (start + height - 1) + ' of ' + SALARY_TAB + ' (columns B to S) to be empty. Nothing was changed.');
    tab.getRange(old.start, COL.B, height, WIDTH).copyTo(target);
    SpreadsheetApp.flush();
    next = month_(book, tab, start);
    if (!next) throw new Error('The copy for the new month does not look right. The old month was left as it is.');
  }
  const first = next.start + 3, empty = function (col, width, from, to) { tab.getRange(from, col, to - from + 1, width).clearContent(); };
  empty(COL.J, 2, first, next.more);
  empty(COL.L, 1, first, next.more - 1);
  empty(COL.L + 1, 1, first, next.more);
  empty(COL.N, 2, first, next.more);
  empty(COL.P, 2, first, next.more - 1); // The row "more.." itself holds the sum of the entries further down.
  empty(COL.P, 2, next.due - 1, next.last);
  empty(COL.R, 2, first, next.more);
  tab.getRange(next.start, COL.E, next.last - next.start + 1, 2).setFontLine('none');
  let end = next.end;
  while (end <= today) end = fourteenth_(end, 1);
  const name = MONTHS[Number(fourteenth_(end, -1).slice(5, 7)) - 1], anyMonth = new RegExp('\\b(' + MONTHS.join('|') + ')\\b');
  for (let row = next.start; row <= next.last; row++) [COL.E, COL.F].forEach(function (col) {
    const text = String(next.at(row, col));
    if ((row === next.start && col === COL.E) || /^\w+ payroll received$/i.test(text.trim())) if (anyMonth.test(text)) tab.getRange(row, col, 1, 1).setValues([[text.replace(anyMonth, name)]]);
  });
  // The date comes last: it marks the new month as finished.
  const p = end.split('-').map(Number);
  tab.getRange(next.due, COL.D, 1, 1).setFormula('=DATE(' + p[0] + ',' + p[1] + ',' + p[2] + ')');
  SpreadsheetApp.flush();
  tab.hideRows(old.start, old.last - old.start + 1);
  return lastMonth_(book);
}

/** The two places for entries: above "more..", then from the "days left" row down. */
function places_(month) { return [[month.start + 4, month.more - 1], [month.due, month.last]]; }

/** The first free row after the entries, first in the upper part, then in the lower part. */
function freeRow_(month) {
  const free = function (row) { return month.at(row, COL.P) === '' && month.at(row, COL.Q) === ''; }, places = places_(month);
  for (let i = 0; i < places.length; i++) {
    let row = places[i][1] + 1;
    while (row > places[i][0] && free(row - 1)) row--;
    if (row <= places[i][1]) return row;
  }
  // Both parts are used to the end: use a gap.
  for (let i = 0; i < places.length; i++) for (let row = places[i][0]; row <= places[i][1]; row++) if (free(row)) return row;
  throw new Error('There is no free row left for this month in ' + SALARY_TAB + '.');
}

const logged_ = function (row) { return row ? sheet_().getRange(row, LOGGED, 1, 1).getDisplayValues()[0][0] : ''; };
const mark_ = function (row, text) { sheet_().getRange(row, LOGGED, 1, 1).setValues([[text]]); };
const isEntry_ = function (month, row, amount, name) { return cents_(month.at(row, COL.P)) === -cents_(amount) && String(month.at(row, COL.Q)).trim() === String(name).trim(); };

/** Where an expense stands. Looks around when rows moved. 0 when it was changed or removed by hand. */
function entry_(month, ref, amount, name) {
  const row = Number((/P(\d+)/.exec(ref) || [])[1]), inside = [];
  places_(month).forEach(function (p) { for (let r = p[0]; r <= p[1]; r++) inside.push(r); });
  return inside.filter(function (r) { return r === row && isEntry_(month, r, amount, name); })[0] || inside.filter(function (r) { return isEntry_(month, r, amount, name); })[0] || 0;
}

/** Writes the expenses that are not in Salary Strat yet. */
function logWaiting_() {
  const rows = list_(), waiting = [];
  rows.forEach(function (r) { if (r.logged.indexOf(WAITING) === 0) waiting.push(r); });
  if (!waiting.length) return;
  const book = SpreadsheetApp.openById(SALARY_SHEET);
  currentMonth_(book);
  waiting.forEach(function (r) {
    const at = rowOf_(r.id), all = months_(book), month = all.filter(function (m) { return r.date >= m.from && r.date < m.end; })[0];
    if (!month) { if (r.date < all[0].from) mark_(at, 'earlier month'); return; } // A later date waits for its month.
    // "waiting P1024" means that it stopped while writing there.
    let row = /P\d/.test(r.logged) && entry_(month, r.logged, r.amount, r.name);
    if (!row) {
      row = freeRow_(month);
      mark_(at, WAITING + ' P' + row);
      SpreadsheetApp.flush();
      month.tab.getRange(row, COL.P, 1, 2).setValues([[-r.amount, text_(r.name)]]);
      SpreadsheetApp.flush();
    }
    mark_(at, 'P' + row);
  });
  SpreadsheetApp.flush();
}

/** An expense is about to change (`x`) or go (null): does the same in Salary Strat, but never touches a cell you changed there. */
function relog_(at, x) {
  const old = list_().filter(function (r) { return r.id === (x ? x.id : sheet_().getRange(at, ID, 1, 1).getDisplayValues()[0][0]); })[0];
  if (!SALARY_SHEET || !old || !/^P\d/.test(old.logged)) return;
  if (x && x.date === old.date && x.name.trim() === old.name.trim() && cents_(x.amount) === cents_(old.amount)) return;
  const book = SpreadsheetApp.openById(SALARY_SHEET), month = months_(book).filter(function (m) { return old.date >= m.from && old.date < m.end; })[0];
  const row = month && entry_(month, old.logged, old.amount, old.name);
  if (!row) { if (x) mark_(at, BY_HAND); return; }
  const cells = month.tab.getRange(row, COL.P, 1, 2);
  if (x && x.date >= month.from && x.date < month.end) { cells.setValues([[-x.amount, text_(x.name)]]); mark_(at, 'P' + row); }
  else { cells.clearContent(); if (x) mark_(at, WAITING); }
}

/** The budget of this month, for the app. `other` is what was spent there without the app. */
function salary_() {
  if (!SALARY_SHEET) return null;
  try {
    const book = SpreadsheetApp.openById(SALARY_SHEET);
    if (today_(book) >= lastMonth_(book).end || list_().some(function (r) { return r.logged.indexOf(WAITING) === 0; })) locked_(function () { currentMonth_(book); logWaiting_(); });
    SpreadsheetApp.flush();
    const m = lastMonth_(book);
    const mine = list_().filter(function (r) { return /^P\d/.test(r.logged) && r.date >= m.from && r.date < m.end; }).reduce(function (sum, r) { return sum + cents_(r.amount); }, 0);
    return { from: m.from, end: m.end, budget: m.budget, other: (cents_(m.budget) - cents_(m.balance) - mine) / 100, cell: 'P' + (m.start + 2) };
  } catch (err) {
    return { error: String(err.message || err) };
  }
}
