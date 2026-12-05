export interface KlineResponseItem {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PostExitAuditResult {
  status: string;
  symbol: string;
  direction: string;
  classification: string;
  status_level: 'danger' | 'success' | 'warning' | 'info' | 'neutral';
  badge_text: string;
  headline: string;
  recommendation: string;
  favorable_r: number;
  adverse_r: number;
  highest_price: number;
  lowest_price: number;
  latest_price: number;
  candles_count: number;
}

export interface ExecutionMiniChartProps {
  executionId?: number;
  symbol?: string;
  direction: 'Long' | 'Short';
  actualRiskPct: number;
  plannedRr?: number;
  targetPct?: number;
  initialEntryPrice?: number;
  initialSlPrice?: number;
  initialTpPrice?: number;
  savedAuditJson?: string;
  entryDate?: string;
  entryTime?: string;
  exitDate?: string;
  exitTime?: string;
  result?: string;
  exitReason?: string;
  chartHeight?: number;
  isSplitView?: boolean;
  onPriceLevelsChange?: (
    entryPrice: number,
    slPrice: number,
    tpPrice: number,
    plannedRr: number,
    targetPct: number
  ) => void;
  onAuditSaved?: (auditJson: string) => void;
  onPlannedRrChange?: (plannedRr: number, targetPct: number) => void;
  onEntryTimeChange?: (entryDate: string, entryTime: string) => void;
  onClose?: () => void;
  onSaveScreenshot?: (dataUrl: string) => void;
}

export type DragTargetType = 'entry' | 'sl' | 'tp' | 'width' | 'startTime' | 'moveBox' | null;

export interface BoxGeometry {
  targetTop: number;
  targetHeight: number;
  stopTop: number;
  stopHeight: number;
  entryY: number;
  targetY: number;
  stopY: number;
  targetDelta: number;
  stopDelta: number;
  targetPctCalc: string;
  stopPctCalc: string;
}

export const getSymbolPrecision = (sym: string, samplePrice?: number) => {
  const s = (sym || '').toUpperCase();
  if (s.includes('DXY') || s.includes('USDX') || s.includes('JPY')) {
    return { precision: 3, minMove: 0.001, formatDecimals: 3 };
  }
  if (
    s.includes('EUR') ||
    s.includes('GBP') ||
    s.includes('AUD') ||
    s.includes('NZD') ||
    s.includes('CAD') ||
    s.includes('CHF') ||
    (samplePrice !== undefined && samplePrice > 0 && samplePrice < 10)
  ) {
    return { precision: 5, minMove: 0.00001, formatDecimals: 5 };
  }
  if (
    s.includes('NQ') ||
    s.includes('NDX') ||
    s.includes('SPX') ||
    s.includes('US500') ||
    s.includes('US30') ||
    s.includes('GER40') ||
    s.includes('DAX')
  ) {
    return { precision: 2, minMove: 0.25, formatDecimals: 2 };
  }
  return { precision: 2, minMove: 0.01, formatDecimals: 2 };
};

export const MINI_TIMEFRAMES = [
  { label: '1m', value: '1m' },
  { label: '5m', value: '5m' },
  { label: '15m', value: '15m' },
  { label: '1H', value: '1h' },
  { label: '4H', value: '4h' },
  { label: '1D', value: '1d' },
];
