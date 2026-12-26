import { fetchLottobalitaHistory } from '../results/scrapers/lottobalita/history-scraper';
import { fetchLatestLottobalitaResults } from '../results/scrapers/lottobalita/latest-scraper';
import {
  fetchLottobalitaHtml,
  LottobalitaScraperError,
  LottobalitaUrls,
  parseLottobalitaRows,
} from '../results/scrapers/lottobalita/html-parser';
import { normalizeLottobalitaRows } from '../results/scrapers/lottobalita/normalizer';

const resultsTable = (className = 'history-table', declaredCount = '') => `
<html><body>
<div class="${className}">
  <h3 class="history-title">3D Lotto ${declaredCount}</h3>
  <table><thead><tr>
    <th>DRAW DATE</th><th>2PM</th><th>5PM</th><th>9PM</th><th>JACKPOT</th>
  </tr></thead><tbody>
  <tr>
    <td class="date-cell"><span class="history-date-text">December 22, 2026</span></td>
    <td><div class="history-numbers"><div class="history-number-ball">0</div><div class="history-number-ball">1</div><div class="history-number-ball">5</div></div></td>
    <td><div class="history-numbers"><div class="history-number-ball">4</div><div class="history-number-ball">2</div><div class="history-number-ball">4</div></div></td>
    <td>Pending</td>
    <td><span class="jackpot-amount-small">₱4.5K</span></td>
  </tr>
  </tbody></table>
</div></body></html>`;

function htmlResponse(html, { ok = true, status = 200 } = {}) {
  return { ok, status, text: jest.fn(async () => html) };
}

beforeEach(() => {
  global.fetch = jest.fn();
});

afterEach(() => {
  jest.useRealTimers();
  delete global.fetch;
});

describe('Lottobalita HTML parser and normalizer', () => {
  it('extracts date, draw slots, and jackpot from the published history table', () => {
    const rows = parseLottobalitaRows(resultsTable());
    const page = normalizeLottobalitaRows(rows, '2026-12-23T06:30:00.000Z');

    expect(page).toMatchObject({ total: 2, dropped: 0 });
    expect(page.records.map((record) => ({
      drawDate: record.drawDate,
      slot: record.slot,
      result: record.result,
      jackpot: record.jackpot,
      fetchedAt: record.fetchedAt,
    }))).toEqual([
      {
        drawDate: '2026-12-22',
        slot: '2PM',
        result: ['0', '1', '5'],
        jackpot: 4500,
        fetchedAt: '2026-12-23T06:30:00.000Z',
      },
      {
        drawDate: '2026-12-22',
        slot: '5PM',
        result: ['4', '2', '4'],
        jackpot: 4500,
        fetchedAt: '2026-12-23T06:30:00.000Z',
      },
    ]);
  });

  it('ignores pending draws and rejects malformed dates or combinations', () => {
    expect(normalizeLottobalitaRows([
      { date: 'December 22, 2026', draw_2pm: 'Pending', draw_5pm: '002', draw_9pm: null },
    ])).toMatchObject({
      total: 1,
      records: [{ result: ['0', '0', '2'] }],
    });

    expect(() => normalizeLottobalitaRows([
      { date: 'not a date', draw_2pm: '001' },
    ])).toThrow(LottobalitaScraperError);
    expect(() => normalizeLottobalitaRows([
      { date: 'December 22, 2026', draw_2pm: '12' },
    ])).toThrow('no valid draws');
  });

  it('rejects an unexpected or incomplete source table', () => {
    expect(() => parseLottobalitaRows('<html><body>blocked</body></html>'))
      .toThrow('table was not found');
    expect(() => parseLottobalitaRows(
      resultsTable('history-table full-history', '• 2 Draws'),
      { completeHistory: true }
    )).toThrow('history table is incomplete');
  });
});

describe('Lottobalita scrapers', () => {
  it('fetches the primary results page and normalizes its HTML', async () => {
    global.fetch.mockResolvedValue(htmlResponse(resultsTable()));

    const page = await fetchLatestLottobalitaResults();

    expect(global.fetch).toHaveBeenCalledWith(LottobalitaUrls.latest, expect.objectContaining({
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'Cache-Control': 'no-cache, no-store',
        Pragma: 'no-cache',
      },
      signal: expect.any(AbortSignal),
    }));
    expect(page.records[0]).toMatchObject({
      gameCode: '3d_lotto_2pm',
      id: 'v2-composite-3d_lotto_2pm|2026-12-22|2pm|14:00:00',
      drawDate: '2026-12-22',
      result: ['0', '1', '5'],
      sources: ['lottobalita'],
    });
  });

  it('uses only the complete history table for recovery', async () => {
    global.fetch.mockResolvedValue(htmlResponse(
      resultsTable('history-table full-history', '• 1 Draws')
    ));

    await fetchLottobalitaHistory();

    expect(global.fetch).toHaveBeenCalledWith(LottobalitaUrls.history, expect.any(Object));
  });

  it('surfaces HTTP blocking and invalid HTML instead of returning empty data', async () => {
    global.fetch.mockResolvedValueOnce(htmlResponse('', { ok: false, status: 429 }));
    await expect(fetchLatestLottobalitaResults()).rejects.toMatchObject({
      name: 'LottobalitaScraperError',
      status: 429,
    });

    global.fetch.mockResolvedValueOnce(htmlResponse(
      `<html><body>${'Access denied. '.repeat(12)}</body></html>`
    ));
    await expect(fetchLatestLottobalitaResults()).rejects.toThrow('table was not found');
  });

  it('reports a network timeout as a retryable scraper error', async () => {
    jest.useFakeTimers();
    global.fetch.mockImplementation((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      });
    }));

    const request = fetchLottobalitaHtml(LottobalitaUrls.latest);
    const timedOutRequest = expect(request).rejects.toMatchObject({
      name: 'LottobalitaScraperError',
      message: 'Lottobalita request timed out',
    });
    await jest.advanceTimersByTimeAsync(20_000);

    await timedOutRequest;
  });
});
