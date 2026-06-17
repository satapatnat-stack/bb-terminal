import { useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { fetchHistorical, fetchIndexHistorical, fetchTreasuryRates, fetchFxHistorical } from "@/lib/api";
import { fmtPct, fmtPrice } from "@/lib/format";
import { cn } from "@/lib/cn";

interface SignalRow {
  name: string;
  value?: number;
  score: number;
  desc: string;
}

type RegimePeriod = "1W" | "1M" | "3M";

const REGIME_PERIOD_CONFIG: Record<RegimePeriod, { lookbackDays: number; barsBack: number }> = {
  "1W": { lookbackDays: 45, barsBack: 5 },
  "1M": { lookbackDays: 95, barsBack: 21 },
  "3M": { lookbackDays: 220, barsBack: 63 },
};

const REGIME_ON_THRESHOLD = 2;
const REGIME_OFF_THRESHOLD = -2;
const VIX_CALM = 17;
const VIX_STRESS = 25;
const GOLD_DEFENSIVE_SPIKE_PCT = 0.35;

function periodPct(values: number[], barsBack: number): number | undefined {
  if (values.length < barsBack + 1) return undefined;
  const last = values[values.length - 1];
  const prev = values[values.length - 1 - barsBack];
  if (!prev) return undefined;
  return ((last - prev) / prev) * 100;
}

export function REGIME() {
  const [period, setPeriod] = useState<RegimePeriod>("1M");
  const cfg = REGIME_PERIOD_CONFIG[period];

  const [spyQ, qqqQ, tltQ, hygQ, goldQ, oilQ] = useQueries({
    queries: [
      { queryKey: ["regime-spy", period], queryFn: () => fetchHistorical("SPY", { interval: "1d", start_date: new Date(Date.now() - cfg.lookbackDays * 864e5).toISOString().slice(0, 10) }), refetchInterval: 60_000 },
      { queryKey: ["regime-qqq", period], queryFn: () => fetchHistorical("QQQ", { interval: "1d", start_date: new Date(Date.now() - cfg.lookbackDays * 864e5).toISOString().slice(0, 10) }), refetchInterval: 60_000 },
      { queryKey: ["regime-tlt", period], queryFn: () => fetchHistorical("TLT", { interval: "1d", start_date: new Date(Date.now() - cfg.lookbackDays * 864e5).toISOString().slice(0, 10) }), refetchInterval: 60_000 },
      { queryKey: ["regime-hyg", period], queryFn: () => fetchHistorical("HYG", { interval: "1d", start_date: new Date(Date.now() - cfg.lookbackDays * 864e5).toISOString().slice(0, 10) }), refetchInterval: 60_000 },
      { queryKey: ["regime-gold", period], queryFn: () => fetchHistorical("GC=F", { interval: "1d", start_date: new Date(Date.now() - cfg.lookbackDays * 864e5).toISOString().slice(0, 10) }), refetchInterval: 60_000 },
      { queryKey: ["regime-oil", period], queryFn: () => fetchHistorical("CL=F", { interval: "1d", start_date: new Date(Date.now() - cfg.lookbackDays * 864e5).toISOString().slice(0, 10) }), refetchInterval: 60_000 },
    ],
  });

  const vixQ = useQuery({ queryKey: ["regime-vix", period], queryFn: () => fetchIndexHistorical("^VIX", cfg.lookbackDays), refetchInterval: 60_000 });
  const fxQ = useQuery({ queryKey: ["regime-eurusd", period], queryFn: () => fetchFxHistorical("EURUSD=X", cfg.lookbackDays), refetchInterval: 60_000 });
  const curveQ = useQuery({ queryKey: ["regime-curve"], queryFn: () => fetchTreasuryRates(5), refetchInterval: 1800_000 });

  const signals = useMemo<SignalRow[]>(() => {
    const spyPct = periodPct((spyQ.data ?? []).map((x) => x.close), cfg.barsBack);
    const qqqPct = periodPct((qqqQ.data ?? []).map((x) => x.close), cfg.barsBack);
    const tltPct = periodPct((tltQ.data ?? []).map((x) => x.close), cfg.barsBack);
    const hygPct = periodPct((hygQ.data ?? []).map((x) => x.close), cfg.barsBack);
    const goldPct = periodPct((goldQ.data ?? []).map((x) => x.close), cfg.barsBack);
    const oilPct = periodPct((oilQ.data ?? []).map((x) => x.close), cfg.barsBack);
    const vixRows = vixQ.data ?? [];
    const vixLast = vixRows[vixRows.length - 1]?.close;
    const eurusdPct = periodPct((fxQ.data ?? []).map((x) => x.close), cfg.barsBack);
    const dollarPct = eurusdPct == null ? undefined : -eurusdPct;
    const latestCurve = (curveQ.data ?? []).sort((a, b) => (a.date > b.date ? -1 : 1))[0];
    const spread = latestCurve?.year_10 != null && latestCurve.year_2 != null ? (latestCurve.year_10 - latestCurve.year_2) * 100 : undefined;

    return [
      { name: "SPY day %", value: spyPct, score: spyPct == null ? 0 : spyPct > 0 ? 1 : -1, desc: "equity beta" },
      { name: "QQQ day %", value: qqqPct, score: qqqPct == null ? 0 : qqqPct > 0 ? 1 : -1, desc: "growth leadership" },
      { name: "HYG-TLT %", value: hygPct != null && tltPct != null ? hygPct - tltPct : undefined, score: hygPct != null && tltPct != null ? (hygPct - tltPct > 0 ? 1 : -1) : 0, desc: "credit risk appetite" },
      { name: "VIX level", value: vixLast, score: vixLast == null ? 0 : vixLast < VIX_CALM ? 1 : vixLast > VIX_STRESS ? -1 : 0, desc: "volatility stress" },
      { name: "Dollar day %", value: dollarPct, score: dollarPct == null ? 0 : dollarPct > 0 ? -1 : 1, desc: "usd tightening impulse" },
      { name: "Gold day %", value: goldPct, score: goldPct == null ? 0 : goldPct > GOLD_DEFENSIVE_SPIKE_PCT ? -1 : 1, desc: "defensive bid" },
      { name: "Oil day %", value: oilPct, score: oilPct == null ? 0 : oilPct > 0 ? 1 : -1, desc: "growth pulse" },
      { name: "2s10s spread (bps)", value: spread, score: spread == null ? 0 : spread > 0 ? 1 : -1, desc: "term structure" },
    ];
  }, [spyQ.data, qqqQ.data, tltQ.data, hygQ.data, goldQ.data, oilQ.data, vixQ.data, fxQ.data, curveQ.data, cfg.barsBack]);

  const totalScore = signals.reduce((sum, s) => sum + s.score, 0);
  const regime = totalScore >= REGIME_ON_THRESHOLD ? "RISK ON" : totalScore <= REGIME_OFF_THRESHOLD ? "RISK OFF" : "TRANSITION";

  return (
    <div className="p-3 h-full grid gap-3 grid-rows-[auto_1fr]">
      <div className="panel">
        <div className="panel-header">
          <span>REGIME - RISK DASHBOARD</span>
          <span className={cn("num", regime === "RISK ON" ? "up" : regime === "RISK OFF" ? "down" : "amber")}>{regime}</span>
        </div>
        <div className="px-2 pb-1 flex items-center justify-between gap-2">
          <div className="text-[11px] text-term-muted">macro+swing profile: earlier regime shifts, wider stress filter.</div>
          <label className="text-[11px] text-term-muted flex items-center gap-2">
            <span>Period</span>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as RegimePeriod)}
              className="bg-term-panel2 border border-term-border px-2 py-0.5 text-term-heading focus:outline-none focus:border-term-amber"
            >
              <option value="1W">1W</option>
              <option value="1M">1M</option>
              <option value="3M">3M</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 p-2 text-[12px]">
          <Tile label="Composite Score" value={String(totalScore)} tone={regime === "RISK ON" ? "up" : regime === "RISK OFF" ? "down" : "amber"} />
          <Tile label="Regime" value={regime} tone={regime === "RISK ON" ? "up" : regime === "RISK OFF" ? "down" : "amber"} />
          <Tile label="Inputs" value={String(signals.length)} />
          <Tile label="Refresh" value="60s" />
        </div>
      </div>

      <div className="panel min-h-0">
        <div className="panel-header">
          <span>CROSS-ASSET SIGNAL STACK</span>
          <span className="sub-header normal-case tracking-normal font-normal">positive = risk-supportive</span>
        </div>
        <div className="flex-1 overflow-auto scroll-thin">
          <table className="w-full grid-data text-[12px]">
            <thead>
              <tr>
                <th>Signal</th>
                <th className="text-right">Value</th>
                <th className="text-right">Score</th>
                <th>Context</th>
              </tr>
            </thead>
            <tbody>
              {signals.map((s) => (
                <tr key={s.name}>
                  <td className="text-term-heading">{s.name}</td>
                  <td className="num text-right">{s.name.includes("spread") || s.name.includes("level") ? fmtPrice(s.value, 2) : fmtPct(s.value)}</td>
                  <td className={cn("num text-right", s.score > 0 ? "up" : s.score < 0 ? "down" : "amber")}>{s.score > 0 ? "+1" : s.score < 0 ? "-1" : "0"}</td>
                  <td className="text-term-muted">{s.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "up" | "down" | "amber";
}) {
  return (
    <div className="border border-term-border p-2 bg-term-bg2">
      <div className="sub-header">{label}</div>
      <div className={cn("num text-[15px] text-term-heading", tone === "up" && "up", tone === "down" && "down", tone === "amber" && "amber")}>{value}</div>
    </div>
  );
}
