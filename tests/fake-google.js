// Runs google/Code.gs against a small in-memory stand-in for Google's services.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

export function fakeGoogle(passcode = 'test-pass-1') {
  const files = new Map(), state = { rows: [], files, name: 'Sheet1' };
  const clean = v => typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v;
  const range = (r, c, n, w) => ({
    setValues(v) { v.forEach((row, i) => { state.rows[r - 1 + i] = [...row]; }); return this; },
    setFontWeight() { return this; }, setNumberFormats() { return this; },
    getValues: () => state.rows.slice(r - 1, r - 1 + n).map(x => x.slice(c - 1, c - 1 + w)),
    getDisplayValues() {
      return this.getValues().map(x => x.map((v, i) => {
        const m = i === 1 && /^(\d\d):(\d\d)$/.exec(v);
        return m ? `${m[1] % 12 || 12}:${m[2]} ${m[1] < 12 ? 'am' : 'pm'}` : String(v);
      }));
    },
  });
  const sheet = { getLastRow: () => state.rows.length, setName(n) { state.name = n; return this; }, getRange: range, setFrozenRows() {}, hideColumns() {}, appendRow: r => state.rows.push(r.map(clean)) };
  const blob = (bytes, type, name) => ({ getBytes: () => bytes, getContentType: () => type, name });
  const folder = { createFile(b) { const id = 'file' + files.size; files.set(id, b); return { getUrl: () => `https://drive.google.com/file/d/${id}/view` }; } };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => state.name === n ? sheet : null, getSheets: () => [sheet], insertSheet: () => sheet }), flush() {} },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    DriveApp: { getFoldersByName: () => ({ hasNext: () => true, next: () => folder }), getFileById: id => ({ getBlob: () => files.get(id) }) },
    Utilities: { newBlob: blob, base64Decode: s => Buffer.from(s, 'base64'), base64Encode: b => b.toString('base64') },
    ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
  };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('../google/Code.gs', import.meta.url), 'utf8').replace("= 'CHANGE-ME';", `= ${JSON.stringify(passcode)};`), ctx);
  return { state, post: body => ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }) };
}
