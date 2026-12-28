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
test('commas appear while typing, and the cursor stays in place', () => {
  for (const [t, out] of [['1', '1'], ['1250', '1,250'], ['1,2505', '12,505'], ['1234567.891', '1,234,567.89'], ['12.', '12.'], ['1.2.3', '1.23'], ['007', '7'], ['0.5', '0.5'], ['abc', ''], ['', '']]) assert.equal(l.typeAmount(t).text, out, t);
  assert.deepEqual(l.typeAmount('19,234', 2), { text: '19,234', caret: 2 });
  assert.deepEqual(l.typeAmount('1934', 2), { text: '1,934', caret: 3 });
  assert.equal(l.typeAmount('0123', 4).caret, 3);
});
