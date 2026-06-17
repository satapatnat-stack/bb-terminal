import { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { fetchCryptoHistorical, fetchFxHistorical, fetchHistorical, fetchIndexHistorical } from "@/lib/api";
import { fmtPrice } from "@/lib/format";
import { cn } from "@/lib/cn";

interface PairDef {
  id: string;
  left: string;
  right: string;
  label: string;
}

type PairPeriod = "3M" | "6M" | "1Y";

const PAIR_PERIOD_DAYS: Record<PairPeriod, number> = {
  "3M": 90,
  "6M": 180,
  "1Y": 365,
};

const PAIRS: PairDef[] = [
  { id: "MSFT_AAPL", left: "MSFT", right: "AAPL", label: "MSFT/AAPL" },
  { id: "XLE_SPY", left: "XLE", right: "SPY", label: "XLE/SPY" },
  { id: "GC_CL", left: "GC=F", right: "CL=F", label: "GC=F/CL=F" },
  { id: "QQQ_SPY", left: "QQQ", right: "SPY", label: "QQQ/SPY" },
  { id: "HYG_TLT", left: "HYG", right: "TLT", label: "HYG/TLT" },
  { id: "EUR_GBP", left: "EURUSD=X", right: "GBPUSD=X", label: "EURUSD/GBPUSD" },
];

function fetchSeries(symbol: string, days = 120) {
  if (symbol.endsWith("=X")) return fetchFxHistorical(symbol, days);
  if (symbol.startsWith("^")) return fetchIndexHistorical(symbol, days);
  if (symbol.endsWith("-USD")) return fetchCryptoHistorical(symbol, days);
  return fetchHistorical(symbol, {
    interval: "1d",
    start_date: new Date(Date.now() - (days + 15) * 864e5).toISOString().slice(0, 10),
  });
}

export function PAIR() {
  const [pairId, setPairId] = useState(PAIRS[0].id);
  const [period, setPeriod] = useState<PairPeriod>("6M");
  const pair = PAIRS.find((p) => p.id === pairId) ?? PAIRS[0];
  const lookbackDays = PAIR_PERIOD_DAYS[period];

  const [leftQ, rightQ] = useQueries({
    queries: [
      { queryKey: ["pair-left", pair.left, period], queryFn: () => fetchSeries(pair.left, lookbackDays), refetchInterval: 60_000 },
      { queryKey: ["pair-right", pair.right, period], queryFn: () => fetchSeries(pair.right, lookbackDays), refetchInterval: 60_000 },
    ],
  });

  const stats = useMemo(() => {
    const leftRows = leftQ.data ?? [];
    const rightRows = rightQ.data ?? [];
    const rightMap = new Map(rightRows.map((r) => [r.date, r.close]));
    const ratioSeries = leftRows
      .map((r) => {
        const b = rightMap.get(r.date);
        if (b == null || b === 0) return null;
        return { date: r.date, ratio: r.close / b };
      })
      .filter((x): x is { date: string; ratio: number } => x != null);
    const values = ratioSeries.map((r) => r.ratio);
    const last = values[values.length - 1];
    const mean = values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : undefined;
    const std =
      values.length > 1 && mean != null
        ? Math.sqrt(values.reduce((s, v) => s + (v - mean) * (v - mean), 0) / (values.length - 1))
        : undefined;
    const zscore = last != null && mean != null && std != null && std > 0 ? (last - mean) / std : undefined;
    return { ratioSeries, last, mean, std, zscore };
  }, [leftQ.data, rightQ.data]);

  const sparkPoints = useMemo(() => {
    const vals = stats.ratioSeries.map((r) => r.ratio);
    if (vals.length < 2) return "";
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    return vals
      .map((v, i) => {
        const x = (i / (vals.length - 1)) * 100;
        const y = 34 - ((v - min) / (max - min || 1)) * 28;
        return `${x},${y}`;
      })
      .join(" ");
  }, [stats.ratioSeries]);

  return (
    <div className="p-3 h-full grid gap-3 grid-rows-[auto_auto_1fr]">
      <div className="panel">
        <div className="panel-header">
          <span>PAIR - RELATIVE VALUE / SPREAD</span>
          <span className="sub-header normal-case tracking-normal font-normal">ratio + z-score monitor</span>
        </div>
        <div className="px-2 pt-2 flex items-center justify-end">
          <label className="text-[11px] text-term-muted flex items-center gap-2">
            <span>Period</span>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as PairPeriod)}
              className="bg-term-panel2 border border-term-border px-2 py-0.5 text-term-heading focus:outline-none focus:border-term-amber"
            >
              <option value="3M">3M</option>
              <option value="6M">6M</option>
              <option value="1Y">1Y</option>
            </select>
          </label>
        </div>
        <div className="px-2 py-2 border-b border-term-border flex flex-wrap gap-1">
          {PAIRS.map((p) => (
            <button
              key={p.id}
              onClick={() => setPairId(p.id)}
              className={cn(
                "px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] border",
                p.id === pair.id ? "border-term-amber text-term-amber bg-term-amberSubtle" : "border-term-border text-term-muted hover:text-term-amber"
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 p-2 text-[12px]">
          <Card label="Pair" value={pair.label} />
          <Card label="Latest Ratio" value={fmtPrice(stats.last, 4)} />
          <Card label="Mean" value={fmtPrice(stats.mean, 4)} />
          <Card label="Z-Score" value={stats.zscore == null ? "-" : `${stats.zscore >= 0 ? "+" : ""}${stats.zscore.toFixed(2)}`} tone={stats.zscore != null && Math.abs(stats.zscore) >= 1.5 ? "amber" : undefined} />
        </div>
      </div>

      <div className="panel p-2">
        <div className="sub-header mb-1">RATIO CHART ({period})</div>
        <div className="h-24 border border-term-border bg-term-bg2">
          {sparkPoints ? (
            <svg viewBox="0 0 100 36" className="w-full h-full">
              <polyline fill="none" stroke="#ff8c00" strokeWidth="1.6" points={sparkPoints} />
            </svg>
          ) : (
            <div className="h-full flex items-center justify-center text-term-muted text-[12px]">Loading...</div>
          )}
        </div>
      </div>

      <div className="panel min-h-0">
        <div className="panel-header">
          <span>RATIO TIME SERIES</span>
          <span className="sub-header normal-case tracking-normal font-normal">latest 60 points</span>
        </div>
        <div className="flex-1 overflow-auto scroll-thin">
          <table className="w-full grid-data text-[12px]">
            <thead>
              <tr>
                <th>Date</th>
                <th className="text-right">Ratio</th>
              </tr>
            </thead>
            <tbody>
              {stats.ratioSeries.slice(-60).reverse().map((r) => (
                <tr key={r.date}>
                  <td className="num">{r.date}</td>
                  <td className="num text-right">{fmtPrice(r.ratio, 4)}</td>
                </tr>
              ))}
              {stats.ratioSeries.length === 0 && (
                <tr>
                  <td colSpan={2} className="p-3 text-term-muted">No aligned series yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Card({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "amber";
}) {
  return (
    <div className="border border-term-border p-2 bg-term-bg2">
      <div className="sub-header">{label}</div>
      <div className={cn("num text-[15px] text-term-heading", tone === "amber" && "amber")}>{value}</div>
    </div>
  );
}
