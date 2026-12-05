export type Direction = 'Long' | 'Short';
export type TradeStatus = 'Open' | 'Closed' | 'Missed';
export type AssetCategory = 'Crypto' | 'Forex' | 'Indices' | 'Commodities';
export type Timeframe = '1W' | '1M' | '3M' | '6M' | 'YTD' | 'All';

export interface Execution {
  id: string;
  accountId: string;
  accountName: string;
  accountType: string; // e.g. "FundingPips 100K Phase 1" | "FTMO 50K Challenge"
  direction: Direction;
  entryPrice: number;
  exitPrice: number | null;
  lotSize: number;
  actualRiskPct: number;
  plannedRR: number;
  realizedR: number | null;
  pnlUsd: number | null;
  pnlPct: number | null;
  status: TradeStatus;
  exitReason: string | null;
  exitDate?: string;
  exitScreenshotUrl?: string;
}

export interface TradingIdea {
  id: string;
  ticker: string;
  setup: string;
  direction: Direction;
  category: AssetCategory;
  status: TradeStatus;
  date: string;
  entryPrice: number;
  exitPrice: number | null;
  pnlUsd: number;
  pnlPct: number;
  realizedR: number;
  strategy: string;
  notes: string;
  sparkline: number[];
  screenshotUrl?: string;
  executions: Execution[];
}

export interface ActivityItem {
  id: string;
  type: 'close' | 'note' | 'idea' | 'analysis' | 'loss';
  title: string;
  subtitle: string;
  time: string;
  pnl?: string;
  rValue?: string;
}

export interface TradingIdeaSidebarItem {
  id: string;
  ticker: string;
  priority: 'High' | 'Medium' | 'Low';
  time: string;
  headline: string;
  description: string;
  category: AssetCategory;
}
