# ZEC Price History

[Open the application](https://zec-price-history.apps.zkforge.fun) | [Development timeline](https://zkforge.fun/applications/zec-price-history)

![Screenshot of ZEC Price History](docs/screenshot.png)

The full ZEC/USD price record on Kraken since the launch week of 27 October 2016, on one chart. It runs in the browser, needs no account and stores nothing.

The first weekly candle has a high of $30,000 on about 60 ZEC of volume. The application explains that week, opens on a log scale so that it does not flatten everything after it, and can leave the first four weeks out.

## Features

- Seven ranges from three months to the full history, on a log or linear scale. The range, scale and launch setting are kept in the address.
- A line of closes with high to low bars, and the two halvings marked.
- A crosshair for mouse, touch and keyboard: arrow keys, Page Up, Page Down, Home, End, and Escape to clear.
- Drawdown from the running highest close.
- Return between two dates, with the exact candles used.
- CSV export and a data table of the candles in view.

## How it works

- **Candles.** Ranges up to one year use daily candles, longer ranges use weekly ones. Every response is validated before use, and a malformed one is rejected as a whole.
- **Drawdown.** Each close is compared with the highest close so far, not with intraday highs. Daily ranges take earlier peaks from the weekly closes, so the peak can differ slightly between daily and weekly views.
- **Returns.** A date maps to the daily candle that contains it, or to the weekly candle before daily data begins. The change is computed with integer arithmetic from the price strings Kraken sends, rounded to 0.01 percent.
- **Outages.** If the weekly feed fails, a saved copy is shown with its date. If the daily feed fails, short ranges use weekly candles. The page says so in both cases.

## Data sources

| Data | Source | When it is read |
| --- | --- | --- |
| Weekly and daily candles | [Kraken public OHLC API](https://docs.kraken.com/api/docs/rest-api/get-ohlc-data), pair ZECUSD | In the browser, on load and on Refresh |
| Weekly fallback | The same Kraken endpoint, closed candles only, saved on 2026-12-22 in `src/data/weekly-snapshot.json` | Only when the live weekly feed fails |
| Halving times and subsidies | Raw blocks 1046399, 1046400, 2726399 and 2726400 from [Blockchair](https://blockchair.com/zcash), read on 2026-12-22 | Constants in `src/lib/analysis.ts` |
| Halving rule | [ZIP 208](https://zips.z.cash/zip-0208) | Reference |

`node scripts/snapshot.mjs` refreshes the fallback.

## Limitations

- One exchange only. Prices on other markets can differ.
- Kraken serves about 720 candles per interval. Daily data therefore covers about two years, and the weekly history will lose its launch weeks from the live feed around 2030.
- The newest candle is still open and changes until its period ends. It is labelled as such.
- A weekly close can fall up to six days after the date you choose. Returns ignore fees and taxes.
- Dates and candle boundaries are UTC. Weekly candles start on Thursdays.

## Getting started

Node.js 22 or newer is required.

```sh
npm ci
npm run dev
```

`npm run build` writes the static site to `dist/`.

## Testing

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run e2e
```

Unit tests cover validation, drawdowns, ranges, returns and the CSV. Browser tests run against the built site with stubbed Kraken responses, and include an accessibility check. One extra test compares the live launch candle with the saved copy and tolerates an outage: it then passes with a note that nothing was compared.

## Attribution

Price data comes from Kraken and block data from Blockchair. The chart uses [d3-scale](https://github.com/d3/d3-scale) and [d3-shape](https://github.com/d3/d3-shape) (ISC), with [React](https://react.dev) (MIT).

This project is independent and not affiliated with Kraken, the Electric Coin Company or the Zcash Foundation. Nothing here is financial advice.

## License

MIT, see [LICENSE](LICENSE).
