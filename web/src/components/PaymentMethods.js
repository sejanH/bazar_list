// Summary screen "Payment Methods" section: cash vs each card for the month.
// Rows come from summarizePayments(); classes reuse the trip-breakdown styles.
import { h, render } from 'preact';
import htm from 'htm';

const html = htm.bind(h);

const plural = (n) => `${n} ${n === 1 ? 'list' : 'lists'}`;

function MethodLabel({ row, brandMarkup, maskedLabel }) {
  if (row.kind === 'cash') {
    return html`<i data-lucide="banknote" size="16" class="text-primary"></i> Cash`;
  }
  if (row.kind === 'other') {
    return html`<i data-lucide="users" size="16" class="text-primary"></i> Other member's card`;
  }
  if (!row.card) {
    return html`<span style="display: contents" dangerouslySetInnerHTML=${{ __html: brandMarkup('other') }}></span> Card`;
  }
  return html`
    <span style="display: contents" dangerouslySetInnerHTML=${{ __html: brandMarkup(row.card.brand) }}></span>
    ${row.card.name || 'Payment Card'} · ${maskedLabel(row.card)}
  `;
}

export function PaymentMethods({ rows, brandMarkup, maskedLabel, formatMoney }) {
  if (!rows.length) {
    return html`
      <div style="text-align: center; padding: 20px; color: var(--text-dim); font-size: 0.85rem;">
        No lists this month
      </div>
    `;
  }
  const grandTotal = rows.reduce((sum, r) => sum + r.total, 0);
  return rows.map((row) => {
    const percent = grandTotal > 0 ? Math.round((row.total / grandTotal) * 100) : 0;
    return html`
      <div class="trip-breakdown-row" key=${row.key}>
        <div class="trip-row-top">
          <span class="trip-row-name" style="display: flex; align-items: center; gap: 8px;">
            <${MethodLabel} row=${row} brandMarkup=${brandMarkup} maskedLabel=${maskedLabel} />
          </span>
          <span class="trip-row-price">${formatMoney(row.total)}</span>
        </div>
        <div class="progress-bar-container" style="margin: 4px 0 6px 0; height: 4px;">
          <div class="progress-bar-fill" style=${`width: ${percent}%; background: var(--primary);`}></div>
        </div>
        <div class="trip-row-bottom">
          <span>${plural(row.lists)}</span>
          <span>${percent}%</span>
        </div>
      </div>
    `;
  });
}

// Unmount first: lucide replaces <i data-lucide> nodes that Preact owns.
export function renderPaymentMethods(container, props) {
  render(null, container);
  render(h(PaymentMethods, props), container);
  if (typeof window !== 'undefined' && window.lucide) window.lucide.createIcons();
}
