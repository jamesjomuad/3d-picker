export const LottobalitaUrls = Object.freeze({
  latest: 'https://lottobalita.com/3d-lotto/',
  history: 'https://lottobalita.com/3d-lotto/history-and-summary/',
});

export class LottobalitaScraperError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = 'LottobalitaScraperError';
    this.status = status;
  }
}

export function isAbortError(error) {
  return error?.name === 'AbortError' || error?.code === 'ABORT_ERR';
}

export async function fetchLottobalitaHtml(url, { signal } = {}) {
  if (signal?.aborted) {
    throw Object.assign(new Error('aborted'), { name: 'AbortError' });
  }

  const requestController = new AbortController();
  const abortFromCaller = () => requestController.abort();
  signal?.addEventListener('abort', abortFromCaller, { once: true });
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    requestController.abort();
  }, 20_000);

  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'Cache-Control': 'no-cache, no-store',
        Pragma: 'no-cache',
      },
      signal: requestController.signal,
    });
    if (!response.ok) {
      throw new LottobalitaScraperError(
        `Lottobalita request failed (${response.status})`,
        response.status
      );
    }

    const html = await response.text();
    if (typeof html !== 'string' || html.length < 100 || !/<html\b/i.test(html)) {
      throw new LottobalitaScraperError('Lottobalita returned an empty or invalid HTML page');
    }
    return html;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timedOut) throw new LottobalitaScraperError('Lottobalita request timed out');
    if (isAbortError(error)) throw error;
    if (error instanceof LottobalitaScraperError) throw error;
    throw new LottobalitaScraperError('Could not fetch results from Lottobalita');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

function readClassAttribute(tag) {
  const match = /\bclass\s*=\s*(["'])(.*?)\1/i.exec(tag);
  return match ? match[2].split(/\s+/).filter(Boolean) : [];
}

function matchingElementEnd(html, startIndex, tagName) {
  const tags = new RegExp(`<\\/?${tagName}\\b[^>]*>`, 'gi');
  tags.lastIndex = startIndex;
  let depth = 0;
  let match;

  while ((match = tags.exec(html))) {
    if (/^<\//.test(match[0])) {
      depth -= 1;
    } else if (!/\/>$/.test(match[0])) {
      depth += 1;
    }
    if (depth === 0) return tags.lastIndex;
  }

  return -1;
}

function decodeEntities(value) {
  return value
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

export function htmlText(value) {
  return decodeEntities(
    String(value ?? '')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
  ).trim();
}

function historyTableSection(html, completeHistory) {
  const openingTags = /<div\b[^>]*>/gi;
  let match;

  while ((match = openingTags.exec(html))) {
    const classes = readClassAttribute(match[0]);
    if (!classes.includes('history-table')) continue;
    if (classes.includes('full-history') !== completeHistory) continue;

    const end = matchingElementEnd(html, match.index, 'div');
    if (end < 0) break;
    return html.slice(match.index, end);
  }

  throw new LottobalitaScraperError(
    completeHistory
      ? 'Lottobalita history table was not found'
      : 'Lottobalita latest-results table was not found'
  );
}

function tableRows(section, completeHistory) {
  const tableMatch = /<table\b[^>]*>([\s\S]*?)<\/table>/i.exec(section);
  const table = tableMatch?.[1];
  const headerMatch = table && /<thead\b[^>]*>([\s\S]*?)<\/thead>/i.exec(table);
  const headers = headerMatch
    ? [...headerMatch[1].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)]
      .map((header) => htmlText(header[1]).replace(/\s+/g, '').toUpperCase())
    : [];
  const expectedHeaders = ['DRAWDATE', '2PM', '5PM', '9PM', 'JACKPOT'];

  if (!table || expectedHeaders.some((header, index) => headers[index] !== header)) {
    throw new LottobalitaScraperError('Lottobalita results table layout has changed');
  }

  const bodyMatch = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i.exec(table);
  if (!bodyMatch) throw new LottobalitaScraperError('Lottobalita results table has no draw rows');
  const rows = [...bodyMatch[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];

  if (completeHistory) {
    const declaredCount = /\b(\d+)\s+Draws\b/i.exec(section);
    if (!declaredCount || Number(declaredCount[1]) !== rows.length) {
      throw new LottobalitaScraperError('Lottobalita history table is incomplete');
    }
  }
  if (rows.length === 0) throw new LottobalitaScraperError('Lottobalita results table is empty');

  return rows.map((row) => {
    const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)];
    if (cells.length !== expectedHeaders.length) {
      throw new LottobalitaScraperError('Lottobalita draw row layout has changed');
    }

    const numberInCell = (cell) => {
      const balls = [...cell.matchAll(
        /<(?:div|span)\b(?=[^>]*\bclass\s*=\s*(["'])[^"']*\bhistory-number-ball\b[^"']*\1)[^>]*>([\s\S]*?)<\/(?:div|span)>/gi
      )];
      if (balls.length !== 3) return null;
      const digits = balls.map((ball) => htmlText(ball[2]));
      return digits.every((digit) => /^\d$/.test(digit)) ? digits.join('') : null;
    };
    const classText = (cell, className) => {
      const pattern = new RegExp(
        `<(?:span|div)\\b(?=[^>]*\\bclass\\s*=\\s*(["'])[^"']*\\b${className}\\b[^"']*\\1)[^>]*>([\\s\\S]*?)<\\/(?:span|div)>`,
        'i'
      );
      return htmlText(pattern.exec(cell)?.[2] ?? '');
    };

    return {
      date: classText(cells[0][1], 'history-date-text'),
      draw_2pm: numberInCell(cells[1][1]),
      draw_5pm: numberInCell(cells[2][1]),
      draw_9pm: numberInCell(cells[3][1]),
      jackpot: classText(cells[4][1], 'jackpot-amount-small') || null,
    };
  });
}

export function parseLottobalitaRows(html, { completeHistory = false } = {}) {
  const section = historyTableSection(html, completeHistory);
  return tableRows(section, completeHistory);
}
