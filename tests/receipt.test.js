import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeGoogle } from './fake-google.js';
import { dayNote, fromReceipt } from '../logic.js';

const photo = 'data:image/jpeg;base64,/9j/', now = new Date(2026, 11, 29, 15, 30), pay = ['GCash', 'Cash'];
const read = { is_receipt: true, store: 'Jollibee', item_count: 3, item: '', total: 1250.5, date: '2026-12-27', time: '12:10', category: 'Food', payment: 'Cash' };
const answer = o => [200, { status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(o) }] }] }];
const ask = (g, more) => JSON.parse(g.post({ passcode: 'test-pass-1', action: 'receipt', photo, today: '2026-12-29', categories: ['Food'], payments: pay, ...more }));
const google = () => fakeGoogle('test-pass-1', undefined, null, 'k');

test('many items use the store, one item uses its description', () => {
  assert.deepEqual(fromReceipt(read, now, pay), { name: 'Jollibee', amount: '1,250.50', date: '2026-12-27', time: '12:10', category: 'Food', payment: 'Cash', unsure: [] });
  assert.equal(fromReceipt({ ...read, item_count: 1, item: ' Chicken  Joy ' }, now, pay).name, 'Chicken Joy');
  assert.equal(fromReceipt({ ...read, item_count: 1 }, now, pay).name, 'Jollibee');
  assert.equal(fromReceipt({ ...read, total: 300 }, now, pay).amount, '300');
});
test('says what the receipt did not show, and refuses impossible answers', () => {
  const r = fromReceipt({ is_receipt: true, store: '', item_count: 0, item: '', total: 0, date: '', time: '', category: 'unknown', payment: 'unknown' }, now, pay);
  assert.deepEqual(r, { name: '', amount: '', date: '2026-12-29', time: '15:30', category: '', payment: '', unsure: ['name', 'amount', 'date', 'category', 'payment'] });
  for (const date of ['2027-01-01', '2026-02-31', '12/27/2026', null]) assert.deepEqual(fromReceipt({ ...read, date }, now, pay).unsure, ['date']);
  assert.equal(fromReceipt({ ...read, time: '25:00' }, now, pay).time, '');
});
test('says what a day means for the totals', () => {
  assert.match(dayNote('2026-12-29', '2026-12-29'), /today’s spending and this/);
  for (const d of ['2026-12-14', '2026-12-28']) assert.match(dayNote(d, '2026-12-29'), /not in today/);
  for (const d of ['2026-12-13', '2026-11-09']) assert.match(dayNote(d, '2026-12-29'), /Won’t count/);
  assert.match(dayNote('2026-12-20', '2027-01-05'), /not in today/);
});
test('the script sends the picture without storing it, and returns the answer without saving anything', () => {
  const g = google(); let sent, options;
  g.state.gemini = (p, o) => { sent = p; options = o; return answer(read); };
  assert.deepEqual(ask(g).receipt, read);
  assert.deepEqual(sent.input[0], { type: 'image', data: '/9j/', mime_type: 'image/jpeg' });
  assert.equal(sent.store, false); assert.equal(options.headers['x-goog-api-key'], 'k');
  assert.deepEqual(sent.response_format.schema.properties.payment.enum, ['GCash', 'Cash', 'unknown']);
  assert.equal(g.state.rows.length, 0); assert.equal(g.state.files.size, 0);
});
test('needs the passcode, a key and a picture', () => {
  const g = google(); g.state.gemini = () => assert.fail('must not be asked');
  assert.match(ask(g, { passcode: 'nope' }).error, /passcode/);
  assert.match(ask(g, { photo: '' }).error, /no picture/);
  assert.match(ask(fakeGoogle()).error, /not set up/);
});
test('asks the second model when the first is used up, and explains problems', () => {
  const g = google(), asked = [];
  g.state.gemini = p => { asked.push(p.model); return asked.length === 1 ? [429, ''] : answer(read); };
  assert.equal(ask(g).ok, true); assert.equal(new Set(asked).size, 2);
  g.state.gemini = () => [429, '']; assert.match(ask(g).error, /free limit/);
  g.state.gemini = () => [503, '']; assert.match(ask(g).error, /busy/);
  let n = 0; g.state.gemini = () => { n++; return [403, '']; }; assert.match(ask(g).error, /key/); assert.equal(n, 1);
  g.state.gemini = () => [200, { steps: [] }]; assert.match(ask(g).error, /could not be used/);
});
