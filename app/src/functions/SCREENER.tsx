import { useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { fetchGainers, fetchHistorical, fetchLosers, fetchMostActive } from "@/lib/api";
import { fmtPct, fmtPrice, fmtVolume } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/store/workspaceStore";

type Preset = "MOMENTUM" | "MEAN_REVERSION" | "POST_EARNINGS_DRIFT";
type ScreenerPeriod = "1D" | "1W" | "1M";

const PRESETS: Array<{ id: Preset; label: string; hint: string }> = [
  { id: "MOMENTUM", label: "Momentum Continuation", hint: "macro+swing: persistent trend + participation" },
  { id: "MEAN_REVERSION", label: "Mean Reversion", hint: "macro+swing: stretched downside with liquidity" },
  { id: "POST_EARNINGS_DRIFT", label: "Post Earnings Drift", hint: "macro+swing: post-earnings continuation setup" },
];

const MOMENTUM_MIN_DAY_PCT = 0.03;
const MOMENTUM_MIN_VOL = 1_500_000;
const REVERSION_MIN_DAY_PCT = -0.04;
const REVERSION_MIN_VOL = 1_000_000;
const DRIFT_MIN_ABS_DAY_PCT = 0.02;
const MAX_SCREEN_ROWS = 40;
const PERIOD_CFG: Record<ScreenerPeriod, { lookbackDays: number; barsBack: number; momentumMinPct: number; reversionMinPct: number; driftMinAbsPct: number }> = {
  "1D": { lookbackDays: 35, barsBack: 1, momentumMinPct: MOMENTUM_MIN_DAY_PCT * 100, reversionMinPct: REVERSION_MIN_DAY_PCT * 100, driftMinAbsPct: DRIFT_MIN_ABS_DAY_PCT * 100 },
  "1W": { lookbackDays: 70, barsBack: 5, momentumMinPct: 5.5, reversionMinPct: -5.5, driftMinAbsPct: 4.0 },
  "1M": { lookbackDays: 120, barsBack: 21, momentumMinPct: 9.0, reversionMinPct: -9.0, driftMinAbsPct: 7.0 },
};

function periodPct(values: number[], barsBack: number): number | undefined {
  if (values.length < barsBack + 1) return undefined;
  const last = values[values.length - 1];
  const prev = values[values.length - 1 - barsBack];
  if (!prev) return undefined;
  return ((last - prev) / prev) * 100;
}

export function SCREENER() {
  const [preset, setPreset] = useState<Preset>("MOMENTUM");
  const [period, setPeriod] = useState<ScreenerPeriod>(() => {
    try {
      const saved = localStorage.getItem("bbterminal-screener-period");
      return saved === "1D" || saved === "1W" || saved === "1M" ? saved : "1W";
    } catch {
      return "1W";
    }
  });
  const openTab = useWorkspace((s) => s.openTab);
  const cfg = PERIOD_CFG[period];
  const gainers = useQuery({ queryKey: ["screener-gainers"], queryFn: fetchGainers, refetchInterval: 120_000 });
  const losers = useQuery({ queryKey: ["screener-losers"], queryFn: fetchLosers, refetchInterval: 120_000 });
  const active = useQuery({ queryKey: ["screener-active"], queryFn: fetchMostActive, refetchInterval: 120_000 });

  const candidates = useMemo(() => {
    const bucket = [...(gainers.data ?? []), ...(losers.data ?? []), ...(active.data ?? [])];
    const seen = new Set<string>();
    const symbols: string[] = [];
    bucket.forEach((r) => {
      if (seen.has(r.symbol)) return;
      seen.add(r.symbol);
      symbols.push(r.symbol);
    });
    return symbols.slice(0, 70);
  }, [gainers.data, losers.data, active.data]);

  const histQueries = useQueries({
    queries: candidates.map((symbol) => ({
      queryKey: ["screener-hist", symbol, period],
      queryFn: () =>
        fetchHistorical(symbol, {
          interval: "1d",
          start_date: new Date(Date.now() - cfg.lookbackDays * 864e5).toISOString().slice(0, 10),
        }),
      refetchInterval: 180_000,
    })),
  });

  const pctBySymbol = useMemo(() => {
    const map: Record<string, number | undefined> = {};
    candidates.forEach((symbol, i) => {
      const rows = histQueries[i].data ?? [];
      const values = rows.map((x) => x.close).filter((v): v is number => typeof v === "number");
      map[symbol] = periodPct(values, cfg.barsBack);
    });
    return map;
  }, [candidates, histQueries, cfg.barsBack]);

  const dayPct = (v?: number) => (v != null ? v * 100 : undefined);
  const effectivePct = (symbol: string, dayValue?: number) => (period === "1D" ? dayPct(dayValue) : pctBySymbol[symbol]);

  const rows = useMemo(() => {
    if (preset === "MOMENTUM") {
      return (gainers.data ?? [])
        .map((r) => ({ ...r, selectedPct: effectivePct(r.symbol, r.percent_change) }))
        .filter((r) => (r.selectedPct ?? -999) >= cfg.momentumMinPct && (r.volume ?? 0) >= MOMENTUM_MIN_VOL)
        .sort((a, b) => (b.selectedPct ?? -999) - (a.selectedPct ?? -999))
        .slice(0, MAX_SCREEN_ROWS);
    }
    if (preset === "MEAN_REVERSION") {
      return (losers.data ?? [])
        .map((r) => ({ ...r, selectedPct: effectivePct(r.symbol, r.percent_change) }))
        .filter((r) => (r.selectedPct ?? 999) <= cfg.reversionMinPct && (r.volume ?? 0) >= REVERSION_MIN_VOL)
        .sort((a, b) => (a.selectedPct ?? 999) - (b.selectedPct ?? 999))
        .slice(0, MAX_SCREEN_ROWS);
    }
    return (active.data ?? [])
      .map((r) => ({ ...r, selectedPct: effectivePct(r.symbol, r.percent_change) }))
      .filter((r) => !!r.earnings_date && Math.abs(r.selectedPct ?? 0) >= cfg.driftMinAbsPct)
      .sort((a, b) => Math.abs(b.selectedPct ?? 0) - Math.abs(a.selectedPct ?? 0))
      .slice(0, MAX_SCREEN_ROWS);
  }, [preset, gainers.data, losers.data, active.data, period, cfg.momentumMinPct, cfg.reversionMinPct, cfg.driftMinAbsPct, pctBySymbol]);

  const selectedPreset = PRESETS.find((p) => p.id === preset)!;

  return (
    <div className="p-3 h-full grid gap-3 grid-rows-[auto_1fr]">
      <div className="panel">
        <div className="panel-header">
          <span>SCREENER - RULE-BASED PRESETS</span>
          <span className="sub-header normal-case tracking-normal font-normal">{selectedPreset.hint}</span>
        </div>
        <div className="px-2 pt-2 pb-1 flex items-center justify-end border-b border-term-border">
          <label className="text-[11px] text-term-muted flex items-center gap-2">
            <span>Period</span>
            <select
              value={period}
              onChange={(e) => {
                const next = e.target.value as ScreenerPeriod;
                setPeriod(next);
                try {
                  localStorage.setItem("bbterminal-screener-period", next);
                } catch {}
              }}
              className="bg-term-panel2 border border-term-border px-2 py-0.5 text-term-heading focus:outline-none focus:border-term-amber"
            >
              <option value="1D">1D</option>
              <option value="1W">1W</option>
              <option value="1M">1M</option>
            </select>
          </label>
        </div>
        <div className="px-2 py-2 border-b border-term-border flex flex-wrap gap-1">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => setPreset(p.id)}
              className={cn(
                "px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] border",
                p.id === preset ? "border-term-amber text-term-amber bg-term-amberSubtle" : "border-term-border text-term-muted hover:text-term-amber"
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 p-2 text-[12px]">
          <Cell label="Preset" value={preset} />
          <Cell label="Matches" value={String(rows.length)} />
          <Cell label="Source" value={preset === "POST_EARNINGS_DRIFT" ? "Most Active" : preset === "MOMENTUM" ? "Gainers" : "Losers"} />
          <Cell label="Refresh" value="120s" />
        </div>
      </div>

      <div className="panel min-h-0">
        <div className="panel-header">
          <span>RESULTS</span>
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
                <th className="text-right">Volume</th>
                <th className="text-right">Mkt Cap</th>
                <th>Earnings</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.symbol} onClick={() => openTab("INTEL", r.symbol)} className="cursor-pointer hover:bg-term-amberSubtle">
                  <td className="num text-term-muted">{i + 1}</td>
                  <td className="num text-term-amber font-semibold">{r.symbol}</td>
                  <td className="truncate max-w-[260px] text-term-heading">{r.name ?? r.symbol}</td>
                  <td className="num text-right">{fmtPrice(r.price)}</td>
                  <td className={cn("num text-right", (r.selectedPct ?? 0) >= 0 ? "up" : "down")}>{fmtPct(r.selectedPct)}</td>
                  <td className="num text-right text-term-muted">{fmtVolume(r.volume)}</td>
                  <td className="num text-right text-term-muted">{fmtVolume(r.market_cap)}</td>
                  <td className="num text-term-muted">{r.earnings_date ?? "-"}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-3 text-term-muted">No matches for current preset.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-term-border p-2 bg-term-bg2">
      <div className="sub-header">{label}</div>
      <div className="num text-[14px] text-term-heading">{value}</div>
    </div>
  );
}
