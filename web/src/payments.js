// Groups a month's lists by how they were paid: cash (no card attached), each of
// the user's cards, or another member's card (a shared list paid by its owner).

const listTotal = (list, toBDT) =>
  (list.items || []).reduce((sum, item) => sum + toBDT(item.price || 0, list.currency || 'BDT'), 0);

// Returns [{ key, kind: 'cash'|'card'|'other', card, lists, total }], largest total first.
// `card` is the matching card object, or null for cash, other, or a card not cached yet.
export function summarizePayments(lists, cards, { userId, toBDT }) {
  const cardsById = new Map((cards || []).map(c => [String(c.id), c]));
  const rows = new Map();

  for (const list of lists || []) {
    let row;
    if (!list.card_id) {
      row = { key: 'cash', kind: 'cash', card: null };
    } else if (list.user_id !== undefined && list.user_id !== userId && !cardsById.has(String(list.card_id))) {
      row = { key: 'other', kind: 'other', card: null };
    } else {
      row = { key: `card:${list.card_id}`, kind: 'card', card: cardsById.get(String(list.card_id)) || null };
    }
    const existing = rows.get(row.key) || { ...row, lists: 0, total: 0 };
    existing.lists += 1;
    existing.total += listTotal(list, toBDT);
    rows.set(row.key, existing);
  }

  return [...rows.values()].sort((a, b) => b.total - a.total || b.lists - a.lists);
}
