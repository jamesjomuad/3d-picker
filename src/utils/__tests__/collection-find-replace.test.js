import { previewCollectionReplacement } from '@/utils/collection-find-replace';

const entries = (digits) => digits.map((value, index) => ({ id: String(index), digits: value }));

it('replaces every occurrence while preserving leading zeros and unchanged picks', () => {
  const selected = entries(['123', '111', '101', '012', '456']);
  const preview = previewCollectionReplacement(selected, selected, '1', '4');
  expect(preview.changes.map(({ replacement }) => replacement)).toEqual(['423', '444', '404', '042']);
  expect(preview.unchangedCount).toBe(1);
  expect(preview.conflictCount).toBe(0);
  expect(previewCollectionReplacement(selected, selected, '1', '1')).toMatchObject({
    changes: [], unchangedCount: 5, conflictCount: 0,
  });
});

it('skips occupied and shared batch targets without choosing a winner', () => {
  const selected = entries(['123', '101', '104', '012']);
  const all = [...selected, { id: 'existing', digits: '423' }];
  const preview = previewCollectionReplacement(selected, all, '1', '4');
  expect(preview.changes.map(({ replacement }) => replacement)).toEqual(['042']);
  expect(preview.conflicts.map(({ entry }) => entry.digits)).toEqual(['123', '101', '104']);
  expect(preview.conflictCount).toBe(3);
});
