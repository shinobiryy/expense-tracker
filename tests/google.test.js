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
  assert.deepEqual(send(g, { action: 'list' }).rows, [{ ...expense, time: '2:05 pm', photoUrl: first.photoUrl }]);
  assert.equal(send(g, { action: 'photo', id: 'a1' }).photo, photo);
});
test('rejects an incomplete expense', () => {
  assert.equal(send(fakeGoogle(), { action: 'add', expense: { ...expense, amount: 0 } }).ok, false);
});
