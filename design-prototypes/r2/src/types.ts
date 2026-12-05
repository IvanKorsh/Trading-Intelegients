export type Direction = 'Long' | 'Short';
export type TradeStatus = 'Open' | 'Closed' | 'Missed';
export type AssetCategory = 'Crypto' | 'Forex' | 'Indices' | 'Commodities';

export interface AnalysisBlock {
  id: string;
  timeframe: string; // e.g. "4H HTF Context" | "15m Entry Setup" | "1H Order Flow"
  notes: string;
  chartUrl: string | null;
  order: number;
}

export interface DisciplineCheck {
  followedPlan: boolean;
  properRisk: boolean;
  noEarlyExit: boolean;
}

export interface ExitDocumentation {
  exitReason: string | null;
  managementComment: string | null;
  exitScreenshotUrl: string | null;
}

export interface Execution {
  id: string;
  accountId: string;
  accountName: string;
  accountType: string;
  direction: Direction;
  status: TradeStatus;
  lotSize: number;
  actualRiskPct: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  exitPrice: number | null;
  plannedRR: number;
  realizedR: number | null; // NULL when status is Open! Never fake R!
  pnlUsd: number | null;
  entryTime: string;
  exitTime: string | null;
  managementNotes: string;
  discipline: DisciplineCheck;
  exitDocumentation: ExitDocumentation;
}

export interface TradeUpdate {
  id: string;
  date: string;
  text: string;
  context: string;
  screenshotUrl?: string;
}

export interface DelayedReview {
  availableDate: string;
  isCompleted: boolean;
  completedDate: string | null;
  technicalExecutionScore: number; // 1-5
  psychologyScore: number; // 1-5
  lessonsLearned: string;
  ruleAdherenceNotes: string;
}

export interface TradingIdea {
  id: string;
  ticker: string;
  direction: Direction;
  strategy: string;
  setup: string;
  setupFactors: string[];
  session: string;
  category: AssetCategory;
  status: TradeStatus;
  openDate: string;
  closeDate: string | null;
  saveStatus: 'Saved' | 'Unsaved changes';
  lastSaved: string;
  analysisBlocks: AnalysisBlock[];
  executions: Execution[];
  tradeUpdates: TradeUpdate[];
  delayedReview: DelayedReview | null;
  sparkline: number[];
}

export interface AvailableAccount {
  id: string;
  name: string;
  accountType: string;
  balance: number;
  currency: string;
  dailyLossLimitPct: number;
  maxDrawdownPct: number;
}
