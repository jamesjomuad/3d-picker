import {
  combinationsMatch,
  isAtLeastAsNew,
  pickLatestMatch,
} from '@/utils/collection-match';

describe('combinationsMatch', () => {
  const cases = [
    ['123', '321', true],
    ['123', '213', true],
    ['112', '121', true],
    ['112', '122', false],
    ['007', '700', true],
    ['007', '070', true],
    ['007', '770', false],
    ['123', '123', true],
    ['123', '124', false],
    ['12', '123', false],
    ['0', '0', true],
    ['0', '00', false],
  ];

  it.each(cases)('matches %s against %s as %s', (a, b, expected) => {
    expect(combinationsMatch(a, b)).toBe(expected);
    expect(combinationsMatch(b, a)).toBe(expected);
  });

  it('rejects empty or non-digit input', () => {
    expect(combinationsMatch('', '123')).toBe(false);
    expect(combinationsMatch('123', '')).toBe(false);
    expect(combinationsMatch('12a', 'a12')).toBe(false);
    expect(combinationsMatch(null, '123')).toBe(false);
    expect(combinationsMatch('123', undefined)).toBe(false);
  });
});

describe('pickLatestMatch', () => {
  it('returns null for no candidates', () => {
    expect(pickLatestMatch([])).toBeNull();
  });

  it('picks the newest draw_date, breaking ties by id', () => {
    const latest = pickLatestMatch([
      { id: 'v2-source-1', numbers: '123', drawDate: '2026-11-01' },
      { id: 'v2-source-3', numbers: '321', drawDate: '2026-11-27' },
      { id: 'v2-source-2', numbers: '231', drawDate: '2026-11-10' },
    ]);
    expect(latest.id).toBe('v2-source-3');
  });

  it('breaks same-date ties by id descending', () => {
    const latest = pickLatestMatch([
      { id: 'v2-source-1', numbers: '123', drawDate: '2026-11-27' },
      { id: 'v2-source-9', numbers: '321', drawDate: '2026-11-27' },
    ]);
    expect(latest.id).toBe('v2-source-9');
  });
});

describe('isAtLeastAsNew', () => {
  const current = { id: 'v2-source-9', drawDate: '2026-11-27' };

  it('accepts a newer draw date', () => {
    expect(isAtLeastAsNew(current, { id: 'v2-source-1', drawDate: '2026-11-28' })).toBe(true);
  });

  it('rejects an older draw date', () => {
    expect(isAtLeastAsNew(current, { id: 'v2-source-9', drawDate: '2026-11-26' })).toBe(false);
  });

  it('breaks same-date ties by id', () => {
    expect(isAtLeastAsNew(current, { id: 'v2-source-9', drawDate: '2026-11-27' })).toBe(true);
    expect(isAtLeastAsNew(current, { id: 'v2-source-1', drawDate: '2026-11-27' })).toBe(false);
  });
});
