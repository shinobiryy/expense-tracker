// Runs google/Code.gs against a small in-memory stand-in for Google's services.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

export function fakeGoogle(passcode = 'test-pass-1', source = new URL('../google/Code.gs', import.meta.url), salary = null, key = '') {
  const files = new Map(), state = { rows: [], files, log: [], props: {}, trashed: [], name: 'Sheet1' };
  const clean = v => typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v;
  const range = (r, c, n, w) => ({
    setValues(v) { v.forEach((row, i) => row.forEach((x, j) => { (state.rows[r - 1 + i] ||= [])[c - 1 + j] = clean(x); })); return this; },
    setRichTextValue(v) { state.link = v.url; return this.setValues([[v.text]]); },
    setFontWeight() { return this; }, setNumberFormats() { return this; },
    getValues: () => state.rows.slice(r - 1, r - 1 + n).map(x => Array.from({ length: w }, (_, j) => x[c - 1 + j] ?? '')),
    getDisplayValues() {
      return this.getValues().map(x => x.map((v, i) => {
        const m = (c + i === 2 || c + i === 11) && /^(\d\d):(\d\d)$/.exec(v);
        return m ? `${m[1] % 12 || 12}:${m[2]} ${m[1] < 12 ? 'am' : 'pm'}` : String(v ?? '');
      }));
    },
  });
  const sheet = { getLastRow: () => state.rows.length, setName(n) { state.name = n; return this; }, getRange: range, setFrozenRows() {}, hideColumns() {}, showColumns() {}, getMaxColumns: () => 26, insertColumnsAfter(at, n) { for (const r of state.rows) { while (r.length < at) r.push(''); r.splice(at, 0, ...Array(n).fill('')); } }, appendRow: r => state.rows.push(r.map(clean)), deleteRow: n => state.rows.splice(n - 1, 1) };
  const blob = (bytes, type, name) => ({ getBytes: () => bytes, getContentType: () => type, name });
  const folder = { createFile(b) { const id = 'file' + files.size; files.set(id, b); return { getUrl: () => `https://drive.google.com/file/d/${id}/view` }; } };
  const ctx = {
    SpreadsheetApp: { openById: () => salary.api, getActiveSpreadsheet: () => ({ getSheetByName: n => state.name === n ? sheet : null, getSheets: () => [sheet], insertSheet: () => sheet }), flush() {}, newRichTextValue() { const v = {}, b = { setText(t) { v.text = t; return b; }, setLinkUrl(u) { v.url = u; return b; }, build: () => v }; return b; } },
    Maps: { newGeocoder: () => ({ setLanguage() { return this; }, reverseGeocode: () => state.maps() }) },
    LockService: { getScriptLock: () => ({ hasLock: () => false, waitLock() {}, releaseLock() {} }) },
    DriveApp: { getFoldersByName: () => ({ hasNext: () => true, next: () => folder }), getFileById: id => ({ getBlob: () => files.get(id), getParents: () => ({ hasNext: () => true, next: () => ({ getName: () => 'Expense Tracker Photos' }) }), setTrashed: () => state.trashed.push(id) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => state.props[k] ?? null, setProperty: (k, v) => { state.props[k] = v; } }) },
    Utilities: { newBlob: blob, base64Decode: s => Buffer.from(s, 'base64'), base64Encode: b => b.toString('base64'), getUuid: () => crypto.randomUUID(),
      formatDate: d => !(Math.abs(d - Date.now()) < 6e4) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : salary.today },
    ScriptApp: { getProjectTriggers: () => salary.triggers.map(n => ({ getHandlerFunction: () => n })), deleteTrigger() { salary.triggers.pop(); }, newTrigger: n => { const t = { timeBased: () => t, everyDays: () => t, atHour: () => t, inTimezone: () => t, create: () => salary.triggers.push(n) }; return t; } },
    console: { log: m => state.log.push(m), warn: m => state.log.push(m) }, Date,
    UrlFetchApp: { fetch: (url, options) => { const [code, body] = state.gemini(JSON.parse(options.payload), options, url); return { getResponseCode: () => code, getContentText: () => typeof body === 'string' ? body : JSON.stringify(body) }; } },
    ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
  };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(source, 'utf8').replace("= 'CHANGE-ME';", `= ${JSON.stringify(passcode)};`).replace("GEMINI_KEY = ''", `GEMINI_KEY = '${key}'`).replace("SALARY_SHEET = ''", `SALARY_SHEET = '${salary ? 'x' : ''}'`), ctx);
  return { state, run: name => ctx[name](), post: body => ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }) };
}
