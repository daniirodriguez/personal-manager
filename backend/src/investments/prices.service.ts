import { Injectable, Logger } from '@nestjs/common';

export interface Quote {
  price: number;
  prevClose: number | null;
  history: [string, number][]; // cierres semanales del último año
  currency?: string;
  /** Moneda original si el precio se ha convertido a euros. */
  convertedFrom?: string;
}

const TIMEOUT = 15_000;
const UA = { 'User-Agent': 'Mozilla/5.0 (ERP personal)' };

/**
 * Precios de mercado (datos públicos, sin claves):
 * - Kraken: criptomonedas por par (XBTEUR, ETHEUR…).
 * - Yahoo Finance: ETF y fondos por símbolo (SXR8.DE, 0P00000SUJ.F…); si no
 *   cotizan en euros, se convierten con el cambio de Yahoo (USDEUR=X…).
 */
@Injectable()
export class PricesService {
  private readonly logger = new Logger(PricesService.name);

  async kraken(pair: string): Promise<Quote> {
    const p = encodeURIComponent(pair.trim().toUpperCase());
    const [ticker, ohlc] = await Promise.all([
      this.json(`https://api.kraken.com/0/public/Ticker?pair=${p}`),
      this.json(
        `https://api.kraken.com/0/public/OHLC?pair=${p}&interval=10080`,
      ),
    ]);
    const t = ticker as {
      error: string[];
      result: Record<string, { c: string[]; o: string }>;
    };
    if (t.error?.length) throw new Error(`Kraken: ${t.error.join(', ')}`);
    const row = Object.values(t.result)[0];
    const o = ohlc as { result: Record<string, (string | number)[][]> };
    const candles =
      Object.entries(o.result ?? {}).find(([k]) => k !== 'last')?.[1] ?? [];
    const history = candles
      .slice(-53)
      .map(
        (c) =>
          [
            new Date(Number(c[0]) * 1000).toISOString().slice(0, 10),
            Number(c[4]),
          ] as [string, number],
      );
    return { price: Number(row.c[0]), prevClose: Number(row.o), history };
  }

  /**
   * Precio de un símbolo de Yahoo, siempre en euros. Si cotiza en otra moneda
   * (por ejemplo, un ETF en dólares) se convierte con el cambio del día y, en
   * el histórico, con el cambio de cada semana.
   */
  async yahoo(symbol: string): Promise<Quote> {
    const q = await this.yahooChart(symbol);
    if (!q.currency || q.currency === 'EUR') return q;
    // Algunas bolsas cotizan en la fracción de la moneda (peniques, centavos…).
    const minor: Record<string, string> = {
      GBp: 'GBP',
      GBX: 'GBP',
      ZAc: 'ZAR',
      ILA: 'ILS',
    };
    const base = minor[q.currency] ?? q.currency.toUpperCase();
    const div = minor[q.currency] ? 100 : 1;
    let fx: Quote | null = null;
    try {
      fx = await this.yahooChart(`${base}EUR=X`);
    } catch {
      fx = null;
    }
    if (!fx?.price)
      throw new Error(
        `Yahoo: no he podido obtener el cambio ${base}→EUR para convertir el precio.`,
      );
    const rateAt = (date: string) => {
      let r: number | null = null;
      for (const [d, v] of fx.history) {
        if (d > date) break;
        r = v;
      }
      return r ?? fx.history[0]?.[1] ?? fx.price;
    };
    const conv = (v: number, rate: number) =>
      Math.round((v / div) * rate * 1e6) / 1e6;
    return {
      price: conv(q.price, fx.price),
      prevClose:
        q.prevClose != null
          ? conv(q.prevClose, fx.prevClose ?? fx.price)
          : null,
      history: q.history.map(([d, v]) => [d, conv(v, rateAt(d))]),
      currency: 'EUR',
      convertedFrom: q.currency,
    };
  }

  private async yahooChart(
    symbol: string,
  ): Promise<Quote & { currency?: string }> {
    const s = encodeURIComponent(symbol.trim());
    const data = (await this.json(
      `https://query1.finance.yahoo.com/v8/finance/chart/${s}?range=1y&interval=1wk`,
    )) as {
      chart: {
        result:
          | {
              meta: {
                regularMarketPrice: number;
                chartPreviousClose?: number;
                previousClose?: number;
                currency?: string;
              };
              timestamp?: number[];
              indicators: { quote: { close: (number | null)[] }[] };
            }[]
          | null;
        error: { description?: string } | null;
      };
    };
    const r = data.chart.result?.[0];
    if (!r)
      throw new Error(`Yahoo: ${data.chart.error?.description ?? 'sin datos'}`);
    const closes = r.indicators.quote[0]?.close ?? [];
    const history = (r.timestamp ?? [])
      .map(
        (ts, i) =>
          [new Date(ts * 1000).toISOString().slice(0, 10), closes[i]] as [
            string,
            number | null,
          ],
      )
      .filter((h): h is [string, number] => h[1] != null);
    // Precio de cierre del día anterior: penúltimo punto diario.
    const daily = (await this.json(
      `https://query1.finance.yahoo.com/v8/finance/chart/${s}?range=5d&interval=1d`,
    ).catch(() => null)) as {
      chart?: {
        result?: { indicators: { quote: { close: (number | null)[] }[] } }[];
      };
    } | null;
    const dc = (
      daily?.chart?.result?.[0]?.indicators.quote[0]?.close ?? []
    ).filter((c): c is number => c != null);
    return {
      price: r.meta.regularMarketPrice,
      prevClose: dc.length > 1 ? dc[dc.length - 2] : null,
      history,
      currency: r.meta.currency,
    };
  }

  /** Busca el símbolo de Yahoo de un ISIN o nombre (para dar de alta un fondo o ETF). */
  async search(query: string) {
    const data = (await this.json(
      `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query.trim())}&quotesCount=8&newsCount=0`,
    )) as {
      quotes?: {
        symbol: string;
        shortname?: string;
        longname?: string;
        exchange?: string;
        quoteType?: string;
      }[];
    };
    return (data.quotes ?? []).map((q) => ({
      symbol: q.symbol,
      name: q.longname ?? q.shortname ?? q.symbol,
      exchange: q.exchange ?? '',
      type: q.quoteType ?? '',
    }));
  }

  private async json(url: string): Promise<unknown> {
    const res = await fetch(url, {
      headers: UA,
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok)
      throw new Error(`HTTP ${res.status} en ${new URL(url).hostname}`);
    return res.json();
  }
}
