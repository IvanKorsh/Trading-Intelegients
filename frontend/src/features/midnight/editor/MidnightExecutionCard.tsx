import React, { useState, useRef, useMemo } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Trash2,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  ShieldAlert,
  Target,
  Hand,
  MoreHorizontal,
  Upload,
  Maximize2,
  RefreshCw,
  X,
  Plus,
  Loader2,
  Calendar,
  Clock,
  Zap,
  Info,
  BarChart2,
  Sparkles,
} from 'lucide-react';
import { ExecutionMiniChart } from '../../editor/ExecutionMiniChart';
import type {
  ExecutionFormItem,
  Account,
  ResultType,
  ExitReasonType,
} from '../../../types/trade';
import { classifyFinancialResult } from '../../../utils/financialClassification';
import { uploadAttachment } from '../../../api/attachments';
import { getKyivTodayDateString, getKyivNowTimeString } from '../../../utils/dateTime';
import { NumericInput } from '../../../components/common/NumericInput';

const EXIT_REASONS: Array<{ id: ExitReasonType; label: string; icon: any }> = [
  { id: 'Stop Loss', label: 'Stop Loss', icon: ShieldAlert },
  { id: 'Take Profit', label: 'Take Profit', icon: Target },
  { id: 'Break-even Stop', label: 'BE Stop', icon: ShieldCheck },
  { id: 'Manual Exit', label: 'Manual Exit', icon: Hand },
  { id: 'Other', label: 'Other', icon: MoreHorizontal },
];

const COMMON_MANAGEMENT_TAGS = [
  'SL moved to BE',
  'Partial Close',
  'Trailing SL',
  'Manual Exit',
  'News Exit',
  'Rule Followed',
];

interface MidnightExecutionCardProps {
  index: number;
  execution: ExecutionFormItem;
  accounts: Account[];
  draftId?: string;
  instrument?: string;
  isActiveOnSplitChart?: boolean;
  onSelectForSplitChart?: () => void;
  onUpdate: (updated: ExecutionFormItem) => void;
  onRemove: () => void;
  canRemove: boolean;
  onImageClick?: (url: string, filename: string) => void;
}

