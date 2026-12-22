import { describe, expect, it } from "vitest";
import snapshot from "../src/data/weekly-snapshot.json";
import {
  buildView,
  candleOn,
  changeBasisPoints,
  drawdowns,
  LAUNCH_END,
  LAUNCH_TIME,
  logTicks,
  monthsBefore,
  multipleThousandths,
  parseDate,
} from "../src/lib/analysis";
import { parseResponse, parseRows, type Series } from "../src/lib/candles";
import { csvName, toCsv } from "../src/lib/csv";
import { formatAge, formatBasisPoints, formatDecimal, formatDrawdown, formatMultiple } from "../src/lib/format";

const DAY = 86_400;
const day = (text: string) => parseDate(text)!;
const row = (time: number, close: string) => [time, close, close, close, close, close, "10.5", 3];
const series = (interval: Series["interval"], rows: unknown[]): Series => ({
  interval,
  candles: parseRows(rows, interval),
  fetchedAt: 0,
  origin: "live",
});
const weekly = series("weekly", snapshot.rows);
const body = (rows: unknown) => ({ error: [], result: { XZECZUSD: rows, last: 1 } });

describe("candle validation", () => {
  const good = [LAUNCH_TIME, "12001.00", "30000.00", "475.00", "1000.00", "1044.17", "59.59395871", 778];

  it("[A6] keeps Kraken's own price strings", () => {
    expect(parseResponse(body([good]), "weekly")[0]).toMatchObject({ high: "30000.00", volume: "59.59395871", trades: 778 });
  });

  it.each([
    ["an API error", { error: ["EGeneral:Too many requests"] }],
    ["a missing pair", { error: [], result: {} }],
    ["no rows", body([])],
    ["a short row", body([good.slice(0, 7)])],
    ["a numeric price", body([good.with(4, 1000)])],
    ["a negative price", body([good.with(3, "-475.00")])],
    ["a zero price", body([good.with(3, "0.00")])],
    ["markup in a price", body([good.with(4, "<b>1</b>")])],
    ["a high below the close", body([good.with(2, "900.00")])],
    ["repeated times", body([good, good])],
    ["weekly candles one day apart", body([good, good.with(0, LAUNCH_TIME + DAY)])],
  ])("[A6] rejects %s", (_name, value) => {
    expect(() => parseResponse(value, "weekly")).toThrow();
  });
});

describe("drawdown", () => {
  it("[A3] measures from the running highest close", () => {
    const candles = parseRows([row(DAY, "100"), row(2 * DAY, "50"), row(3 * DAY, "200"), row(4 * DAY, "150")], "daily");
    expect(drawdowns(candles)).toEqual([0, -50, 0, -25]);
    expect(drawdowns(candles, 400)).toEqual([-75, -87.5, -50, -62.5]);
  });

  it("[A3] stays between -100 and 0 over the whole recorded history", () => {
    for (const value of drawdowns(weekly.candles)) {
      expect(value).toBeLessThanOrEqual(0);
      expect(value).toBeGreaterThan(-100);
    }
  });

  it("[A3] leaves the launch weeks out of the chart and of the peak", () => {
    const view = buildView(weekly, null, "all", true)!;
    expect(view.points[0]!.time).toBe(LAUNCH_END);
    expect(view.points[0]!.drawdown).toBe(0);
    expect(buildView(weekly, null, "all", false)!.points[4]!.drawdown).toBeLessThan(-90);
  });

  it("[A3] seeds daily ranges with the highest earlier weekly close", () => {
    const old = series("weekly", [row(LAUNCH_TIME, "1000")]);
    const recent = series("daily", [row(LAUNCH_TIME + 700 * DAY, "250")]);
    const view = buildView(old, recent, "3m", false)!;
    expect(view.points[0]!.drawdown).toBe(-75);
    expect(view.peak).toEqual({ time: LAUNCH_TIME, close: "1000", interval: "weekly" });
  });
});

