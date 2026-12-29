import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeGoogle } from './fake-google.js';
import { fakeSalary, sampleMonth } from './fake-salary.js';

const open = opts => { const s = fakeSalary(sampleMonth(), opts), g = fakeGoogle('test-pass-1', undefined, s); return { s, g, send: (action, data) => JSON.parse(g.post({ passcode: 'test-pass-1', action, ...data })) }; };
const x = (id, name, amount, date = '2026-12-29') => ({ id, date, time: '10:00', name, amount, category: 'Food', payment: 'Cash', paidBy: 'Me' });
const add = (o, ...a) => o.send('add', { expense: x(...a) });

test('logs below the last entry, negative, and reports the budget', () => {
  const o = open();
  assert.equal(add(o, 'a', '7-11', 99.5).logged, 'P102');
  assert.deepEqual([o.s.get('P102'), o.s.get('Q102'), o.s.get('P129')], [-99.5, '7-11', 8900.5]);
  const { salary, rows } = o.send('list');
  assert.deepEqual(salary, { from: '2026-12-14', end: '2027-01-14', budget: 10000, other: 1000, cell: 'P97', columns: { J: { budget: 1500, other: 620, cell: 'J129' }, N: { budget: 4000, other: 900, cell: 'N129' }, P: { budget: 10000, other: 1000, cell: 'P129' } } });
  assert.equal(rows[0].logged, 'P102');
  add(o, 'a', '7-11', 99.5); assert.equal(o.s.get('P103'), ''); // The same one again.
});
test('skips the formula of "more.." and goes on below, until it is full', () => {
  const o = open(); let last;
  for (let i = 0; i < 24; i++) last = add(o, 'n' + i, 'N' + i, 1).logged;
  assert.equal(last, 'P125');
  assert.equal(add(o, 'p', 'P', 1).logged, 'P126'); assert.equal(add(o, 'q', 'Q', 1).logged, 'P132');
  assert.equal(o.s.raw('P127').f, '=sum(P131:P188)');
  assert.equal(o.s.get('P129'), 10000 - 1000 - 26);
});
test('edits and deletes follow, but never touch a cell changed by hand', () => {
  const o = open();
  add(o, 'a', 'Rice', 50); add(o, 'b', 'Milk', 80); add(o, 'c', 'Eggs', 90);
  o.send('update', { expense: x('a', 'Rice 5kg', 250) }); assert.deepEqual([o.s.get('P102'), o.s.get('Q102')], [-250, 'Rice 5kg']);
  o.send('delete', { id: 'b' }); assert.deepEqual([o.s.get('P103'), o.s.get('Q103')], ['', '']);
  o.s.set('P104', -95); // By hand.
  assert.equal(o.send('update', { expense: x('c', 'Eggs', 100) }).logged, 'changed by hand'); assert.equal(o.s.get('P104'), -95);
  o.send('delete', { id: 'c' }); assert.equal(o.s.get('P104'), -95);
  assert.equal(o.send('list').salary.other, 1095);
});
test('finds an entry again after it was moved', () => {
  const o = open(); add(o, 'a', 'Rice', 50);
  o.s.set('P102', ''); o.s.set('Q102', ''); o.s.set('P110', -50); o.s.set('Q110', 'Rice');
  o.send('update', { expense: x('a', 'Rice', 60) }); assert.equal(o.s.get('P110'), -60);
});
const checkNewMonth = s => {
  assert.equal(s.get('E191'), 'Salary Strat (January Payroll)'); assert.equal(s.get('F241'), 'January Payroll Received');
  assert.equal(s.raw('D228').f, '=DATE(2027,2,14)'); assert.equal(s.get('E228'), 31);
  assert.deepEqual(['J196', 'K196', 'P196', 'Q196', 'P228'].map(s.get), ['', '', '', '', '']); assert.deepEqual(['N196', 'O196', 'J222', 'K222'].map(s.get), ['', '', '', '']); assert.equal(s.link, "='Salary Strat'!J226");
  assert.equal(s.raw('P223').f, '=sum(P227:P284)'); assert.equal(s.raw('P193').f, '=E212'); assert.equal(s.get('P225'), 10000);
  assert.equal(s.raw('E193').strike, false); assert.equal(s.raw('F193').strike, false); assert.equal(s.raw('E97').strike, true);
  assert.deepEqual([s.get('P100'), s.get('Q100')], [-358, 'Burger']); // The old month stays complete.
  assert.deepEqual([Math.min(...s.hidden), Math.max(...s.hidden), s.hidden.size], [95, 188, 94]);
};
test('the 14th starts a new month, once', () => {
  const o = open(); add(o, 'a', 'Late', 5, '2027-01-13');
  o.s.today = '2027-01-13'; o.g.run('everyNight'); assert.equal(o.s.get('E191'), '');
  o.s.today = '2027-01-14'; o.g.run('everyNight'); o.g.run('everyNight');
  checkNewMonth(o.s); assert.equal(o.s.get('E287'), '');
  assert.equal(add(o, 'b', 'New', 7, '2027-01-14').logged, 'P195');
  assert.equal(add(o, 'c', 'Old', 8, '2027-01-13').logged, 'P103'); // Synced late: still in its own month.
  const { columns, ...now } = o.send('list').salary; assert.deepEqual(now, { from: '2027-01-14', end: '2027-02-14', budget: 10000, other: 0, cell: 'P193' }); assert.deepEqual(columns.J, { budget: 1500, other: 0, cell: 'J225' });
  o.send('update', { expense: x('b', 'New', 7, '2027-01-12') }); assert.deepEqual([o.s.get('P195'), o.s.get('P104')], ['', -7]);
  o.s.today = '2027-02-14'; o.g.run('everyNight'); assert.equal(o.s.get('E287'), 'Salary Strat (February Payroll)'); assert.equal(o.s.raw('D324').f, '=DATE(2027,3,14)');
});
test('an expense on the 14th starts the month too, also after a missed night and at the end of the tab', () => {
  const o = open({ today: '2027-01-15', maxRows: 200 });
  assert.equal(add(o, 'a', 'First', 5, '2027-01-15').logged, 'P195'); o.send('delete', { id: 'a' }); checkNewMonth(Object.assign(o.s, { today: '2027-01-14' })); assert.equal(o.s.maxRows, 284);
});
test('continues a new month that was interrupted halfway', () => {
  const o = open({ today: '2027-01-14' });
  o.s.api.getSheetByName('Salary Strat').getRange(95, 2, 94, 18).copyTo({ r: 191, c: 2 });
  o.g.run('everyNight'); checkNewMonth(o.s); assert.equal(o.s.get('E287'), '');
});
test('never writes over something, and keeps the expense when Salary Strat is not usable', () => {
  const o = open({ today: '2027-01-14' }); o.s.set('S250', 'my note');
  assert.equal(add(o, 'a', 'Rice', 50, '2027-01-14').logged, 'waiting');
  assert.match(o.send('list').salary.error, /rows 191 to 284/); assert.equal(o.s.hidden.size, 0); assert.equal(o.s.get('E191'), '');
  o.s.set('S250', ''); assert.equal(o.send('list').rows[0].logged, 'P195');
  const b = open(); b.s.set('Q127', 'renamed'); assert.equal(add(b, 'a', 'Rice', 50).ok, true); assert.match(b.send('list').salary.error, /not recognized/);
  b.s.set('Q127', 'more..'); assert.equal(b.send('list').rows[0].logged, 'P102');
});
test('setup only looks, and makes one nightly check', () => {
  const o = open(), before = JSON.stringify([...o.s.cells]); o.g.run('setUpSalaryStrat'); o.g.run('setUpSalaryStrat');
  assert.equal(JSON.stringify([...o.s.cells]), before); assert.deepEqual(o.s.triggers, ['everyNight']); assert.match(o.g.state.log.at(-1), /rows 95 to 188.*P102 .*J101 .*N101 /);
});
test('Bills go to J and Gas to N, and a new category moves the entry', () => {
  const o = open(), y = (id, name, amount, category) => ({ expense: { ...x(id, name, amount), category } });
  assert.equal(o.send('add', y('a', 'Meralco', 2200, 'Bills')).logged, 'J101'); assert.deepEqual([o.s.get('J101'), o.s.get('K101')], [-2200, 'Meralco']);
  assert.equal(o.send('add', y('b', 'Unioil', 300, 'Gas')).logged, 'N101'); assert.deepEqual([o.s.get('N101'), o.s.get('O101')], [-300, 'Unioil']);
  { const { other, columns: c } = o.send('list').salary; assert.equal(other, 1000); assert.deepEqual([c.J.other, c.N.other], [620, 900]); } assert.deepEqual(['P129', 'J129', 'N129'].map(o.s.get), [9000, -1320, 2800]);
  assert.equal(o.send('update', y('b', 'Unioil', 300, 'Food')).logged, 'P102'); assert.deepEqual([o.s.get('N101'), o.s.get('P102')], ['', -300]);
  const refs = []; for (let i = 0; i < 28; i++) refs.push(o.send('add', y('g' + i, 'G' + i, 1, 'Gas')).logged);
  assert.equal(new Set(refs).size, 28); assert.ok(refs.includes('N127') && refs.includes('N99')); assert.ok(refs.every(r => Number(r.slice(1)) <= 127));
});
test('what someone else paid is logged on the day it is settled', () => {
  const o = open(), n = more => ({ expense: { ...x('a', 'Pizza', 500), paidBy: 'Nicole', settledDate: '', settledTime: '', ...more } });
  assert.equal(o.send('add', n()).logged, 'not settled'); o.send('list'); assert.equal(o.s.get('P102'), '');
  assert.equal(o.send('update', n({ amount: 550 })).logged, 'not settled');
  assert.equal(o.send('update', n({ settledDate: '2026-12-30', settledTime: '10:00' })).logged, 'P102'); assert.equal(o.s.get('P102'), -500);
  assert.equal(o.send('update', n()).logged, 'not settled'); assert.deepEqual([o.s.get('P102'), o.s.get('Q102')], ['', '']);
  assert.equal(o.send('update', n({ paidBy: 'Me' })).logged, 'P102'); o.send('update', n());
  o.s.today = '2027-01-15'; assert.equal(o.send('update', n({ settledDate: '2027-01-15' })).logged, 'P195'); assert.equal(o.s.get('P102'), '');
});
test('the link in the main sheet stays when you pointed it elsewhere', () => {
  const o = open({ today: '2027-01-14' }); o.s.link = "='Salary Strat'!J132"; o.g.run('everyNight'); assert.equal(o.s.link, "='Salary Strat'!J132"); assert.equal(o.s.hidden.size, 94);
});
