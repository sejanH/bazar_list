// Summary screen "Payment Methods" section, rendered with Preact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { PaymentMethods } from '../src/components/PaymentMethods.js';

const render = (rows) => renderToString(h(PaymentMethods, {
  rows,
  brandMarkup: (brand) => `<span class="card-brand ${brand}">B</span>`,
  maskedLabel: (card) => `•••• ${card.last4}`,
  formatMoney: (n) => `৳${n.toFixed(2)}`,
}));

const visa = { id: 7, name: 'Visa Gold', brand: 'visa', last4: '4242' };

test('no rows shows an empty message', () => {
  assert.ok(render([]).includes('No lists this month'));
});

test('cash row shows label, list count, total and share', () => {
  const html = render([
    { key: 'cash', kind: 'cash', card: null, lists: 5, total: 300 },
    { key: 'card:7', kind: 'card', card: visa, lists: 1, total: 100 },
  ]);
  assert.ok(html.includes('Cash'));
  assert.ok(html.includes('5 lists'));
  assert.ok(html.includes('৳300.00'));
  assert.ok(html.includes('75%'));
  assert.ok(html.includes('width: 75%'), 'share bar');
});

test('card row shows brand, name and masked number', () => {
  const html = render([{ key: 'card:7', kind: 'card', card: visa, lists: 1, total: 100 }]);
  assert.ok(html.includes('class="card-brand visa"'));
  assert.ok(html.includes('Visa Gold'));
  assert.ok(html.includes('•••• 4242'));
  assert.ok(html.includes('1 list'));
  assert.ok(!html.includes('1 lists'));
});

test("other member's card and uncached card get readable labels", () => {
  const html = render([
    { key: 'other', kind: 'other', card: null, lists: 2, total: 50 },
    { key: 'card:42', kind: 'card', card: null, lists: 1, total: 50 },
  ]);
  assert.ok(html.includes("Other member's card"));
  assert.ok(html.includes('Card'));
});

test('zero spend shows 0% instead of NaN', () => {
  const html = render([{ key: 'cash', kind: 'cash', card: null, lists: 1, total: 0 }]);
  assert.ok(html.includes('0%'));
  assert.ok(!html.includes('NaN'));
});

test('card name is escaped', () => {
  const html = render([{ key: 'card:7', kind: 'card', card: { ...visa, name: '<b>x</b>' }, lists: 1, total: 1 }]);
  assert.ok(!html.includes('<b>x</b>'));
});
