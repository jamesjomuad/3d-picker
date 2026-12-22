import {
  fetchLottobalitaHtml,
  LottobalitaUrls,
  parseLottobalitaRows,
} from './html-parser';
import { normalizeLottobalitaRows } from './normalizer';

export async function fetchLatestLottobalitaResults({ signal } = {}) {
  const html = await fetchLottobalitaHtml(LottobalitaUrls.latest, { signal });
  return normalizeLottobalitaRows(parseLottobalitaRows(html));
}
