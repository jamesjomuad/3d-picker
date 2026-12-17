import { RESULTS_WEBHOOK_URLS } from '@/constants/lottery';

const DRAW_SESSIONS = [
  { field: 'draw_2pm', session: '2pm', slot: '2PM', time: '14:00:00' },
  { field: 'draw_5pm', session: '5pm', slot: '5PM', time: '17:00:00' },
  { field: 'draw_9pm', session: '9pm', slot: '9PM', time: '21:00:00' },
];

export class ResultsWebhookError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = 'ResultsWebhookError';
    this.status = status;
  }
}

export function isAbortError(error) {
  return error?.name === 'AbortError' || error?.code === 'ABORT_ERR';
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeDrawDate(value) {
  if (typeof value !== 'string') return null;
  const date = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = Date.parse(`${date}T00:00:00.000Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === date
    ? date
    : null;
}

function normalizeJackpot(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const match = /^(?:₱|PHP\s*)?([\d,]+(?:\.\d+)?)\s*([kKmM])?$/.exec(value.trim());
  if (!match) return null;
  const amount = Number(match[1].replaceAll(',', ''));
  const multiplier = match[2]?.toLowerCase() === 'm'
    ? 1_000_000
    : match[2]?.toLowerCase() === 'k' ? 1_000 : 1;
  const normalized = amount * multiplier;
  return Number.isFinite(normalized) ? normalized : null;
}

function normalizeRecord(row, session, fetchedAt) {
  const drawDate = normalizeDrawDate(row.date);
  const result = row[session.field];
  if (!drawDate || typeof result !== 'string' || !/^\d{3}$/.test(result)) return null;

  const gameCode = `3d_lotto_${session.session}`;
  const id = `v2-composite-${gameCode}|${drawDate}|${session.session}|${session.time}`;
  return {
    id,
    lottery: '3DL',
    gameName: '3D Lotto',
    gameCode,
    drawNumber: session.slot,
    slot: session.slot,
    drawDate,
    drawTime: session.time,
    result: result.split(''),
    jackpot: normalizeJackpot(row.jackpot),
    currency: 'PHP',
    totalWinners: null,
    winnersStatus: null,
    provisional: false,
    sources: ['webhook'],
    fetchedAt,
  };
}

/** Converts the webhook's daily rows into the Results repository input model. */
export function normalizeWebhookResults(payload, collectedAt = Date.now()) {
  if (!Array.isArray(payload)) {
    throw new ResultsWebhookError('The Results webhook returned an invalid payload');
  }

  const fetchedAt = new Date(collectedAt).toISOString();
  const records = [];
  let dropped = 0;

  for (const row of payload) {
    if (!isObject(row) || !normalizeDrawDate(row.date)) {
      dropped += DRAW_SESSIONS.filter((session) => row?.[session.field] !== undefined).length || 1;
      continue;
    }

    for (const session of DRAW_SESSIONS) {
      if (row[session.field] === undefined || row[session.field] === null || row[session.field] === '') {
        continue;
      }
      const record = normalizeRecord(row, session, fetchedAt);
      if (record) records.push(record);
      else dropped += 1;
    }
  }

  if (records.length === 0) {
    throw new ResultsWebhookError('The Results webhook returned no valid draws');
  }

  return { records, dropped, total: records.length };
}

/** Fetches the webhook snapshot and validates it before exposing records. */
export async function fetchWebhookResults({ signal } = {}) {
  let lastNetworkError = null;

  for (const url of RESULTS_WEBHOOK_URLS) {
    if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });

    const requestController = new AbortController();
    const abortFromCaller = () => requestController.abort();
    signal?.addEventListener('abort', abortFromCaller, { once: true });
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      requestController.abort();
    }, 20_000);
    let response;

    try {
      response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: requestController.signal,
      });
    } catch (error) {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abortFromCaller);
      if (signal?.aborted) throw error;
      if (isAbortError(error) && !timedOut) throw error;
      if (isAbortError(error)) {
        lastNetworkError = error;
        continue;
      }
      lastNetworkError = error;
      continue;
    }

    clearTimeout(timeout);
    signal?.removeEventListener('abort', abortFromCaller);

    if (!response.ok) {
      throw new ResultsWebhookError(`Results webhook request failed (${response.status})`, response.status);
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new ResultsWebhookError('The Results webhook returned invalid JSON');
    }

    return normalizeWebhookResults(payload);
  }

  if (lastNetworkError) {
    throw new ResultsWebhookError('Results webhook request failed', 0);
  }
  throw new ResultsWebhookError('Results webhook request failed', 0);
}
