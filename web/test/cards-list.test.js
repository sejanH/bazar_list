// Cards screen list, rendered with Preact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { CardsList } from '../src/components/CardsList.js';

const props = (cards) => ({
  cards,
  brandMarkup: (brand) => `<span class="card-brand ${brand}">B</span>`,
  maskedLabel: (card) => `•••• ${card.last4 || '0000'}`,
  onEdit: () => {},
  onDelete: () => {},
});
const render = (cards) => renderToString(h(CardsList, props(cards)));

test('empty cards shows empty state', () => {
  const html = render([]);
  assert.ok(html.includes('No payment cards yet'));
  assert.ok(html.includes('Tap + to add a card'));
});

test('card row shows name and masked label', () => {
  const html = render([{ id: 1, name: 'Visa Gold', brand: 'visa', last4: '4242' }]);
  assert.ok(html.includes('Visa Gold'));
  assert.ok(html.includes('•••• 4242'));
  assert.ok(html.includes('class="card-brand visa"'), 'brand markup injected');
  assert.ok(html.includes('Select a currency when attaching to a list'));
});

test('temp card shows pending badge', () => {
  assert.ok(render([{ id: 'temp_card_1', name: 'New' }]).includes('pending-sync-badge'));
  assert.ok(!render([{ id: 5, name: 'Synced' }]).includes('pending-sync-badge'));
});

test('card name is escaped', () => {
  const html = render([{ id: 1, name: '<b>x</b>' }]);
  assert.ok(html.includes('&lt;b>x&lt;/b>'));
  assert.ok(!html.includes('<b>x</b>'));
});

test('missing name falls back', () => {
  assert.ok(render([{ id: 1 }]).includes('Payment Card'));
});
