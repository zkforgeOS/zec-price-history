import { SECONDS, type Candle, type Interval, type Series } from "./candles";

export const RANGES = [
  { id: "3m", label: "3M", name: "3 months", months: 3, interval: "daily" },
  { id: "6m", label: "6M", name: "6 months", months: 6, interval: "daily" },
  { id: "1y", label: "1Y", name: "1 year", months: 12, interval: "daily" },
  { id: "2y", label: "2Y", name: "2 years", months: 24, interval: "weekly" },
  { id: "3y", label: "3Y", name: "3 years", months: 36, interval: "weekly" },
  { id: "5y", label: "5Y", name: "5 years", months: 60, interval: "weekly" },
  { id: "all", label: "All", name: "Full history", months: null, interval: "weekly" },
] as const satisfies readonly { id: string; label: string; name: string; months: number | null; interval: Interval }[];

export type RangeId = (typeof RANGES)[number]["id"];

/** Start of Kraken's first weekly ZEC candle, 2016-10-27. */
export const LAUNCH_TIME = 1_477_526_400;
export const LAUNCH_WEEKS = 4;
export const LAUNCH_END = LAUNCH_TIME + LAUNCH_WEEKS * SECONDS.weekly;

/** Heights and header times read from raw blocks. The subsidy changes at exactly these heights. */
export const HALVINGS = [
  { name: "Halving 1", height: 1_046_400, time: 1_605_702_856, before: "6.25", after: "3.125" },
  { name: "Halving 2", height: 2_726_400, time: 1_732_359_779, before: "3.125", after: "1.5625" },
] as const;

export function isoDate(time: number): string {
  return new Date(time * 1000).toISOString().slice(0, 10);
}

/** Unix seconds at midnight UTC, or null when the text is not a real calendar date. */
export function parseDate(text: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const time = Date.parse(`${text}T00:00:00Z`) / 1000;
  return Number.isFinite(time) && isoDate(time) === text ? time : null;
}

export function monthsBefore(time: number, months: number): number {
  const date = new Date(time * 1000);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.getTime() / 1000;
}

/** Percentage below the running highest close, zero at a new high. */
export function drawdowns(candles: readonly Candle[], earlierPeak = 0): number[] {
  let peak = earlierPeak;
  return candles.map(({ closeValue }) => {
    peak = Math.max(peak, closeValue);
    return closeValue === peak ? 0 : (closeValue / peak - 1) * 100;
  });
}

export interface Point extends Candle {
  drawdown: number;
}

export interface View {
  interval: Interval;
  points: Point[];
  /** The highest close the last drawdown is measured from. */
  peak: { time: number; close: string; interval: Interval };
}

export function buildView(weekly: Series | null, daily: Series | null, range: RangeId, skipLaunch: boolean): View | null {
  const spec = RANGES.find((item) => item.id === range)!;
  const chosen = spec.interval === "daily" ? (daily ?? weekly) : weekly;
  if (!chosen) return null;

  const keep = (candle: Candle) => !skipLaunch || candle.time >= LAUNCH_END;
  const all = chosen.candles.filter(keep);
  const first = all[0];
  const last = all.at(-1);
  if (!first || !last) return null;

  // Daily candles only reach back about two years, so older weekly closes seed the running high.
  const earlier =
    chosen.interval === "daily" && weekly
      ? weekly.candles.filter((candle) => keep(candle) && candle.time + SECONDS.weekly <= first.time)
      : [];
  const earlierPeak = earlier.reduce((peak, candle) => Math.max(peak, candle.closeValue), 0);
  const falls = drawdowns(all, earlierPeak);

  const top = [...earlier, ...all].reduce((best, candle) => (candle.closeValue > best.closeValue ? candle : best));
  const start = spec.months === null ? first.time : monthsBefore(last.time, spec.months);
  return {
    interval: chosen.interval,
    points: all.map((candle, index) => ({ ...candle, drawdown: falls[index]! })).filter((point) => point.time >= start),
    peak: { time: top.time, close: top.close, interval: earlier.includes(top) ? "weekly" : chosen.interval },
  };
}

export interface Match {
  candle: Candle;
  interval: Interval;
}

/** The candle that contains a date: daily where Kraken still serves it, weekly before that. */
export function candleOn(time: number, weekly: Series | null, daily: Series | null): Match | null {
  for (const series of [daily, weekly]) {
    const candle = series?.candles.findLast((item) => item.time <= time);
    if (series && candle && time < candle.time + SECONDS[series.interval]) return { candle, interval: series.interval };
  }
  return null;
}

const SCALE = 12;

function scaled(price: string): bigint {
  const [whole = "0", fraction = ""] = price.split(".");
  return BigInt(whole + fraction.padEnd(SCALE, "0"));
}

function divideRounded(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n;
  const size = negative ? -numerator : numerator;
  const result = (size * 2n + denominator) / (denominator * 2n);
  return negative ? -result : result;
}

/** Change in hundredths of a percent, rounded half away from zero, from exact price strings. */
export function changeBasisPoints(from: string, to: string): bigint {
  const start = scaled(from);
  if (start <= 0n) throw new Error("The starting price must be above zero");
  return divideRounded((scaled(to) - start) * 10_000n, start);
}

/** Ratio of two prices in thousandths. */
export function multipleThousandths(from: string, to: string): bigint {
  const start = scaled(from);
  if (start <= 0n) throw new Error("The starting price must be above zero");
  return divideRounded(scaled(to) * 1_000n, start);
}

/** Readable ticks for a log axis: 1, 2 and 5 times powers of ten, thinned to fit. */
export function logTicks(low: number, high: number): number[] {
  const powers = Array.from({ length: 14 }, (_, index) => 10 ** (index - 4));
  const inside = (value: number) => value >= low && value <= high;
  const tens = powers.filter(inside);
  if (tens.length >= 4) return tens;
  return powers.flatMap((power) => [power, power * 2, power * 5]).filter(inside);
}
