import { Injectable, Logger } from '@nestjs/common';

const URL_HICP =
  'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_minr?format=JSON&lang=EN&geo=ES&coicop18=TOTAL&unit=I15&sinceTimePeriod=2015-01';
const TTL = 12 * 60 * 60 * 1000;

export interface Inflation {
  /** Índice IPCA de España por mes (2015 = 100), de más antiguo a más reciente. */
  series: [string, number][];
  source: string;
}

/** Inflación de España (IPCA, Eurostat). Se guarda en memoria 12 horas. */
@Injectable()
export class InflationService {
  private readonly logger = new Logger(InflationService.name);
  private cache: { at: number; data: Inflation } | null = null;

  async get(): Promise<Inflation> {
    if (this.cache && Date.now() - this.cache.at < TTL) return this.cache.data;
    try {
      const data = parseEurostat(await this.fetchJson(URL_HICP));
      if (!data.series.length) throw new Error('serie vacía');
      this.cache = { at: Date.now(), data };
      return data;
    } catch (err) {
      this.logger.warn(
        `IPCA: ${err instanceof Error ? err.message : String(err)}`,
      );
      // Si Eurostat falla, se sirve lo último que se tenía (aunque esté caducado).
      if (this.cache) return this.cache.data;
      return { series: [], source: 'IPCA España (Eurostat)' };
    }
  }

  private async fetchJson(url: string): Promise<unknown> {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} en Eurostat`);
    return res.json();
  }
}

/** Convierte la respuesta JSON-stat de Eurostat en pares [mes, índice]. */
export function parseEurostat(body: unknown): Inflation {
  const d = body as {
    value?: Record<string, number>;
    dimension?: { time?: { category?: { index?: Record<string, number> } } };
  };
  const index = d.dimension?.time?.category?.index ?? {};
  const series = Object.entries(index)
    .map(
      ([month, i]) =>
        [month, d.value?.[String(i)]] as [string, number | undefined],
    )
    .filter((p): p is [string, number] => typeof p[1] === 'number')
    .sort((a, b) => a[0].localeCompare(b[0]));
  return { series, source: 'IPCA España (Eurostat)' };
}
