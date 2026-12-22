import { useState } from "react";
import { candleOn, changeBasisPoints, isoDate, monthsBefore, multipleThousandths, parseDate, type Match, type View } from "./lib/analysis";
import { SECONDS, type Series } from "./lib/candles";
import { candleLabel, formatBasisPoints, formatMultiple, formatUsd } from "./lib/format";

interface Props {
  weekly: Series | null;
  daily: Series | null;
  view: View;
  now: number;
}

function Side({ name, match, now }: { name: string; match: Match; now: number }) {
  const open = match.candle.time + SECONDS[match.interval] > now;
  return (
    <div>
      <dt>{name}</dt>
      <dd>
        <span className="num">{formatUsd(match.candle.close)}</span>
        <small>
          {match.interval === "weekly" ? "Weekly close, " : "Daily close, "}
          {candleLabel(match.candle.time, match.interval).toLowerCase()}
          {open && ", still open"}
        </small>
      </dd>
    </div>
  );
}

export function ReturnPanel({ weekly, daily, view, now }: Props) {
  const lastTime = Math.max(...[weekly, daily].map((series) => series?.candles.at(-1)?.time ?? 0));
  const firstTime = Math.min(...[weekly, daily].map((series) => series?.candles[0]?.time ?? Infinity));
  const [chosen, setChosen] = useState<{ from: string; to: string } | null>(null);
  const { from, to } = chosen ?? { from: isoDate(monthsBefore(lastTime, 12)), to: isoDate(lastTime) };

  const start = parseDate(from);
  const end = parseDate(to);
  const startMatch = start === null ? null : candleOn(start, weekly, daily);
  const endMatch = end === null ? null : candleOn(end, weekly, daily);

  let problem = "";
  if (start === null || end === null) problem = "Enter two complete dates.";
  else if (start > end) problem = "The start date must not be after the end date.";
  else if (!startMatch || !endMatch) {
    problem = `No candle covers ${startMatch ? to : from}. The data starts on ${isoDate(firstTime)} and its last candle starts on ${isoDate(lastTime)}.`;
  }

  const change = !problem && startMatch && endMatch ? changeBasisPoints(startMatch.candle.close, endMatch.candle.close) : null;

  return (
    <section className="panel" aria-labelledby="return-title">
      <div className="panel-head">
        <h2 id="return-title">Return between two dates</h2>
        <button
          type="button"
          className="quiet"
          onClick={() => setChosen({ from: isoDate(view.points[0]!.time), to: isoDate(view.points.at(-1)!.time) })}
        >
          Use chart range
        </button>
      </div>
      <div className="dates">
        <label>
          From
          <input
            type="date"
            value={from}
            min={isoDate(firstTime)}
            max={isoDate(lastTime)}
            aria-describedby="return-result"
            onChange={(event) => setChosen({ from: event.target.value, to })}
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={to}
            min={isoDate(firstTime)}
            max={isoDate(lastTime)}
            aria-describedby="return-result"
            onChange={(event) => setChosen({ from, to: event.target.value })}
          />
        </label>
      </div>
      <div id="return-result" aria-live="polite">
        {change !== null && startMatch && endMatch ? (
          <>
            <p className="result num" data-testid="return">
              {formatBasisPoints(change)}
              <small>{formatMultiple(multipleThousandths(startMatch.candle.close, endMatch.candle.close))} the starting price</small>
            </p>
            <dl className="pairs">
              <Side name="Start" match={startMatch} now={now} />
              <Side name="End" match={endMatch} now={now} />
            </dl>
          </>
        ) : (
          <p className="problem">{problem}</p>
        )}
      </div>
      <p className="hint">
        A date uses the close of the daily candle that contains it, or of the weekly candle before daily data begins. A weekly close can
        fall up to six days after the date. Fees are not included.
      </p>
    </section>
  );
}
