import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeGoogle } from './fake-google.js';

const expense = { id: 'a1', date: '2026-12-28', time: '14:05', name: '7-11', amount: 99.5, category: 'Food', payment: 'GCash' };
const send = (g, b) => JSON.parse(g.post({ passcode: 'test-pass-1', ...b }));

test('needs the right passcode, and refuses the default one', () => {
  const g = fakeGoogle();
  assert.equal(send(g, { action: 'list', passcode: 'nope' }).ok, false);
  assert.equal(send(fakeGoogle('CHANGE-ME'), { action: 'list', passcode: 'CHANGE-ME' }).ok, false);
  assert.equal(g.state.rows.length, 0);
});
test('adds once, lists, and returns the picture', () => {
  const g = fakeGoogle(), photo = 'data:image/jpeg;base64,/9j/';
  const first = send(g, { action: 'add', expense, photo });
  assert.equal(first.ok, true, first.error);
  assert.equal(send(g, { action: 'add', expense, photo }).photoUrl, first.photoUrl);
  assert.equal(g.state.rows.length, 2);
  assert.equal(g.state.files.size, 1);
  assert.deepEqual(send(g, { action: 'list' }).rows, [{ ...expense, time: '2:05 pm', photoUrl: first.photoUrl, paidBy: '', settledDate: '', settledTime: '', proofUrl: '', logged: '', location: '', split: '' }]);
  assert.equal(send(g, { action: 'photo', id: 'a1' }).photo, photo);
});
test('rejects an incomplete expense', () => {
  assert.equal(send(fakeGoogle(), { action: 'add', expense: { ...expense, amount: 0 } }).ok, false);
});
test('edits the row, and swaps or removes its picture', () => {
  const g = fakeGoogle(), photo = 'data:image/jpeg;base64,/9j/';
  send(g, { action: 'add', expense: { ...expense, id: 'z' } });
  const { photoUrl } = send(g, { action: 'add', expense, photo });
  assert.equal(send(g, { action: 'update', expense: { ...expense, name: '=1+1', amount: 5 } }).photoUrl, photoUrl);
  let row = send(g, { action: 'list' }).rows[1];
  assert.deepEqual([row.id, row.name, row.amount, row.photoUrl], ['a1', '=1+1', 5, photoUrl]);
  const second = send(g, { action: 'update', expense: { ...expense, photoEdit: 'new' }, photo }).photoUrl;
  assert.notEqual(second, photoUrl); assert.equal(g.state.trashed.length, 1);
  assert.equal(send(g, { action: 'update', expense: { ...expense, photoEdit: 'removed' } }).photoUrl, '');
  assert.equal(g.state.trashed.length, 2); assert.equal(g.state.rows.length, 3);
});
test('deletes only the right row, and says when an edited one is gone', () => {
  const g = fakeGoogle();
  for (const id of ['a', 'b', 'c']) send(g, { action: 'add', expense: { ...expense, id } });
  assert.equal(send(g, { action: 'delete', id: 'b' }).ok, true); assert.equal(send(g, { action: 'delete', id: 'b' }).ok, true); assert.equal(send(g, { action: 'delete', id: '' }).ok, true);
  assert.deepEqual(send(g, { action: 'list' }).rows.map(r => r.id), ['a', 'c']);
  assert.equal(send(g, { action: 'update', expense: { ...expense, id: 'b' } }).missing, true);
});
test('rows typed or copied by hand get their own lasting ID', () => {
  const g = fakeGoogle();
  send(g, { action: 'add', expense });
  g.state.rows.push(['2026-12-01', '', 'By hand', 10, '', '', '', ''], [...g.state.rows[1]]);
  const ids = send(g, { action: 'list' }).rows.map(r => r.id);
  assert.equal(new Set(ids).size, 3); assert.equal(ids[0], 'a1'); assert.ok(!ids.some(i => i.startsWith('row-')));
  assert.deepEqual(send(g, { action: 'list' }).rows.map(r => r.id), ids);
});
test('keeps the lists', () => {
  const g = fakeGoogle(), lists = { category: { added: ['Pets'], removed: [] } };
  assert.deepEqual(send(g, { action: 'list' }).lists, {});
  send(g, { action: 'lists', lists }); assert.deepEqual(send(g, { action: 'list' }).lists, lists);
});
test('keeps who paid, when it was settled and the proof', () => {
  const g = fakeGoogle(), photo = 'data:image/jpeg;base64,/9j/', get = () => send(g, { action: 'list' }).rows[0];
  send(g, { action: 'add', expense: { ...expense, paidBy: 'Nicole' }, photo });
  assert.deepEqual([get().paidBy, get().settledDate], ['Nicole', '']);
  const { proofUrl, photoUrl } = send(g, { action: 'update', expense: { ...expense, paidBy: 'Nicole', settledDate: '2026-12-30', settledTime: '16:20', proofEdit: 'new' }, proof: 'data:image/jpeg;base64,/9j/4A==' });
  assert.deepEqual([get().settledDate, get().settledTime, get().proofUrl, get().photoUrl], ['2026-12-30', '4:20 pm', proofUrl, photoUrl]);
  assert.equal(send(g, { action: 'photo', id: 'a1', which: 'proof' }).photo, 'data:image/jpeg;base64,/9j/4A==');
  send(g, { action: 'delete', id: 'a1' }); assert.equal(g.state.trashed.length, 2);
});
test('a sheet from an earlier version gets the new columns once, and own notes on the right survive', () => {
  const g = fakeGoogle();
  g.state.name = 'Expenses';
  g.state.rows.push(['Date', 'Time', 'Expense', 'Amount', 'Category', 'Paid with', 'Photo', 'ID', 'My notes'], ['2026-12-28', '14:05', 'Lunch', 5, 'Food', 'Cash', '', 'x1', 'hello']);
  const row = send(g, { action: 'list' }).rows[0]; send(g, { action: 'list' });
  assert.deepEqual([row.id, row.name, row.paidBy], ['x1', 'Lunch', '']);
  assert.deepEqual(g.state.rows[0].slice(7), ['ID', 'Paid by', 'Settled date', 'Settled time', 'Proof', 'Salary Strat', 'Location', 'Split', 'My notes']); assert.equal(g.state.rows[1][15], 'hello');
});
test('writes where an expense was added, once, and keeps it when the expense is edited', () => {
  const g = fakeGoogle(), get = id => send(g, { action: 'list' }).rows.find(r => r.id === id).location, place = { lat: 14.5995, lng: 120.9842 };
  g.state.maps = () => ({ results: [{ types: ['plus_code'], formatted_address: 'HXXM+QM' }, { types: ['street_address'], formatted_address: '1 Rizal Ave, Manila' }] });
  send(g, { action: 'add', expense }); send(g, { action: 'add', expense: { ...expense, id: 'b' } });
  assert.equal(send(g, { action: 'place', id: 'a1', place }).location, '1 Rizal Ave, Manila');
  assert.match(g.state.link, /query=14\.5995,120\.9842$/); assert.equal(get('b'), '');
  g.state.maps = () => { throw new Error('Used up'); };
  assert.equal(send(g, { action: 'place', id: 'a1', place: { lat: 1, lng: 2 } }).location, '1 Rizal Ave, Manila');
  send(g, { action: 'update', expense: { ...expense, name: 'Lunch' } }); assert.equal(get('a1'), '1 Rizal Ave, Manila');
  assert.equal(send(g, { action: 'place', id: 'b', place }).location, '14.599500, 120.984200');
  assert.equal(send(g, { action: 'place', id: 'gone', place }).missing, true); assert.equal(send(g, { action: 'place', id: 'b', place: {} }).ok, false);
});
test('the sheet of the version before gets only the Split column', () => {
  const g = fakeGoogle(); send(g, { action: 'add', expense });
  g.state.rows.forEach((r, i) => { r.length = 14; r[13] ||= ''; r.push(i ? 'hello' : 'My notes'); });
  send(g, { action: 'list' }); send(g, { action: 'list' });
  assert.deepEqual(g.state.rows[0].slice(11), ['Proof', 'Salary Strat', 'Location', 'Split', 'My notes']); assert.equal(g.state.rows[1][15], 'hello');
});
