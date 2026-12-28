/**
 * Expense Tracker bridge. Paste this into Extensions > Apps Script of your Google Sheet.
 *
 * 1. Change the passcode below. Use at least 8 characters, not one you use elsewhere.
 * 2. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 */
const PASSCODE = 'CHANGE-ME';

const TAB = 'Expenses';
const PHOTO_FOLDER = 'Expense Tracker Photos';
const VERSION = 3;
const HEADERS = ['Date', 'Time', 'Expense', 'Amount', 'Category', 'Paid with', 'Photo', 'ID', 'Paid by', 'Settled date', 'Settled time', 'Proof'];
const PHOTO = 7, ID = 8, PAID_BY = 9, PROOF = 12; // Column numbers.
const FORMATS = ['yyyy-mm-dd', 'h:mm am/pm', 'General', '#,##0.00', 'General', 'General', 'General', 'General', 'General', 'yyyy-mm-dd', 'h:mm am/pm', 'General'];

function doGet() {
  return reply_({ ok: true, message: 'The Expense Tracker bridge is running.' });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    if (PASSCODE === 'CHANGE-ME' || PASSCODE.length < 8) throw new Error('Set a passcode of at least 8 characters in the script, then deploy a new version.');
    if (req.passcode !== PASSCODE) throw new Error('Wrong passcode.');
    if (req.action === 'list') return reply_({ ok: true, rows: listWithIds_(), lists: lists_() });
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

/** True for a sheet made before "Paid by" and the settlement columns existed. */
function isOlder_(sheet) {
  return sheet.getMaxColumns() < PROOF || sheet.getRange(1, PAID_BY, 1, 1).getDisplayValues()[0][0] !== HEADERS[PAID_BY - 1];
}

/** Adds the newer columns, without touching anything you keep to the right. */
function addColumns_(sheet) {
  const extra = HEADERS.length - ID;
  sheet.insertColumnsAfter(ID, extra);
  sheet.showColumns(PAID_BY, extra);
  sheet.getRange(1, PAID_BY, 1, extra).setValues([HEADERS.slice(ID)]).setFontWeight('bold');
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
  } else if (isOlder_(sheet)) {
    // Two devices may ask at the same time: the columns must be added only once.
    const lock = LockService.getScriptLock();
    const mine = !lock.hasLock();
    if (mine) lock.waitLock(30000);
    try {
      if (isOlder_(sheet)) addColumns_(sheet);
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
    return { id: own ? s[7] : 'row-' + (i + 2), date: s[0], time: s[1], name: s[2], amount: v[3], category: s[4], payment: s[5], photoUrl: s[6], paidBy: s[8], settledDate: s[9], settledTime: s[10], proofUrl: s[11] };
  }).filter(function (r) { return r.name || r.amount; });
}

function locked_(work) {
  const lock = LockService.getScriptLock();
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
      text_(x.paidBy), x.settledDate || '', x.settledTime || '', proofUrl]);
    sheet.getRange(sheet.getLastRow(), 1, 1, HEADERS.length).setNumberFormats([FORMATS]);
    return { ok: true, photoUrl: photoUrl, proofUrl: proofUrl };
  });
}

/** Overwrites one row. The pictures change only when the app says so. */
function write_(row, x, photo, proof) {
  const sheet = sheet_();
  sheet.getRange(row, 1, 1, 6).setValues([[x.date, x.time, text_(x.name), x.amount, text_(x.category), text_(x.payment)]]);
  if (x.paidBy !== undefined) sheet.getRange(row, PAID_BY, 1, 3).setValues([[text_(x.paidBy), x.settledDate || '', x.settledTime || '']]);
  sheet.getRange(row, 1, 1, HEADERS.length).setNumberFormats([FORMATS]);
  return {
    ok: true,
    photoUrl: swapPhoto_(sheet.getRange(row, PHOTO, 1, 1), x, x.photoEdit, photo, ''),
    proofUrl: swapPhoto_(sheet.getRange(row, PROOF, 1, 1), x, x.proofEdit, proof, ' (proof)')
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
