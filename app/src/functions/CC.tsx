import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  fetchCryptoHistorical,
  fetchFxHistorical,
  fetchGainers,
  fetchHistorical,
  fetchIndexHistorical,
  fetchLosers,
  fetchNewsCompany,
  fetchTreasuryRates,
} from "@/lib/api";
import { fmtPct, fmtPctFromDecimal, fmtPrice, fmtTime } from "@/lib/format";
import { useWorkspace, type CcCategory, type CcMiniTickerCategory } from "@/store/workspaceStore";
import { cn } from "@/lib/cn";

type MarketKind = "stock" | "crypto" | "index" | "commodity";

interface MarketDef {
  kind: MarketKind;
  symbol: string;
  name: string;
}

interface MarketRow {
  kind: MarketKind;
  symbol: string;
  name: string;
  last?: number;
  chgPct?: number;
  values: number[];
}

interface RankingRow {
  kind: MarketKind;
  symbol: string;
  name: string;
  price?: number;
  percentChange?: number;
}

const CATEGORY_ORDER: CcCategory[] = ["ALL", "STOCKS", "CRYPTO", "INDEX", "COMMODITIES"];

const CATEGORY_LABEL: Record<CcCategory, string> = {
  ALL: "All",
  STOCKS: "Stocks",
  CRYPTO: "Crypto",
  INDEX: "Index",
  COMMODITIES: "Commodities",
};

const MINI_TICKER_CATEGORY_ORDER: CcMiniTickerCategory[] = ["ALL", "FX", "CRYPTO"];

const MINI_TICKER_CATEGORY_LABEL: Record<CcMiniTickerCategory, string> = {
  ALL: "All",
  FX: "FX",
  CRYPTO: "Crypto",
};

const STOCK_CARDS: MarketDef[] = [
  { kind: "stock", symbol: "AAPL", name: "Apple" },
  { kind: "stock", symbol: "MSFT", name: "Microsoft" },
  { kind: "stock", symbol: "NVDA", name: "NVIDIA" },
  { kind: "stock", symbol: "AMZN", name: "Amazon" },
  { kind: "stock", symbol: "GOOGL", name: "Alphabet" },
  { kind: "stock", symbol: "META", name: "Meta" },
  { kind: "stock", symbol: "TSLA", name: "Tesla" },
  { kind: "stock", symbol: "JPM", name: "JPMorgan" },
];

const CRYPTO_CARDS: MarketDef[] = [
  { kind: "crypto", symbol: "BTC-USD", name: "Bitcoin" },
  { kind: "crypto", symbol: "ETH-USD", name: "Ethereum" },
  { kind: "crypto", symbol: "SOL-USD", name: "Solana" },
  { kind: "crypto", symbol: "XRP-USD", name: "XRP" },
  { kind: "crypto", symbol: "BNB-USD", name: "BNB" },
  { kind: "crypto", symbol: "DOGE-USD", name: "Dogecoin" },
  { kind: "crypto", symbol: "ADA-USD", name: "Cardano" },
  { kind: "crypto", symbol: "TRX-USD", name: "TRON" },
];

const INDEX_CARDS: MarketDef[] = [
  { kind: "index", symbol: "^GSPC", name: "S&P 500" },
  { kind: "index", symbol: "^DJI", name: "Dow Jones" },
  { kind: "index", symbol: "^IXIC", name: "NASDAQ" },
  { kind: "index", symbol: "^RUT", name: "Russell 2K" },
  { kind: "index", symbol: "^FTSE", name: "FTSE 100" },
  { kind: "index", symbol: "^GDAXI", name: "DAX" },
  { kind: "index", symbol: "^N225", name: "Nikkei 225" },
  { kind: "index", symbol: "^VIX", name: "VIX" },
];

const COMMODITY_CARDS: MarketDef[] = [
  { kind: "commodity", symbol: "GC=F", name: "Gold" },
  { kind: "commodity", symbol: "SI=F", name: "Silver" },
  { kind: "commodity", symbol: "CL=F", name: "WTI Oil" },
  { kind: "commodity", symbol: "BZ=F", name: "Brent Oil" },
  { kind: "commodity", symbol: "NG=F", name: "Nat Gas" },
  { kind: "commodity", symbol: "HG=F", name: "Copper" },
  { kind: "commodity", symbol: "ZC=F", name: "Corn" },
  { kind: "commodity", symbol: "ZW=F", name: "Wheat" },
];

