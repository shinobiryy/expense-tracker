import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeGoogle } from './fake-google.js';
import { chatFacts, fromChat, noSpendPlan } from '../logic.js';

const now = new Date(2026, 11, 29, 15, 30), pay = ['GCash', 'Cash'], cats = ['Food', 'Bills'];
const x = { name: ' Lunch ', amount: 150, category: 'food', payment: 'gcash', date: '2026-12-29', paid_by: 'Me', split_people: 1, split_names: [], count: 'share' };
const answer = o => [200, { steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(o) }] }] }];
const ask = (g, more) => JSON.parse(g.post({ passcode: 'test-pass-1', action: 'chat', messages: [{ role: 'person', text: 'How much today?' }], facts: 'Today: 150.00', categories: cats, payments: pay, ...more }));

test('a prepared expense is checked', () => {
  assert.deepEqual(fromChat(x, now, pay, cats), { name: 'Lunch', amount: 150, date: '2026-12-29', time: '15:30', category: 'Food', payment: 'GCash', paidBy: 'Me', split: { people: 1 } });
  for (const bad of [null, { ...x, name: '' }, { ...x, amount: 0 }, { ...x, amount: 'x' }, { ...x, amount: -5 }]) assert.equal(fromChat(bad, now, pay, cats), null);
  for (const date of ['2027-01-01', '2026-02-31', '']) assert.equal(fromChat({ ...x, date }, now, pay, cats).date, '2026-12-29');
  assert.equal(fromChat({ ...x, date: '2026-12-28' }, now, pay, cats).time, ''); assert.equal(fromChat({ ...x, payment: 'unknown' }, now, pay, cats).payment, '');
  assert.deepEqual(fromChat({ ...x, split_people: 3, split_names: ['Nicole', 'Ana', 'Extra'], count: 'full' }, now, pay, cats).split, { people: 3, names: ['Nicole', 'Ana'], mine: false });
});
test('the facts hold correct totals, and no location', () => {
  const t = { category: 'Food', payment: 'Cash', time: '10:00' };
  const f = chatFacts([{ ...t, name: 'A', amount: 100.1, date: '2026-12-29', location: 'Secret street' }, { ...t, name: 'B | C\nD', amount: 200.2, date: '2026-12-28', paidBy: 'Nicole' }, { ...t, name: 'E', amount: 50, date: '2026-11-30' }], now, ['Food: 1']);
  assert.match(f, /Today: 100\.10 in 1/); assert.match(f, /This week: 300\.30 in 2/); assert.match(f, /December 2026 \(this month\): 300\.30/); assert.match(f, /November 2026: 50\.00/);
  assert.match(f, /Nicole 200\.20/); assert.match(f, /\| B C D \|/); assert.doesNotMatch(f, /Secret/);
});
test('the no-spend plan shares what is left over the days that remain', () => {
  const plan = noSpendPlan({ monthLeft: 3000, days: 10, today: 0 });
  assert.match(plan, /starting today/); assert.match(plan, /: 0 days: 300\.00 per day for 10 days; /); assert.match(plan, /; 2 days: 375\.00 per day for 8 days; 3 days: 428\.57 per day for 7 days; /); assert.match(plan, /; 9 days: 3000\.00 per day for 1 days$/);
  assert.match(noSpendPlan({ monthLeft: 2700, days: 10, today: 300 }), /starting tomorrow.*: 0 days: 300\.00 per day for 9 days/);
  assert.equal(noSpendPlan({ monthLeft: -5, days: 10, today: 0 }), ''); assert.equal(noSpendPlan({ monthLeft: 50, days: 1, today: 10 }), '');
});
test('the script asks Gemini with the same key, and saves nothing', () => {
  const g = fakeGoogle('test-pass-1', undefined, null, 'k'); let sent, options;
  g.state.gemini = (p, o) => { sent = p; options = o; return answer({ reply: 'P150', expenses: [] }); };
  assert.deepEqual(ask(g).answer, { reply: 'P150', expenses: [] });
  assert.match(sent.input[0].text, /FACTS\nToday: 150\.00[^]*Person: How much today\?/); assert.equal(options.headers['x-goog-api-key'], 'k'); assert.equal(sent.store, false);
  assert.equal(g.state.rows.length, 0);
  assert.match(ask(g, { messages: [] }).error, /no question/); assert.match(ask(g, { passcode: 'no' }).error, /passcode/); assert.match(ask(fakeGoogle()).error, /not set up/);
  g.state.gemini = () => [429, '']; assert.match(ask(g).error, /free limit/);
});
