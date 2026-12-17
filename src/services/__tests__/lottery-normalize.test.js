import { formatCombination, getRecordStatus } from '../lottery-normalize';

describe('formatCombination', () => {
  it('joins digit arrays without losing leading zeros', () => {
    expect(formatCombination(['0', '0', '7'])).toBe('007');
    expect(formatCombination(null)).toBe('');
  });
});

describe('getRecordStatus', () => {
  it('returns the status based on the record metadata', () => {
    expect(getRecordStatus({ conflict: true })).toBe('Conflicting');
    expect(getRecordStatus({ provisional: true })).toBe('Provisional');
    expect(getRecordStatus({ isManuallyEntered: true })).toBe('Manual entry');
    expect(getRecordStatus({ lastVerifiedAt: '2026-11-27T00:00:00.000Z' })).toBe('Verified');
    expect(getRecordStatus({ provisional: false })).toBe('Pending verification');
  });
});
