import { useCallback, useEffect, useState } from "react";
import { fetchSeries, loadSnapshot, type Interval, type Series } from "./lib/candles";

export interface Feed {
  series: Series | null;
  loading: boolean;
  failed: boolean;
}

const START: Feed = { series: null, loading: true, failed: false };

async function read(interval: Interval, previous: Series | null): Promise<Feed> {
  try {
    return { series: await fetchSeries(interval), loading: false, failed: false };
  } catch {
    if (previous) return { series: previous, loading: false, failed: true };
    const snapshot = interval === "weekly" ? await loadSnapshot().catch(() => null) : null;
    return { series: snapshot, loading: false, failed: true };
  }
}

/** Loads both candle feeds. Each one can fail without affecting the other. */
export function useMarket() {
  const [weekly, setWeekly] = useState<Feed>(START);
  const [daily, setDaily] = useState<Feed>(START);

  useEffect(() => {
    let active = true;
    void read("weekly", null).then((feed) => active && setWeekly(feed));
    void read("daily", null).then((feed) => active && setDaily(feed));
    return () => {
      active = false;
    };
  }, []);

  const refresh = useCallback(() => {
    setWeekly((feed) => ({ ...feed, loading: true }));
    setDaily((feed) => ({ ...feed, loading: true }));
    void read("weekly", weekly.series).then(setWeekly);
    void read("daily", daily.series).then(setDaily);
  }, [weekly.series, daily.series]);

  return { weekly, daily, refresh };
}
