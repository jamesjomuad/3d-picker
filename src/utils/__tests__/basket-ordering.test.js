import {
  flattenBasketSections,
} from '@/utils/basket-ordering';
import { groupBasketEntries } from '@/utils/basket-grouping';

const stamp = (day, hour) => new Date(2026, 11, day, hour).toISOString();
const makeEntry = (id, addedAt, extra = {}) => ({
  id,
  digits: id.slice(-3),
  addedAt,
  path: [{ row: 0, column: 0 }],
  ...extra,
});

describe('Collection section flattening', () => {
  it('flattens grouped sections into virtualized rows with group boundaries', () => {
    const entries = [
      makeEntry('first', stamp(24, 18)),
      makeEntry('second', stamp(24, 8)),
      makeEntry('third', stamp(23, 12)),
    ];
    const rows = flattenBasketSections(groupBasketEntries(entries));

    expect(rows.map((row) => row.entry.id)).toEqual(['first', 'second', 'third']);
    expect(rows.map((row) => row.section.blockIndex)).toEqual([0, 1, 0]);
    expect(rows.map((row) => row.section.isLastBlock)).toEqual([false, true, true]);
    expect(rows[0].section.groupEntries).toHaveLength(2);
  });
});
