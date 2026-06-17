export type FunctionCode =
  | "CC" | "INTEL" | "HELP"
  | "DES" | "GP" | "QR" | "HP"
  | "FA" | "KEY" | "DVD" | "EE" | "NI"
  | "WEI" | "MOV" | "OMON"
  | "CURV" | "FXC" | "CRYPTO"
  | "HEAT" | "BREADTH" | "RVOL" | "FLOW"
  | "REGIME" | "PAIR" | "SCREENER" | "ALRT";

export interface FunctionDef {
  code: FunctionCode;
  name: string;
  needsSymbol: boolean;
  group: "Security" | "Markets" | "Macro" | "System";
  summary: string;
}

export const FUNCTIONS: FunctionDef[] = [
  { code: "CC", name: "Command Center", needsSymbol: false, group: "System", summary: "Morning briefing - markets, curve, FX, movers, news" },
  { code: "HELP", name: "Function Directory", needsSymbol: false, group: "System", summary: "List of all terminal functions" },

  { code: "INTEL", name: "Stock Intelligence", needsSymbol: true, group: "Security", summary: "Full scorecard - signals across technical, value, fundamentals, analysts" },
  { code: "DES", name: "Security Description", needsSymbol: true, group: "Security", summary: "Company profile, sector, HQ, employees" },
  { code: "GP", name: "Graph / Chart", needsSymbol: true, group: "Security", summary: "Historical candlestick chart + volume" },
  { code: "QR", name: "Quote Recap", needsSymbol: true, group: "Security", summary: "Live quote: last, bid/ask, volume, day range" },
  { code: "HP", name: "Historical Prices", needsSymbol: true, group: "Security", summary: "OHLCV table" },
  { code: "FA", name: "Financial Analysis", needsSymbol: true, group: "Security", summary: "Income statement - last 5 fiscal years" },
  { code: "KEY", name: "Key Ratios & Metrics", needsSymbol: true, group: "Security", summary: "PE, EV/EBITDA, margins, ROE, etc." },
  { code: "DVD", name: "Dividend History", needsSymbol: true, group: "Security", summary: "All historical dividends" },
  { code: "EE", name: "Analyst Estimates", needsSymbol: true, group: "Security", summary: "Target prices, recommendation, analyst count" },
  { code: "NI", name: "News - Company", needsSymbol: true, group: "Security", summary: "Latest headlines for the symbol" },
  { code: "OMON", name: "Options Monitor", needsSymbol: true, group: "Security", summary: "Options chain with bid/ask, IV, OI, volume" },

  { code: "WEI", name: "World Equity Indices", needsSymbol: false, group: "Markets", summary: "Major global indices - level & daily change" },
  { code: "MOV", name: "Market Movers", needsSymbol: false, group: "Markets", summary: "US gainers, losers, most active" },
  { code: "HEAT", name: "Market Heatmap", needsSymbol: false, group: "Markets", summary: "US sectors + top movers in a color matrix" },
  { code: "BREADTH", name: "Market Internals", needsSymbol: false, group: "Markets", summary: "Advance/decline, highs/lows, put/call, VIX regime" },
  { code: "RVOL", name: "Relative Volume Scanner", needsSymbol: false, group: "Markets", summary: "Unusual volume with range expansion breaks" },
  { code: "FLOW", name: "Options Flow Lite", needsSymbol: false, group: "Markets", summary: "Call/put pressure, skew shifts, strike activity" },
  { code: "CRYPTO", name: "Crypto Monitor", needsSymbol: false, group: "Markets", summary: "Top crypto prices + sparkline" },
  { code: "FXC", name: "FX Cross Rates", needsSymbol: false, group: "Markets", summary: "Major FX pairs matrix" },

  { code: "CURV", name: "US Yield Curve", needsSymbol: false, group: "Macro", summary: "Treasury par yield curve" },
  { code: "REGIME", name: "Risk Regime Dashboard", needsSymbol: false, group: "Macro", summary: "Risk-on/off classification from cross-asset signals" },
  { code: "PAIR", name: "Relative Value Pair", needsSymbol: false, group: "Macro", summary: "Pair spread chart and z-score monitor" },

  { code: "SCREENER", name: "Rule-Based Screener", needsSymbol: false, group: "System", summary: "Preset scans for momentum, reversion, and drift" },
  { code: "ALRT", name: "Alerts", needsSymbol: false, group: "System", summary: "Terminal alerts for price, volume, and levels" },
];

export const FN_BY_CODE: Record<string, FunctionDef> = Object.fromEntries(FUNCTIONS.map((f) => [f.code, f]));

export interface ParsedCommand {
  symbol?: string;
  code: FunctionCode;
}

const FX_MAJORS = new Set([
  "EURUSD", "GBPUSD", "USDJPY", "USDCHF", "USDCAD", "AUDUSD",
  "NZDUSD", "EURGBP", "EURJPY", "GBPJPY", "USDCNY", "USDMXN",
]);

const SYMBOL_ALIASES: Record<string, string> = {
  NASDAQ: "^IXIC",
  IXIC: "^IXIC",
  NAS100: "NDX",
  SP500: "^GSPC",
  DOW: "^DJI",
};

function normalizeSymbolToken(raw: string): string {
  return raw.toUpperCase().replace(/\//g, "");
}

function mapSymbolAlias(raw: string): string {
  const normalized = normalizeSymbolToken(raw);
  return SYMBOL_ALIASES[normalized] ?? raw.toUpperCase();
}

function looksLikeFxPair(raw: string): boolean {
  const normalized = normalizeSymbolToken(raw).replace("=X", "");
  return FX_MAJORS.has(normalized);
}

/** Parse a free-form command like "AAPL DES", "DES", "AAPL", "TOP". */
export function parseCommand(raw: string, activeSymbol: string | null): ParsedCommand | null {
  const parts = raw.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;

  const isFn = (s: string): s is FunctionCode => s in FN_BY_CODE;

  if (parts.length === 1) {
    const p = parts[0];
    if (p === "FX") return { code: "FXC" };
    if (p === "ALERT" || p === "ALERTS") return { code: "ALRT" };
    if (p === "BRTD") return { code: "BREADTH" };
    if (looksLikeFxPair(p)) return { symbol: normalizeSymbolToken(p).replace("=X", ""), code: "FXC" };
    if (isFn(p)) {
      const fn = FN_BY_CODE[p];
      if (fn.needsSymbol) {
        if (!activeSymbol) return null;
        return { symbol: activeSymbol, code: p };
      }
      return { code: p };
    }
    return { symbol: mapSymbolAlias(p), code: "INTEL" };
  }

  const [symRaw, fnRaw] = parts;
  const sym = mapSymbolAlias(symRaw);
  const fn = fnRaw === "FX" ? "FXC" : fnRaw;
  if (isFn(fn)) {
    if (fn === "INTEL" && looksLikeFxPair(symRaw)) {
      return { symbol: normalizeSymbolToken(symRaw).replace("=X", ""), code: "FXC" };
    }
    return { symbol: sym, code: fn };
  }

  if (isFn(sym)) {
    const f = FN_BY_CODE[sym];
    if (sym === "FXC") {
      const fxSymbol = normalizeSymbolToken(fnRaw).replace("=X", "");
      return looksLikeFxPair(fnRaw) ? { symbol: fxSymbol, code: "FXC" } : { code: "FXC" };
    }
    return f.needsSymbol ? { symbol: mapSymbolAlias(fnRaw), code: sym } : { code: sym };
  }
  return null;
}
