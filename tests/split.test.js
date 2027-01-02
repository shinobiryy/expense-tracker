import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeGoogle } from './fake-google.js';
import { chatFacts, counted, finishSplit, iOwe, oweMe, search, shareOf, sharesNow, splitOf, splitText, standing } from '../logic.js';

test('my share or the full amount counts', () => {
  assert.equal(shareOf(100, 3), 33.33); assert.equal(shareOf(.01, 3), .01);
  assert.equal(counted(900, { people: 3, mine: true }), 300); assert.equal(counted(900, { people: 3, mine: false }), 900);
  for (const none of [undefined, { people: 1, mine: true }]) { assert.equal(counted(900, none), 900); assert.equal(splitText(900, none), ''); }
});
test('the text in the sheet can be read back', () => {
  for (const s of [{ people: 3, names: ['Nicole', 'Ana Cruz'], mine: true }, { people: 2, names: [], mine: false }]) {
    assert.deepEqual(splitOf({ amount: counted(1250.5, s), split: splitText(1250.5, s) }), { total: 1250.5, ...s });
  }
  assert.equal(splitText(900, { people: 3, names: [' Nicole, ', '', 'Ana'], mine: true }), '₱900.00 split by 3 with Nicole, Ana, counting my share');
  for (const split of ['', undefined, 'half with Nicole']) assert.equal(splitOf({ amount: 1, split }), null);
});
test('an amount changed in the sheet wins over the old total', () => {
  assert.equal(splitOf({ amount: 200, split: splitText(900, { people: 3, mine: true }) }).total, 600);
  assert.equal(splitOf({ amount: 200, split: splitText(900, { people: 3, mine: false }) }).total, 200);
});
test('a split is found by name', () => {
  const t = { name: 'Dinner', category: 'Food', payment: 'Cash', amount: 300, split: splitText(900, { people: 3, names: ['Nicole'], mine: true }) };
  assert.equal(search([t, { name: 'Gas', amount: 1 }], 'nicole').length, 1);
});
test('the sheet keeps, changes and clears it, and older apps leave it alone', () => {
  const g = fakeGoogle(), send = b => JSON.parse(g.post({ passcode: 'test-pass-1', ...b })), get = () => send({ action: 'list' }).rows[0].split;
  const expense = { id: 'a', date: '2026-12-28', time: '14:05', name: 'Dinner', amount: 300, category: 'Food', payment: 'Cash', split: splitText(900, { people: 3, mine: true }) };
  send({ action: 'add', expense }); assert.equal(get(), expense.split);
  const { split, ...older } = expense; send({ action: 'update', expense: older }); assert.equal(get(), split);
  send({ action: 'update', expense: { ...expense, split: '' } }); assert.equal(get(), '');
});
const dinner = (split, more) => ({ name: 'Dinner', category: 'Food', date: '2027-01-02', amount: counted(900, split), split: splitText(900, split), ...more });
test('who paid back and exact amounts are kept in the same text', () => {
  const s = { people: 4, names: ['Nicole', 'Ana'], mine: true, shares: [1400.5, 300, 99.5], paid: { Ana: '2027-01-02', 'Person 4': '2027-01-03' } };
  const text = splitText(3000, s);
  assert.equal(text, '₱3,000.00 split by 4 with Nicole, Ana, counting my share; their shares: ₱1,400.50, ₱300.00, ₱99.50; paid back: Ana 2027-01-02, Person 4 2027-01-03');
  assert.equal(counted(3000, s), 1200);
  assert.deepEqual(splitOf({ amount: 1200, split: text }), { total: 3000, ...s });
  assert.equal(splitOf({ amount: 1000, split: text }).total, 2800);
  const full = splitText(3000, { ...s, mine: false });
  assert.equal(splitOf({ amount: 100, split: full }).shares, undefined, 'amounts larger than the new total are dropped');
});
test('an expense says who still owes whom, until it is fully settled', () => {
  const s = { people: 3, names: ['Nicole'], mine: true };
  assert.equal(standing({ amount: 5 }), null);
  assert.equal(standing(dinner(s)).text, '2 people owe you ₱600.00');
  assert.equal(standing(dinner({ ...s, paid: { 'Person 3': '2027-01-02' } })).text, 'Nicole owes you ₱300.00');
  assert.deepEqual(standing(dinner({ ...s, paid: { Nicole: '2027-01-02', 'Person 3': '2027-01-02' } })), { done: true, kind: 'done', text: 'Fully settled' });
  const hers = dinner(s, { paidBy: 'Nicole' });
  assert.equal(standing(hers).text, 'You owe Nicole ₱300.00'); assert.equal(standing({ ...hers, settledDate: '2027-01-02' }).done, true); assert.deepEqual(oweMe(hers), []);
  assert.equal(iOwe(dinner({ ...s, mine: false }, { paidBy: 'Nicole' })), 300); assert.equal(iOwe({ amount: 80, paidBy: 'Nicole' }), 80);
  assert.match(chatFacts([dinner(s), dinner(s)], new Date(2027, 0, 2)), /OTHERS STILL OWE THE PERSON.*: Nicole 600\.00, Person 3 600\.00/);
});
test('amounts that were not typed share the rest', () => {
  const o = (name, share = '', paid = '') => ({ name, share, paid }), p = { exact: true, mine: true, own: '250', others: [o(''), o('Nicole', '', '2027-01-02')] };
  assert.deepEqual(sharesNow(p, 900), { own: 250, others: [325, 325], off: 0 });
  assert.deepEqual(sharesNow({ ...p, own: '' }, 100), { own: 33.34, others: [33.33, 33.33], off: 0 });
  assert.deepEqual(finishSplit(p, 900).split, { people: 3, names: ['Nicole'], mine: true, shares: [325, 325], paid: { Nicole: '2027-01-02' } });
  assert.deepEqual(finishSplit({ ...p, exact: false }, 900).split, { people: 3, names: ['Nicole'], mine: true, paid: { Nicole: '2027-01-02' } });
  assert.deepEqual(finishSplit({ ...p, others: [] }, 900).split, { people: 1 });
  assert.match(finishSplit({ ...p, own: '950' }, 900).error, /₱50\.00 more/);
  assert.match(finishSplit({ ...p, others: [o('Ana', '600')] }, 900).error, /₱50\.00 is not assigned/);
  assert.match(finishSplit({ ...p, own: '0' }, 900).error, /share is zero/); assert.equal(finishSplit({ ...p, own: '0', mine: false }, 900).error, undefined);
  assert.match(finishSplit({ ...p, own: '900' }, 900).error, /Everyone needs/);
  assert.match(finishSplit({ ...p, others: [o('Ana'), o('ana ')] }, 900).error, /same name/);
});
test('ticking off a payment changes only that text in the sheet', () => {
  const g = fakeGoogle(), send = b => JSON.parse(g.post({ passcode: 'test-pass-1', ...b })), s = { people: 2, names: ['Nicole'], mine: true }, x = { id: 'a', time: '14:05', payment: 'Cash', ...dinner(s) };
  send({ action: 'add', expense: x }); send({ action: 'update', expense: { ...x, split: splitText(900, { ...s, paid: { Nicole: '2027-01-02' } }) } });
  const row = send({ action: 'list' }).rows[0]; assert.equal(row.amount, 450); assert.equal(standing(row).done, true);
});