export const MidnightExecutionCard: React.FC<MidnightExecutionCardProps> = ({
  index,
  execution,
  accounts,
  draftId,
  instrument,
  isActiveOnSplitChart = false,
  onSelectForSplitChart,
  onUpdate,
  onRemove,
  canRemove,
  onImageClick,
}) => {
  const isClosed = Boolean(
    Boolean(execution.exit_date) ||
      (execution.realized_r !== undefined && execution.realized_r !== null) ||
      Boolean(execution.result && execution.result !== 'Open' && execution.result !== 'Unspecified')
  );

  const [showExitDetails, setShowExitDetails] = useState<boolean>(isClosed);
  const [showMiniChart, setShowMiniChart] = useState<boolean>(false);

  const [isUploadingExitPic, setIsUploadingExitPic] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');
  const [isAddingTag, setIsAddingTag] = useState(false);
  const [isExitDragOver, setIsExitDragOver] = useState(false);
  const exitFileInputRef = useRef<HTMLInputElement>(null);

  const selectedAccount = accounts.find((a) => a.id === execution.account_id);

  const calculatedPnLPct =
    execution.realized_r !== undefined && execution.realized_r !== null
      ? Number((execution.actual_risk_pct * execution.realized_r).toFixed(2))
      : null;

  const parsedAudit = useMemo(() => {
    if (!execution.post_exit_audit_json) return null;
    try {
      const p = JSON.parse(execution.post_exit_audit_json);
      return p && p.status === 'success' ? p : null;
    } catch {
      return null;
    }
  }, [execution.post_exit_audit_json]);

  const handleAccountChange = (accId: number) => {
    const acc = accounts.find((a) => a.id === accId);
    onUpdate({
      ...execution,
      account_id: accId,
      actual_risk_pct: acc ? acc.default_risk_pct : execution.actual_risk_pct,
    });
  };

  const handleRealizedRChange = (valStr: string) => {
    if (valStr.trim() === '') {
      onUpdate({
        ...execution,
        realized_r: undefined,
        result: 'Unspecified',
      });
      return;
    }
    const num = parseFloat(valStr);
    if (!isNaN(num)) {
      const autoResult = classifyFinancialResult(num);
      onUpdate({
        ...execution,
        realized_r: num,
        result: autoResult !== 'Unspecified' ? autoResult : execution.result,
      });
    }
  };

  const handlePriceInputChange = (
    field: 'entry_price' | 'sl_price' | 'tp_price',
    val: number | undefined
  ) => {
    const nextEntry = field === 'entry_price' ? val : execution.entry_price;
    const nextSl = field === 'sl_price' ? val : execution.sl_price;
    const nextTp = field === 'tp_price' ? val : execution.tp_price;

    let nextRr = execution.planned_rr;
    let nextTargetPct = execution.target_pct;

    if (nextEntry && nextEntry > 0 && nextSl && nextSl > 0 && nextTp && nextTp > 0) {
      const risk =
        execution.direction === 'Long' ? nextEntry - nextSl : nextSl - nextEntry;
      const reward =
        execution.direction === 'Long' ? nextTp - nextEntry : nextEntry - nextTp;
      if (risk > 0 && reward > 0) {
        nextRr = Number((reward / risk).toFixed(2));
        if (execution.actual_risk_pct > 0) {
          nextTargetPct = Number((execution.actual_risk_pct * nextRr).toFixed(2));
        }
      }
    }

    onUpdate({
      ...execution,
      [field]: val,
      planned_rr: nextRr,
      target_pct: nextTargetPct,
    });
  };

  const handleUploadExitPic = async (file: File) => {
    const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!validTypes.includes(file.type) && !file.type.startsWith('image/')) {
      alert('Будь ласка, завантажте зображення у форматі PNG, JPEG або WebP.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      alert('Розмір скриншота перевищує ліміт 15 МБ.');
      return;
    }

    try {
      setIsUploadingExitPic(true);
      const res = await uploadAttachment(file, draftId);
      onUpdate({
        ...execution,
        exit_attachment_id: res.id,
        exit_attachment: {
          attachment_id: res.id,
          order_index: 0,
          url: res.url,
          original_filename: res.original_filename,
          file_size: res.file_size,
        },
      });
    } catch (err: any) {
      console.error('Exit screenshot upload failed:', err);
      alert(`Помилка завантаження скриншота виходу: ${err.message || err}`);
    } finally {
      setIsUploadingExitPic(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const target = e.target as HTMLElement | null;
    const isTextInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

    const items = e.clipboardData?.items;
    if (!items || items.length === 0) return;

    let imageFile: File | null = null;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        imageFile = item.getAsFile();
        break;
      }
    }

    if (!imageFile) return;

    if (isTextInput && e.clipboardData.types.includes('text/plain')) {
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    await handleUploadExitPic(imageFile);
  };

  const handleAddManagementTag = (tag: string) => {
    const trimmed = tag.trim();
    if (!trimmed) return;
    const current = execution.management_tags || [];
    if (!current.includes(trimmed)) {
      onUpdate({
        ...execution,
        management_tags: [...current, trimmed],
      });
    }
    setNewTagInput('');
    setIsAddingTag(false);
  };

  const handleRemoveManagementTag = (tagToRemove: string) => {
    onUpdate({
      ...execution,
      management_tags: (execution.management_tags || []).filter((t) => t !== tagToRemove),
    });
  };

  return (
    <div
      tabIndex={-1}
      onPaste={handlePaste}
      onClick={() => onSelectForSplitChart?.()}
      data-testid={`execution-card-${index}`}
      className={`subtle-glass rounded-xl p-3 sm:p-4 border shadow-md space-y-3 focus:outline-none transition-colors ${
        isActiveOnSplitChart
          ? 'border-[#38BDF8]/70 ring-1 ring-[#38BDF8]/25'
          : 'border-slate-700/60 hover:border-slate-600/80'
      }`}
    >
      {/* Top Bar: Account info + Direction + Mini Chart + Remove button (Flex-Wrap so it NEVER overflows!) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/70">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="w-5 h-5 rounded-md bg-blue-500/20 text-[#38BDF8] border border-blue-500/30 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
            #{index + 1}
          </span>

          {/* Account Dropdown */}
          <div className="relative min-w-[150px] max-w-[240px]">
            <select
              data-testid={`account-select-${index}`}
              value={execution.account_id}
              onChange={(e) => handleAccountChange(Number(e.target.value))}
              className="glass-input appearance-none w-full px-2.5 pr-7 py-1 rounded-lg text-xs font-semibold text-white cursor-pointer truncate focus:ring-1 focus:ring-[#3278F6]/50"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id} className="bg-[#0A1020] text-slate-200">
                  {acc.name} ({acc.provider})
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-slate-400">
              <ChevronDown className="w-3.5 h-3.5" />
            </div>
          </div>

          {selectedAccount && (
            <span className="px-2 py-0.5 rounded-md bg-slate-800/90 border border-slate-700/70 text-[10px] text-slate-300 font-mono whitespace-nowrap shrink-0">
              {selectedAccount.account_type}
            </span>
          )}

          {/* Direction Toggle (Long / Short) */}
          <div className="flex items-center rounded-lg p-0.5 subtle-glass border border-slate-700/60 shrink-0">
            <button
              type="button"
              data-testid={`direction-long-btn-${index}`}
              onClick={() => onUpdate({ ...execution, direction: 'Long' })}
              className={`flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-bold transition-all cursor-pointer ${
                execution.direction === 'Long'
                  ? 'bg-emerald-500/25 text-[#10D6A0] border border-emerald-500/40 shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <TrendingUp className="w-3 h-3" />
              <span>Long</span>
            </button>
            <button
              type="button"
              data-testid={`direction-short-btn-${index}`}
              onClick={() => onUpdate({ ...execution, direction: 'Short' })}
              className={`flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-bold transition-all cursor-pointer ${
                execution.direction === 'Short'
                  ? 'bg-rose-500/25 text-[#F65F72] border border-rose-500/40 shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <TrendingDown className="w-3 h-3" />
              <span>Short</span>
            </button>
          </div>

          {/* 2h Audit Badge if present */}
          {parsedAudit && (
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border whitespace-nowrap ${
                parsedAudit.status_level === 'danger'
                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                  : parsedAudit.status_level === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-blue-500/15 border-blue-500/35 text-blue-300'
              }`}
              title={parsedAudit.headline}
            >
              <Sparkles className="w-2.5 h-2.5" />
              <span>{parsedAudit.badge_text}</span>
            </span>
          )}
        </div>

        {/* Right Actions: Mini Chart Toggle + Delete Button */}
        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <button
            type="button"
            data-testid={`toggle-mini-chart-${index}`}
            onClick={(e) => {
              e.stopPropagation();
              if (onSelectForSplitChart) {
                onSelectForSplitChart();
              }
              setShowMiniChart(!showMiniChart);
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer whitespace-nowrap ${
              showMiniChart || isActiveOnSplitChart
                ? 'bg-[#3278F6]/20 border-[#3278F6] text-[#60A5FA] shadow-xs'
                : 'subtle-glass border-slate-700/60 text-slate-400 hover:text-slate-200'
            }`}
            title="Показати/приховати графік позиції з лініями Entry, SL, TP"
          >
            <BarChart2 className="w-3.5 h-3.5" />
            <span>Графік</span>
          </button>

          {canRemove && (
            <button
              type="button"
              data-testid={`delete-execution-btn-${index}`}
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 px-2.5 py-1 rounded-lg subtle-glass border border-slate-700/60 hover:border-rose-500/40 cursor-pointer whitespace-nowrap"
              title="Видалити це виконання"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Remove</span>
            </button>
          )}
        </div>
      </div>

      {/* Embedded Compact Mini Chart with Interactive Drag & Drop and 2H Post-Exit Audit */}
      {showMiniChart && (
        <ExecutionMiniChart
          executionId={execution.id}
          symbol={instrument}
          direction={execution.direction}
          actualRiskPct={execution.actual_risk_pct}
          plannedRr={execution.planned_rr}
          targetPct={execution.target_pct}
          initialEntryPrice={execution.entry_price}
          initialSlPrice={execution.sl_price}
          initialTpPrice={execution.tp_price}
          savedAuditJson={execution.post_exit_audit_json}
          entryDate={execution.entry_date}
          entryTime={execution.entry_time}
          exitDate={execution.exit_date}
          exitTime={execution.exit_time}
          result={execution.result}
          exitReason={execution.exit_reason}
          onEntryTimeChange={(dateVal, timeVal) => {
            onUpdate({
              ...execution,
              entry_date: dateVal,
              entry_time: timeVal,
              entry_time_source: 'manual',
            });
          }}
          onPriceLevelsChange={(entryP, slP, tpP, newRr, newTargetPct) => {
            onUpdate({
              ...execution,
              entry_price: entryP,
              sl_price: slP,
              tp_price: tpP,
              planned_rr: newRr > 0 ? newRr : execution.planned_rr,
              target_pct: newTargetPct > 0 ? newTargetPct : execution.target_pct,
            });
          }}
          onAuditSaved={(auditJson) => {
            onUpdate({
              ...execution,
              post_exit_audit_json: auditJson,
            });
          }}
          onPlannedRrChange={(newRr, newTargetPct) => {
            onUpdate({
              ...execution,
              planned_rr: newRr,
              target_pct: newTargetPct,
            });
          }}
          onClose={() => setShowMiniChart(false)}
        />
      )}

      {/* Row 1: Grid of Key Risk & Result Parameters */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {/* Risk % */}
        <div className="space-y-1 min-w-0">
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono truncate">
            Risk %
          </label>
          <NumericInput
            step={0.05}
            min={0.01}
            allowNegative={false}
            data-testid={`risk-pct-input-${index}`}
            value={execution.actual_risk_pct}
            onChange={(val) => onUpdate({ ...execution, actual_risk_pct: val ?? 0 })}
            suffix="%"
            className="glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold text-white w-full"
          />
        </div>

        {/* Planned RR */}
        <div className="space-y-1 min-w-0">
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono truncate">
            Planned R:R
          </label>
          <NumericInput
            step={0.1}
            min={0}
            allowNegative={false}
            value={execution.planned_rr}
            onRawChange={(_raw, val) => {
              onUpdate({
                ...execution,
                planned_rr: val,
                target_pct:
                  val && execution.actual_risk_pct
                    ? Number((val * execution.actual_risk_pct).toFixed(2))
                    : execution.target_pct,
              });
            }}
            placeholder="2.5"
            suffix="R"
            className="glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold text-white w-full"
          />
        </div>

        {/* Target % */}
        <div className="space-y-1 min-w-0">
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono truncate">
            Target %
          </label>
          <NumericInput
            step={0.1}
            min={0}
            allowNegative={false}
            value={execution.target_pct}
            onRawChange={(_raw, val) => {
              onUpdate({
                ...execution,
                target_pct: val,
                planned_rr:
                  val && execution.actual_risk_pct > 0
                    ? Number((val / execution.actual_risk_pct).toFixed(2))
                    : execution.planned_rr,
              });
            }}
            placeholder="2.0"
            suffix="%"
            className="glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold text-white w-full"
          />
        </div>

        {/* Realized R */}
        <div className="space-y-1 min-w-0">
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono truncate">
            Realized R
          </label>
          <NumericInput
            step={0.1}
            allowNegative={true}
            data-testid={`realized-r-input-${index}`}
            value={execution.realized_r}
            onRawChange={(raw) => handleRealizedRChange(raw)}
            placeholder="+2.1 / -1.0"
            suffix="R"
            className={`glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold w-full ${
              execution.realized_r !== undefined && execution.realized_r > 0
                ? 'text-[#10D6A0]'
                : execution.realized_r !== undefined && execution.realized_r < 0
                ? 'text-[#F65F72]'
                : 'text-white'
            }`}
          />
        </div>

        {/* Calculated PnL % */}
        <div className="space-y-1 min-w-0">
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono truncate">
            PnL %
          </label>
          <div
            className={`glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold flex items-center truncate ${
              calculatedPnLPct !== null && calculatedPnLPct > 0
                ? 'text-[#10D6A0]'
                : calculatedPnLPct !== null && calculatedPnLPct < 0
                ? 'text-[#F65F72]'
                : 'text-slate-400'
            }`}
          >
            {calculatedPnLPct !== null
              ? `${calculatedPnLPct > 0 ? '+' : ''}${calculatedPnLPct}%`
              : '—'}
          </div>
        </div>

        {/* Result Status */}
        <div className="space-y-1 min-w-0">
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono truncate">
            Result
          </label>
          <div className="relative">
            <select
              data-testid={`result-select-${index}`}
              value={execution.result}
              onChange={(e) => {
                const nextResult = e.target.value as ResultType;
                let nextExitDate = execution.exit_date;
                let nextExitTime = execution.exit_time;
                if (nextResult === 'Win' || nextResult === 'Lose' || nextResult === 'BE') {
                  if (!nextExitDate) nextExitDate = getKyivTodayDateString();
                  if (!nextExitTime) nextExitTime = getKyivNowTimeString();
                } else if (nextResult === 'Open') {
                  nextExitDate = undefined;
                  nextExitTime = undefined;
                }
                onUpdate({
                  ...execution,
                  result: nextResult,
                  exit_date: nextExitDate,
                  exit_time: nextExitTime,
                });
              }}
              className={`glass-input appearance-none px-2.5 pr-7 py-1.5 rounded-lg text-xs font-bold w-full cursor-pointer focus:outline-none focus:ring-1 ${
                execution.result === 'Win'
                  ? 'text-[#10D6A0] border-emerald-500/50 bg-emerald-950/20'
                  : execution.result === 'Lose'
                  ? 'text-[#F65F72] border-rose-500/50 bg-rose-950/20'
                  : execution.result === 'BE'
                  ? 'text-amber-300 border-amber-500/50 bg-amber-950/20'
                  : 'text-slate-300 border-slate-700/60'
              }`}
            >
              <option value="Unspecified" className="bg-[#0A1020]">Unspecified</option>
              <option value="Open" className="bg-[#0A1020]">Open (Active)</option>
              <option value="Win" className="bg-[#0A1020]">Win</option>
              <option value="Lose" className="bg-[#0A1020]">Lose</option>
              <option value="BE" className="bg-[#0A1020]">BE (Break Even)</option>
              <option value="Missed" className="bg-[#0A1020]">Missed</option>
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-slate-400">
              <ChevronDown className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Price Levels (Entry Price, Stop Loss, Take Profit) synced with Position Box */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
        <div className="space-y-1 min-w-0">
          <label className="text-[10px] font-bold text-[#38BDF8] uppercase tracking-wider font-mono flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#38BDF8]" />
            Entry Price (Вхід)
          </label>
          <NumericInput
            step={0.01}
            min={0}
            allowNegative={false}
            value={execution.entry_price}
            onChange={(val) => handlePriceInputChange('entry_price', val)}
            placeholder="На графіку або вручну"
            className="glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold text-[#38BDF8] w-full"
          />
        </div>

        <div className="space-y-1 min-w-0">
          <label className="text-[10px] font-bold text-[#F65F72] uppercase tracking-wider font-mono flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F65F72]" />
            Stop Loss (SL)
          </label>
          <NumericInput
            step={0.01}
            min={0}
            allowNegative={false}
            value={execution.sl_price}
            onChange={(val) => handlePriceInputChange('sl_price', val)}
            placeholder="Рівень стопу"
            className="glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold text-[#F65F72] w-full"
          />
        </div>

        <div className="space-y-1 min-w-0">
          <label className="text-[10px] font-bold text-[#10D6A0] uppercase tracking-wider font-mono flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#10D6A0]" />
            Take Profit (TP)
          </label>
          <NumericInput
            step={0.01}
            min={0}
            allowNegative={false}
            value={execution.tp_price}
            onChange={(val) => handlePriceInputChange('tp_price', val)}
            placeholder="Рівень тейку"
            className="glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold text-[#10D6A0] w-full"
          />
        </div>
      </div>

      {/* Row 3: Entry Date, Time & Timezone */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
        <div className="space-y-1 min-w-0">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono flex items-center gap-1">
            <Calendar className="w-3 h-3 text-[#38BDF8]" /> Entry Date
          </label>
          <input
            type="date"
            value={execution.entry_date}
            onChange={(e) => onUpdate({ ...execution, entry_date: e.target.value })}
            className="glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono text-white w-full"
          />
        </div>

        <div className="space-y-1 min-w-0">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono flex items-center gap-1">
            <Clock className="w-3 h-3 text-[#38BDF8]" /> Entry Time
          </label>
          <input
            type="time"
            step="1"
            value={execution.entry_time || ''}
            onChange={(e) => onUpdate({ ...execution, entry_time: e.target.value })}
            className="glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono text-white w-full"
          />
        </div>

        <div className="space-y-1 min-w-0">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
            Timezone
          </label>
          <input
            type="text"
            value={execution.timezone || 'Europe/Kyiv'}
            onChange={(e) => onUpdate({ ...execution, timezone: e.target.value })}
            className="glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono text-white w-full"
          />
        </div>
      </div>

      {/* Row 4: Discipline Ratings Strip (Stacked label + 2-column button grid so it NEVER overlaps!) */}
      <div className="pt-2 border-t border-slate-800/80 space-y-2">
        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
          Trading Discipline & Plan Adherence
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {/* Entry Discipline */}
          <div className="flex flex-col gap-1.5 p-2 rounded-xl subtle-glass border border-slate-700/50 min-w-0">
            <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wide font-mono truncate">
              Entry Plan
            </span>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => onUpdate({ ...execution, discipline_entry: 'followed' })}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all text-center truncate cursor-pointer ${
                  execution.discipline_entry === 'followed'
                    ? 'bg-emerald-500/25 text-[#10D6A0] border border-emerald-500/40'
                    : 'bg-slate-900/40 text-slate-500 hover:text-slate-300 border border-transparent'
                }`}
              >
                Followed
              </button>
              <button
                type="button"
                onClick={() => onUpdate({ ...execution, discipline_entry: 'deviated' })}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all text-center truncate cursor-pointer ${
                  execution.discipline_entry === 'deviated'
                    ? 'bg-rose-500/25 text-[#F65F72] border border-rose-500/40'
                    : 'bg-slate-900/40 text-slate-500 hover:text-slate-300 border border-transparent'
                }`}
              >
                Deviated
              </button>
            </div>
          </div>

          {/* Management Discipline */}
          <div className="flex flex-col gap-1.5 p-2 rounded-xl subtle-glass border border-slate-700/50 min-w-0">
            <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wide font-mono truncate">
              Management
            </span>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => onUpdate({ ...execution, discipline_management: 'followed' })}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all text-center truncate cursor-pointer ${
                  execution.discipline_management === 'followed'
                    ? 'bg-emerald-500/25 text-[#10D6A0] border border-emerald-500/40'
                    : 'bg-slate-900/40 text-slate-500 hover:text-slate-300 border border-transparent'
                }`}
              >
                Followed
              </button>
              <button
                type="button"
                onClick={() => onUpdate({ ...execution, discipline_management: 'deviated' })}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all text-center truncate cursor-pointer ${
                  execution.discipline_management === 'deviated'
                    ? 'bg-rose-500/25 text-[#F65F72] border border-rose-500/40'
                    : 'bg-slate-900/40 text-slate-500 hover:text-slate-300 border border-transparent'
                }`}
              >
                Deviated
              </button>
            </div>
          </div>

          {/* Exit Discipline */}
          <div className="flex flex-col gap-1.5 p-2 rounded-xl subtle-glass border border-slate-700/50 min-w-0">
            <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wide font-mono truncate">
              Exit Plan
            </span>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => onUpdate({ ...execution, discipline_exit: 'followed' })}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all text-center truncate cursor-pointer ${
                  execution.discipline_exit === 'followed'
                    ? 'bg-emerald-500/25 text-[#10D6A0] border border-emerald-500/40'
                    : 'bg-slate-900/40 text-slate-500 hover:text-slate-300 border border-transparent'
                }`}
              >
                Followed
              </button>
              <button
                type="button"
                onClick={() => onUpdate({ ...execution, discipline_exit: 'deviated' })}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all text-center truncate cursor-pointer ${
                  execution.discipline_exit === 'deviated'
                    ? 'bg-rose-500/25 text-[#F65F72] border border-rose-500/40'
                    : 'bg-slate-900/40 text-slate-500 hover:text-slate-300 border border-transparent'
                }`}
              >
                Deviated
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Exit & Trade Management Documentation */}
      <div className="pt-2 border-t border-slate-800/80">
        <button
          type="button"
          onClick={() => setShowExitDetails(!showExitDetails)}
          className="w-full flex items-center justify-between py-1 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          <span className="font-bold uppercase tracking-wider text-[11px] font-mono text-slate-300 flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            Exit Documentation & Management Notes
          </span>
          {showExitDetails ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>

        {(isClosed || showExitDetails) && (
          <div className="mt-3 space-y-3 animate-fade-in">
            {/* Exit Date & Exit Reason */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                    Exit Date & Time
                  </label>
                  {execution.exit_date_source === 'inferred_import_same_day' ? (
                    <span
                      className="inline-flex items-center gap-0.5 text-amber-400 cursor-help"
                      title="Орієнтовна дата закриття, встановлена за датою входу під час імпорту. Змініть її вручну, якщо відомий точний день."
                    >
                      <Info className="w-3 h-3 text-amber-400" />
                    </span>
                  ) : (
                    <span
                      className="inline-flex items-center gap-0.5 text-slate-400 hover:text-slate-200 cursor-help"
                      title="Дата й час підставлені автоматично. Якщо угоду закрито раніше — уточніть їх."
                    >
                      <Info className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={execution.exit_date || ''}
                    onChange={(e) =>
                      onUpdate({
                        ...execution,
                        exit_date: e.target.value || undefined,
                        exit_date_source: e.target.value ? 'manual' : undefined,
                      })
                    }
                    className="glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono text-white w-full min-w-0"
                  />
                  <input
                    type="time"
                    step="1"
                    value={execution.exit_time || ''}
                    onChange={(e) => onUpdate({ ...execution, exit_time: e.target.value })}
                    className="glass-input px-2.5 py-1.5 rounded-lg text-xs font-mono text-white w-full min-w-0"
                  />
                </div>
              </div>

              {/* Exit Reason Buttons */}
              <div className="space-y-1 min-w-0">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                  Exit Trigger Reason
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {EXIT_REASONS.map((r) => {
                    const isSelected = execution.exit_reason === r.id;
                    const Icon = r.icon;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => onUpdate({ ...execution, exit_reason: r.id })}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600/30 border-blue-500 text-white font-bold'
                            : 'subtle-glass border-slate-700/60 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{r.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Management Tags */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                Management Action Tags
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {(execution.management_tags || []).map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-800 text-slate-200 border border-slate-700"
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveManagementTag(tag)}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}

                {isAddingTag ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      placeholder="Tag name..."
                      className="glass-input px-2 py-0.5 rounded text-xs text-white w-28"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddManagementTag(newTagInput);
                        if (e.key === 'Escape') setIsAddingTag(false);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleAddManagementTag(newTagInput)}
                      className="text-xs text-[#38BDF8] px-1 font-bold"
                    >
                      OK
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAddingTag(true)}
                    className="text-[11px] text-[#38BDF8] hover:underline flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" /> Add Tag
                  </button>
                )}

                {!isAddingTag && (
                  <div className="flex flex-wrap items-center gap-1 ml-1">
                    {COMMON_MANAGEMENT_TAGS.filter(
                      (t) => !(execution.management_tags || []).includes(t)
                    )
                      .slice(0, 3)
                      .map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => handleAddManagementTag(t)}
                          className="text-[10px] px-2 py-0.5 rounded bg-slate-900/60 border border-slate-800 text-slate-400 hover:text-slate-200"
                        >
                          + {t}
                        </button>
                      ))}
                  </div>
                )}
              </div>
            </div>

            {/* Management Notes & Exit Screenshot Upload */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                  Execution Commentary / Notes
                </label>
                <textarea
                  value={execution.management_comment || ''}
                  onChange={(e) => onUpdate({ ...execution, management_comment: e.target.value })}
                  placeholder="Notes on execution quality, slippage, trade management adjustments..."
                  rows={3}
                  className="glass-input p-2.5 rounded-xl text-xs text-white placeholder-slate-500 w-full resize-none"
                />
              </div>

              {/* Execution-level Exit Screenshot */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono flex items-center justify-between">
                  <span>Exit Screenshot</span>
                  <input
                    type="file"
                    ref={exitFileInputRef}
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        handleUploadExitPic(e.target.files[0]);
                        e.target.value = '';
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => exitFileInputRef.current?.click()}
                    disabled={isUploadingExitPic}
                    className="text-[10px] text-[#38BDF8] hover:underline flex items-center gap-1 font-normal"
                  >
                    <Upload className="w-2.5 h-2.5" /> Upload Exit Image
                  </button>
                </label>

                {execution.exit_attachment || execution.exit_attachment_id ? (
                  <div
                    tabIndex={0}
                    onPaste={handlePaste}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsExitDragOver(true);
                    }}
                    onDragLeave={() => setIsExitDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsExitDragOver(false);
                      if (e.dataTransfer.files?.[0]) handleUploadExitPic(e.dataTransfer.files[0]);
                    }}
                    className={`relative group rounded-xl overflow-hidden border p-2 bg-black/60 flex items-center justify-between gap-3 transition ${
                      isExitDragOver ? 'border-[#38BDF8] ring-1 ring-[#38BDF8]' : 'border-slate-700'
                    }`}
                  >
                    <div
                      className="h-20 w-28 rounded-lg overflow-hidden bg-slate-900 border border-slate-700/80 shrink-0 cursor-pointer relative"
                      onClick={() =>
                        onImageClick?.(
                          execution.exit_attachment?.url ||
                            `/api/v1/attachments/${execution.exit_attachment_id}`,
                          execution.exit_attachment?.original_filename ||
                            `exit_${execution.exit_attachment_id}.png`
                        )
                      }
                    >
                      <img
                        src={
                          execution.exit_attachment?.url ||
                          `/api/v1/attachments/${execution.exit_attachment_id}`
                        }
                        alt={execution.exit_attachment?.original_filename || 'Exit Screenshot'}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                        <Maximize2 className="w-3.5 h-3.5 text-white" />
                      </div>
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-200 truncate">
                        {execution.exit_attachment?.original_filename ||
                          `Скриншот #${execution.exit_attachment_id}`}
                      </p>
                      <span className="text-[10px] text-emerald-400 font-mono">
                        Attached to execution
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onImageClick?.(
                            execution.exit_attachment?.url ||
                              `/api/v1/attachments/${execution.exit_attachment_id}`,
                            execution.exit_attachment?.original_filename ||
                              `exit_${execution.exit_attachment_id}.png`
                          )
                        }
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                        title="Maximize"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => exitFileInputRef.current?.click()}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-[#38BDF8] hover:bg-slate-800"
                        title="Replace screenshot (Ctrl+V or browse)"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate({
                            ...execution,
                            exit_attachment_id: null,
                            exit_attachment: null,
                          })
                        }
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/30"
                        title="Remove image"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    tabIndex={0}
                    onPaste={handlePaste}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsExitDragOver(true);
                    }}
                    onDragLeave={() => setIsExitDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsExitDragOver(false);
                      if (e.dataTransfer.files?.[0]) handleUploadExitPic(e.dataTransfer.files[0]);
                    }}
                    onClick={() => exitFileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        exitFileInputRef.current?.click();
                      }
                    }}
                    className={`h-24 rounded-xl border border-dashed flex flex-col items-center justify-center p-3 cursor-pointer bg-slate-900/40 text-center transition outline-none focus:ring-1 focus:ring-[#38BDF8] ${
                      isExitDragOver
                        ? 'border-[#38BDF8] bg-slate-800/60'
                        : 'border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    {isUploadingExitPic ? (
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <Loader2 className="w-4 h-4 text-[#38BDF8] animate-spin" />
                        <span>Uploading screenshot...</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-1.5 text-xs text-slate-300 font-medium mb-1">
                          <Upload className="w-3.5 h-3.5 text-[#38BDF8]" />
                          <span>Paste Ctrl+V, drag & drop, or browse</span>
                        </div>
                        <span className="text-[10px] text-slate-500">
                          PNG, JPEG, WebP up to 15 MB
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