const ALL_CARDS: MarketDef[] = [
  STOCK_CARDS[0],
  STOCK_CARDS[1],
  STOCK_CARDS[2],
  CRYPTO_CARDS[0],
  CRYPTO_CARDS[1],
  INDEX_CARDS[0],
  INDEX_CARDS[2],
  COMMODITY_CARDS[0],
  COMMODITY_CARDS[2],
  COMMODITY_CARDS[4],
];

const CRYPTO_MOVERS: MarketDef[] = [
  ...CRYPTO_CARDS,
  { kind: "crypto", symbol: "AVAX-USD", name: "Avalanche" },
  { kind: "crypto", symbol: "DOT-USD", name: "Polkadot" },
  { kind: "crypto", symbol: "LINK-USD", name: "Chainlink" },
  { kind: "crypto", symbol: "LTC-USD", name: "Litecoin" },
  { kind: "crypto", symbol: "SHIB-USD", name: "Shiba Inu" },
  { kind: "crypto", symbol: "BCH-USD", name: "Bitcoin Cash" },
];

const INDEX_MOVERS: MarketDef[] = [
  ...INDEX_CARDS,
  { kind: "index", symbol: "^GSPTSE", name: "TSX Comp" },
  { kind: "index", symbol: "^BVSP", name: "Bovespa" },
  { kind: "index", symbol: "^FCHI", name: "CAC 40" },
  { kind: "index", symbol: "^STOXX50E", name: "Euro Stoxx 50" },
  { kind: "index", symbol: "^IBEX", name: "IBEX 35" },
  { kind: "index", symbol: "^HSI", name: "Hang Seng" },
  { kind: "index", symbol: "^AXJO", name: "ASX 200" },
  { kind: "index", symbol: "^KS11", name: "KOSPI" },
];

const CATEGORY_MARKETS: Record<CcCategory, MarketDef[]> = {
  ALL: ALL_CARDS,
  STOCKS: STOCK_CARDS,
  CRYPTO: CRYPTO_CARDS,
  INDEX: INDEX_CARDS,
  COMMODITIES: COMMODITY_CARDS,
};

const CATEGORY_MOVERS: Record<CcCategory, MarketDef[]> = {
  ALL: [...CRYPTO_MOVERS, ...INDEX_MOVERS, ...COMMODITY_CARDS],
  STOCKS: [],
  CRYPTO: CRYPTO_MOVERS,
  INDEX: INDEX_MOVERS,
  COMMODITIES: COMMODITY_CARDS,
};

const CATEGORY_HEADLINE_ANCHORS: Record<CcCategory, string[]> = {
  ALL: [],
  STOCKS: ["SPY", "AAPL", "MSFT", "NVDA"],
  CRYPTO: ["BTC-USD", "ETH-USD", "SOL-USD"],
  INDEX: ["^GSPC", "^IXIC", "^DJI"],
  COMMODITIES: ["GC=F", "CL=F", "NG=F", "SI=F"],
};

interface MiniTickerDef {
  sym: string;
  name: string;
  kind: "fx" | "crypto";
  digits: number;
}

const MINI_TICKERS_BY_CATEGORY: Record<CcMiniTickerCategory, MiniTickerDef[]> = {
  ALL: [
    { sym: "EURUSD=X", name: "EUR/USD", kind: "fx", digits: 4 },
    { sym: "GBPUSD=X", name: "GBP/USD", kind: "fx", digits: 4 },
    { sym: "USDJPY=X", name: "USD/JPY", kind: "fx", digits: 2 },
    { sym: "BTC-USD", name: "BTC", kind: "crypto", digits: 0 },
    { sym: "ETH-USD", name: "ETH", kind: "crypto", digits: 0 },
  ],
  FX: [
    { sym: "EURUSD=X", name: "EUR/USD", kind: "fx", digits: 4 },
    { sym: "GBPUSD=X", name: "GBP/USD", kind: "fx", digits: 4 },
    { sym: "USDJPY=X", name: "USD/JPY", kind: "fx", digits: 2 },
    { sym: "USDCHF=X", name: "USD/CHF", kind: "fx", digits: 4 },
    { sym: "USDCAD=X", name: "USD/CAD", kind: "fx", digits: 4 },
    { sym: "AUDUSD=X", name: "AUD/USD", kind: "fx", digits: 4 },
  ],
  CRYPTO: [
    { sym: "BTC-USD", name: "BTC", kind: "crypto", digits: 0 },
    { sym: "ETH-USD", name: "ETH", kind: "crypto", digits: 0 },
    { sym: "SOL-USD", name: "SOL", kind: "crypto", digits: 2 },
    { sym: "XRP-USD", name: "XRP", kind: "crypto", digits: 4 },
    { sym: "BNB-USD", name: "BNB", kind: "crypto", digits: 2 },
    { sym: "DOGE-USD", name: "DOGE", kind: "crypto", digits: 4 },
  ],
};

