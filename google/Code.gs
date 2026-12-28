/**
 * Expense Tracker bridge. Paste this into Extensions > Apps Script of your Google Sheet.
 *
 * 1. Change the passcode below. Use at least 8 characters, not one you use elsewhere.
 * 2. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 */
const PASSCODE = 'CHANGE-ME';

const TAB = 'Expenses';
const PHOTO_FOLDER = 'Expense Tracker Photos';
const HEADERS = ['Date', 'Time', 'Expense', 'Amount', 'Category', 'Paid with', 'Photo', 'ID'];
const FORMATS = ['yyyy-mm-dd', 'h:mm am/pm', 'General', '#,##0.00', 'General', 'General', 'General', 'General'];

function doGet() {
  return reply_({ ok: true, message: 'The Expense Tracker bridge is running.' });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    if (PASSCODE === 'CHANGE-ME' || PASSCODE.length < 8) throw new Error('Set a passcode of at least 8 characters in the script, then deploy a new version.');
    if (req.passcode !== PASSCODE) throw new Error('Wrong passcode.');
    if (req.action === 'list') return reply_({ ok: true, rows: list_() });
    if (req.action === 'add') return reply_({ ok: true, photoUrl: add_(req.expense, req.photo) });
    if (req.action === 'photo') return reply_({ ok: true, photo: photo_(req.id) });
    throw new Error('Unknown action.');
  } catch (err) {
    return reply_({ ok: false, error: String(err.message || err) });
  }
}

function reply_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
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
    sheet.hideColumns(HEADERS.length);
  }
  return sheet;
}

function list_() {
  const sheet = sheet_();
  const count = sheet.getLastRow() - 1;
  if (count < 1) return [];
  const range = sheet.getRange(2, 1, count, HEADERS.length);
  const shown = range.getDisplayValues();
  return range.getValues().map(function (v, i) {
    const s = shown[i];
    return { id: s[7] || 'row-' + (i + 2), date: s[0], time: s[1], name: s[2], amount: v[3], category: s[4], payment: s[5], photoUrl: s[6] };
  }).filter(function (r) { return r.name || r.amount; });
}

function add_(x, photo) {
  if (!x || !x.id || !x.name || !(x.amount > 0)) throw new Error('The expense is incomplete.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = sheet_();
    // The app sends again when it missed the answer. Never write the same expense twice.
    const same = list_().filter(function (r) { return r.id === x.id; })[0];
    if (same) return same.photoUrl;
    const photoUrl = photo ? savePhoto_(x, photo) : '';
    // The leading apostrophe keeps text as text, so "7-11" does not turn into a date.
    const text = function (s) { return s ? "'" + s : ''; };
    sheet.appendRow([x.date, x.time, text(x.name), x.amount, text(x.category), text(x.payment), photoUrl, text(x.id)]);
    sheet.getRange(sheet.getLastRow(), 1, 1, HEADERS.length).setNumberFormats([FORMATS]);
    SpreadsheetApp.flush();
    return photoUrl;
  } finally {
    lock.releaseLock();
  }
}

/** Pictures go to a private folder in your Drive. */
function savePhoto_(x, dataUrl) {
  const folders = DriveApp.getFoldersByName(PHOTO_FOLDER);
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(PHOTO_FOLDER);
  const name = x.date + ' ' + x.time.replace(':', '') + ' ' + x.name + '.jpg';
  return folder.createFile(Utilities.newBlob(Utilities.base64Decode(dataUrl.split(',')[1]), 'image/jpeg', name)).getUrl();
}

function photo_(id) {
  const row = list_().filter(function (r) { return r.id === id; })[0];
  const file = row && /\/d\/([\w-]+)|[?&]id=([\w-]+)/.exec(row.photoUrl);
  if (!file) throw new Error('This expense has no picture.');
  const blob = DriveApp.getFileById(file[1] || file[2]).getBlob();
  if (!/^image\//.test(blob.getContentType())) throw new Error('The linked file is not a picture.');
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}
