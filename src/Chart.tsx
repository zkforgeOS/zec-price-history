import { scaleLinear, scaleLog, scaleUtc } from "d3-scale";
import { area, line } from "d3-shape";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { HALVINGS, logTicks, type Point, type View } from "./lib/analysis";
import { candleLabel, formatAxisUsd, formatDrawdown, formatUsd } from "./lib/format";

export type ScaleId = "log" | "linear";

const PRICE = { top: 22, bottom: 340 };
const FALL = { top: 380, bottom: 480 };
const HEIGHT = 508;
const LEFT = 4;
const RIGHT = 58;

function timeLabel(date: Date, ticks: Date[]): string {
  if (ticks.every((tick) => tick.getUTCMonth() === 0 && tick.getUTCDate() === 1)) return String(date.getUTCFullYear());
  const daily = ticks.some((tick) => tick.getUTCDate() !== 1);
  return date.toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    ...(daily ? { day: "numeric" } : { year: "numeric" }),
  });
}

function nearest(points: readonly Point[], time: number): number {
  let low = 0;
  let high = points.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (points[middle]!.time < time) low = middle + 1;
    else high = middle;
  }
  return low > 0 && time - points[low - 1]!.time < points[low]!.time - time ? low - 1 : low;
}

interface Props {
  view: View;
  scale: ScaleId;
  /** Selected candle, or null when the crosshair is not in use. */
  cursor: number | null;
  onCursor: (index: number | null) => void;
}

export function Chart({ view, scale, cursor, onCursor }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(960);
  const { points, interval } = view;

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(280, Math.floor(entry.contentRect.width)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const drawn = useMemo(() => {
    const right = width - RIGHT;
    const low = Math.min(...points.map((point) => point.lowValue));
    const high = Math.max(...points.map((point) => point.highValue));
    const start = points[0]!.time * 1000;
    const end = Math.max(points.at(-1)!.time * 1000, start + 1);
    const x = scaleUtc().domain([start, end]).range([LEFT, right]);
    const y =
      scale === "log"
        ? scaleLog().domain([low * 0.93, high * 1.07]).range([PRICE.bottom, PRICE.top])
        : scaleLinear().domain([0, high * 1.04]).range([PRICE.bottom, PRICE.top]);
    const deepest = Math.floor(Math.min(-10, ...points.map((point) => point.drawdown)) / 10) * 10;
    const fall = scaleLinear().domain([deepest, 0]).range([FALL.bottom, FALL.top]);
    const at = (point: Point) => x(point.time * 1000);
    const logValues = logTicks(low * 0.93, high * 1.07);
    return {
      right,
      x,
      y,
      fall,
      at,
      priceTicks: scale === "log" && logValues.length >= 3 ? logValues : scaleLinear().domain([scale === "log" ? low : 0, high]).ticks(5),
      timeTicks: x.ticks(Math.max(2, Math.floor((right - LEFT) / 105))),
      fallTicks: fall.ticks(3),
      closes: line<Point>().x(at).y((point) => y(point.closeValue))(points) ?? "",
      falls:
        area<Point>()
          .x(at)
          .y0(() => fall(0))
          .y1((point) => fall(point.drawdown))(points) ?? "",
      bars: points
        .map((point) => `M${at(point).toFixed(1)},${y(point.highValue).toFixed(1)}V${y(point.lowValue).toFixed(1)}`)
        .join(""),
    };
  }, [points, scale, width]);

  const { right, x, y, fall, at } = drawn;
  const last = points.length - 1;
  const index = cursor ?? last;
  const selected = points[index]!;

  function onPointer(event: PointerEvent<SVGSVGElement>) {
    const left = event.currentTarget.getBoundingClientRect().left;
    const position = Math.min(right, Math.max(LEFT, event.clientX - left));
    onCursor(nearest(points, x.invert(position).getTime() / 1000));
  }

  function onKey(event: KeyboardEvent) {
    const page = Math.max(2, Math.round(points.length / 10));
    const target: Record<string, number> = {
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      PageDown: index - page,
      PageUp: index + page,
      Home: 0,
      End: last,
    };
    if (event.key === "Escape") onCursor(null);
    const next = target[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onCursor(Math.min(last, Math.max(0, next)));
  }

  return (
    <div ref={box} className="chart">
      <svg
        width={width}
        height={HEIGHT}
        role="slider"
        tabIndex={0}
        aria-label="ZEC price chart, selected candle"
        aria-describedby="chart-help"
        aria-valuemin={1}
        aria-valuemax={points.length}
        aria-valuenow={index + 1}
        aria-valuetext={`${candleLabel(selected.time, interval)}, close ${formatUsd(selected.close)}, high ${formatUsd(selected.high)}, low ${formatUsd(selected.low)}, drawdown ${formatDrawdown(selected.drawdown)}`}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={(event) => event.pointerType === "mouse" && onCursor(null)}
        onKeyDown={onKey}
      >
        <rect width={width} height={HEIGHT} fill="transparent" />
        {drawn.priceTicks.map((tick) => (
          <g key={tick} className="grid">
            <line x1={LEFT} x2={right} y1={y(tick)} y2={y(tick)} />
            <text x={right + 8} y={y(tick)} dy="0.32em">
              {formatAxisUsd(tick)}
            </text>
          </g>
        ))}
        {drawn.fallTicks.map((tick) => (
          <g key={tick} className="grid">
            <line x1={LEFT} x2={right} y1={fall(tick)} y2={fall(tick)} />
            <text x={right + 8} y={fall(tick)} dy="0.32em">
              {tick === 0 ? "0%" : `\u2212${Math.abs(tick)}%`}
            </text>
          </g>
        ))}
        {drawn.timeTicks.map((tick) => {
          const place = x(tick.getTime());
          return (
            <g key={tick.getTime()} className="grid">
              <line x1={place} x2={place} y1={FALL.bottom} y2={FALL.bottom + 5} />
              <text x={place} y={HEIGHT - 8} textAnchor={place < 30 ? "start" : place > right - 20 ? "end" : "middle"}>
                {timeLabel(tick, drawn.timeTicks)}
              </text>
            </g>
          );
        })}
        <text className="panel-name" x={LEFT} y={FALL.top - 10}>
          Drawdown from the highest close
        </text>
        {HALVINGS.filter(({ time }) => time >= points[0]!.time && time <= points[last]!.time).map((halving) => {
          const place = x(halving.time * 1000);
          return (
            <g key={halving.height} className="halving">
              <line x1={place} x2={place} y1={PRICE.top - 6} y2={FALL.bottom} />
              <text x={place} y={10} textAnchor={place > right - 40 ? "end" : place < 40 ? "start" : "middle"}>
                {halving.name}
              </text>
            </g>
          );
        })}
        <path className="bars" d={drawn.bars} />
        <path className="closes" d={drawn.closes} />
        <path className="falls" d={drawn.falls} />
        {cursor !== null && (
          <g className="crosshair" data-testid="crosshair">
            <line x1={at(selected)} x2={at(selected)} y1={PRICE.top - 6} y2={FALL.bottom} />
            <line x1={LEFT} x2={right} y1={y(selected.closeValue)} y2={y(selected.closeValue)} />
            <circle cx={at(selected)} cy={y(selected.closeValue)} r={4} />
            <circle cx={at(selected)} cy={fall(selected.drawdown)} r={3} />
          </g>
        )}
      </svg>
    </div>
  );
}
