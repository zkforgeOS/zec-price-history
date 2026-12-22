import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Chart, type ScaleId } from "./Chart";
import { ReturnPanel } from "./ReturnPanel";
import {
  buildView,
  candleOn,
  changeBasisPoints,
  HALVINGS,
  isoDate,
  LAUNCH_END,
  LAUNCH_TIME,
  LAUNCH_WEEKS,
  RANGES,
  type RangeId,
  type View,
} from "./lib/analysis";
import { SECONDS, type Interval } from "./lib/candles";
import { downloadCsv } from "./lib/csv";
import { candleLabel, formatAge, formatBasisPoints, formatDecimal, formatDrawdown, formatUsd, formatVolume } from "./lib/format";
import { useMarket, type Feed } from "./useMarket";

/** Weekly candle of 2018-01-11, whose low is far outside its neighbours. */
const ODD_LOW_TIME = 1_515_628_800;

interface Settings {
  range: RangeId;
  scale: ScaleId;
  skipLaunch: boolean;
}

function readSettings(): Settings {
  const query = new URLSearchParams(window.location.search);
  return {
    range: RANGES.find((item) => item.id === query.get("range"))?.id ?? "all",
    scale: query.get("scale") === "linear" ? "linear" : "log",
    skipLaunch: query.get("launch") === "off",
  };
}

function writeSettings({ range, scale, skipLaunch }: Settings) {
  const query = new URLSearchParams();
  if (range !== "all") query.set("range", range);
  if (scale !== "log") query.set("scale", scale);
  if (skipLaunch) query.set("launch", "off");
  const text = query.toString();
  window.history.replaceState(null, "", text ? `?${text}` : window.location.pathname);
}

function feedText(name: string, feed: Feed, now: number): string {
  if (feed.loading && !feed.series) return `${name}: loading`;
  if (!feed.series) return `${name}: unavailable`;
  if (feed.series.origin === "snapshot") return `${name}: saved copy of ${isoDate(feed.series.fetchedAt)}`;
  const age = formatAge(Math.max(0, now - feed.series.fetchedAt));
  return `${name}: read ${age}${feed.failed ? ", last refresh failed" : ""}`;
}

function Stat({ name, value, children }: { name: string; value: string; children: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>
        <span className="num">{value}</span>
        <small>{children}</small>
      </dd>
    </div>
  );
}

function When({ time, interval }: { time: number; interval: Interval }) {
  return <span className="date">{candleLabel(time, interval).toLowerCase()}</span>;
}

