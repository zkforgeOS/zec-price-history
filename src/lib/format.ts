import { isoDate } from "./analysis";
import type { Interval } from "./candles";

const MINUS = "\u2212";

function group(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Adds thousands separators to a decimal string without changing its digits. */
export function formatDecimal(value: string): string {
  const [whole = "0", fraction] = value.split(".");
  return fraction === undefined ? group(whole) : `${group(whole)}.${fraction}`;
}

export function formatUsd(value: string): string {
  return `$${formatDecimal(value)}`;
}

function fixed(value: bigint, places: number): string {
  const digits = value.toString().padStart(places + 1, "0");
  return `${group(digits.slice(0, -places))}.${digits.slice(-places)}`;
}

export function formatBasisPoints(value: bigint): string {
  const sign = value > 0n ? "+" : value < 0n ? MINUS : "";
  return `${sign}${fixed(value < 0n ? -value : value, 2)}%`;
}

export function formatMultiple(thousandths: bigint): string {
  return `${fixed(thousandths, 3)}x`;
}

export function formatDrawdown(value: number): string {
  const text = Math.abs(value).toFixed(1);
  return text === "0.0" ? "0.0%" : `${MINUS}${text}%`;
}

export function formatVolume(value: string): string {
  return `${Number(value).toLocaleString("en-US", { maximumFractionDigits: Number(value) < 1000 ? 1 : 0 })} ZEC`;
}

export function formatAxisUsd(value: number): string {
  return `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

export function candleLabel(time: number, interval: Interval): string {
  return interval === "weekly" ? `Week from ${isoDate(time)}` : isoDate(time);
}

export function formatAge(seconds: number): string {
  if (seconds < 60) return "less than a minute ago";
  const units: [number, string][] = [
    [86_400, "day"],
    [3_600, "hour"],
    [60, "minute"],
  ];
  for (const [size, name] of units) {
    const count = Math.floor(seconds / size);
    if (count >= 1) return `${count} ${name}${count === 1 ? "" : "s"} ago`;
  }
  return "less than a minute ago";
}
