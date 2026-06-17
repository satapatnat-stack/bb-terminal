import { useEffect, useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { fetchHistorical, fetchMostActive, fetchQuote } from "@/lib/api";
import { fmtPct, fmtPrice, fmtVolume } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/store/workspaceStore";

interface ScannerRow {
  symbol: string;
  name: string;
  price?: number;
  changePct?: number;
  volume?: number;
  avgVol?: number;
  rvol?: number;
  rangePct?: number;
  score?: number;
}

type RvolPeriod = "1D" | "1W" | "1M";

const RVOL_UNIVERSE = 40;
const MAX_ROWS = 24;
const RVOL_PERIOD_CFG: Record<RvolPeriod, { lookbackDays: number; barsBack: number; minRvol: number; minRange: number }> = {
  "1D": { lookbackDays: 35, barsBack: 1, minRvol: 1.4, minRange: 2.0 },
  "1W": { lookbackDays: 70, barsBack: 5, minRvol: 1.25, minRange: 1.4 },
  "1M": { lookbackDays: 120, barsBack: 21, minRvol: 1.15, minRange: 3.2 },
};

function periodPct(values: number[], barsBack: number): number | undefined {
  if (values.length < barsBack + 1) return undefined;
  const last = values[values.length - 1];
  const prev = values[values.length - 1 - barsBack];
  if (!prev) return undefined;
  return ((last - prev) / prev) * 100;
}

function periodRangePct(values: number[], barsBack: number): number | undefined {
  if (values.length < barsBack + 1) return undefined;
  const window = values.slice(-1 - barsBack);
  if (window.length === 0) return undefined;
  const baseline = window[0];
  if (!baseline) return undefined;
  const max = Math.max(...window);
  const min = Math.min(...window);
  return ((max - min) / baseline) * 100;
}

export function RVOL() {
  const openTab = useWorkspace((s) => s.openTab);
  const [period, setPeriod] = useState<RvolPeriod>(() => {
    try {
      const saved = localStorage.getItem("bbterminal-rvol-period");
      return saved === "1D" || saved === "1W" || saved === "1M" ? saved : "1W";
    } catch {
      return "1W";
    }
  });
  const cfg = RVOL_PERIOD_CFG[period];
  useEffect(() => {
    try {
      localStorage.setItem("bbterminal-rvol-period", period);
    } catch {}
  }, [period]);
  const tape = useQuery({ queryKey: ["rvol-active"], queryFn: fetchMostActive, refetchInterval: 60_000 });
  const symbols = useMemo(() => (tape.data ?? []).slice(0, RVOL_UNIVERSE).map((m) => m.symbol), [tape.data]);

  const quoteQueries = useQueries({
    queries: symbols.map((symbol) => ({
      queryKey: ["rvol-quote", symbol],
      queryFn: () => fetchQuote(symbol),
      refetchInterval: 30_000,
    })),
  });

  const histQueries = useQueries({
    queries: symbols.map((symbol) => ({
      queryKey: ["rvol-hist", symbol, period],
      queryFn: () =>
        fetchHistorical(symbol, {
          interval: "1d",
          start_date: new Date(Date.now() - cfg.lookbackDays * 864e5).toISOString().slice(0, 10),
        }),
      refetchInterval: 90_000,
    })),
  });

  const rows = useMemo<ScannerRow[]>(() => {
    return symbols.map((symbol, i) => {
      const base = (tape.data ?? []).find((m) => m.symbol === symbol);
      const q = quoteQueries[i].data;
      const hist = histQueries[i].data ?? [];
      const values = hist.map((x) => x.close).filter((v): v is number => typeof v === "number");
      const volume = q?.volume ?? base?.volume;
      const avgVol = q?.volume_average;
      const rvol = volume != null && avgVol != null && avgVol > 0 ? volume / avgVol : undefined;
      const movePct =
        period === "1D"
          ? (base?.percent_change != null ? base.percent_change * 100 : periodPct(values, cfg.barsBack))
          : periodPct(values, cfg.barsBack);
      const dayRangePct =
        q?.high != null && q?.low != null && q?.prev_close != null && q.prev_close > 0 ? ((q.high - q.low) / q.prev_close) * 100 : undefined;
      const rangePct = period === "1D" ? (dayRangePct ?? periodRangePct(values, cfg.barsBack)) : periodRangePct(values, cfg.barsBack);
      const score = rvol != null && rangePct != null ? rvol * rangePct : undefined;
      return {
        symbol,
        name: base?.name ?? symbol,
        price: q?.last_price ?? base?.price,
        changePct: movePct,
        volume,
        avgVol,
        rvol,
        rangePct,
        score,
      };
    });
  }, [symbols, tape.data, quoteQueries, histQueries, period, cfg.barsBack]);

  const ranked = useMemo(() => {
    return rows
      .filter((r) => r.rvol != null && r.rangePct != null)
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  }, [rows]);

  const unusual = ranked.filter((r) => (r.rvol ?? 0) >= cfg.minRvol && (r.rangePct ?? 0) >= cfg.minRange).slice(0, MAX_ROWS);
  const quoteErrorCount = quoteQueries.filter((q) => q.isError).length;
  const histErrorCount = histQueries.filter((q) => q.isError).length;

  return (
    <div className="p-3 h-full grid gap-3 grid-rows-[auto_1fr]">
      <div className="panel">
        <div className="panel-header">
          <span>RVOL - RANGE BREAK SCANNER</span>
          <span className="sub-header normal-case tracking-normal font-normal">{period} mode: rvol &gt;= {cfg.minRvol}, range% &gt;= {cfg.minRange}</span>
        </div>
        <div className="px-2 pt-2 pb-1 flex items-center justify-end border-b border-term-border">
          <label className="text-[11px] text-term-muted flex items-center gap-2">
            <span>Period</span>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as RvolPeriod)}
              className="bg-term-panel2 border border-term-border px-2 py-0.5 text-term-heading focus:outline-none focus:border-term-amber"
            >
              <option value="1D">1D</option>
              <option value="1W">1W</option>
              <option value="1M">1M</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 p-2 text-[12px]">
          <Stat label="Universe" value={String(rows.length)} />
          <Stat label="Qualified" value={String(unusual.length)} />
          <Stat label="Top Score" value={ranked[0]?.score?.toFixed(2) ?? "-"} />
          <Stat label="Feed Health" value={quoteErrorCount + histErrorCount > 0 ? `${quoteErrorCount}q/${histErrorCount}h errs` : "OK"} />
        </div>
      </div>

      <div className="panel min-h-0">
        <div className="panel-header">
          <span>UNUSUAL VOLUME + RANGE EXPANSION</span>
          <span className="sub-header normal-case tracking-normal font-normal">click row {"->"} INTEL</span>
        </div>
        <div className="flex-1 overflow-auto scroll-thin">
          <table className="w-full grid-data text-[12px]">
            <thead>
              <tr>
                <th>#</th>
                <th>Symbol</th>
                <th>Name</th>
                <th className="text-right">Price</th>
                <th className="text-right">{period} %</th>
                <th className="text-right">RVOL</th>
                <th className="text-right">Range %</th>
                <th className="text-right">Score</th>
                <th className="text-right">Volume</th>
              </tr>
            </thead>
            <tbody>
              {unusual.map((r, i) => (
                <tr key={r.symbol} onClick={() => openTab("INTEL", r.symbol)} className="cursor-pointer hover:bg-term-amberSubtle">
                  <td className="num text-term-muted">{i + 1}</td>
                  <td className="num text-term-amber font-semibold">{r.symbol}</td>
                  <td className="truncate max-w-[260px] text-term-heading">{r.name}</td>
                  <td className="num text-right">{fmtPrice(r.price)}</td>
                  <td className={cn("num text-right", (r.changePct ?? 0) >= 0 ? "up" : "down")}>{fmtPct(r.changePct)}</td>
                  <td className={cn("num text-right", (r.rvol ?? 0) >= 2 ? "up" : "amber")}>{r.rvol?.toFixed(2) ?? "-"}</td>
                  <td className="num text-right">{fmtPct(r.rangePct)}</td>
                  <td className="num text-right">{r.score?.toFixed(2) ?? "-"}</td>
                  <td className="num text-right text-term-muted">{fmtVolume(r.volume)}</td>
                </tr>
              ))}
              {unusual.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-3 text-term-muted">Loading or no qualifiers yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-term-border p-2 bg-term-bg2">
      <div className="sub-header">{label}</div>
      <div className="num text-[16px] text-term-heading">{value}</div>
    </div>
  );
}
