import { LottobalitaScraperError } from './html-parser';

const DRAW_SESSIONS = [
  { field: 'draw_2pm', session: '2pm', slot: '2PM', time: '14:00:00' },
  { field: 'draw_5pm', session: '5pm', slot: '5PM', time: '17:00:00' },
  { field: 'draw_9pm', session: '9pm', slot: '9PM', time: '21:00:00' },
];

const MONTHS = Object.freeze({
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
});

function normalizeDrawDate(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  let year;
  let month;
  let day;

  const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (isoDate) {
    [, year, month, day] = isoDate;
  } else {
    const namedDate = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/.exec(text);
    const namedMonth = namedDate && MONTHS[namedDate[1].toLowerCase()];
    if (!namedDate || !namedMonth) return null;
    day = namedDate[2];
    year = namedDate[3];
    month = String(namedMonth).padStart(2, '0');
    day = day.padStart(2, '0');
  }

  const normalized = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const timestamp = Date.parse(`${normalized}T00:00:00.000Z`);
  return Number.isFinite(timestamp)
    && new Date(timestamp).toISOString().slice(0, 10) === normalized
    ? normalized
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

function normalizeResult(value) {
  if (typeof value !== 'string') return null;
  const result = value.trim();
  return /^\d{3}$/.test(result) ? result : null;
}

function normalizeRecord(row, session, fetchedAt) {
  const drawDate = normalizeDrawDate(row.date);
  const result = normalizeResult(row[session.field]);
  if (!drawDate || !result) return null;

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
    sources: ['lottobalita'],
    fetchedAt,
  };
}

export function normalizeLottobalitaRows(rows, collectedAt = Date.now()) {
  if (!Array.isArray(rows)) {
    throw new LottobalitaScraperError('Lottobalita results have an invalid format');
  }

  const fetchedAt = new Date(collectedAt).toISOString();
  const records = [];
  let dropped = 0;

  for (const row of rows) {
    const drawDate = normalizeDrawDate(row?.date);
    if (!drawDate) {
      dropped += 1;
      continue;
    }

    for (const session of DRAW_SESSIONS) {
      const value = row[session.field];
      if (
        value === null
        || value === undefined
        || value === ''
        || (typeof value === 'string' && /^(pending|upcoming|unavailable|-)$/i.test(value.trim()))
      ) {
        continue;
      }

      const record = normalizeRecord(row, session, fetchedAt);
      if (record) records.push(record);
      else dropped += 1;
    }
  }

  if (records.length === 0) {
    throw new LottobalitaScraperError('Lottobalita results contain no valid draws');
  }

  return { records, dropped, total: records.length };
}
