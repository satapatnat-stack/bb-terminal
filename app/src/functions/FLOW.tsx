import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchOptions, fetchQuote } from "@/lib/api";
import { fmtPrice, fmtVolume } from "@/lib/format";
import { cn } from "@/lib/cn";

const UNDERLYINGS = ["SPY", "QQQ", "IWM", "TLT", "GLD", "XLE", "AAPL", "MSFT", "NVDA"];
const NEAR_MONEY_BAND = 0.1;
type ExpiryPeriod = "ALL" | "LE_30D" | "D31_90" | "GT_90D";

export function FLOW() {
  const [symbol, setSymbol] = useState("SPY");
  const [expiryPeriod, setExpiryPeriod] = useState<ExpiryPeriod>("D31_90");

  const quote = useQuery({ queryKey: ["flow-quote", symbol], queryFn: () => fetchQuote(symbol), refetchInterval: 90_000 });
  const chain = useQuery({ queryKey: ["flow-chain", symbol], queryFn: () => fetchOptions(symbol), refetchInterval: 180_000 });

  const stats = useMemo(() => {
    const rows = (chain.data ?? []).filter((r) => {
      if (expiryPeriod === "ALL") return true;
      if (expiryPeriod === "LE_30D") return r.dte <= 30;
      if (expiryPeriod === "D31_90") return r.dte > 30 && r.dte <= 90;
      return r.dte > 90;
    });
    let callVol = 0;
    let putVol = 0;
    let callOi = 0;
    let putOi = 0;
    rows.forEach((r) => {
      if (r.option_type === "call") {
        callVol += r.volume ?? 0;
        callOi += r.open_interest ?? 0;
      } else if (r.option_type === "put") {
        putVol += r.volume ?? 0;
        putOi += r.open_interest ?? 0;
      }
    });
    const pcrVol = callVol > 0 ? putVol / callVol : undefined;
    const pcrOi = callOi > 0 ? putOi / callOi : undefined;

    const spot = quote.data?.last_price ?? quote.data?.prev_close;
    const near = rows.filter((r) => spot != null && Math.abs((r.strike - spot) / spot) <= NEAR_MONEY_BAND);
    const callIv = avg(near.filter((r) => r.option_type === "call").map((r) => r.implied_volatility));
    const putIv = avg(near.filter((r) => r.option_type === "put").map((r) => r.implied_volatility));
    const skew = putIv != null && callIv != null ? (putIv - callIv) * 100 : undefined;

    const byVolume = [...rows]
      .filter((r) => (r.volume ?? 0) > 0)
      .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
      .slice(0, 18);

    return { pcrVol, pcrOi, skew, byVolume };
  }, [chain.data, quote.data, expiryPeriod]);

  const chainErrorText = chain.error instanceof Error ? chain.error.message : null;

  return (
    <div className="p-3 h-full grid gap-3 grid-rows-[auto_auto_1fr]">
      <div className="panel">
        <div className="panel-header">
          <span>FLOW - OPTIONS FLOW LITE</span>
          <span className="sub-header normal-case tracking-normal font-normal">chain-derived pressure and skew</span>
        </div>
        <div className="px-2 pb-1 text-[11px] text-term-muted">macro+swing profile: broader underlyings, near-money band {(NEAR_MONEY_BAND * 100).toFixed(0)}%, slower refresh.</div>
        <div className="px-2 py-2 border-b border-term-border flex flex-wrap gap-1">
          {UNDERLYINGS.map((s) => (
            <button
              key={s}
              onClick={() => setSymbol(s)}
              className={cn(
                "px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] border",
                s === symbol ? "border-term-amber text-term-amber bg-term-amberSubtle" : "border-term-border text-term-muted hover:text-term-amber"
              )}
            >
              {s}
            </button>
          ))}
          <div className="ml-auto">
            <label className="text-[11px] text-term-muted flex items-center gap-2">
              <span>Expiry</span>
              <select
                value={expiryPeriod}
                onChange={(e) => setExpiryPeriod(e.target.value as ExpiryPeriod)}
                className="bg-term-panel2 border border-term-border px-2 py-0.5 text-term-heading focus:outline-none focus:border-term-amber"
              >
                <option value="ALL">All</option>
                <option value="LE_30D">0-30D</option>
                <option value="D31_90">31-90D</option>
                <option value="GT_90D">&gt;90D</option>
              </select>
            </label>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 p-2 text-[12px]">
          <Metric label="Underlying" value={symbol} />
          <Metric label="Spot" value={fmtPrice(quote.data?.last_price ?? quote.data?.prev_close)} />
          <Metric label="Put/Call Vol" value={stats.pcrVol == null ? "-" : stats.pcrVol.toFixed(2)} tone={stats.pcrVol != null && stats.pcrVol > 1 ? "down" : "up"} />
          <Metric label="Put/Call OI" value={stats.pcrOi == null ? "-" : stats.pcrOi.toFixed(2)} tone={stats.pcrOi != null && stats.pcrOi > 1 ? "down" : "up"} />
          <Metric label="Skew (put-call IV)" value={stats.skew == null ? "-" : `${stats.skew >= 0 ? "+" : ""}${stats.skew.toFixed(2)} pts`} tone={stats.skew != null && stats.skew > 0 ? "down" : "up"} />
          <Metric label="Contracts" value={String(chain.data?.length ?? 0)} />
          <Metric label="Provider" value="YFinance" />
          <Metric label="Refresh" value="180s" />
        </div>
      </div>

      <div className="sub-header">Largest contracts by volume. Use for pressure and crowding reads, not prints-level tape.</div>
      {chainErrorText && (
        <div className="text-[11px] text-term-muted px-1">
          Options chain unavailable for {symbol} in current feed: {chainErrorText}
        </div>
      )}

      <div className="panel min-h-0">
        <div className="panel-header">
          <span>TOP STRIKES BY VOLUME</span>
          <span className="sub-header normal-case tracking-normal font-normal">expiration, strike, type, vol, oi, iv</span>
        </div>
        <div className="flex-1 overflow-auto scroll-thin">
          <table className="w-full grid-data text-[12px]">
            <thead>
              <tr>
                <th>#</th>
                <th>Expiry</th>
                <th className="text-right">Strike</th>
                <th>Type</th>
                <th className="text-right">Volume</th>
                <th className="text-right">OI</th>
                <th className="text-right">IV</th>
                <th className="text-right">Last</th>
              </tr>
            </thead>
            <tbody>
              {stats.byVolume.map((r, i) => (
                <tr key={`${r.contract_symbol}-${i}`}>
                  <td className="num text-term-muted">{i + 1}</td>
                  <td className="num">{r.expiration}</td>
                  <td className="num text-right">{fmtPrice(r.strike)}</td>
                  <td className={cn("uppercase font-semibold", r.option_type === "call" ? "up" : "down")}>{r.option_type}</td>
                  <td className="num text-right">{fmtVolume(r.volume)}</td>
                  <td className="num text-right">{fmtVolume(r.open_interest)}</td>
                  <td className="num text-right">{r.implied_volatility == null ? "-" : `${(r.implied_volatility * 100).toFixed(1)}%`}</td>
                  <td className="num text-right">{fmtPrice(r.last_trade_price)}</td>
                </tr>
              ))}
              {stats.byVolume.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-3 text-term-muted">{chain.isLoading ? "Loading..." : "No chain rows."}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function avg(values: Array<number | undefined>): number | undefined {
  const clean = values.filter((v): v is number => typeof v === "number");
  if (clean.length === 0) return undefined;
  return clean.reduce((s, v) => s + v, 0) / clean.length;
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "up" | "down";
}) {
  return (
    <div className="border border-term-border p-2 bg-term-bg2">
      <div className="sub-header">{label}</div>
      <div className={cn("num text-[15px] text-term-heading", tone === "up" && "up", tone === "down" && "down")}>{value}</div>
    </div>
  );
}