function Choice<T extends string>(props: {
  legend: string;
  name: string;
  options: readonly { id: T; label: string; name: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="choice">
      <legend className="sr-only">{props.legend}</legend>
      {props.options.map((option) => (
        <label key={option.id}>
          <input
            type="radio"
            name={props.name}
            aria-label={option.name}
            checked={props.value === option.id}
            onChange={() => props.onChange(option.id)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Readout({ view, index, now }: { view: View; index: number; now: number }) {
  const point = view.points[index]!;
  const cells: [string, string][] = [
    ["Open", formatUsd(point.open)],
    ["High", formatUsd(point.high)],
    ["Low", formatUsd(point.low)],
    ["Close", formatUsd(point.close)],
    ["Volume", formatVolume(point.volume)],
    ["Drawdown", formatDrawdown(point.drawdown)],
  ];
  return (
    <div className="readout" data-testid="readout">
      <p className="num">
        {candleLabel(point.time, view.interval)}
        {point.time + SECONDS[view.interval] > now && <small> still open</small>}
      </p>
      <dl>
        {cells.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd className="num">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function DataTable({ view }: { view: View }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="table" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        Data table, {view.points.length} {view.interval} candles
      </summary>
      {open && (
        <div className="scroll" role="region" aria-label="Candles in view" tabIndex={0}>
          <table>
            <caption className="sr-only">
              ZEC prices in US dollars, {view.interval} candles in view, newest first. Dates are the start of each candle in UTC.
            </caption>
            <thead>
              <tr>
                {["Start (UTC)", "Open", "High", "Low", "Close", "Volume (ZEC)", "Trades", "Drawdown"].map((name) => (
                  <th key={name} scope="col">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.points.toReversed().map((point) => (
                <tr key={point.time}>
                  <th scope="row">{isoDate(point.time)}</th>
                  <td>{formatDecimal(point.open)}</td>
                  <td>{formatDecimal(point.high)}</td>
                  <td>{formatDecimal(point.low)}</td>
                  <td>{formatDecimal(point.close)}</td>
                  <td>{formatDecimal(point.volume)}</td>
                  <td>{point.trades.toLocaleString("en-US")}</td>
                  <td>{formatDrawdown(point.drawdown)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

export function App() {
  const { weekly, daily, refresh } = useMarket();
  const [settings, setSettings] = useState(readSettings);
  const [cursor, setCursor] = useState<number | null>(null);
  const [clock, setClock] = useState(() => Math.floor(Date.now() / 1000));
  const { range, scale, skipLaunch } = settings;

  useEffect(() => {
    const timer = setInterval(() => setClock(Math.floor(Date.now() / 1000)), 30_000);
    return () => clearInterval(timer);
  }, []);
  const now = Math.max(clock, weekly.series?.fetchedAt ?? 0, daily.series?.fetchedAt ?? 0);

  function update(change: Partial<Settings>) {
    const next = { ...settings, ...change };
    setSettings(next);
    setCursor(null);
    writeSettings(next);
  }

  const wanted: Interval = RANGES.find((item) => item.id === range)!.interval;
  const feed = wanted === "daily" ? daily : weekly;
  const waiting = feed.loading && !feed.series;
  const view = useMemo(
    () => (waiting ? null : buildView(weekly.series, daily.series, range, skipLaunch)),
    [waiting, weekly.series, daily.series, range, skipLaunch],
  );

  const newest = daily.series ?? weekly.series;
  const latest = newest?.candles.at(-1);
  const launch = weekly.series?.candles.filter((candle) => candle.time >= LAUNCH_TIME && candle.time < LAUNCH_END) ?? [];
  const launchWeek = launch[0]?.time === LAUNCH_TIME ? launch[0] : undefined;
  const oddLow = weekly.series?.candles.find((candle) => candle.time === ODD_LOW_TIME);
  const selected = view && cursor !== null ? Math.min(cursor, view.points.length - 1) : null;
  const lastPoint = view?.points.at(-1);
  const lowest = view?.points.reduce((worst, point) => (point.drawdown < worst.drawdown ? point : worst));
  const refreshing = weekly.loading || daily.loading;

  return (
    <>
      <main className="page">
        <header className="top">
          <div>
            <h1>ZEC price history</h1>
            <p>ZEC in US dollars on Kraken, from the launch week to now.</p>
          </div>
          <div className="feeds">
            <p>
              <span>{feedText("Weekly", weekly, now)}</span>
              <span>{feedText("Daily", daily, now)}</span>
            </p>
            <button type="button" onClick={refresh} disabled={refreshing}>
              {refreshing ? "Loading" : "Refresh"}
            </button>
          </div>
        </header>

        <div role="status">
          {weekly.failed && (
            <p className="notice">
              {weekly.series?.origin === "snapshot"
                ? `Kraken's weekly candles could not be read. Weekly ranges use a copy saved on ${isoDate(weekly.series.fetchedAt)} and may be out of date.`
                : weekly.series
                  ? "Kraken's weekly candles could not be refreshed. The earlier reading is still shown."
                  : "Kraken's weekly candles could not be read, and the saved copy did not load."}
            </p>
          )}
          {daily.failed && (
            <p className="notice">
              {daily.series
                ? "Kraken's daily candles could not be refreshed. The earlier reading is still shown."
                : "Kraken's daily candles could not be read. Short ranges use weekly candles instead."}
            </p>
          )}
        </div>

        {view && lastPoint && lowest && latest && newest && (
          <dl className="stats">
            <Stat name="Last price" value={formatUsd(latest.close)}>
              {newest.origin === "snapshot" ? "Saved copy. " : ""}
              {newest.interval === "daily" ? "Daily" : "Weekly"} candle, <span className="date">{isoDate(latest.time)}</span>
              {latest.time + SECONDS[newest.interval] > now ? ", still open" : ""}
            </Stat>
            <Stat name="Change in view" value={formatBasisPoints(changeBasisPoints(view.points[0]!.close, lastPoint.close))}>
              From the {formatUsd(view.points[0]!.close)} close, <When time={view.points[0]!.time} interval={view.interval} />
            </Stat>
            <Stat name="Below the highest close" value={formatDrawdown(lastPoint.drawdown)}>
              {formatUsd(view.peak.close)}, <When time={view.peak.time} interval={view.peak.interval} />
            </Stat>
            <Stat name="Deepest drawdown in view" value={formatDrawdown(lowest.drawdown)}>
              {formatUsd(lowest.close)}, <When time={lowest.time} interval={view.interval} />
            </Stat>
          </dl>
        )}

        <section aria-labelledby="chart-title" className="chart-block">
          <h2 id="chart-title" className="sr-only">
            Chart
          </h2>
          <div className="tools">
            <Choice legend="Range" name="range" options={RANGES} value={range} onChange={(value) => update({ range: value })} />
            <Choice
              legend="Price scale"
              name="scale"
              options={[
                { id: "log", label: "Log", name: "Log scale" },
                { id: "linear", label: "Linear", name: "Linear scale" },
              ]}
              value={scale}
              onChange={(value) => update({ scale: value })}
            />
            <label className="check">
              <input type="checkbox" checked={skipLaunch} onChange={(event) => update({ skipLaunch: event.target.checked })} />
              Leave out the first {LAUNCH_WEEKS} weeks
            </label>
            <button type="button" disabled={!view} onClick={() => view && downloadCsv(view)}>
              Export CSV
            </button>
          </div>
          {view ? (
            <>
              <Readout view={view} index={selected ?? view.points.length - 1} now={now} />
              <Chart view={view} scale={scale} cursor={selected} onCursor={setCursor} />
              <p id="chart-help" className="hint">
                Line: {view.interval} close. Bars: high to low. With the chart focused, use the arrow keys, Page Up, Page Down, Home and End
                to move between candles, and Escape to clear.
              </p>
              <DataTable view={view} />
            </>
          ) : (
            <p className="empty">{waiting ? `Loading ${wanted} candles from Kraken.` : "No price data is available. Try Refresh in a moment."}</p>
          )}
        </section>

        {view && (
          <div className="columns">
            <ReturnPanel weekly={weekly.series} daily={daily.series} view={view} now={now} />
            <section className="panel" aria-labelledby="halving-title">
              <h2 id="halving-title">Halvings</h2>
              <table className="halvings">
                <thead>
                  <tr>
                    <th scope="col">Block</th>
                    <th scope="col">Date (UTC)</th>
                    <th scope="col">ZEC per block</th>
                    <th scope="col">Weekly close</th>
                  </tr>
                </thead>
                <tbody>
                  {HALVINGS.map((halving) => {
                    const match = candleOn(halving.time, weekly.series, null);
                    return (
                      <tr key={halving.height}>
                        <th scope="row">{halving.height.toLocaleString("en-US")}</th>
                        <td>{isoDate(halving.time)}</td>
                        <td>
                          {halving.before} to {halving.after}
                        </td>
                        <td>{match ? formatUsd(match.candle.close) : "No data"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="hint">
                Times and subsidies are read from the raw blocks at each height. The halving rule is in{" "}
                <a href="https://zips.z.cash/zip-0208">ZIP 208</a>.
              </p>
            </section>
            {launchWeek && (
              <section className="panel wide" aria-labelledby="launch-title">
                <h2 id="launch-title">Reading the extreme prices</h2>
                <p>
                  The first weekly candle opened at {formatUsd(launchWeek.open)}, reached {formatUsd(launchWeek.high)} and closed at{" "}
                  {formatUsd(launchWeek.close)}, on only {formatVolume(launchWeek.volume)} traded in the whole week. Very little ZEC existed
                  yet, so a few small trades set those prices. They are real prints, but not a price at which much could be bought or sold.
                </p>
                <p>
                  The log scale gives equal height to equal percentage moves, so these weeks and later years fit on one chart. Drawdowns use
                  closes, not highs, but the {formatUsd(launchWeek.close)} launch close still sets the early peak. Leaving out the first{" "}
                  {LAUNCH_WEEKS} weeks starts the chart and the peak on {isoDate(LAUNCH_END)}.
                </p>
                {oddLow && (
                  <p>
                    One later bar also stands out: the week from {isoDate(oddLow.time)} has a low of {formatUsd(oddLow.low)} although it
                    opened at {formatUsd(oddLow.open)} and closed at {formatUsd(oddLow.close)}. It is shown as Kraken reports it.
                  </p>
                )}
              </section>
            )}
          </div>
        )}
      </main>
      <footer>
        <p>
          Prices: <a href="https://docs.kraken.com/api/docs/rest-api/get-ohlc-data">Kraken public OHLC API</a>, ZEC/USD, one exchange only.
          Halving blocks: <a href="https://blockchair.com/zcash">Blockchair</a>. Dates are UTC.
        </p>
        <p>
          Independent and not affiliated with the Electric Coin Company or the Zcash Foundation. Not financial advice.{" "}
          <a href="https://github.com/zkforgeOS/zec-price-history">Source code</a>
        </p>
      </footer>
    </>
  );
}
