import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { FunctionCode } from "@/lib/functions";

export type CcCategory = "ALL" | "STOCKS" | "CRYPTO" | "INDEX" | "COMMODITIES";
export type CcMiniTickerCategory = "ALL" | "FX" | "CRYPTO";

export interface Tab {
  id: string;
  code: FunctionCode;
  symbol?: string;
}

interface WorkspaceState {
  tabs: Tab[];
  activeTabId: string | null;
  activeSymbol: string | null;
  ccCategory: CcCategory;
  ccMoversCategory: CcCategory;
  ccMiniTickerCategory: CcMiniTickerCategory;
  openTab: (code: FunctionCode, symbol?: string) => void;
  closeTab: (id: string) => void;
  setActiveTab: (id: string) => void;
  setActiveSymbol: (s: string) => void;
  setCcCategory: (c: CcCategory) => void;
  setCcMoversCategory: (c: CcCategory) => void;
  setCcMiniTickerCategory: (c: CcMiniTickerCategory) => void;
}

const tabId = (code: string, symbol?: string) => `${code}:${symbol ?? "_"}`;

export const useWorkspace = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      tabs: [{ id: "CC:_", code: "CC" }],
      activeTabId: "CC:_",
      activeSymbol: "AAPL",
      ccCategory: "ALL",
      ccMoversCategory: "ALL",
      ccMiniTickerCategory: "ALL",
      openTab: (code, symbol) => {
        const s = symbol?.toUpperCase();
        const id = tabId(code, s);
        const { tabs } = get();
        const existing = tabs.find((t) => t.id === id);
        if (existing) {
          set({ activeTabId: id, activeSymbol: s ?? get().activeSymbol });
        } else {
          set({
            tabs: [...tabs, { id, code, symbol: s }],
            activeTabId: id,
            activeSymbol: s ?? get().activeSymbol,
          });
        }
      },
      closeTab: (id) => {
        const { tabs, activeTabId } = get();
        const remaining = tabs.filter((t) => t.id !== id);
        const next = remaining.length > 0
          ? (activeTabId === id ? remaining[remaining.length - 1].id : activeTabId)
          : null;
        set({ tabs: remaining, activeTabId: next });
        if (remaining.length === 0) {
          // always keep Command Center open as a fallback
          set({
            tabs: [{ id: "CC:_", code: "CC" }],
            activeTabId: "CC:_",
          });
        }
      },
      setActiveTab: (id) => set({ activeTabId: id }),
      setActiveSymbol: (s) => set({ activeSymbol: s.toUpperCase() }),
      setCcCategory: (c) => set({ ccCategory: c }),
      setCcMoversCategory: (c) => set({ ccMoversCategory: c }),
      setCcMiniTickerCategory: (c) => set({ ccMiniTickerCategory: c }),
    }),
    { name: "bbterminal-workspace" }
  )
);
