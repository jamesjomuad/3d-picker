import { buildResultsCollectionEntry } from '@/utils/results-collection';

describe('buildResultsCollectionEntry', () => {
  it('preserves leading zeros and digit order as a string', () => {
    const entry = buildResultsCollectionEntry({
      result: ['0', '0', '7'],
      drawDate: '2026-11-28',
    });

    expect(entry).toMatchObject({
      digits: '007',
      path: [],
      source: { type: 'results', drawDate: '2026-11-28' },
    });
    expect(typeof entry.digits).toBe('string');
    expect(entry).not.toHaveProperty('addedAt');
  });

  it('stores Results draw metadata without inventing coordinates', () => {
    const entry = buildResultsCollectionEntry({
      result: ['1', '2', '3'],
      drawDate: '2026-11-28',
      drawTime: '21:00',
      slot: '9PM',
      gameCode: '3d_lotto_9pm',
      gameName: '3D Lotto',
    });

    expect(entry).toEqual({
      digits: '123',
      path: [],
      source: {
        type: 'results',
        drawDate: '2026-11-28',
        drawTime: '21:00',
        slot: '9PM',
        gameCode: '3d_lotto_9pm',
        gameName: '3D Lotto',
      },
    });
  });

  it('omits empty or non-string metadata values', () => {
    const entry = buildResultsCollectionEntry({
      result: ['0', '4', '2'],
      drawDate: '',
      drawTime: null,
      slot: 5,
      gameCode: '  ',
      gameName: '3D Lotto',
    });

    expect(entry.source).toEqual({ type: 'results', gameName: '3D Lotto' });
  });

  it.each([
    [null],
    [undefined],
    [{}],
    [{ result: [] }],
    [{ result: ['0', '0'] }],
    [{ result: ['0', '0', '0', '0'] }],
    [{ result: ['0', '0', 'x'] }],
    [{ result: '007' }],
  ])('rejects invalid records %p', (record) => {
    expect(buildResultsCollectionEntry(record)).toBeNull();
  });
});
