// Writes the dated fallback of closed weekly candles used when Kraken is unreachable.
// Run with: node scripts/snapshot.mjs
import { mkdir, writeFile } from "node:fs/promises";

const source = "https://api.kraken.com/0/public/OHLC?pair=ZECUSD&interval=10080";
const WEEK = 604800;

const response = await globalThis.fetch(source);
if (!response.ok) throw new Error(`Kraken answered ${response.status}`);
const body = await response.json();
if (body.error?.length) throw new Error(body.error.join(", "));

const now = Math.floor(Date.now() / 1000);
const rows = body.result.XZECZUSD.filter((row) => row[0] + WEEK <= now);
if (rows.length < 500) throw new Error(`Expected at least 500 weekly candles, got ${rows.length}`);

const head = JSON.stringify({ source, fetchedAt: new Date(now * 1000).toISOString() }).slice(0, -1);
const lines = rows.map((row) => JSON.stringify(row)).join(",\n");
await mkdir("src/data", { recursive: true });
await writeFile("src/data/weekly-snapshot.json", `${head},"rows":[\n${lines}\n]}\n`);
globalThis.console.log(`${rows.length} closed weekly candles written`);
