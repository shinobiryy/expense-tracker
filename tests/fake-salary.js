// A small stand-in for the spreadsheet with the "Salary Strat" tab: values, formulas, strikethrough and hidden rows.
const num = s => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0), key = (r, c) => `${r},${c}`;
export const at = ref => { const [, c, r] = /^([A-Z]+)(\d+)$/.exec(ref); return [Number(r), num(c)]; };
const letters = n => (n > 26 ? letters(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + (n - 1) % 26);

/** `cells`: { 'P997': { f: '=E1016' } or { v: 5, strike: true } } */
export function fakeSalary(cells, { today = '2026-12-29', maxRows = 2088 } = {}) {
  const book = { today, maxRows, hidden: new Set(), cells: new Map(), triggers: [], failCopy: false };
  for (const [ref, c] of Object.entries(cells)) book.cells.set(key(...at(ref)), { ...c });
  const value = (r, c, D) => {
    const x = book.cells.get(key(r, c));
    if (!x) return '';
    if (!x.f) return x.v ?? '';
    const js = x.f.slice(1).replace(/TODAY\(\)/gi, 'T()').replace(/\bDATE\(/gi, 'd(').replace(/\bSUM\(/gi, 's(')
      .replace(/([A-Z]{1,2}\d+):([A-Z]{1,2}\d+)/g, 'R("$1","$2")').replace(/(?<!["A-Z(]"?)\b([A-Z]{1,2}\d+)\b(?!")/g, 'V("$1")').replace(/(?<=\()([A-Z]{1,2}\d+)\b(?!")/g, 'V("$1")');
    const day = s => { const [y, m, dd] = s.split('-').map(Number); return new Date(y, m - 1, dd); };
    const V = ref => { const v = value(...at(ref)); return v === '' ? 0 : v; };
    const R = (a, b) => { const [r1, c1] = at(a), [r2, c2] = at(b), out = []; for (let i = r1; i <= r2; i++) for (let j = c1; j <= c2; j++) out.push(value(i, j)); return out; };
    const n = v => v instanceof Date ? v.getTime() / 864e5 : v;
    const s = (...a) => a.flat().map(n).filter(v => typeof v === 'number').reduce((x, y) => x + y, 0);
    const out = Function('V', 'R', 's', 'd', 'T', `return ${js}`)(ref => js.match(/^V\("[A-Z]+\d+"\)$/) ? V(ref) : n(V(ref)), R, s, (y, m, dd) => js.startsWith('d(') && !js.includes('T()') ? new Date(y, m - 1, dd) : new Date(y, m - 1, dd).getTime() / 864e5, () => day(book.today).getTime() / 864e5);
    return typeof out === 'number' ? Math.round(out * 1e8) / 1e8 : out;
  };
  const range = (r, c, n = 1, w = 1) => {
    const each = f => { for (let i = 0; i < n; i++) for (let j = 0; j < w; j++) f(r + i, c + j, i, j); };
    const me = {
      r, c, getValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: w }, (_, j) => value(r + i, c + j))),
      setValues(v) { each((a, b, i, j) => { const x = v[i][j]; book.cells.set(key(a, b), { ...book.cells.get(key(a, b)), f: undefined, v: typeof x === 'string' && x.startsWith("'") ? x.slice(1) : x }); }); return me; },
      setFormula(f) { book.cells.set(key(r, c), { ...book.cells.get(key(r, c)), v: undefined, f }); return me; },
      clearContent() { each((a, b) => { const x = book.cells.get(key(a, b)); if (x) { delete x.v; delete x.f; } }); return me; },
      setFontLine() { each((a, b) => { const x = book.cells.get(key(a, b)); if (x) x.strike = false; }); return me; },
      isBlank: () => me.getValues().flat().every(v => v === ''),
      copyTo(t) {
        if (book.failCopy) throw new Error('Google is busy.');
        each((a, b, i, j) => { const x = book.cells.get(key(a, b)); if (x) book.cells.set(key(t.r + i, t.c + j), { ...x, f: x.f?.replace(/([A-Z]{1,2})(\d+)/g, (_, l, m) => letters(num(l) + t.c - c) + (Number(m) + t.r - r)) }); });
      },
    };
    return me;
  };
  const last = () => Math.max(...[...book.cells].filter(([, x]) => x.f || (x.v ?? '') !== '').map(([k]) => Number(k.split(',')[0])));
  const tab = { getRange: range, getLastRow: last, getMaxRows: () => book.maxRows, insertRowsAfter: (_, n) => { book.maxRows += n; }, hideRows(r, n) { for (let i = 0; i < n; i++) book.hidden.add(r + i); } };
  book.link = "='Salary Strat'!J130";
  const main = { getRange: (r, c) => { if (r !== 7 || c !== 7) throw new Error('Only G7'); return { getFormula: () => book.link, setFormula: f => { book.link = f; } }; } };
  book.api = { getSheetByName: n => n === 'Salary Strat' ? tab : n === 'Main Sheet' ? main : null, getSpreadsheetTimeZone: () => 'Asia/Manila' };
  book.get = ref => value(...at(ref));
  book.raw = ref => book.cells.get(key(...at(ref))) || {};
  book.set = (ref, v) => range(...at(ref)).setValues([[v]]);
  return book;
}

/** One made-up month with the same layout, starting at row `s`. */
export function sampleMonth(s = 95) {
  const c = {}, put = (col, k, v) => { c[col + (s + k)] = typeof v === 'string' && v.startsWith('=') ? { f: v } : { v }; };
  put('E', 0, 'Salary Strat (December Payroll)'); put('J', 0, 'Payroll Tracker');
  put('E', 2, 1500); c[`E${s + 2}`].strike = true; put('F', 2, 'Internet'); c[`F${s + 2}`].strike = true;
  put('E', 21, 10000); put('F', 21, 'Personal Expenses');
  put('J', 2, `=E${s + 2}`); put('K', 2, 'bills budget'); put('J', 5, -200); put('K', 5, 'Electricity');
  put('P', 1, 'Personal Expenses'); put('P', 2, `=E${s + 21}`); put('Q', 2, 'personal expenses budget');
  put('P', 5, -358); put('Q', 5, 'Burger'); put('P', 6, -642); put('Q', 6, 'Shoes');
  put('N', 2, 4000); put('O', 2, 'budget'); put('J', 34, `=SUM(J${s + 2}:J${s + 33})`); put('K', 34, 'Bills Budget Balance'); put('N', 34, `=SUM(N${s + 2}:N${s + 33})`); put('N', 5, -900); put('O', 5, 'MUX Gas'); put('J', 31, -420); put('K', 31, 'Tissue');
  put('P', 32, `=sum(P${s + 36}:P${s + 93})`); put('Q', 32, 'more..');
  put('P', 34, `=SUM(P${s + 2}:P${s + 33})`); put('Q', 34, 'Personal Expenses Budget Balance');
  put('D', 37, '=DATE(2027,1,14)'); put('E', 37, `=D${s + 37} - TODAY()`); put('F', 37, 'days left till next payroll');
  put('E', 39, `=D${s + 37} - TODAY()-1`); put('F', 39, 'days left till next payroll'); put('F', 50, 'December Payroll Received'); put('E', 86, 6600);
  return c;
}
