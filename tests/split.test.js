import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeGoogle } from './fake-google.js';
import { counted, search, shareOf, splitOf, splitText } from '../logic.js';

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
