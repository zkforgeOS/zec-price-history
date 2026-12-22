import { isoDate, type View } from "./analysis";

const HEADER = "start_date_utc,interval,open_usd,high_usd,low_usd,close_usd,vwap_usd,volume_zec,trades,drawdown_percent";

export function toCsv(view: View): string {
  const rows = view.points.map((point) =>
    [
      isoDate(point.time),
      view.interval,
      point.open,
      point.high,
      point.low,
      point.close,
      point.vwap,
      point.volume,
      point.trades,
      point.drawdown === 0 ? "0.00" : point.drawdown.toFixed(2),
    ].join(","),
  );
  return [HEADER, ...rows].join("\n") + "\n";
}

export function csvName(view: View): string {
  return `zec-usd-${view.interval}-${isoDate(view.points[0]!.time)}-to-${isoDate(view.points.at(-1)!.time)}.csv`;
}

export function downloadCsv(view: View): void {
  const url = URL.createObjectURL(new Blob([toCsv(view)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = csvName(view);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