describe("ranges", () => {
  it("[A1] cuts a range by calendar months and keeps the full history for All", () => {
    const view = buildView(weekly, null, "3y", false)!;
    const last = weekly.candles.at(-1)!.time;
    expect(view.points[0]!.time).toBeGreaterThanOrEqual(monthsBefore(last, 36));
    expect(view.points.at(-1)!.time).toBe(last);
    expect(buildView(weekly, null, "all", false)!.points).toHaveLength(snapshot.rows.length);
  });

  it("clamps to the end of shorter months", () => {
    expect(monthsBefore(day("2024-05-31"), 3)).toBe(day("2024-02-29"));
    expect(monthsBefore(day("2026-01-15"), 3)).toBe(day("2025-10-15"));
  });

  it("[A6] uses weekly candles for a daily range when the daily feed is missing", () => {
    expect(buildView(weekly, null, "6m", false)!.interval).toBe("weekly");
    expect(buildView(null, null, "all", false)).toBeNull();
  });

  it("[A1] gives readable log ticks for wide and narrow prices", () => {
    expect(logTicks(9.3, 32_100)).toEqual([10, 100, 1_000, 10_000]);
    expect(logTicks(18, 260)).toEqual([20, 50, 100, 200]);
  });
});

describe("returns", () => {
  it("[A4] is exact where floating point is not", () => {
    expect(changeBasisPoints("0.1", "0.3")).toBe(20_000n);
    expect(changeBasisPoints("1000.00", "19.93")).toBe(-9_801n);
    expect(changeBasisPoints("80000", "80002")).toBe(0n);
    expect(changeBasisPoints("80000", "80004")).toBe(1n);
    expect(changeBasisPoints("80000", "79996")).toBe(-1n);
    expect(multipleThousandths("431.21", "862.42")).toBe(2_000n);
    expect(() => changeBasisPoints("0", "1")).toThrow();
  });

  it("[A4] finds the candle that contains a date, daily first", () => {
    const daily = series("daily", [row(day("2026-12-01"), "9.00")]);
    expect(candleOn(day("2018-01-15"), weekly, daily)).toMatchObject({ interval: "weekly", candle: { close: "500.90" } });
    expect(candleOn(day("2026-12-01"), weekly, daily)).toMatchObject({ interval: "daily", candle: { close: "9.00" } });
    expect(candleOn(day("2016-10-26"), weekly, daily)).toBeNull();
    expect(candleOn(day("2040-01-01"), weekly, daily)).toBeNull();
  });

  it("[A4] accepts only real calendar dates", () => {
    expect(parseDate("2016-10-27")).toBe(LAUNCH_TIME);
    for (const text of ["", "2025-02-30", "27/10/2016", "2025-1-1"]) expect(parseDate(text)).toBeNull();
  });
});

describe("export and formatting", () => {
  it("[A5] writes one CSV row per candle in view with source strings", () => {
    const view = buildView(weekly, null, "all", false)!;
    const lines = toCsv(view).trimEnd().split("\n");
    expect(lines).toHaveLength(view.points.length + 1);
    expect(lines[1]).toBe("2016-10-27,weekly,12001.00,30000.00,475.00,1000.00,1044.17,59.59395871,778,0.00");
    expect(csvName(view)).toMatch(/^zec-usd-weekly-2016-10-27-to-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("formats signs, separators and ages", () => {
    expect(formatBasisPoints(123_456n)).toBe("+1,234.56%");
    expect(formatBasisPoints(-5n)).toBe("\u22120.05%");
    expect(formatMultiple(1_836n)).toBe("1.836x");
    expect(formatDecimal("1234567.0012345")).toBe("1,234,567.0012345");
    expect(formatDrawdown(-0.01)).toBe("0.0%");
    expect(formatAge(59)).toBe("less than a minute ago");
    expect(formatAge(7_300)).toBe("2 hours ago");
  });
});
