import { useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { fetchGainers, fetchHistorical, fetchLosers } from "@/lib/api";
import { fmtPct, fmtPrice } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/store/workspaceStore";

const SECTORS = [
  { symbol: "XLK", name: "Technology" },
  { symbol: "XLF", name: "Financials" },
  { symbol: "XLV", name: "Health Care" },
  { symbol: "XLY", name: "Consumer Disc." },
  { symbol: "XLI", name: "Industrials" },
  { symbol: "XLP", name: "Consumer Staples" },
  { symbol: "XLE", name: "Energy" },
  { symbol: "XLB", name: "Materials" },
  { symbol: "XLU", name: "Utilities" },
  { symbol: "XLRE", name: "Real Estate" },
];

type HeatPeriod = "1D" | "1W" | "1M";

const HEAT_PERIOD_CFG: Record<HeatPeriod, { lookbackDays: number; barsBack: number }> = {
  "1D": { lookbackDays: 35, barsBack: 1 },
  "1W": { lookbackDays: 60, barsBack: 5 },
  "1M": { lookbackDays: 95, barsBack: 21 },
};

function periodPct(values: number[], barsBack: number): number | undefined {
  if (values.length < barsBack + 1) return undefined;
  const last = values[values.length - 1];
  const prev = values[values.length - 1 - barsBack];
  if (!prev) return undefined;
  return ((last - prev) / prev) * 100;
}

function heatBg(change?: number): string {
  if (change == null || Number.isNaN(change)) return "rgba(18,18,18,0.95)";
  const mag = Math.min(Math.abs(change) / 3, 1);
  if (change >= 0) return `rgba(24,110,24,${0.2 + mag * 0.45})`;
  return `rgba(125,24,24,${0.2 + mag * 0.45})`;
}

export function HEAT() {
  const openTab = useWorkspace((s) => s.openTab);
  const [period, setPeriod] = useState<HeatPeriod>("1W");
  const cfg = HEAT_PERIOD_CFG[period];

  const sectorQueries = useQueries({
    queries: SECTORS.map((s) => ({
      queryKey: ["heat-sector", s.symbol, period],
      queryFn: () => fetchHistorical(s.symbol, { interval: "1d", start_date: new Date(Date.now() - cfg.lookbackDays * 864e5).toISOString().slice(0, 10) }),
      refetchInterval: 60_000,
    })),
  });

  const gainers = useQuery({ queryKey: ["heat-gainers"], queryFn: fetchGainers, refetchInterval: 120_000 });
  const losers = useQuery({ queryKey: ["heat-losers"], queryFn: fetchLosers, refetchInterval: 120_000 });

  const sectorRows = useMemo(() => {
    return SECTORS.map((s, i) => {
      const data = sectorQueries[i].data ?? [];
      const last = data[data.length - 1];
      const values = data.map((x) => x.close).filter((v): v is number => typeof v === "number");
      const pct = periodPct(values, cfg.barsBack);
      return { ...s, last: last?.close, pct };
    });
  }, [sectorQueries, cfg.barsBack]);

  const moverCandidates = useMemo(() => {
    const list = [...(gainers.data ?? []), ...(losers.data ?? [])];
    const bySymbol = new Map<string, { symbol: string; name?: string }>();
    list.forEach((m) => {
      if (!bySymbol.has(m.symbol)) bySymbol.set(m.symbol, { symbol: m.symbol, name: m.name });
    });
    return [...bySymbol.values()].slice(0, 28);
  }, [gainers.data, losers.data]);

  const moverHistQueries = useQueries({
    queries: moverCandidates.map((m) => ({
      queryKey: ["heat-mover-hist", m.symbol, period],
      queryFn: () =>
        fetchHistorical(m.symbol, {
          interval: "1d",
          start_date: new Date(Date.now() - cfg.lookbackDays * 864e5).toISOString().slice(0, 10),
        }),
      refetchInterval: 60_000,
    })),
  });

  const movers = useMemo(() => {
    const rows = moverCandidates
      .map((m, i) => {
        const hist = moverHistQueries[i].data ?? [];
        const values = hist.map((x) => x.close).filter((v): v is number => typeof v === "number");
        const pct = periodPct(values, cfg.barsBack);
        const last = values[values.length - 1];
        if (pct == null || last == null) return null;
        return {
          symbol: m.symbol,
          name: m.name ?? m.symbol,
          price: last,
          periodPct: pct,
        };
      })
      .filter((x): x is { symbol: string; name: string; price: number; periodPct: number } => x != null);
    return rows
      .sort((a, b) => Math.abs(b.periodPct) - Math.abs(a.periodPct))
      .slice(0, 14);
  }, [moverCandidates, moverHistQueries, cfg.barsBack]);

  return (
    <div className="p-3 h-full grid gap-3 grid-rows-[auto_1fr]">
      <div className="panel">
        <div className="panel-header">
          <span>HEAT - US SECTOR MATRIX</span>
          <span className="sub-header normal-case tracking-normal font-normal">period-relative</span>
        </div>
        <div className="px-2 pt-2 pb-1 flex items-center justify-end border-b border-term-border">
          <label className="text-[11px] text-term-muted flex items-center gap-2">
            <span>Period</span>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as HeatPeriod)}
              className="bg-term-panel2 border border-term-border px-2 py-0.5 text-term-heading focus:outline-none focus:border-term-amber"
            >
              <option value="1D">1D</option>
              <option value="1W">1W</option>
              <option value="1M">1M</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2 p-2">
          {sectorRows.map((s) => (
            <button
              key={s.symbol}
              onClick={() => openTab("INTEL", s.symbol)}
              className="border border-term-border p-2 text-left hover:border-term-amber transition-colors"
              style={{ background: heatBg(s.pct) }}
            >
              <div className="text-term-amber text-[11px] font-bold tracking-wider">{s.symbol}</div>
              <div className="text-term-heading text-[12px] truncate">{s.name}</div>
              <div className="num text-[14px] mt-1">{fmtPrice(s.last)}</div>
              <div className={cn("num text-[11px]", (s.pct ?? 0) >= 0 ? "up" : "down")}>{fmtPct(s.pct)}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="panel min-h-0">
        <div className="panel-header">
          <span>HEAT - TOP MOVERS GRID</span>
          <span className="sub-header normal-case tracking-normal font-normal">{period} movers · click row {"->"} INTEL</span>
        </div>
        <div className="flex-1 overflow-auto scroll-thin">
          <table className="w-full grid-data text-[12px]">
            <thead>
              <tr>
                <th>#</th>
                <th>Symbol</th>
                <th>Name</th>
                <th className="text-right">Price</th>
                <th className="text-right">Day %</th>
              </tr>
            </thead>
            <tbody>
              {movers.map((m, i) => (
                <tr key={`${m.symbol}-${i}`} onClick={() => openTab("INTEL", m.symbol)} className="cursor-pointer hover:bg-term-amberSubtle">
                  <td className="num text-term-muted">{i + 1}</td>
                  <td className="num text-term-amber font-semibold">{m.symbol}</td>
                  <td className="truncate max-w-[260px] text-term-heading">{m.name}</td>
                  <td className="num text-right">{fmtPrice(m.price)}</td>
                  <td className={cn("num text-right", m.periodPct >= 0 ? "up" : "down")}>{fmtPct(m.periodPct)}</td>
                </tr>
              ))}
              {movers.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-3 text-term-muted">Loading...</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
