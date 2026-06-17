import { useEffect, useRef, useState } from "react";
import { createChart, ColorType, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useQuery } from "@tanstack/react-query";
import { fetchCryptoHistorical, fetchFxHistorical, fetchHistorical, fetchIndexHistorical } from "@/lib/api";
import { cn } from "@/lib/cn";

const RANGES = [
  { label: "1M", days: 30, interval: "1d" },
  { label: "3M", days: 90, interval: "1d" },
  { label: "6M", days: 180, interval: "1d" },
  { label: "1Y", days: 365, interval: "1d" },
  { label: "2Y", days: 365 * 2, interval: "1d" },
  { label: "3Y", days: 365 * 3, interval: "1W" },
  { label: "5Y", days: 365 * 5, interval: "1W" },
  { label: "10Y", days: 365 * 10, interval: "1W" },
];
const INTERVALS = ["AUTO", "30m", "60m", "240m", "1d", "1W"] as const;
type IntervalChoice = (typeof INTERVALS)[number];

type IntervalCandidate = { interval: string; aggregateHours?: number };
type HistoricalPayload = { rows: any[]; usedInterval: string; fallbackApplied: boolean };

function aggregateCandlesByHours(rows: any[], hours: number) {
  if (!rows.length || hours <= 1) return rows;
  const ordered = [...rows].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const out: any[] = [];
  for (let i = 0; i < ordered.length; i += hours) {
    const slice = ordered.slice(i, i + hours);
    if (!slice.length) continue;
    const first = slice[0];
    const last = slice[slice.length - 1];
    const high = Math.max(...slice.map((r) => Number(r.high ?? r.open ?? r.close ?? -Infinity)));
    const low = Math.min(...slice.map((r) => Number(r.low ?? r.open ?? r.close ?? Infinity)));
    const volume = slice.reduce((acc, r) => acc + Number(r.volume ?? 0), 0);
    out.push({
      date: first.date,
      open: first.open,
      high,
      low,
      close: last.close,
      volume,
    });
  }
  return out;
}

