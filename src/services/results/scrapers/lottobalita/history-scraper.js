import {
  fetchLottobalitaHtml,
  LottobalitaUrls,
  parseLottobalitaRows,
} from './html-parser';
import { normalizeLottobalitaRows } from './normalizer';

export async function fetchLottobalitaHistory({ signal } = {}) {
  const html = await fetchLottobalitaHtml(LottobalitaUrls.history, { signal });
  return normalizeLottobalitaRows(parseLottobalitaRows(html, { completeHistory: true }));
}
