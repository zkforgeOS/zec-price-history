export type Interval = "weekly" | "daily";

export const SECONDS: Record<Interval, number> = { weekly: 604_800, daily: 86_400 };
const MINUTES: Record<Interval, number> = { weekly: 10_080, daily: 1_440 };

/** Prices and volume keep the exact strings Kraken sent. The numbers are for drawing only. */
export interface Candle {
  time: number;
  open: string;
  high: string;
  low: string;
  close: string;
  vwap: string;
  volume: string;
  trades: number;
  highValue: number;
  lowValue: number;
  closeValue: number;
}

export interface Series {
  interval: Interval;
  candles: Candle[];
  /** Unix seconds at which the data was read from Kraken. */
  fetchedAt: number;
  origin: "live" | "snapshot";
}

const DECIMAL = /^\d{1,12}(\.\d{1,12})?$/;

function decimal(value: unknown, field: string, allowZero = false): string {
  if (typeof value !== "string" || !DECIMAL.test(value)) throw new Error(`Invalid ${field}`);
  if (!allowZero && Number(value) <= 0) throw new Error(`Invalid ${field}`);
  return value;
}

export function parseRows(rows: unknown, interval: Interval): Candle[] {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("No candles in the response");
  let previous = -1;
  return rows.map((row: unknown) => {
    if (!Array.isArray(row) || row.length !== 8) throw new Error("Invalid candle");
    const [time, open, high, low, close, vwap, volume, trades] = row as unknown[];
    if (typeof time !== "number" || !Number.isSafeInteger(time) || time <= previous || time % SECONDS.daily !== 0) {
      throw new Error("Invalid candle time");
    }
    if (previous >= 0 && (time - previous) % SECONDS[interval] !== 0) throw new Error("Invalid candle spacing");
    if (typeof trades !== "number" || !Number.isSafeInteger(trades) || trades < 0) throw new Error("Invalid trade count");
    previous = time;
    const candle: Candle = {
      time,
      open: decimal(open, "open"),
      high: decimal(high, "high"),
      low: decimal(low, "low"),
      close: decimal(close, "close"),
      vwap: decimal(vwap, "vwap", true),
      volume: decimal(volume, "volume", true),
      trades,
      highValue: Number(high),
      lowValue: Number(low),
      closeValue: Number(close),
    };
    const { highValue, lowValue, closeValue } = candle;
    const openValue = Number(open);
    if (highValue < Math.max(openValue, closeValue) || lowValue > Math.min(openValue, closeValue)) {
      throw new Error("Candle prices contradict each other");
    }
    return candle;
  });
}

export function parseResponse(body: unknown, interval: Interval): Candle[] {
  if (typeof body !== "object" || body === null) throw new Error("Unexpected response");
  const { error, result } = body as { error?: unknown; result?: unknown };
  if (Array.isArray(error) && error.length > 0) throw new Error("Kraken returned an error");
  if (typeof result !== "object" || result === null) throw new Error("Unexpected response");
  return parseRows((result as Record<string, unknown>).XZECZUSD, interval);
}

export async function fetchSeries(interval: Interval): Promise<Series> {
  const url = `https://api.kraken.com/0/public/OHLC?pair=ZECUSD&interval=${MINUTES[interval]}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Kraken answered ${response.status}`);
  const candles = parseResponse(await response.json(), interval);
  return { interval, candles, fetchedAt: Math.floor(Date.now() / 1000), origin: "live" };
}

export async function loadSnapshot(): Promise<Series> {
  const { default: data } = await import("../data/weekly-snapshot.json");
  return {
    interval: "weekly",
    candles: parseRows(data.rows, "weekly"),
    fetchedAt: Date.parse(data.fetchedAt) / 1000,
    origin: "snapshot",
  };
}