function classifySymbol(raw: string) {
  const upper = raw.toUpperCase();
  const normalized = upper.replace(/\//g, "").replace("=X", "");
  const isFx = /^[A-Z]{6}$/.test(normalized);
  const isCrypto = /-USD$/.test(upper);
  const isIndex = upper.startsWith("^");
  return { upper, normalized, isFx, isCrypto, isIndex };
}

function hasSufficientSpan(rows: any[], requestedDays: number) {
  if (!rows.length) return false;
  if (requestedDays <= 120) return true;
  const ordered = [...rows].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const first = new Date(ordered[0].date).getTime();
  const last = new Date(ordered[ordered.length - 1].date).getTime();
  const spanDays = (last - first) / 86400000;
  return spanDays >= requestedDays * 0.6;
}

export function GP({ symbol }: { symbol: string }) {
  const [range, setRange] = useState(RANGES[3]);
  const [intervalChoice, setIntervalChoice] = useState<IntervalChoice>("AUTO");
  const start = new Date(Date.now() - range.days * 864e5).toISOString().slice(0, 10);
  const { upper, normalized, isFx, isCrypto, isIndex } = classifySymbol(symbol);
  const intervalCandidates: IntervalCandidate[] =
    intervalChoice === "AUTO"
      ? range.days <= 31
        ? [{ interval: "30m" }, { interval: "1h" }, { interval: "1d" }]
        : range.days <= 90
          ? [{ interval: "1h" }, { interval: "1d" }]
          : range.days <= 365
            ? [{ interval: "1d" }, { interval: "1W" }]
            : [{ interval: "1W" }, { interval: "1d" }]
      : intervalChoice === "60m"
        ? [{ interval: "1h" }, { interval: "30m" }, { interval: "1d" }]
        : intervalChoice === "240m"
          ? [{ interval: "4h" }, { interval: "1h", aggregateHours: 4 }, { interval: "1d" }]
          : [{ interval: intervalChoice }];

  const { data, isLoading, error } = useQuery({
    queryKey: ["historical", symbol, range.label, intervalChoice],
    queryFn: async (): Promise<HistoricalPayload> => {
      for (let idx = 0; idx < intervalCandidates.length; idx += 1) {
        const candidate = intervalCandidates[idx];
        try {
          const interval = candidate.interval;
          const rows = isFx
            ? await fetchFxHistorical(`${normalized}=X`, range.days, interval)
            : isCrypto
              ? await fetchCryptoHistorical(upper, range.days, interval)
              : isIndex
                ? await fetchIndexHistorical(symbol, range.days, interval)
                : await fetchHistorical(symbol, { interval, start_date: start });
          const normalizedRows = candidate.aggregateHours ? aggregateCandlesByHours(rows ?? [], candidate.aggregateHours) : rows ?? [];
          if (!normalizedRows.length) continue;
          if (!hasSufficientSpan(normalizedRows, range.days)) continue;
          return { rows: normalizedRows, usedInterval: interval, fallbackApplied: idx > 0 };
        } catch {
          // Try the next interval candidate (Yahoo intraday windows can be limited).
        }
      }
      return { rows: [], usedInterval: intervalCandidates[0]?.interval ?? "1d", fallbackApplied: false };
    },
    staleTime: 60_000,
  });

  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volRef = useRef<ISeriesApi<"Histogram"> | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = createChart(ref.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#8a8a8a",
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 11,
      },
      rightPriceScale: { borderColor: "#2a2a2a" },
      timeScale: { borderColor: "#2a2a2a", timeVisible: false },
      grid: { vertLines: { color: "rgba(42,42,42,0.5)" }, horzLines: { color: "rgba(42,42,42,0.5)" } },
      crosshair: {
        vertLine: { color: "#ff8c00", width: 1, style: 3, labelBackgroundColor: "#ff8c00" },
        horzLine: { color: "#ff8c00", width: 1, style: 3, labelBackgroundColor: "#ff8c00" },
      },
      autoSize: true,
    });
    const candle = chart.addCandlestickSeries({
      upColor: "#22ee22",
      downColor: "#ff3b3b",
      wickUpColor: "#22ee22",
      wickDownColor: "#ff3b3b",
      borderVisible: false,
    });
    const vol = chart.addHistogramSeries({ color: "rgba(255,140,0,0.3)", priceFormat: { type: "volume" }, priceScaleId: "" });
    vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    candle.priceScale().applyOptions({ scaleMargins: { top: 0.05, bottom: 0.22 } });
    chartRef.current = chart;
    candleRef.current = candle;
    volRef.current = vol;
    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!data || data.rows.length === 0 || !candleRef.current || !volRef.current) return;
    const ordered = [...data.rows].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const candles = ordered.map((c) => {
      const t = Math.floor(new Date(c.date).getTime() / 1000) as UTCTimestamp;
      if (c.close > c.open) {
        return { time: t, open: c.open, high: c.high, low: c.low, close: c.close };
      }
      if (c.close < c.open) {
        return {
          time: t,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          color: "#ff3b3b",
          wickColor: "#ff3b3b",
          borderColor: "#ff3b3b",
        };
      }
      return {
        time: t,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        color: "#a0a0a0",
        wickColor: "#a0a0a0",
        borderColor: "#a0a0a0",
      };
    });
    const vols = ordered.map((c) => ({
      time: Math.floor(new Date(c.date).getTime() / 1000) as UTCTimestamp,
      value: c.volume,
      color: c.close > c.open ? "rgba(34,238,34,0.35)" : c.close < c.open ? "rgba(255,59,59,0.35)" : "rgba(160,160,160,0.3)",
    }));
    candleRef.current.setData(candles);
    volRef.current.setData(vols);
    chartRef.current?.timeScale().fitContent();
  }, [data]);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-3 h-8 border-b border-term-border bg-term-panel2">
        <div className="flex items-center gap-4 text-[11px] uppercase tracking-wider">
          <span className="text-term-amber">RANGE</span>
          {RANGES.map((r) => (
            <button
              key={r.label}
              onClick={() => setRange(r)}
              className={cn(
                "px-1 py-0.5 border",
                r.label === range.label ? "border-term-amber text-term-amber" : "border-transparent text-term-muted hover:text-term-text"
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em]">
          <span className="text-term-muted">{data?.fallbackApplied ? `Using ${data.usedInterval}` : ""}</span>
          <span className="text-term-muted">Period</span>
          <select
            value={intervalChoice}
            onChange={(e) => setIntervalChoice(e.target.value as IntervalChoice)}
            className="bg-term-panel2 border border-term-border text-term-heading px-1 py-0.5 focus:outline-none focus:border-term-amber"
          >
            {INTERVALS.map((itv) => (
              <option key={itv} value={itv}>
                {itv}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="relative flex-1">
        <div ref={ref} className="absolute inset-0" />
        {isLoading && <Centered>LOADING...</Centered>}
        {error && <Centered error>{(error as Error).message}</Centered>}
        {!isLoading && !error && (!data || data.rows.length === 0) && <Centered>NO DATA</Centered>}
      </div>
    </div>
  );
}

function Centered({ children, error }: { children: React.ReactNode; error?: boolean }) {
  return (
    <div className={cn("absolute inset-0 flex items-center justify-center text-[11px] uppercase tracking-widest", error ? "text-term-red" : "text-term-muted")}>
      {children}
    </div>
  );
}
