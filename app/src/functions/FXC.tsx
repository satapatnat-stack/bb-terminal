import { useEffect, useMemo, useRef, useState } from "react";
import { fetchFxHistorical } from "@/lib/api";
import { fmtPct } from "@/lib/format";
import { cn } from "@/lib/cn";

type SortKey = "symbol" | "last" | "change" | "status";
type SortDir = "asc" | "desc";

interface PairState {
  values: number[];
  last?: number;
  chgPct?: number;
  status: "ok" | "no-data" | "error" | "loading";
  updatedAt?: number;
}

const MAJORS = [
  "EURUSD",
  "GBPUSD",
  "USDJPY",
  "USDCHF",
  "USDCAD",
  "AUDUSD",
  "NZDUSD",
  "EURGBP",
  "EURJPY",
  "GBPJPY",
  "USDCNY",
  "USDMXN",
];

const FX_PAIRS_100 = [
  "EURUSD", "GBPUSD", "USDJPY", "USDCHF", "USDCAD", "AUDUSD", "NZDUSD", "EURGBP", "EURJPY", "GBPJPY",
  "EURCHF", "GBPCHF", "CADJPY", "CHFJPY", "AUDJPY", "NZDJPY", "AUDNZD", "EURAUD", "EURNZD", "GBPAUD",
  "GBPNZD", "AUDCAD", "NZDCAD", "AUDCHF", "NZDCHF", "CADCHF", "EURCAD", "GBPCAD", "USDMXN", "USDZAR",
  "USDTRY", "USDSGD", "USDHKD", "USDNOK", "USDSEK", "USDDKK", "USDPLN", "USDCZK", "USDHUF", "USDILS",
  "USDINR", "USDKRW", "USDTWD", "USDTHB", "USDPHP", "USDIDR", "USDMYR", "USDVND", "USDCNH", "USDARS",
  "USDCLP", "USDCOP", "USDPEN", "USDBRL", "USDRUB", "USDUAH", "USDEGP", "USDMAD", "USDQAR", "USDSAR",
  "USDAED", "USDKWD", "USDBHD", "USDOMR", "USDJOD", "USDPKR", "USDBDT", "USDLKR", "USDKZT", "USDGHS",
  "USDKES", "USDNGN", "USDXOF", "USDXAF", "USDTZS", "USDUGX", "USDRON", "USDBGN", "USDHRK", "USDISK",
  "EURSEK", "EURNOK", "EURDKK", "EURPLN", "EURHUF", "EURCZK", "EURTRY", "EURMXN", "EURZAR", "EURSGD",
  "EURHKD", "EURINR", "EURCNH", "GBPSEK", "GBPNOK", "GBPTRY", "GBPZAR", "AUDSGD", "AUDHKD", "AUDCNH",
];

function pairLabel(pair: string): string {
  return `${pair.slice(0, 3)}/${pair.slice(3)}`;
}

function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function SparkMini({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 100;
      const y = 20 - ((v - min) / (max - min || 1)) * 16;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <svg viewBox="0 0 100 20" className="w-20 h-5">
      <polyline fill="none" stroke={color} strokeWidth="1.2" points={points} />
    </svg>
  );
}

