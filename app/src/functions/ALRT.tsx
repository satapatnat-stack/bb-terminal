import { useEffect, useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { fetchQuote, type Quote } from "@/lib/api";
import { fmtPrice } from "@/lib/format";
import { cn } from "@/lib/cn";

type AlertType = "price_above" | "price_below" | "volume_rvol";

interface AlertRule {
  id: string;
  symbol: string;
  type: AlertType;
  target: number;
  triggered: boolean;
  lastValue?: number;
  createdAt: string;
}

const STORAGE_KEY = "bbterminal-alerts-v1";

const ALERT_LABEL: Record<AlertType, string> = {
  price_above: "Price Above",
  price_below: "Price Below",
  volume_rvol: "RVOL Above",
};

export function ALRT() {
  const [alerts, setAlerts] = useState<AlertRule[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as AlertRule[]) : [];
    } catch {
      return [];
    }
  });
  const [symbol, setSymbol] = useState("SPY");
  const [type, setType] = useState<AlertType>("price_below");
  const [target, setTarget] = useState("0");

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(alerts));
  }, [alerts]);

  const symbols = useMemo(() => [...new Set(alerts.map((a) => a.symbol))], [alerts]);
  const quoteQueries = useQueries({
    queries: symbols.map((s) => ({
      queryKey: ["alert-quote", s],
      queryFn: () => fetchQuote(s),
      refetchInterval: 20_000,
    })),
  });

  const quoteMap = useMemo(() => {
    const map: Record<string, Quote | undefined> = {};
    symbols.forEach((s, i) => {
      map[s] = quoteQueries[i].data;
    });
    return map;
  }, [symbols, quoteQueries]);

  useEffect(() => {
    setAlerts((prev) => {
      let changed = false;
      const next = prev.map((a) => {
        const q = quoteMap[a.symbol];
        if (!q) return a;
        const price = q.last_price ?? q.prev_close;
        const rvol = q.volume != null && q.volume_average != null && q.volume_average > 0 ? q.volume / q.volume_average : undefined;
        const value = a.type === "volume_rvol" ? rvol : price;
        if (value == null) return a;
        const isHit =
          a.type === "price_above"
            ? value >= a.target
            : a.type === "price_below"
            ? value <= a.target
            : value >= a.target;
        if (isHit !== a.triggered || a.lastValue !== value) {
          changed = true;
          return { ...a, triggered: isHit, lastValue: value };
        }
        return a;
      });
      return changed ? next : prev;
    });
  }, [quoteMap]);

  function addAlert() {
    const t = Number(target);
    if (!symbol.trim() || Number.isNaN(t) || t <= 0) return;
    const normalizedSymbol = symbol.trim().toUpperCase();
    const duplicate = alerts.some((a) => a.symbol === normalizedSymbol && a.type === type && Math.abs(a.target - t) < 1e-9);
    if (duplicate) return;
    const rule: AlertRule = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      symbol: normalizedSymbol,
      type,
      target: t,
      triggered: false,
      createdAt: new Date().toISOString(),
    };
    setAlerts((prev) => [rule, ...prev]);
  }

  function addMacroSwingPreset() {
    const presets: Array<Omit<AlertRule, "id" | "createdAt" | "triggered" | "lastValue">> = [
      { symbol: "SPY", type: "price_below", target: 560 },
      { symbol: "QQQ", type: "price_below", target: 470 },
      { symbol: "TLT", type: "price_above", target: 95 },
      { symbol: "GLD", type: "price_above", target: 250 },
      { symbol: "XLE", type: "price_above", target: 95 },
    ];
    setAlerts((prev) => {
      const next = [...prev];
      presets.forEach((p) => {
        const exists = next.some((a) => a.symbol === p.symbol && a.type === p.type && Math.abs(a.target - p.target) < 1e-9);
        if (exists) return;
        next.unshift({
          id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
          createdAt: new Date().toISOString(),
          triggered: false,
          ...p,
        });
      });
      return next;
    });
  }

  return (
    <div className="p-3 h-full grid gap-3 grid-rows-[auto_1fr]">
      <div className="panel">
        <div className="panel-header">
          <span>ALRT - TERMINAL ALERTS</span>
          <span className="sub-header normal-case tracking-normal font-normal">macro+swing profile - 20s refresh</span>
        </div>
        <div className="p-2 grid grid-cols-1 md:grid-cols-4 gap-2 items-end text-[12px]">
          <label className="flex flex-col gap-1">
            <span className="sub-header">Symbol</span>
            <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} className="bg-term-panel2 border border-term-border px-2 py-1 focus:outline-none focus:border-term-amber" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="sub-header">Rule</span>
            <select value={type} onChange={(e) => setType(e.target.value as AlertType)} className="bg-term-panel2 border border-term-border px-2 py-1 focus:outline-none focus:border-term-amber">
              <option value="price_above">price above</option>
              <option value="price_below">price below</option>
              <option value="volume_rvol">rvol above</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="sub-header">Target</span>
            <input value={target} onChange={(e) => setTarget(e.target.value)} className="bg-term-panel2 border border-term-border px-2 py-1 focus:outline-none focus:border-term-amber" />
          </label>
          <button onClick={addAlert} className="px-3 py-1 border border-term-amber text-term-amber hover:bg-term-amberSubtle uppercase tracking-wider text-[11px]">
            Add Alert
          </button>
        </div>
        <div className="px-2 pb-2">
          <button onClick={addMacroSwingPreset} className="px-3 py-1 border border-term-border text-term-muted hover:text-term-amber hover:border-term-amber text-[11px] uppercase tracking-wider">
            Add Macro+Swing Presets
          </button>
        </div>
      </div>

      <div className="panel min-h-0">
        <div className="panel-header">
          <span>ACTIVE ALERTS</span>
          <span className="sub-header normal-case tracking-normal font-normal">trigger state updates automatically</span>
        </div>
        <div className="flex-1 overflow-auto scroll-thin">
          <table className="w-full grid-data text-[12px]">
            <thead>
              <tr>
                <th>Symbol</th>
                <th>Rule</th>
                <th className="text-right">Target</th>
                <th className="text-right">Last</th>
                <th>Status</th>
                <th>Created</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((a) => {
                const q = quoteMap[a.symbol];
                const livePrice = q?.last_price ?? q?.prev_close;
                const liveRvol = q?.volume != null && q?.volume_average ? q.volume / q.volume_average : undefined;
                const live = a.type === "volume_rvol" ? liveRvol : livePrice;
                return (
                  <tr key={a.id}>
                    <td className="num text-term-amber font-semibold">{a.symbol}</td>
                    <td>{ALERT_LABEL[a.type]}</td>
                    <td className="num text-right">{fmtPrice(a.target, a.type === "volume_rvol" ? 2 : 2)}</td>
                    <td className="num text-right">{a.type === "volume_rvol" ? fmtPrice(live, 2) : fmtPrice(live)}</td>
                    <td className={cn("font-semibold", a.triggered ? "up" : "text-term-muted")}>{a.triggered ? "TRIGGERED" : "Watching"}</td>
                    <td className="num text-term-muted">{a.createdAt.slice(0, 16).replace("T", " ")}</td>
                    <td className="text-right">
                      <button onClick={() => setAlerts((prev) => prev.filter((x) => x.id !== a.id))} className="text-term-red hover:underline">
                        remove
                      </button>
                    </td>
                  </tr>
                );
              })}
              {alerts.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-3 text-term-muted">No alerts yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
