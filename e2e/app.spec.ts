import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

type Row = [number, string, string, string, string, string, string, number];
const snapshot = JSON.parse(readFileSync("src/data/weekly-snapshot.json", "utf8")) as { fetchedAt: string; rows: Row[] };
const weekly = snapshot.rows;
const DAY = 86_400;
const END = weekly.at(-1)![0] + 6 * DAY;
const daily: Row[] = Array.from({ length: 720 }, (_, index) => {
  const price = (index: number) => (100 + index).toFixed(2);
  return [END - (719 - index) * DAY, price(index), price(index + 2), price(index - 1), price(index + 1), price(index), "12.50000000", 7];
});
const iso = (time: number) => new Date(time * 1000).toISOString().slice(0, 10);

async function open(page: Page, options: { path?: string; weekly?: unknown; daily?: unknown } = {}) {
  await page.clock.setFixedTime(new Date((END + DAY / 2) * 1000));
  await page.route("https://api.kraken.com/**", (route) => {
    const kind = route.request().url().includes("interval=1440") ? "daily" : "weekly";
    const rows = kind in options ? options[kind] : kind === "daily" ? daily : weekly;
    if (rows === null) return route.fulfill({ status: 503, body: "" });
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { error: [], result: { XZECZUSD: rows, last: 0 } },
    });
  });
  await page.goto(options.path ?? "/");
}

test("[A1] opens on the full history with a log scale and changes with the controls", async ({ page }) => {
  await open(page);
  const slider = page.getByRole("slider");
  await expect(slider).toHaveAttribute("aria-valuemax", String(weekly.length));
  await expect(page.getByRole("radio", { name: "Full history" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Log scale" })).toBeChecked();
  await expect(slider.getByText("$10,000", { exact: true })).toBeVisible();
  await expect(slider.getByText("Halving 1")).toBeVisible();
  await expect(slider.getByText("Halving 2")).toBeVisible();

  const logLine = await page.locator(".closes").getAttribute("d");
  await page.getByRole("radio", { name: "Linear scale" }).check();
  await expect(page.locator(".closes")).not.toHaveAttribute("d", logLine!);
  await page.getByRole("radio", { name: "3 months" }).check();
  await expect(page.getByText(/Data table, 9\d daily candles/)).toBeVisible();
  await expect(slider.getByText("Halving 1")).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("radio", { name: "3 months" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Linear scale" })).toBeChecked();
});

test("[A2] moves the crosshair by keyboard and pointer", async ({ page }) => {
  await open(page);
  const slider = page.getByRole("slider");
  const readout = page.getByTestId("readout");
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", /Week from 2016-10-27, close \$1,000\.00, high \$30,000\.00/);
  await expect(readout).toContainText("$12,001.00");
  await page.keyboard.press("ArrowRight");
  await expect(readout).toContainText("Week from 2016-11-03");
  await page.keyboard.press("End");
  await expect(readout).toContainText(iso(weekly.at(-1)![0]));
  await expect(page.getByTestId("crosshair")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("crosshair")).toHaveCount(0);

  await slider.hover({ position: { x: 2, y: 200 } });
  await expect(readout).toContainText("Week from 2016-10-27");
  await page.mouse.move(0, 0);
  await expect(page.getByTestId("crosshair")).toHaveCount(0);
});

test("[A3] can leave the launch weeks out of the chart and the drawdown", async ({ page }) => {
  await open(page);
  await page.getByLabel("Leave out the first 4 weeks").check();
  const slider = page.getByRole("slider");
  await expect(slider).toHaveAttribute("aria-valuemax", String(weekly.length - 4));
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", /Week from 2016-11-24.*drawdown 0\.0%/);
});

test("[A4] computes the return between two dates and names the candles", async ({ page }) => {
  await open(page);
  await page.getByLabel("From", { exact: true }).fill("2016-10-30");
  await page.getByLabel("To", { exact: true }).fill("2018-01-11");
  const result = page.locator("#return-result");
  await expect(page.getByTestId("return")).toContainText("\u221249.91%");
  await expect(result).toContainText("week from 2016-10-27");
  await expect(result).toContainText("week from 2018-01-11");

  await page.getByLabel("From", { exact: true }).fill("2019-01-01");
  await expect(result).toContainText("The start date must not be after the end date.");
  await page.getByLabel("From", { exact: true }).fill("2015-01-01");
  await expect(result).toContainText("No candle covers 2015-01-01.");
  await page.getByLabel("From", { exact: true }).fill("");
  await expect(result).toContainText("Enter two complete dates.");
  await expect(page.getByTestId("return")).toHaveCount(0);
});

test("[A5] exports and tabulates exactly the candles in view", async ({ page }) => {
  await open(page, { path: "/?range=1y" });
  await page.locator("summary").click();
  const rows = page.locator(".table tbody tr");
  await expect(rows.first()).toContainText(iso(END));
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
  const lines = readFileSync(await download.path(), "utf8").trimEnd().split("\n").slice(1);
  expect(lines).toHaveLength(await rows.count());
  // The last close is 820 and the launch week closed at 1000, so the drawdown is 18 percent.
  const last = daily.at(-1)!;
  expect(lines.at(-1)).toBe([iso(last[0]), "daily", ...last.slice(1), "-18.00"].join(","));
  expect(download.suggestedFilename()).toContain("zec-usd-daily-");
});

test("[A6] uses the dated copy when the weekly feed is malformed", async ({ page }) => {
  await open(page, { weekly: [[1, "oops"]] });
  await expect(page.getByRole("status")).toContainText(`a copy saved on ${snapshot.fetchedAt.slice(0, 10)}`);
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuemax", String(weekly.length));
});

test("[A6] falls back to weekly candles when the daily feed is down", async ({ page }) => {
  await open(page, { daily: null, path: "/?range=6m" });
  await expect(page.getByRole("status")).toContainText("Short ranges use weekly candles instead.");
  await expect(page.getByText(/Data table, 2\d weekly candles/)).toBeVisible();
});

for (const width of [360, 1280]) {
  test(`[A7] is accessible and fits at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    await page.locator("summary").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([]);
  });
}

test("live Kraken data still has the expected shape, or Kraken is unreachable", async ({ page }) => {
  const response = await page.request
    .get("https://api.kraken.com/0/public/OHLC?pair=ZECUSD&interval=10080", { timeout: 15_000 })
    .catch(() => null);
  const body = response?.ok() ? ((await response.json()) as { error: string[]; result?: { XZECZUSD: Row[] } }) : null;
  if (!body || body.error.length > 0) {
    test.info().annotations.push({ type: "outage", description: "Kraken was not reachable, live data was not compared" });
    return;
  }
  expect(body.result!.XZECZUSD[0]).toEqual(weekly[0]);
});