export function FXC() {
  const [pairData, setPairData] = useState<Record<string, PairState>>({});
  const [filter, setFilter] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("change");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [refreshing, setRefreshing] = useState(false);
  const refreshLock = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const refreshAll = async () => {
      if (refreshLock.current) return;
      refreshLock.current = true;
      setRefreshing(true);
      try {
        for (const batch of chunk(FX_PAIRS_100, 12)) {
          const results = await Promise.all(
            batch.map(async (pair) => {
              try {
                const candles = await withTimeout(fetchFxHistorical(`${pair}=X`, 14), 10_000);
                const values = candles.map((c) => c.close).filter((v): v is number => typeof v === "number");
                const last = values[values.length - 1];
                const prev = values[values.length - 2];
                const chgPct = last != null && prev != null ? ((last - prev) / prev) * 100 : undefined;
                const state: PairState = {
                  values,
                  last,
                  chgPct,
                  status: values.length > 1 ? "ok" : "no-data",
                  updatedAt: Date.now(),
                };
                return [pair, state] as const;
              } catch {
                const state: PairState = { values: [], status: "error", updatedAt: Date.now() };
                return [pair, state] as const;
              }
            })
          );
          if (cancelled) return;
          setPairData((prev) => {
            const next = { ...prev };
            results.forEach(([pair, state]) => {
              next[pair] = state;
            });
            return next;
          });
          await new Promise((resolve) => setTimeout(resolve, 120));
        }
      } finally {
        if (!cancelled) setRefreshing(false);
        refreshLock.current = false;
      }
    };

    refreshAll();
    const id = setInterval(refreshAll, 65_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const rows = useMemo(() => {
    return FX_PAIRS_100.map((pair) => {
      const state = pairData[pair] ?? { values: [], status: "loading" as const };
      return {
        pair,
        label: pairLabel(pair),
        ...state,
      };
    });
  }, [pairData]);

  const filtered = useMemo(() => {
    const q = filter.trim().toUpperCase().replace("/", "");
    if (!q) return rows;
    return rows.filter((r) => r.pair.includes(q) || r.label.includes(q));
  }, [filter, rows]);

  const sorted = useMemo(() => {
    const sign = sortDir === "asc" ? 1 : -1;
    const statusRank = (s: PairState["status"]) =>
      s === "ok" ? 0 : s === "loading" ? 1 : s === "no-data" ? 2 : 3;
    return [...filtered].sort((a, b) => {
      if (sortKey === "symbol") return sign * a.pair.localeCompare(b.pair);
      if (sortKey === "last") return sign * ((a.last ?? -1) - (b.last ?? -1));
      if (sortKey === "change") return sign * ((a.chgPct ?? -999) - (b.chgPct ?? -999));
      return sign * (statusRank(a.status) - statusRank(b.status));
    });
  }, [filtered, sortDir, sortKey]);

  const majorRows = useMemo(() => rows.filter((r) => MAJORS.includes(r.pair)), [rows]);

  const onSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDir(key === "symbol" ? "asc" : "desc");
  };

  return (
    <div className="p-3 text-[12px] flex flex-col gap-3 h-full">
      <div className="text-term-amber text-[10px] tracking-[0.25em] font-bold border-b border-term-border pb-1">
        TOP MAJORS
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
        {majorRows.map((r) => {
          const dir = r.chgPct == null ? "flat" : r.chgPct >= 0 ? "up" : "down";
          return (
            <div key={r.pair} className="panel">
              <div className="flex items-center justify-between px-2 py-1 border-b border-term-border bg-term-panel2">
                <span className="text-term-amber font-bold tracking-wider text-[11px]">{r.label}</span>
                <span className={cn("num text-[11px]", dir === "up" && "up", dir === "down" && "down")}>{fmtPct(r.chgPct)}</span>
              </div>
              <div className="px-2 py-2 flex items-center justify-between">
                <div className="num text-[16px] text-term-heading">
                  {r.last != null ? r.last.toFixed(r.pair.includes("JPY") ? 3 : 5) : "-"}
                </div>
                <SparkMini values={r.values} color={dir === "up" ? "#22ee22" : dir === "down" ? "#ff3b3b" : "#ff8c00"} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="panel min-h-0">
        <div className="panel-header">
          <span>FX UNIVERSE (TOP 100 CURATED)</span>
          <span className="sub-header normal-case tracking-normal font-normal">{refreshing ? "refreshing..." : "ready"}</span>
        </div>
        <div className="px-2 py-2 border-b border-term-border flex flex-col md:flex-row gap-2 md:items-center">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter pair (EURUSD, USD/JPY...)"
            className="flex-1 bg-term-panel2 border border-term-border px-2 py-1 text-term-heading focus:outline-none focus:border-term-amber"
          />
          <div className="sub-header">Keyless mode uses curated Yahoo pair universe (not exchange-discovered full list).</div>
        </div>
        <div className="flex-1 overflow-auto scroll-thin">
          <table className="w-full grid-data">
            <thead>
              <tr>
                <th className="cursor-pointer" onClick={() => onSort("symbol")}>Pair</th>
                <th className="text-right cursor-pointer" onClick={() => onSort("last")}>Last</th>
                <th className="text-right cursor-pointer" onClick={() => onSort("change")}>Day %</th>
                <th>Trend</th>
                <th className="cursor-pointer" onClick={() => onSort("status")}>Status</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const dir = r.chgPct == null ? "flat" : r.chgPct >= 0 ? "up" : "down";
                const statusColor =
                  r.status === "ok" ? "up" : r.status === "loading" ? "text-term-muted" : r.status === "no-data" ? "amber" : "down";
                return (
                  <tr key={r.pair}>
                    <td className="text-term-amber num font-semibold">{r.label}</td>
                    <td className="num text-right">{r.last != null ? r.last.toFixed(r.pair.includes("JPY") ? 3 : 5) : "-"}</td>
                    <td className={cn("num text-right", dir === "up" && "up", dir === "down" && "down")}>{fmtPct(r.chgPct)}</td>
                    <td>
                      <SparkMini values={r.values} color={dir === "up" ? "#22ee22" : dir === "down" ? "#ff3b3b" : "#ff8c00"} />
                    </td>
                    <td className={cn("num", statusColor)}>
                      {r.status === "ok" ? "OK" : r.status === "loading" ? "..." : r.status === "no-data" ? "N/A" : "ERR"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="sub-header">REFRESHES IN CONTROLLED BATCHES TO REDUCE API SPIKES</div>
    </div>
  );
}
