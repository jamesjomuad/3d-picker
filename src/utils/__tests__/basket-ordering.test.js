import {
  flattenBasketSections,
  orderBasketEntries,
  reorderVisibleBasketEntries,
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

describe('Collection manual ordering', () => {
  it('keeps date groups fixed and puts new entries before saved manual positions', () => {
    const entries = [
      makeEntry('today-new', stamp(24, 18)),
      makeEntry('today-old', stamp(24, 8)),
      makeEntry('yesterday', stamp(23, 12)),
    ];
    const orderByGroup = {
      [groupBasketEntries(entries)[0].key]: ['today-old'],
    };

    expect(orderBasketEntries(entries, orderByGroup).map((entry) => entry.id)).toEqual([
      'today-new',
      'today-old',
      'yesterday',
    ]);
    expect(orderBasketEntries(entries, orderByGroup)[0].addedAt).toBe(stamp(24, 18));
  });

  it('reorders visible slots without moving hidden entries', () => {
    const hidden = makeEntry('hidden', stamp(24, 12), { isFavorite: true });
    const entries = [
      makeEntry('first', stamp(24, 18), { match: { resultId: 'match-1' } }),
      hidden,
      makeEntry('last', stamp(24, 8)),
      makeEntry('other-day', stamp(23, 12)),
    ];

    const nextOrder = reorderVisibleBasketEntries({
      allEntries: entries,
      currentVisibleIds: ['first', 'last'],
      reorderedVisibleIds: ['last', 'first'],
      orderByGroup: {},
    });

    expect(nextOrder[groupBasketEntries(entries)[0].key]).toEqual([
      'last',
      'hidden',
      'first',
    ]);
    expect(hidden.isFavorite).toBe(true);
    expect(entries[0].match).toEqual({ resultId: 'match-1' });
  });

  it('rejects cross-date moves and invalid visible lists', () => {
    const entries = [
      makeEntry('today', stamp(24, 12)),
      makeEntry('yesterday', stamp(23, 12)),
    ];
    expect(reorderVisibleBasketEntries({
      allEntries: entries,
      currentVisibleIds: ['today', 'yesterday'],
      reorderedVisibleIds: ['yesterday', 'today'],
      orderByGroup: {},
    })).toBeNull();
    expect(reorderVisibleBasketEntries({
      allEntries: entries,
      currentVisibleIds: ['today'],
      reorderedVisibleIds: ['today', 'today'],
      orderByGroup: {},
    })).toBeNull();
  });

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
