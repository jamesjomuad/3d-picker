import { RESULTS_WEBHOOK_URL, RESULTS_WEBHOOK_URLS } from '@/constants/lottery';
import {
  fetchWebhookResults,
  isAbortError,
  normalizeWebhookResults,
  ResultsWebhookError,
} from '../lottery-webhook';

function jsonResponse(payload, { ok = true, status = 200 } = {}) {
  return { ok, status, json: jest.fn(async () => payload) };
}

const webhookRow = {
  date: '2026-12-16T00:00:00.000000Z',
  draw_2pm: '015',
  draw_5pm: '424',
  draw_9pm: '703',
  jackpot: '₱4.5K',
  source: 'lottobalita',
};

beforeEach(() => {
  global.fetch = jest.fn();
});

afterEach(() => {
  delete global.fetch;
});

describe('normalizeWebhookResults', () => {
  it('maps each draw slot and preserves leading zeroes', () => {
    const snapshot = normalizeWebhookResults([webhookRow], '2026-12-17T00:00:00.000Z');

    expect(snapshot.records).toHaveLength(3);
    expect(snapshot.records[0]).toMatchObject({
      drawDate: '2026-12-16',
      slot: '2PM',
      gameCode: '3d_lotto_2pm',
      result: ['0', '1', '5'],
      jackpot: 4500,
      currency: 'PHP',
      fetchedAt: '2026-12-17T00:00:00.000Z',
    });
    expect(snapshot.records[1].result).toEqual(['4', '2', '4']);
    expect(snapshot.records[2].slot).toBe('9PM');
    expect(snapshot.records[0].id).toBe(
      'v2-composite-3d_lotto_2pm|2026-12-16|2pm|14:00:00'
    );
  });

  it('skips absent or malformed individual slots but rejects snapshots with no valid draws', () => {
    expect(normalizeWebhookResults([{
      ...webhookRow,
      draw_2pm: '15',
      draw_5pm: null,
      draw_9pm: '703',
    }])).toMatchObject({ total: 1, dropped: 1 });
    expect(() => normalizeWebhookResults([{ date: 'bad', draw_2pm: '001' }]))
      .toThrow(ResultsWebhookError);
  });
});

describe('fetchWebhookResults', () => {
  it('requests the webhook with an optional abort signal', async () => {
    const controller = new AbortController();
    global.fetch.mockResolvedValue(jsonResponse([webhookRow]));

    const result = await fetchWebhookResults({ signal: controller.signal });

    expect(global.fetch).toHaveBeenCalledWith(RESULTS_WEBHOOK_URL, expect.objectContaining({
      headers: { Accept: 'application/json' },
      signal: expect.any(AbortSignal),
    }));
    expect(result.records).toHaveLength(3);
  });

  it('surfaces HTTP failures and invalid payloads', async () => {
    global.fetch.mockResolvedValueOnce(jsonResponse([], { ok: false, status: 503 }));
    await expect(fetchWebhookResults()).rejects.toMatchObject({ status: 503 });

    global.fetch.mockResolvedValueOnce(jsonResponse({ results: [webhookRow] }));
    await expect(fetchWebhookResults()).rejects.toThrow('invalid payload');
  });

  it('falls back to the webhook hostname after a network failure', async () => {
    global.fetch
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(jsonResponse([webhookRow]));

    const result = await fetchWebhookResults();

    expect(global.fetch).toHaveBeenNthCalledWith(1, RESULTS_WEBHOOK_URLS[0], expect.objectContaining({
      headers: { Accept: 'application/json' },
    }));
    expect(global.fetch).toHaveBeenNthCalledWith(2, RESULTS_WEBHOOK_URLS[1], expect.objectContaining({
      headers: { Accept: 'application/json' },
    }));
    expect(result.records).toHaveLength(3);
  });

  it('preserves abort errors', async () => {
    const error = Object.assign(new Error('aborted'), { name: 'AbortError' });
    global.fetch.mockRejectedValue(error);

    await expect(fetchWebhookResults()).rejects.toBe(error);
    expect(isAbortError(error)).toBe(true);
    expect(isAbortError(new Error('offline'))).toBe(false);
  });
});
