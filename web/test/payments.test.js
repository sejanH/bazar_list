// Payment-method breakdown for the Summary screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizePayments } from '../src/payments.js';

const ME = 1;
const toBDT = (amount, currency) => (currency === 'USD' ? amount * 120 : amount);
const cards = [
  { id: 7, name: 'Visa Gold', brand: 'visa', last4: '4242' },
  { id: 9, name: 'City Debit', brand: 'other', last4: '1111' },
];
const list = (id, card_id, prices, extra = {}) => ({
  id, user_id: ME, card_id, currency: 'BDT', items: prices.map(price => ({ price })), ...extra,
});
const run = (lists, c = cards) => summarizePayments(lists, c, { userId: ME, toBDT });

test('lists without a card count as cash', () => {
  const rows = run([list(1, null, [100]), list(2, undefined, [50]), list(3, 0, [25])]);
  assert.deepEqual(rows, [{ key: 'cash', kind: 'cash', card: null, lists: 3, total: 175 }]);
});

test('each card gets its own row with list count and total', () => {
  const rows = run([list(1, 7, [100, 20]), list(2, 7, [30]), list(3, 9, [10])]);
  assert.deepEqual(rows.map(r => [r.key, r.kind, r.card && r.card.name, r.lists, r.total]), [
    ['card:7', 'card', 'Visa Gold', 2, 150],
    ['card:9', 'card', 'City Debit', 1, 10],
  ]);
});

test('rows are sorted by total, largest first', () => {
  const rows = run([list(1, null, [10]), list(2, 7, [500]), list(3, 9, [80])]);
  assert.deepEqual(rows.map(r => r.key), ['card:7', 'card:9', 'cash']);
});

test('USD lists are converted to BDT', () => {
  const rows = run([list(1, 7, [10], { currency: 'USD' })]);
  assert.equal(rows[0].total, 1200);
});

test('a list with no items still counts as a list', () => {
  const rows = run([list(1, null, [])]);
  assert.deepEqual(rows, [{ key: 'cash', kind: 'cash', card: null, lists: 1, total: 0 }]);
});

test('card id given as a string still matches the card', () => {
  const rows = run([list(1, '7', [5])]);
  assert.equal(rows[0].key, 'card:7');
  assert.equal(rows[0].card.name, 'Visa Gold');
});

test("a shared list paid with another member's card is grouped as other member's card", () => {
  const rows = run([list(1, 55, [40], { user_id: 2 }), list(2, 56, [60], { user_id: 3 })]);
  assert.deepEqual(rows, [{ key: 'other', kind: 'other', card: null, lists: 2, total: 100 }]);
});

test('own list with a card not in the local cache is shown as an unnamed card', () => {
  const rows = run([list(1, 42, [15])], []);
  assert.deepEqual(rows, [{ key: 'card:42', kind: 'card', card: null, lists: 1, total: 15 }]);
});

test('no lists gives no rows', () => {
  assert.deepEqual(run([]), []);
});