function keyOf(m: MarketDef): string {
  return `${m.kind}:${m.symbol}`;
}

function dedupeMarkets(list: MarketDef[]): MarketDef[] {
  const seen = new Set<string>();
  const out: MarketDef[] = [];
  for (const item of list) {
    const key = keyOf(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function dedupeMiniTickers(list: MiniTickerDef[]): MiniTickerDef[] {
  const seen = new Set<string>();
  const out: MiniTickerDef[] = [];
  for (const item of list) {
    if (seen.has(item.sym)) continue;
    seen.add(item.sym);
    out.push(item);
  }
  return out;
}

function parseRowsFromSeries(markets: MarketDef[], seriesMap: Record<string, number[]>): MarketRow[] {
  return markets.map((m) => {
    const values = seriesMap[keyOf(m)] ?? [];
    const last = values[values.length - 1];
    const prev = values[values.length - 2];
    const chgPct = last != null && prev != null ? ((last - prev) / prev) * 100 : undefined;
    return { ...m, values, last, chgPct };
  });
}

function compactNews(items: any[]): any[] {
  const dedupe = new Map<string, any>();
  for (const n of items) {
    const title = (n?.title ?? "").trim().toLowerCase();
    const url = (n?.url ?? "").trim().toLowerCase();
    const ts = n?.date ?? "";
    const key = `${url}|${title}|${ts}`;
    if (!dedupe.has(key)) dedupe.set(key, n);
  }
  return [...dedupe.values()].sort((a, b) => {
    const ta = new Date(a.date ?? 0).getTime();
    const tb = new Date(b.date ?? 0).getTime();
    return tb - ta;
  });
}

function Spark({ values, color = "#ff8c00" }: { values: number[]; color?: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 100;
      const y = 28 - ((v - min) / (max - min || 1)) * 24;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <svg viewBox="0 0 100 28" className="w-full h-8">
      <polyline fill="none" stroke={color} strokeWidth="1.5" points={pts} />
    </svg>
  );
}

export function CC() {
  const openTab = useWorkspace((s) => s.openTab);
  const ccCategory = useWorkspace((s) => s.ccCategory);
  const setCcCategory = useWorkspace((s) => s.setCcCategory);
  const ccMoversCategory = useWorkspace((s) => s.ccMoversCategory);
  const setCcMoversCategory = useWorkspace((s) => s.setCcMoversCategory);
  const ccMiniTickerCategory = useWorkspace((s) => s.ccMiniTickerCategory);
  const setCcMiniTickerCategory = useWorkspace((s) => s.setCcMiniTickerCategory);

  const allSeriesMarkets = useMemo(() => {
    return dedupeMarkets([
      ...STOCK_CARDS,
      ...CRYPTO_MOVERS,
      ...INDEX_MOVERS,
      ...COMMODITY_CARDS,
    ]);
  }, []);

  const seriesQueries = useQueries({
    queries: allSeriesMarkets.map((m) => ({
      queryKey: ["cc-series", m.kind, m.symbol],
      queryFn: () => {
        if (m.kind === "crypto") return fetchCryptoHistorical(m.symbol, 21);
        if (m.kind === "index") return fetchIndexHistorical(m.symbol, 21);
        return fetchHistorical(m.symbol, { interval: "1d", start_date: new Date(Date.now() - 35 * 864e5).toISOString().slice(0, 10) });
      },
      refetchInterval: 60_000,
    })),
  });

  const seriesMap = useMemo(() => {
    const map: Record<string, number[]> = {};
    allSeriesMarkets.forEach((m, i) => {
      const rows = seriesQueries[i].data ?? [];
      map[keyOf(m)] = rows.map((r) => r.close).filter((v): v is number => typeof v === "number");
    });
    return map;
  }, [allSeriesMarkets, seriesQueries]);

  const categoryCards = CATEGORY_MARKETS[ccCategory];
  const cardRows = useMemo(
    () => parseRowsFromSeries(categoryCards, seriesMap),
    [categoryCards, seriesMap]
  );

  const rankingRowsByCategory = useMemo(() => {
    const out: Record<CcCategory, RankingRow[]> = {
      ALL: [],
      STOCKS: [],
      CRYPTO: [],
      INDEX: [],
      COMMODITIES: [],
    };
    (["CRYPTO", "INDEX", "COMMODITIES"] as CcCategory[]).forEach((c) => {
      const rows = parseRowsFromSeries(CATEGORY_MOVERS[c], seriesMap)
        .filter((r) => r.last != null && r.chgPct != null)
        .map((r) => ({
          kind: r.kind,
          symbol: r.symbol,
          name: r.name,
          price: r.last,
          percentChange: r.chgPct,
        }));
      out[c] = rows;
    });
    out.ALL = [...out.CRYPTO, ...out.INDEX, ...out.COMMODITIES];
    return out;
  }, [seriesMap]);

  const allHeadlineSymbols = useMemo(() => {
    const syms = new Set<string>();
    (["STOCKS", "CRYPTO", "INDEX", "COMMODITIES"] as CcCategory[]).forEach((c) => {
      CATEGORY_HEADLINE_ANCHORS[c].forEach((s) => syms.add(s));
    });
    return [...syms];
  }, []);

  const headlineQueries = useQueries({
    queries: allHeadlineSymbols.map((symbol) => ({
      queryKey: ["cc-news", symbol],
      queryFn: () => fetchNewsCompany(symbol, 10),
      staleTime: 60_000,
      refetchInterval: 120_000,
    })),
  });

  const headlineBySymbol = useMemo(() => {
    const map: Record<string, any[]> = {};
    allHeadlineSymbols.forEach((sym, i) => {
      map[sym] = headlineQueries[i].data ?? [];
    });
    return map;
  }, [allHeadlineSymbols, headlineQueries]);

  const headlines = useMemo(() => {
    const symbols =
      ccCategory === "ALL"
        ? (["STOCKS", "CRYPTO", "INDEX", "COMMODITIES"] as CcCategory[]).flatMap((c) => CATEGORY_HEADLINE_ANCHORS[c])
        : CATEGORY_HEADLINE_ANCHORS[ccCategory];
    const merged = symbols.flatMap((s) => headlineBySymbol[s] ?? []);
    return compactNews(merged).slice(0, 18);
  }, [ccCategory, headlineBySymbol]);

  const curve = useQuery({
    queryKey: ["cc-treasury"],
    queryFn: () => fetchTreasuryRates(2),
    refetchInterval: 3600_000,
  });
  const today = curve.data?.sort((a, b) => (a.date > b.date ? -1 : 1))[0];
  const spread2y10y =
    today?.year_10 != null && today?.year_2 != null ? (today.year_10 - today.year_2) * 100 : undefined;
  const spread3m10y =
    today?.year_10 != null && today?.month_3 != null ? (today.year_10 - today.month_3) * 100 : undefined;
  const curveStatus =
    spread2y10y == null
      ? { t: "-", tone: "text-term-muted" as const }
      : spread2y10y < 0
      ? { t: "INVERTED", tone: "down" as const }
      : spread2y10y < 25
      ? { t: "FLAT", tone: "amber" as const }
      : spread2y10y < 100
      ? { t: "NORMAL", tone: "up" as const }
      : { t: "STEEP", tone: "up" as const };

  const gainers = useQuery({ queryKey: ["cc-gainers"], queryFn: fetchGainers, refetchInterval: 120_000 });
  const losers = useQuery({ queryKey: ["cc-losers"], queryFn: fetchLosers, refetchInterval: 120_000 });

  const selectedNonStockRows = rankingRowsByCategory[ccMoversCategory === "STOCKS" ? "CRYPTO" : ccMoversCategory];
  const sortedNonStock = useMemo(
    () =>
      [...selectedNonStockRows]
        .filter((r) => r.percentChange != null)
        .sort((a, b) => (b.percentChange ?? -999) - (a.percentChange ?? -999)),
    [selectedNonStockRows]
  );

  const moversGainers = useMemo(() => {
    if (ccMoversCategory === "STOCKS") {
      return (gainers.data ?? []).slice(0, 8).map((m) => ({
        kind: "stock" as const,
        symbol: m.symbol,
        name: m.name ?? m.symbol,
        price: m.price,
        percentChange: m.percent_change * 100,
      }));
    }
    if (ccMoversCategory === "ALL") {
      const stock = (gainers.data ?? []).slice(0, 4).map((m) => ({
        kind: "stock" as const,
        symbol: m.symbol,
        name: m.name ?? m.symbol,
        price: m.price,
        percentChange: m.percent_change * 100,
      }));
      const nonStock = sortedNonStock.filter((r) => (r.percentChange ?? -999) > 0).slice(0, 4);
      return [...stock, ...nonStock];
    }
    return sortedNonStock.filter((r) => (r.percentChange ?? -999) > 0).slice(0, 8);
  }, [ccMoversCategory, gainers.data, sortedNonStock]);

  const moversLosers = useMemo(() => {
    if (ccMoversCategory === "STOCKS") {
      return (losers.data ?? []).slice(0, 8).map((m) => ({
        kind: "stock" as const,
        symbol: m.symbol,
        name: m.name ?? m.symbol,
        price: m.price,
        percentChange: m.percent_change * 100,
      }));
    }
    if (ccMoversCategory === "ALL") {
      const stock = (losers.data ?? []).slice(0, 4).map((m) => ({
        kind: "stock" as const,
        symbol: m.symbol,
        name: m.name ?? m.symbol,
        price: m.price,
        percentChange: m.percent_change * 100,
      }));
      const nonStock = [...sortedNonStock]
        .filter((r) => (r.percentChange ?? 999) < 0)
        .sort((a, b) => (a.percentChange ?? 999) - (b.percentChange ?? 999))
        .slice(0, 4);
      return [...stock, ...nonStock];
    }
    return [...sortedNonStock]
      .filter((r) => (r.percentChange ?? 999) < 0)
      .sort((a, b) => (a.percentChange ?? 999) - (b.percentChange ?? 999))
      .slice(0, 8);
  }, [ccMoversCategory, losers.data, sortedNonStock]);

  const miniTickerUniverse = useMemo(
    () => dedupeMiniTickers(MINI_TICKERS_BY_CATEGORY.ALL.concat(MINI_TICKERS_BY_CATEGORY.FX, MINI_TICKERS_BY_CATEGORY.CRYPTO)),
    []
  );

  const miniTickerQueries = useQueries({
    queries: miniTickerUniverse.map((x) => ({
      queryKey: ["cc-mini-ticker", x.sym],
      queryFn: () => (x.kind === "fx" ? fetchFxHistorical(x.sym, 14) : fetchCryptoHistorical(x.sym, 14)),
      refetchInterval: 60_000,
    })),
  });

  const miniTickerQueryMap = useMemo(() => {
    const map: Record<string, (typeof miniTickerQueries)[number]> = {};
    miniTickerUniverse.forEach((item, i) => {
      map[item.sym] = miniTickerQueries[i];
    });
    return map;
  }, [miniTickerQueries, miniTickerUniverse]);

  const miniTickerRows = MINI_TICKERS_BY_CATEGORY[ccMiniTickerCategory];

  return (
    <div
      className="p-3 grid gap-3 h-full"
      style={{
        gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr) minmax(0,1fr)",
        gridTemplateRows: "minmax(180px,1fr) minmax(0,1fr)",
      }}
    >
      <div className="panel">
        <div className="panel-header">
          <div className="flex items-center gap-1">
            <span>MARKETS</span>
            <span className="text-term-muted normal-case tracking-normal">- {CATEGORY_LABEL[ccCategory]}</span>
          </div>
          <span className="sub-header normal-case tracking-normal font-normal">close-over-close - 21d</span>
        </div>
        <div className="px-2 pt-2 pb-1 flex flex-wrap gap-1 border-b border-term-border">
          {CATEGORY_ORDER.map((c) => (
            <button
              key={c}
              onClick={() => setCcCategory(c)}
              className={cn(
                "px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] border",
                c === ccCategory
                  ? "border-term-amber text-term-amber bg-term-amberSubtle"
                  : "border-term-border text-term-muted hover:text-term-amber hover:border-term-amberDim"
              )}
            >
              {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-0">
          {cardRows.map((r) => {
            const dir = r.chgPct == null ? "flat" : r.chgPct >= 0 ? "up" : "down";
            return (
              <div key={`${r.kind}:${r.symbol}`} className="p-2 border-r border-b border-term-borderSoft">
                <div className="sub-header">{r.name}</div>
                <div className="num text-[16px] text-term-heading mt-1">
                  {r.last == null ? "..." : fmtPrice(r.last, r.kind === "crypto" ? 2 : 2)}
                </div>
                <div className={cn("num text-[11px]", dir === "up" && "up", dir === "down" && "down")}>
                  {fmtPct(r.chgPct)}
                </div>
                <div className="mt-1">
                  <Spark values={r.values} color={dir === "up" ? "#22ee22" : dir === "down" ? "#ff3b3b" : "#ff8c00"} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="panel cursor-pointer" onClick={() => openTab("CURV")}>
        <div className="panel-header">
          <span>US YIELD CURVE</span>
          <span
            className={cn(
              "normal-case tracking-normal font-bold text-[11px]",
              curveStatus.tone === "up" && "up",
              curveStatus.tone === "down" && "down",
              curveStatus.tone === "amber" && "amber",
              curveStatus.tone.startsWith("text") && curveStatus.tone
            )}
          >
            {curveStatus.t}
          </span>
        </div>
        <div className="p-3 flex flex-col gap-1.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="sub-header">2s-10s SPREAD</span>
            <span className={cn("num font-semibold text-[13px]", spread2y10y == null ? "" : spread2y10y >= 0 ? "up" : "down")}>
              {spread2y10y == null ? "-" : `${spread2y10y >= 0 ? "+" : ""}${spread2y10y.toFixed(0)} bps`}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="sub-header">3m-10y SPREAD</span>
            <span className={cn("num font-semibold", spread3m10y == null ? "" : spread3m10y >= 0 ? "up" : "down")}>
              {spread3m10y == null ? "-" : `${spread3m10y >= 0 ? "+" : ""}${spread3m10y.toFixed(0)} bps`}
            </span>
          </div>
          <div className="border-t border-term-borderSoft pt-2 mt-1 grid grid-cols-6 gap-1">
            {[
              ["3M", "month_3"],
              ["1Y", "year_1"],
              ["2Y", "year_2"],
              ["5Y", "year_5"],
              ["10Y", "year_10"],
              ["30Y", "year_30"],
            ].map(([l, k]) => (
              <div key={k} className="text-center">
                <div className="sub-header">{l}</div>
                <div className="num text-term-text">
                  {today?.[k as keyof typeof today] != null ? fmtPctFromDecimal(today[k as keyof typeof today] as number, 2) : "-"}
                </div>
              </div>
            ))}
          </div>
          <div className="sub-header mt-1 text-center">CLICK {"->"} CURV</div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <span>FX - CRYPTO</span>
          <span className="sub-header normal-case tracking-normal font-normal cursor-pointer hover:text-term-amber" onClick={() => openTab("FXC")}>
            all FX {"->"}
          </span>
        </div>
        <div className="px-2 pt-2 pb-1 flex flex-wrap gap-1 border-b border-term-border">
          {MINI_TICKER_CATEGORY_ORDER.map((c) => (
            <button
              key={c}
              onClick={() => setCcMiniTickerCategory(c)}
              className={cn(
                "px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] border",
                c === ccMiniTickerCategory
                  ? "border-term-amber text-term-amber bg-term-amberSubtle"
                  : "border-term-border text-term-muted hover:text-term-amber hover:border-term-amberDim"
              )}
            >
              {MINI_TICKER_CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
        <div className="p-2 flex flex-col divide-y divide-term-borderSoft text-[12px]">
          {miniTickerRows.map((x) => {
            const q = miniTickerQueryMap[x.sym];
            const data = q.data ?? [];
            const last = data[data.length - 1];
            const prev = data[data.length - 2];
            const chgPct = last && prev ? ((last.close - prev.close) / prev.close) * 100 : undefined;
            const dir = chgPct == null ? "flat" : chgPct >= 0 ? "up" : "down";
            return (
              <div key={x.sym} className="flex items-center gap-2 py-1.5">
                <span className="text-term-amber font-bold text-[11px] w-16">{x.name}</span>
                <span className="num flex-1">
                  {q.isLoading
                    ? "..."
                    : last?.close != null
                    ? last.close.toLocaleString(undefined, { minimumFractionDigits: x.digits, maximumFractionDigits: x.digits })
                    : "-"}
                </span>
                <span className={cn("num text-[11px] w-16 text-right", dir === "up" && "up", dir === "down" && "down")}>
                  {fmtPct(chgPct)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <MoverPanel
        title={`TOP GAINERS - ${CATEGORY_LABEL[ccMoversCategory].toUpperCase()}`}
        rows={moversGainers}
        positive
        openTab={openTab}
        category={ccMoversCategory}
        setCategory={setCcMoversCategory}
      />
      <MoverPanel
        title={`TOP LOSERS - ${CATEGORY_LABEL[ccMoversCategory].toUpperCase()}`}
        rows={moversLosers}
        positive={false}
        openTab={openTab}
        category={ccMoversCategory}
        setCategory={setCcMoversCategory}
      />

      <div className="panel min-h-0">
        <div className="panel-header">
          <span>MARKET HEADLINES</span>
          <span className="sub-header normal-case tracking-normal font-normal">{CATEGORY_LABEL[ccCategory]}</span>
        </div>
        <div className="flex-1 overflow-auto scroll-thin divide-y divide-term-borderSoft">
          {headlines.length === 0 && <div className="p-3 text-term-muted">Loading...</div>}
          {headlines.map((n, i) => (
            <a key={`${n.id ?? n.url ?? i}-${i}`} href={n.url} target="_blank" rel="noreferrer" className="block px-3 py-1.5 hover:bg-term-amberSubtle group">
              <div className="sub-header">{fmtTime(n.date)} - {n.source}</div>
              <div className="text-term-heading group-hover:text-term-amber text-[12px] leading-snug line-clamp-2">{n.title}</div>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

function MoverPanel({
  title,
  rows,
  positive,
  openTab,
  category,
  setCategory,
}: {
  title: string;
  rows: RankingRow[];
  positive: boolean;
  openTab: (code: any, symbol?: string) => void;
  category: CcCategory;
  setCategory: (category: CcCategory) => void;
}) {
  return (
    <div className="panel">
      <div className="panel-header">
        <span className={positive ? "up" : "down"}>{title}</span>
      </div>
      <div className="px-2 pt-2 pb-1 flex flex-wrap gap-1 border-b border-term-border">
        {CATEGORY_ORDER.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={cn(
              "px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] border",
              c === category
                ? "border-term-amber text-term-amber bg-term-amberSubtle"
                : "border-term-border text-term-muted hover:text-term-amber hover:border-term-amberDim"
            )}
          >
            {CATEGORY_LABEL[c]}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-auto scroll-thin">
        <table className="w-full text-[12px]">
          <tbody>
            {rows.map((m, i) => (
              <tr
                key={`${m.kind}:${m.symbol}`}
                onClick={() => m.kind === "stock" && openTab("INTEL", m.symbol)}
                className={cn(
                  "border-b border-term-borderSoft",
                  m.kind === "stock" && "cursor-pointer hover:bg-term-amberSubtle"
                )}
              >
                <td className="px-2 py-1 text-term-muted num w-6">{i + 1}</td>
                <td className="px-2 py-1 num text-term-amber font-semibold w-20">{m.symbol}</td>
                <td className="px-2 py-1 text-term-heading truncate max-w-[180px]">{m.name}</td>
                <td className="px-2 py-1 num text-right">{fmtPrice(m.price)}</td>
                <td className={cn("px-2 py-1 num text-right w-20", (m.percentChange ?? 0) >= 0 ? "up" : "down")}>{fmtPct(m.percentChange)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="p-3 text-term-muted">
                  No rows.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="border-t border-term-border p-1 sub-header text-center">{positive ? "CLICK -> INTEL (stocks)" : "CATEGORY RELATIVE PERFORMANCE"}</div>
    </div>
  );
}
