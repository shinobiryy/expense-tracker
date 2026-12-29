import test from 'node:test';
import assert from 'node:assert/strict';
import * as l from '../logic.js';

test('amounts', () => {
  for (const [t, n] of [['150', 150], ['₱1,250.50', 1250.5], ['.5', .5], ['99.', 99], ['0', null], ['-5', null], ['abc', null], ['1.234', null], ['', null]]) assert.equal(l.parseAmount(t), n, t);
  assert.equal(l.peso(1250.5), '₱1,250.50');
});
test('times and dates', () => {
  assert.equal(l.time24('2:05 PM'), '14:05'); assert.equal(l.time24('12:00 am'), '00:00'); assert.equal(l.time24('14:05:09'), '14:05'); assert.equal(l.time24(''), '');
  assert.equal(l.showTime('00:07'), '12:07 AM'); assert.equal(l.showTime('12:30'), '12:30 PM');
  assert.equal(l.showDate('2026-12-31', '2027-01-01'), 'Yesterday'); assert.equal(l.showDate('odd', '2027-01-01'), 'odd');
});
test('grouping is newest first with totals', () => {
  const g = l.groupByDate([{ date: '2026-01-01', time: '09:00', amount: 1, order: 0 }, { date: '2026-01-02', time: '09:00', amount: 2, order: 1 }, { date: '2026-01-02', time: '09:00', amount: 3, order: 2 }]);
  assert.deepEqual(g.map(x => [x.date, x.total, x.items[0].amount]), [['2026-01-02', 5, 3], ['2026-01-01', 1, 1]]);
});
test('typed choices are remembered once', () => {
  assert.deepEqual(l.choices(['Food'], [{ category: 'food' }, { category: 'Pets' }, { category: 'pets' }], 'category'), ['Food', 'Pets']);
});
test('connect link round trip, only for Apps Script', () => {
  const c = { url: 'https://script.google.com/macros/s/AbC_-1/exec', passcode: 'señor pass' };
  assert.deepEqual(l.readConnectLink(l.connectLink('https://x.io/', c)), c);
  assert.equal(l.readConnectLink(l.connectLink('https://x.io/', { ...c, url: 'https://evil.com/exec' })), null);
  assert.equal(l.readConnectLink('hello'), null);
});
test('the code for another device has no address', () => {
  const c = { url: 'https://script.google.com/macros/s/AbC_-1/exec', passcode: 'señor pass' }, code = l.connectCode(c);
  assert.match(code, /^[\w-]+$/); assert.deepEqual(l.readConnectLink(` ${code}\n`), c); assert.equal(l.readConnectLink(c.url), null);
});
test('a category can get another name on screen', () => {
  const op = add => ({ field: 'names', name: 'Food', add }), one = l.applyOps({}, [op('Personal budget')]);
  assert.deepEqual(l.applyOps(one, []).names, { food: 'Personal budget' }); assert.equal(l.applyOps(one, [op('')]).names, undefined);
  l.labels.of = one.names;
  assert.deepEqual([l.labelOf('food'), l.labelOf('Gas'), l.labelOf(''), l.budgetTitle('Food'), l.budgetTitle('Gas')], ['Personal budget', 'Gas', '', 'Personal budget', 'Gas budget']);
  assert.deepEqual([l.nameTaken('personal BUDGET', l.CATEGORIES), l.nameTaken('food', l.CATEGORIES), l.nameTaken('Food', l.CATEGORIES, 'Food'), l.nameTaken('Pets', l.CATEGORIES)], ['Food', 'Food', undefined, undefined]);
  assert.equal(l.search([{ name: 'Rice', category: 'Food', payment: 'Cash' }], 'personal').length, 1);
  l.labels.of = {};
});
test('commas appear while typing, and the cursor stays in place', () => {
  for (const [t, out] of [['1', '1'], ['1250', '1,250'], ['1,2505', '12,505'], ['1234567.891', '1,234,567.89'], ['12.', '12.'], ['1.2.3', '1.23'], ['007', '7'], ['0.5', '0.5'], ['abc', ''], ['', '']]) assert.equal(l.typeAmount(t).text, out, t);
  assert.deepEqual(l.typeAmount('19,234', 2), { text: '19,234', caret: 2 });
  assert.deepEqual(l.typeAmount('1934', 2), { text: '1,934', caret: 3 });
  assert.equal(l.typeAmount('0123', 4).caret, 3);
});
test('periods and stepping', () => {
  assert.deepEqual(l.period('week', '2026-12-30'), { start: '2026-12-27', end: '2027-01-03' });
  assert.deepEqual(l.period('month', '2026-12-30'), { start: '2026-12-01', end: '2027-01-01' });
  assert.equal(l.shift('month', '2026-03-31', -1), '2026-02-01'); assert.equal(l.shift('day', '2026-12-31', 1), '2027-01-01'); assert.equal(l.shift('year', '2026-05-05', -1), '2025-01-01');
  assert.equal(l.periodName('week', '2026-12-30'), 'Week ending Jan 2, 2027'); assert.equal(l.weekSpan('2026-12-30'), 'Dec 27, 2026 – Jan 2, 2027');
  assert.equal(l.daysSoFar('month', '2026-12-01', '2026-12-28'), 28); assert.equal(l.daysSoFar('month', '2026-11-05', '2026-12-28'), 30);
});
const some = [{ date: '2026-12-05', time: '09:30', amount: 100, category: 'Food' }, { date: '2026-12-05', time: '', amount: 5, category: 'food' }, { date: '2026-12-31', time: '10:00', amount: 50, category: 'Car' }, { date: '2026-11-20', time: '10:00', amount: 70, category: 'Car' }, { date: '2026-11-02', time: '10:00', amount: 30, category: 'Car' }, { date: 'odd', amount: 9 }];
test('chart columns add up to the period', () => {
  for (const [k, n, total] of [['day', 24, 100], ['week', 7, 105], ['month', 31, 155], ['year', 12, 255]]) { const b = l.buckets(k, '2026-12-05', some); assert.equal(b.length, n); assert.equal(l.sum(b.map(x => ({ amount: x.total }))), total, k); }
});
test('breakdown merges case, and a running period is compared to the same point', () => {
  assert.deepEqual(l.breakdown(l.within(some, l.period('month', '2026-12-05')), 'category').map(g => [g.name, g.total]), [['Food', 105], ['Car', 50]]);
  assert.deepEqual(l.previousTotal('month', '2026-12-05', some, new Date(2026, 11, 10)), { total: 30, running: true });
  assert.deepEqual(l.previousTotal('month', '2026-12-05', some, new Date(2027, 1, 1)), { total: 100, running: false });
});
test('axis steps and search', () => {
  assert.deepEqual(l.ticks(1700), [0, 500, 1000, 1500, 2000]); assert.deepEqual(l.ticks(0), [0]); assert.ok(l.ticks(0.03).at(-1) >= 0.03);
  assert.equal(l.search([{ name: 'Lunch', category: 'Food', payment: 'GCash' }], 'food gca').length, 1);
});
test('choices can be added and removed', () => {
  let c = l.applyOps({}, [{ field: 'category', name: 'Food', add: false }, { field: 'category', name: 'Pets ', add: true }]);
  assert.deepEqual(l.choices(['Food', 'Car'], [{ category: 'food' }, { category: 'Gym' }], 'category', c.category), ['Car', 'Pets', 'Gym']);
  c = l.applyOps(c, [{ field: 'category', name: 'food', add: true }, { field: 'category', name: 'PETS', add: false }]);
  assert.deepEqual(l.choices(['Food', 'Car'], [{ category: 'Pets' }], 'category', c.category), ['Food', 'Car']);
});
test('who still has to be paid back', () => {
  assert.deepEqual([{}, { paidBy: 'me' }, { paidBy: 'Nicole' }, { paidBy: 'Nicole', settledDate: '2026-12-29' }].map(l.isOwed), [false, false, true, false]);
});
test('budget months run from the 14th to the 13th', () => {
  assert.deepEqual(l.budgetMonth('2026-12-14'), { start: '2026-12-14', end: '2027-01-14' });
  assert.deepEqual(l.budgetMonth('2027-01-13'), { start: '2026-12-14', end: '2027-01-14' });
  assert.deepEqual(l.budgetMonth('2027-03-13'), { start: '2027-02-14', end: '2027-03-14' });
  assert.equal(l.budgetSpan('2026-12-29'), 'Dec 14, 2026 – Jan 13, 2027');
});
const own = (amount, name = 'food', month = '2026-12-14') => ({ budgets: { [name]: { [month]: amount } } });
test('the Food budget is shared over the days left, and leftovers move to them', () => {
  const e = (date, amount) => ({ date, amount, category: 'Food' }), at = (list, date) => { const { daily, left, days } = l.budgetOf('Food', own(3100), list, date); return [daily, left, days]; };
  assert.deepEqual(at([], '2026-12-14'), [100, 100, 31]);
  assert.deepEqual(at([e('2026-12-14', 40)], '2026-12-14'), [100, 60, 31]); // Today's own spending does not change today's budget.
  assert.deepEqual(at([e('2026-12-14', 40)], '2026-12-15'), [102, 102, 30]); // 60 left over: 2 more for each of 30 days.
  assert.deepEqual(at([e('2026-12-14', 400)], '2026-12-15'), [90, 90, 30]); // 300 too much: 10 less each day.
  assert.deepEqual(at([e('2026-12-13', 999), e('2026-12-20', 3000)], '2027-01-13'), [100, 100, 1]);
  assert.deepEqual(at([e('2026-12-20', 4000), e('2026-12-21', 50)], '2026-12-21'), [0, -50, 24]);
  assert.equal(l.budgetOf('Food', own(3100), [], '2027-02-20').amount, 3100); // Continues.
  assert.equal(l.budgetOf('Food', own(3100), [], '2026-12-13'), null);
  assert.equal(l.budgetOf('Food', { budgets: { food: { '2026-12-14': 3100, '2027-01-14': 0 } } }, [], '2027-02-20'), null);
});
test('an own budget counts only its category, for the whole month', () => {
  const d = '2026-12-29', e = (amount, category, more) => ({ amount, category, date: d, ...more });
  const b = l.budgetOf('Pets', own(1000, 'pets'), [e(300, 'pets'), e(50, 'Food'), e(100, 'Pets', { paidBy: 'Nicole' })], d);
  assert.deepEqual([b.byDay, b.spent, b.monthLeft, b.monthUsed], [false, 300, 700, .3]);
  assert.equal(l.budgetOf('Pets', own(1000, 'pets'), [e(1300, 'Pets')], d).monthLeft, -300);
  assert.equal(l.budgetOf('Pets', {}, [], d), null);
});
test('budgets travel with the lists', () => {
  const op = (name, add) => ({ field: 'budgets', name, add, month: '2026-12-14' }), one = l.applyOps({}, [op('Pets', 500), op('Gas', 'auto')]);
  const two = l.applyOps(one, [{ field: 'category', name: 'Pets', add: true }, { field: 'budget', name: '2026-12-14', add: 5 }, op('Gas', 900)]);
  assert.deepEqual(two.budgets, { pets: { '2026-12-14': 500 }, gas: { '2026-12-14': 900 } }); assert.equal(one.budgets.gas['2026-12-14'], 'auto');
});
test('categories can be added, and the standard ones stay', () => {
  assert.deepEqual(l.categoriesOf({ added: ['Pets', 'food'], removed: ['gas'] }), ['Food', 'Bills', 'Gas', 'Pets']);
  assert.equal(l.inCategory([{ category: 'pets' }, { category: 'Food' }, {}], 'Pets').length, 1); assert.equal(l.inCategory([{}, {}], '').length, 2);
});
const salary = { from: '2026-12-14', end: '2027-01-14', budget: 10000, other: 1000, columns: { P: { budget: 10000, other: 1000, cell: 'P129' }, J: { budget: 9000, other: 6000, cell: 'J129' }, N: { budget: 4000, other: 3000, cell: 'N129' } } };
test('automatic budgets come from the Salary Strat tab', () => {
  const d = '2026-12-29', e = (amount, date, more) => ({ amount, date, category: 'Food', ...more });
  const list = [e(200, '2026-12-20', { logged: 'P1024' }), e(100, d, { waiting: true }), e(999, d, { logged: 'changed by hand' }), e(500, d, { category: 'Bills', logged: 'J101' }), e(70, d, { category: 'gas', waiting: true }), e(5, d, { paidBy: 'Nicole', waiting: true })];
  const b = l.budgetOf('Food', { salary }, list, d);
  assert.deepEqual([b.days, b.daily, b.left, b.spent, b.monthLeft, b.byDay, b.auto], [16, 550, 450, 1300, 8700, true, true]);
  const j = l.budgetOf('Bills', { salary }, list, d); assert.deepEqual([j.monthLeft, j.spent, j.byDay, j.cell], [2500, 6500, false, 'J129']);
  assert.equal(l.budgetOf('Gas', { salary }, list, d).monthLeft, 930);
  assert.equal(l.budgetOf('Food', { salary }, [e(30, '2026-12-20', { paidBy: 'Nicole', settledDate: d, waiting: true })], d).today, 30);
  const next = l.budgetOf('Food', { salary }, [e(50, '2027-01-14', { waiting: true })], '2027-01-14'); assert.deepEqual([next.days, next.spent], [31, 50]);
});
test('an own amount replaces the automatic one, and an older script sends only Food', () => {
  const d = '2026-12-29', { columns, ...older } = salary;
  assert.equal(l.budgetOf('Bills', { salary, ...own(2000, 'bills') }, [], d).amount, 2000); assert.equal(l.budgetOf('Bills', { salary, ...own('auto', 'bills') }, [], d).amount, 9000);
  assert.equal(l.budgetOf('Food', { salary: older }, [], d).amount, 10000); assert.deepEqual(l.budgetOf('Bills', { salary: older }, [], d), { stale: true });
  assert.equal(l.budgetOf('Pets', { salary }, [], d), null); assert.equal(l.budgetOf('Bills', { salary: null }, [], d), null);
});
