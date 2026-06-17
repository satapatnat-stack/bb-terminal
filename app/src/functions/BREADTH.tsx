import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { fetchGainers, fetchIndexHistorical, fetchLosers, fetchMostActive, fetchOptions, fetchHistorical } from "@/lib/api";
import { fmtPct, fmtPrice, fmtVolume } from "@/lib/format";
import { cn } from "@/lib/cn";

const PCR_FALLBACK_SYMBOLS = ["SPY", "QQQ", "AAPL", "MSFT"];

export function BREADTH() {
  const gainers = useQuery({ queryKey: ["breadth-gainers"], queryFn: fetchGainers, refetchInterval: 120_000 });
  const losers = useQuery({ queryKey: ["breadth-losers"], queryFn: fetchLosers, refetchInterval: 120_000 });
  const active = useQuery({ queryKey: ["breadth-active"], queryFn: fetchMostActive, refetchInterval: 120_000 });
  const vix = useQuery({ queryKey: ["breadth-vix"], queryFn: () => fetchIndexHistorical("^VIX", 40), refetchInterval: 60_000 });
  const pcrQueries = useQueries({
    queries: PCR_FALLBACK_SYMBOLS.map((symbol) => ({
      queryKey: ["breadth-options", symbol],
      queryFn: () => fetchOptions(symbol),
      refetchInterval: 180_000,
    })),
  });

  const activeSymbols = useMemo(() => (active.data ?? []).slice(0, 20).map((m) => m.symbol), [active.data]);
  const activeHistory = useQueries({
    queries: activeSymbols.map((symbol) => ({
      queryKey: ["breadth-breakout", symbol],
      queryFn: () => fetchHistorical(symbol, { interval: "1d", start_date: new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10) }),
      refetchInterval: 180_000,
    })),
  });

  const advanceCount = gainers.data?.length ?? 0;
  const declineCount = losers.data?.length ?? 0;
  const adRatio = declineCount > 0 ? advanceCount / declineCount : undefined;
  const upVol = (gainers.data ?? []).reduce((sum, row) => sum + (row.volume ?? 0), 0);
  const downVol = (losers.data ?? []).reduce((sum, row) => sum + (row.volume ?? 0), 0);
  const upDownVolRatio = downVol > 0 ? upVol / downVol : undefined;

  const breakoutStats = useMemo(() => {
    let highs = 0;
    let lows = 0;
    activeHistory.forEach((q) => {
      const candles = q.data ?? [];
      if (candles.length < 15) return;
      const last = candles[candles.length - 1]?.close;
      const lookback = candles.slice(-21, -1).map((c) => c.close);
      if (!last || lookback.length === 0) return;
      const max = Math.max(...lookback);
      const min = Math.min(...lookback);
      if (last >= max) highs += 1;
      if (last <= min) lows += 1;
    });
    return { highs, lows };
  }, [activeHistory]);

  const pcr = useMemo(() => {
    const matchedIdx = pcrQueries.findIndex((q) => (q.data?.length ?? 0) > 0);
    const rows = matchedIdx >= 0 ? pcrQueries[matchedIdx].data ?? [] : [];
    let putVol = 0;
    let callVol = 0;
    let putOi = 0;
    let callOi = 0;
    rows.forEach((r) => {
      if (r.option_type === "put") {
        putVol += r.volume ?? 0;
        putOi += r.open_interest ?? 0;
      } else if (r.option_type === "call") {
        callVol += r.volume ?? 0;
        callOi += r.open_interest ?? 0;
      }
    });
    return {
      symbol: matchedIdx >= 0 ? PCR_FALLBACK_SYMBOLS[matchedIdx] : undefined,
      vol: callVol > 0 ? putVol / callVol : undefined,
      oi: callOi > 0 ? putOi / callOi : undefined,
    };
  }, [pcrQueries]);

  const vixState = useMemo(() => {
    const rows = vix.data ?? [];
    const last = rows[rows.length - 1]?.close;
    const avg20 = rows.slice(-20).reduce((sum, row) => sum + row.close, 0) / Math.max(rows.slice(-20).length, 1);
    const regime = last == null ? "N/A" : last < 16 ? "Calm" : last < 22 ? "Neutral" : "Stress";
    return { last, avg20: Number.isFinite(avg20) ? avg20 : undefined, regime };
  }, [vix.data]);

  return (
    <div className="p-3 h-full grid gap-3 grid-cols-1 lg:grid-cols-3">
      <div className="panel lg:col-span-2">
        <div className="panel-header">
          <span>BREADTH - INTERNALS</span>
          <span className="sub-header normal-case tracking-normal font-normal">sample-based breadth in keyless mode</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 p-2 text-[12px]">
          <Metric label="Advancers" value={String(advanceCount)} tone="up" />
          <Metric label="Decliners" value={String(declineCount)} tone="down" />
          <Metric label="A/D Ratio" value={adRatio == null ? "-" : adRatio.toFixed(2)} tone={adRatio != null && adRatio >= 1 ? "up" : "down"} />
          <Metric label="Up/Down Vol" value={upDownVolRatio == null ? "-" : upDownVolRatio.toFixed(2)} tone={upDownVolRatio != null && upDownVolRatio >= 1 ? "up" : "down"} />
          <Metric label="20D New Highs" value={String(breakoutStats.highs)} tone="up" />
          <Metric label="20D New Lows" value={String(breakoutStats.lows)} tone="down" />
          <Metric label="Put/Call Vol" value={pcr.vol == null ? "-" : pcr.vol.toFixed(2)} tone={pcr.vol != null && pcr.vol > 1 ? "down" : "up"} />
          <Metric label="Put/Call OI" value={pcr.oi == null ? "-" : pcr.oi.toFixed(2)} tone={pcr.oi != null && pcr.oi > 1 ? "down" : "up"} />
        </div>
        {!pcr.symbol && <div className="px-2 pb-2 text-[11px] text-term-muted">Options-derived put/call metrics unavailable in current keyless feed.</div>}
        {pcr.symbol && <div className="px-2 pb-2 text-[11px] text-term-muted">Put/call metrics sourced from {pcr.symbol} options chain.</div>}
      </div>

      <div className="panel">
        <div className="panel-header">
          <span>VOL REGIME</span>
          <span className={cn("num", vixState.regime === "Calm" ? "up" : vixState.regime === "Stress" ? "down" : "amber")}>
            {vixState.regime}
          </span>
        </div>
        <div className="p-3 text-[12px] grid gap-2">
          <div className="flex justify-between">
            <span className="sub-header">VIX LAST</span>
            <span className="num text-term-heading">{fmtPrice(vixState.last, 2)}</span>
          </div>
          <div className="flex justify-between">
            <span className="sub-header">VIX 20D AVG</span>
            <span className="num text-term-heading">{fmtPrice(vixState.avg20, 2)}</span>
          </div>
          <div className="sub-header mt-2">Modeled from VIX close and sample breadth internals.</div>
        </div>
      </div>

      <div className="panel lg:col-span-3 min-h-0">
        <div className="panel-header">
          <span>BREADTH - ACTIVE TAPE</span>
          <span className="sub-header normal-case tracking-normal font-normal">top active proxy for highs/lows and volume breadth</span>
        </div>
        <div className="flex-1 overflow-auto scroll-thin">
          <table className="w-full grid-data text-[12px]">
            <thead>
              <tr>
                <th>Symbol</th>
                <th>Name</th>
                <th className="text-right">Price</th>
                <th className="text-right">Day %</th>
                <th className="text-right">Volume</th>
              </tr>
            </thead>
            <tbody>
              {(active.data ?? []).slice(0, 20).map((row) => (
                <tr key={row.symbol}>
                  <td className="num text-term-amber font-semibold">{row.symbol}</td>
                  <td className="truncate max-w-[300px] text-term-heading">{row.name ?? row.symbol}</td>
                  <td className="num text-right">{fmtPrice(row.price)}</td>
                  <td className={cn("num text-right", row.percent_change >= 0 ? "up" : "down")}>{fmtPct(row.percent_change * 100)}</td>
                  <td className="num text-right text-term-muted">{fmtVolume(row.volume)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone: "up" | "down" | "amber" }) {
  return (
    <div className="border border-term-border p-2 bg-term-bg2">
      <div className="sub-header">{label}</div>
      <div className={cn("num text-[16px]", tone === "up" && "up", tone === "down" && "down", tone === "amber" && "amber")}>{value}</div>
    </div>
  );
}
