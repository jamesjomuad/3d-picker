import { parseCollectionImport, previewCollectionImport } from '@/utils/collection-import';

describe('Collection text import', () => {
  it('extracts the ten combinations from the example', () => {
    const text = `Normal    618 · 612 · 318 · 682
Zeros     601 · 680 · 310
Doubles   611 · 911 · 668`;
    expect(parseCollectionImport(text)).toEqual({
      combinations: ['618', '612', '318', '682', '601', '680', '310', '611', '911', '668'],
      duplicateCount: 0,
      ignoredCount: 0,
    });
  });

  it('accepts separators, labels and leading zeros, and counts repeated picks', () => {
    const result = parseCollectionImport('Labels: 007 · 012,000 123\t456\n789;321|654 . 007');
    expect(result.combinations).toEqual(['007', '012', '000', '123', '456', '789', '321', '654']);
    expect(result.duplicateCount).toBe(1);
    expect(result.ignoredCount).toBe(0);
  });

  it('ignores malformed numeric tokens and never extracts parts of decimals or longer numbers', () => {
    const result = parseCollectionImport('1234 12 1.234 123.456 .789 123..456 abc123 123abc 999. 000');
    expect(result.combinations).toEqual(['999', '000']);
    expect(result.ignoredCount).toBe(8);
    expect(parseCollectionImport(' \n labels !')).toEqual({
      combinations: [], duplicateCount: 0, ignoredCount: 0,
    });
  });

  it('reports distinct existing picks in active and Trash separately from text duplicates', () => {
    const parsed = parseCollectionImport('007 012 007 000');
    expect(previewCollectionImport(parsed, [{ digits: '007' }], [{ digits: '000' }])).toMatchObject({
      duplicateCount: 1,
      existingCount: 2,
      newCombinations: ['012'],
    });
  });
});
