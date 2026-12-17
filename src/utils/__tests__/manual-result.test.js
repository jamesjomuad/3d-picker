import { getTodayInManila } from '@/utils/results-history';
import { validateManualResultInput } from '../manual-result';

describe('manual result validation', () => {
  it.each(['2PM', '5PM', '9PM'])('accepts a valid %s draw with leading zeros', (slot) => {
    expect(validateManualResultInput({
      drawDate: '2026-11-27',
      slot,
      result: '007',
    })).toEqual({ valid: true, error: null, digits: '007' });
  });

  it.each(['', '12', '1234', '1a3', ' 07'])('rejects invalid result digits: %s', (result) => {
    expect(validateManualResultInput({
      drawDate: '2026-11-27',
      slot: '2PM',
      result,
    }).valid).toBe(false);
  });

  it('rejects invalid dates and schedules', () => {
    expect(validateManualResultInput({
      drawDate: '2026-02-30',
      slot: '2PM',
      result: '123',
    })).toMatchObject({ valid: false, error: 'Select a valid draw date.' });
    expect(validateManualResultInput({
      drawDate: '2026-02-28',
      slot: 'morning',
      result: '123',
    })).toMatchObject({ valid: false, error: 'Select a draw schedule.' });
  });

  it('uses the Asia/Manila calendar date even before UTC midnight', () => {
    expect(getTodayInManila('2026-11-27T16:30:00.000Z')).toBe('2026-11-28');
  });
});
