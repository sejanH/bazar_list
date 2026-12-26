// Cards screen list (first Preact component). Markup and classes match the
// previous string-built version in index.html so the existing CSS applies.
import { h, render } from 'preact';
import htm from 'htm';

const html = htm.bind(h);

const isTemp = (id) => typeof id === 'string' && id.startsWith('temp_');

function Icon({ name }) {
  return html`<i data-lucide=${name} size="16"></i>`;
}

function CardRow({ card, brandMarkup, maskedLabel, onEdit, onDelete }) {
  return html`
    <div class="list-card">
      <span style="display: contents" dangerouslySetInnerHTML=${{ __html: brandMarkup(card.brand) }}></span>
      <div class="list-card-content">
        <div class="list-title">
          ${card.name || 'Payment Card'}
          ${isTemp(card.id) && html` <span class="pending-sync-badge">⏳</span>`}
        </div>
        <div class="list-info">
          <span>${maskedLabel(card)}</span>
          <span>Select a currency when attaching to a list</span>
        </div>
      </div>
      <div class="item-actions-row">
        <button class="icon-btn" onClick=${() => onEdit(String(card.id))} title="Edit Card"><${Icon} name="edit-3" /></button>
        <button class="icon-btn" onClick=${() => onDelete(String(card.id))} title="Delete Card"><${Icon} name="trash-2" /></button>
      </div>
    </div>
  `;
}

export function CardsList({ cards, ...helpers }) {
  if (!cards.length) {
    return html`
      <div class="empty-view">
        <i data-lucide="credit-card" size="48"></i>
        <p>No payment cards yet</p>
        <p style="font-size: 0.8rem; margin-top: 8px;">Tap + to add a card</p>
      </div>
    `;
  }
  return cards.map((card) => html`<${CardRow} key=${card.id} card=${card} ...${helpers} />`);
}

// Lucide swaps <i data-lucide> for <svg> in place, under nodes Preact owns, so
// unmount first and render fresh instead of diffing against mutated DOM.
export function renderCardsList(container, props) {
  render(null, container);
  render(h(CardsList, props), container);
  if (typeof window !== 'undefined' && window.lucide) window.lucide.createIcons();
}
