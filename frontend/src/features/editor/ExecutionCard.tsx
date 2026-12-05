import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { ExecutionFormItem, Account, ResultType, DisciplineType, ExitReasonType } from '../../types/trade';
import { getKyivTodayDateString, getKyivNowTimeString } from '../../utils/dateTime';
import { classifyFinancialResult } from '../../utils/financialClassification';
import { formatAccountDisplayName } from '../../utils/helpers';
import { uploadAttachment } from '../../api/attachments';
import { ClassicDatePicker } from '../../components/ClassicDatePicker';
import { NumericInput } from '../../components/common/NumericInput';
import {
  TrendingUp,
  TrendingDown,
  Trash2,
  X,
  Check,
  ShieldAlert,
  Target,
  ShieldCheck,
  Hand,
  MoreHorizontal,
  PlusCircle,
  Plus,
  Upload,
  Maximize2,
  Loader2,
  RefreshCw,
  MessageSquare,
  Image as ImageIcon,
  Info,
  ChevronDown,
  BarChart2,
} from 'lucide-react';
import { ExecutionMiniChart } from './ExecutionMiniChart';

const EXIT_REASONS: Array<{ id: ExitReasonType; label: string; icon: any }> = [
  { id: 'Stop Loss', label: 'Stop Loss', icon: ShieldAlert },
  { id: 'Take Profit', label: 'Take Profit', icon: Target },
  { id: 'Break-even Stop', label: 'BE Stop', icon: ShieldCheck },
  { id: 'Manual Exit', label: 'Manual Exit', icon: Hand },
  { id: 'Other', label: 'Other', icon: MoreHorizontal },
];

interface ExecutionCardProps {
  index: number;
  execution: ExecutionFormItem;
  accounts: Account[];
  draftId?: string;
  instrument?: string;
  onUpdate: (updated: ExecutionFormItem) => void;
  onRemove?: () => void;
  canRemove: boolean;
  onCreateAccount?: () => void;
  onAddExecution?: () => void;
  onImageClick?: (url: string, filename: string) => void;
  isNewlyAdded?: boolean;
}

export const ExecutionCard: React.FC<ExecutionCardProps> = ({
  index,
  execution,
  accounts,
  draftId,
  instrument,
  onUpdate,
  onRemove,
  canRemove,
  onCreateAccount,
  onAddExecution,
  onImageClick,
  isNewlyAdded = false,
}) => {
  const { t, i18n } = useTranslation(['editor', 'common']);
  const isEn = Boolean(i18n.language && i18n.language.startsWith('en'));
  const [isHighlighted, setIsHighlighted] = useState<boolean>(Boolean(isNewlyAdded));
  const [showMiniChart, setShowMiniChart] = useState<boolean>(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const firstFieldRef = useRef<HTMLSelectElement>(null);

  React.useEffect(() => {
    if (isNewlyAdded) {
      setIsHighlighted(true);
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      firstFieldRef.current?.focus();
      const timer = setTimeout(() => setIsHighlighted(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [isNewlyAdded]);

  const [resultInputMode, setResultInputMode] = useState<'r' | 'pnl'>('r');
  const [isUploadingExitPic, setIsUploadingExitPic] = useState(false);
  const [isExitDragOver, setIsExitDragOver] = useState(false);
  const exitFileInputRef = useRef<HTMLInputElement>(null);

  const [isCustomRisk, setIsCustomRisk] = useState<boolean>(() => {
    const curAcc = accounts.find((a) => a.id === execution.account_id);
    return curAcc ? curAcc.default_risk_pct !== execution.actual_risk_pct : false;
  });

  const isClosed = (execution.result && execution.result !== 'Open' && execution.result !== 'Unspecified') || (execution.realized_r !== undefined && execution.realized_r !== null) || Boolean(execution.exit_date);

  // Live calculations:
  // Planned RR & Target % live bidirectional display
  const plannedRRDisplay = execution.planned_rr !== undefined && execution.planned_rr !== null
    ? execution.planned_rr
    : (execution.actual_risk_pct > 0 && execution.target_pct
        ? Number((execution.target_pct / execution.actual_risk_pct).toFixed(2))
        : null);

  const targetPctDisplay = execution.target_pct !== undefined && execution.target_pct !== null
    ? execution.target_pct
    : (execution.actual_risk_pct > 0 && execution.planned_rr
        ? Number((execution.planned_rr * execution.actual_risk_pct).toFixed(2))
        : null);

  const calculatedPnLPct = execution.realized_r !== undefined && execution.realized_r !== null
    ? Number((execution.actual_risk_pct * execution.realized_r).toFixed(2))
    : (execution.calculated_pnl_pct !== undefined && execution.calculated_pnl_pct !== null
        ? execution.calculated_pnl_pct
        : null);

  // Planned RR change -> updates target_pct
  const handlePlannedRRChange = (valStr: string) => {
    if (valStr.trim() === '') {
      onUpdate({ ...execution, planned_rr: undefined, target_pct: undefined });
      return;
    }
    const rr = parseFloat(valStr);
    if (!isNaN(rr)) {
      const targetPct = execution.actual_risk_pct > 0 ? Number((rr * execution.actual_risk_pct).toFixed(2)) : execution.target_pct;
      onUpdate({ ...execution, planned_rr: rr, target_pct: targetPct });
    }
  };

  // Target % change -> updates planned_rr
  const handleTargetPctChange = (valStr: string) => {
    if (valStr.trim() === '') {
      onUpdate({ ...execution, target_pct: undefined, planned_rr: undefined });
      return;
    }
    const target = parseFloat(valStr);
    if (!isNaN(target)) {
      const rr = execution.actual_risk_pct > 0 ? Number((target / execution.actual_risk_pct).toFixed(2)) : undefined;
      onUpdate({ ...execution, target_pct: target, planned_rr: rr });
    }
  };

  // Realized R change -> updates calculated_pnl_pct and suggests result / exit date
  const handleRealizedRChange = (valStr: string) => {
    if (valStr.trim() === '') {
      const nextResult = (execution.result === 'Open' || execution.result === 'Missed')
        ? execution.result
        : 'Unspecified';
      onUpdate({
        ...execution,
        realized_r: undefined,
        calculated_pnl_pct: undefined,
        result: nextResult,
        exit_date: nextResult === 'Open' ? undefined : execution.exit_date,
        exit_time: nextResult === 'Open' ? undefined : execution.exit_time,
      });
      return;
    }
    const val = parseFloat(valStr);
    let autoResult: ResultType = execution.result;
    let proposedExitDate = execution.exit_date;
    let proposedExitTime = execution.exit_time;

    if (!isNaN(val)) {
      const classified = classifyFinancialResult(val);
      if (classified !== 'Unspecified') {
        autoResult = classified as ResultType;
      }
      if (!proposedExitDate && autoResult !== 'Open' && autoResult !== 'Missed') {
        proposedExitDate = getKyivTodayDateString();
      }
      if (!proposedExitTime && autoResult !== 'Open' && autoResult !== 'Missed') {
        proposedExitTime = getKyivNowTimeString();
      }
    }

    const pnl = !isNaN(val) ? Number((val * execution.actual_risk_pct).toFixed(2)) : undefined;

    onUpdate({
      ...execution,
      realized_r: isNaN(val) ? undefined : val,
      calculated_pnl_pct: pnl,
      result: autoResult,
      exit_date: proposedExitDate,
      exit_time: proposedExitTime,
    });
  };

  // Realized PnL % change -> converts to Realized R
  const handleRealizedPnLChange = (valStr: string) => {
    if (valStr.trim() === '') {
      handleRealizedRChange('');
      return;
    }
    const pnlVal = parseFloat(valStr);
    if (isNaN(pnlVal)) return;

    const rVal = execution.actual_risk_pct > 0
      ? Number((pnlVal / execution.actual_risk_pct).toFixed(2))
      : undefined;

    let autoResult: ResultType = execution.result;
    let proposedExitDate = execution.exit_date;
    let proposedExitTime = execution.exit_time;

    if (rVal !== undefined) {
      const classified = classifyFinancialResult(rVal);
      if (classified !== 'Unspecified') {
        autoResult = classified as ResultType;
      }
      if (!proposedExitDate && autoResult !== 'Open' && autoResult !== 'Missed') {
        proposedExitDate = getKyivTodayDateString();
      }
      if (!proposedExitTime && autoResult !== 'Open' && autoResult !== 'Missed') {
        proposedExitTime = getKyivNowTimeString();
      }
    }

    onUpdate({
      ...execution,
      realized_r: rVal,
      calculated_pnl_pct: pnlVal,
      result: autoResult,
      exit_date: proposedExitDate,
      exit_time: proposedExitTime,
    });
  };

  const handleAccountChange = (accId: number) => {
    const acc = accounts.find((a) => a.id === accId);
    // If the user has explicitly customized their risk, DO NOT overwrite it when switching accounts!
    const newRisk = isCustomRisk
      ? execution.actual_risk_pct
      : (acc ? acc.default_risk_pct : execution.actual_risk_pct);

    const newTarget = execution.planned_rr ? Number((execution.planned_rr * newRisk).toFixed(2)) : execution.target_pct;
    const newPnL = execution.realized_r !== undefined ? Number((execution.realized_r * newRisk).toFixed(2)) : execution.calculated_pnl_pct;

    onUpdate({
      ...execution,
      account_id: accId,
      actual_risk_pct: newRisk,
      target_pct: newTarget,
      calculated_pnl_pct: newPnL,
    });
  };

  const handleRiskChange = (val: number) => {
    setIsCustomRisk(true);
    const newTarget = execution.planned_rr ? Number((execution.planned_rr * val).toFixed(2)) : execution.target_pct;
    const newPnL = execution.realized_r !== undefined ? Number((execution.realized_r * val).toFixed(2)) : execution.calculated_pnl_pct;
    onUpdate({
      ...execution,
      actual_risk_pct: val,
      target_pct: newTarget,
      calculated_pnl_pct: newPnL,
    });
  };

  const handleResetRiskToDefault = () => {
    const acc = accounts.find((a) => a.id === execution.account_id);
    if (!acc) return;
    setIsCustomRisk(false);
    const defRisk = acc.default_risk_pct;
    const newTarget = execution.planned_rr ? Number((execution.planned_rr * defRisk).toFixed(2)) : execution.target_pct;
    const newPnL = execution.realized_r !== undefined ? Number((execution.realized_r * defRisk).toFixed(2)) : execution.calculated_pnl_pct;
    onUpdate({
      ...execution,
      actual_risk_pct: defRisk,
      target_pct: newTarget,
      calculated_pnl_pct: newPnL,
    });
  };

  const [statusPrompt, setStatusPrompt] = useState<string | null>(null);
  const [exitReasonSuggestion, setExitReasonSuggestion] = useState<{ reason: ExitReasonType; suggestedR: number } | null>(null);

  // Exit Reason selector with intelligent context-aware suggestion
  const handleExitReasonSelect = (reason: ExitReasonType) => {
    let nextExitDate = execution.exit_date || getKyivTodayDateString();
    let nextExitTime = execution.exit_time || getKyivNowTimeString();

    // If R is already present, NEVER overwrite it silently!
    if (execution.realized_r !== undefined && execution.realized_r !== null) {
      onUpdate({
        ...execution,
        exit_reason: reason,
        exit_date: nextExitDate,
        exit_time: nextExitTime,
      });
      setExitReasonSuggestion(null);
      return;
    }

    // When R is empty, offer contextual suggestions:
    if (reason === 'Stop Loss') {
      // Propose standard initial full stop -1R
      setExitReasonSuggestion({ reason: 'Stop Loss', suggestedR: -1.0 });
      onUpdate({
        ...execution,
        exit_reason: reason,
        exit_date: nextExitDate,
        exit_time: nextExitTime,
      });
    } else if (reason === 'Take Profit') {
      // Propose planned RR if configured, else +2.0R
      const targetR = execution.planned_rr ? execution.planned_rr : 2.0;
      setExitReasonSuggestion({ reason: 'Take Profit', suggestedR: targetR });
      onUpdate({
        ...execution,
        exit_reason: reason,
        exit_date: nextExitDate,
        exit_time: nextExitTime,
      });
    } else if (reason === 'Break-even Stop') {
      // Propose 0.0R
      setExitReasonSuggestion({ reason: 'Break-even Stop', suggestedR: 0.0 });
      onUpdate({
        ...execution,
        exit_reason: reason,
        exit_date: nextExitDate,
        exit_time: nextExitTime,
      });
    } else {
      // Manual Exit / Other -> do NOT propose artificial number
      setExitReasonSuggestion(null);
      onUpdate({
        ...execution,
        exit_reason: reason,
        exit_date: nextExitDate,
        exit_time: nextExitTime,
      });
    }
  };

  const handleAcceptSuggestion = (suggestedR: number) => {
    handleRealizedRChange(String(suggestedR));
    setExitReasonSuggestion(null);
  };

  // Result selector change: indicator-first, never invents artificial R!
  const handleResultChange = (nextResult: ResultType) => {
    let nextExitDate = execution.exit_date;
    let nextExitTime = execution.exit_time;

    if (nextResult === 'Open') {
      if (execution.realized_r !== undefined && execution.realized_r !== null) {
        const confirmed = window.confirm(
          `Поточне виконання має числовий результат ${execution.realized_r}R (${execution.calculated_pnl_pct}%).\nВи дійсно хочете перевести його в статус Open та очистити закриття?`
        );
        if (!confirmed) {
          return;
        }
      }
      onUpdate({
        ...execution,
        result: 'Open',
        exit_date: undefined,
        exit_time: undefined,
        realized_r: undefined,
        calculated_pnl_pct: undefined,
        exit_reason: undefined,
      });
      setStatusPrompt(null);
      setExitReasonSuggestion(null);
      return;
    }

    if (nextResult === 'Missed') {
      onUpdate({
        ...execution,
        result: 'Missed',
        exit_date: nextExitDate || getKyivTodayDateString(),
        exit_time: nextExitTime,
        realized_r: undefined,
        calculated_pnl_pct: undefined,
      });
      setStatusPrompt(null);
      setExitReasonSuggestion(null);
      return;
    }

    // Auto-fill exit date & time if empty when closed outcome is selected
    if (nextResult === 'Win' || nextResult === 'Lose' || nextResult === 'BE' || nextResult === 'Unspecified') {
      if (!nextExitDate) {
        nextExitDate = getKyivTodayDateString();
      }
      if (!nextExitTime) {
        nextExitTime = getKyivNowTimeString();
      }
    }

    // For closed outcomes (Win, Lose, BE, Unspecified):
    // If Realized R is already present, Realized R is the canonical source of truth!
    if (execution.realized_r !== undefined && execution.realized_r !== null) {
      const canonical = classifyFinancialResult(execution.realized_r);
      // Do NOT mutate or invent numeric R!
      if (nextResult !== 'Unspecified' && nextResult !== canonical) {
        setStatusPrompt(`Числовий результат ${execution.realized_r}R відповідає статусу ${canonical}. Щоб змінити статус на ${nextResult}, введіть фактичний R / PnL %.`);
      } else {
        setStatusPrompt(null);
      }
      onUpdate({
        ...execution,
        result: canonical as ResultType,
        exit_date: nextExitDate,
        exit_time: nextExitTime,
      });
      return;
    }

    // If Realized R is empty:
    if (nextResult === 'BE') {
      onUpdate({
        ...execution,
        result: 'BE',
        realized_r: 0.0,
        calculated_pnl_pct: 0.0,
        exit_reason: execution.exit_reason || 'Break-even Stop',
        exit_date: nextExitDate,
        exit_time: nextExitTime,
      });
      setStatusPrompt(null);
      return;
    }

    // If user selected Win or Lose while R is empty, DO NOT invent +/-1R!
    setStatusPrompt(`Введіть фактичний ${resultInputMode === 'r' ? 'Realized R' : 'PnL %'} для ${nextResult}`);
    onUpdate({
      ...execution,
      result: nextResult,
      exit_date: nextExitDate,
      exit_time: nextExitTime,
    });
  };

  // Clear entry time
  const handleClearEntryTime = () => {
    onUpdate({
      ...execution,
      entry_time: undefined,
      entry_time_source: 'manual',
    });
  };

  const handleExitFileUpload = async (file: File) => {
    // Format validation
    const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!validTypes.includes(file.type) && !file.type.startsWith('image/')) {
      alert('Будь ласка, завантажте зображення у форматі PNG, JPEG або WebP.');
      return;
    }
    // Size validation: max 15MB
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
      alert(`Помилка завантаження скриншота виходу: ${err.message || err}`);
    } finally {
      setIsUploadingExitPic(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    // If user is pasting plain text into an input or textarea, let normal paste proceed!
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

    // If focused on an input/textarea and clipboard has plain text, don't intercept text typing
    if (isTextInput && e.clipboardData.types.includes('text/plain')) {
      return;
    }

    // Intercept clipboard image paste for this execution
    e.preventDefault();
    e.stopPropagation();
    await handleExitFileUpload(imageFile);
  };

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      onPaste={handlePaste}
      className={`bg-[#161719] border ${
        isHighlighted ? 'border-emerald-500 ring-2 ring-emerald-500/30' : 'border-[#26282c]'
      } rounded-xl p-3 sm:p-3.5 shadow-sm relative transition-all duration-300 space-y-2.5 focus:outline-none`}
    >
      {/* Header bar: Account name, Direction Toggle, Remove button */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26282c] pb-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-[10px] font-mono text-[#8a8d93] bg-[#121315] px-2 py-0.5 rounded border border-[#26282c] shrink-0">
            #{index + 1} Рахунок
          </span>
          {isHighlighted && (
            <span className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-[10px] font-medium px-2 py-0.5 rounded-full animate-pulse shrink-0">
              ✨ Щойно додано
            </span>
          )}
          <div className="relative inline-block max-w-[260px] sm:max-w-xs truncate min-w-0">
            <select
              ref={firstFieldRef}
              value={execution.account_id}
              onChange={(e) => handleAccountChange(Number(e.target.value))}
              className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-lg pl-2.5 pr-7 py-1 text-xs font-semibold text-[#ededed] focus:outline-none focus:border-[#4b4e57] truncate cursor-pointer"
            >
              {accounts
                .filter((acc) => acc.is_active !== false || acc.id === execution.account_id)
                .map((acc) => (
                  <option key={acc.id} value={acc.id} className="bg-[#121316] text-[#ededed]">
                    {formatAccountDisplayName(acc, accounts)} ({acc.provider} • {acc.currency})
                  </option>
                ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
              <ChevronDown className="w-3.5 h-3.5" />
            </div>
          </div>
          {onAddExecution && (
            <button
              type="button"
              data-testid={`add-account-to-trade-btn-${index}`}
              onClick={onAddExecution}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1a2e22] hover:bg-[#223d2d] text-[#34d399] hover:text-[#4ade80] border border-[#284932] text-xs font-medium transition shrink-0"
              title="Додати ще один рахунок (виконання) до цієї угоди"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Додати рахунок</span>
            </button>
          )}
          {onCreateAccount && (
            <button
              type="button"
              data-testid="quick-add-account-btn"
              onClick={onCreateAccount}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#1c1d20] hover:bg-[#26282c] text-[#8a8d93] hover:text-[#ededed] border border-[#26282c] text-xs font-medium transition shrink-0"
              title="Створити новий торговий рахунок у базі даних"
            >
              <Plus className="w-3 h-3 text-[#8a8d93]" />
              <span>Створити у базі</span>
            </button>
          )}
        </div>

        {/* Direction toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="bg-[#121315] border border-[#26282c] rounded-md p-0.5 flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onUpdate({ ...execution, direction: 'Long' })}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition ${
                execution.direction === 'Long'
                  ? 'bg-[#1e2c22] border border-[#284932] text-[#34d399]'
                  : 'text-[#8a8d93] hover:text-[#ededed]'
              }`}
            >
              <TrendingUp className="w-3 h-3" /> LONG
            </button>
            <button
              type="button"
              onClick={() => onUpdate({ ...execution, direction: 'Short' })}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition ${
                execution.direction === 'Short'
                  ? 'bg-[#2e1d1f] border border-[#4d2729] text-[#f87171]'
                  : 'text-[#8a8d93] hover:text-[#ededed]'
              }`}
            >
              <TrendingDown className="w-3 h-3" /> SHORT
            </button>
          </div>

          {/* Mini Chart Toggle Button */}
          <button
            type="button"
            data-testid={`toggle-mini-chart-${index}`}
            onClick={() => setShowMiniChart(!showMiniChart)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border transition cursor-pointer ${
              showMiniChart
                ? 'bg-[#1b2333] border-[#38bdf8] text-[#38bdf8] shadow-xs'
                : 'bg-[#121315] border-[#26282c] text-[#8a8d93] hover:text-[#ededed] hover:border-[#383a42]'
            }`}
            title="Показати/приховати графік позиції з лініями Entry, SL, TP"
          >
            <BarChart2 className="w-3.5 h-3.5" />
            <span>Графік</span>
          </button>

          {canRemove && onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="p-1.5 text-[#5a5d64] hover:text-[#f87171] hover:bg-[#2e1d1f]/40 rounded-md transition ml-1"
              title="Видалити це виконання"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Embedded Compact Mini Chart with Drag & Drop and 2H Post-Exit Audit */}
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

      {/* Main Grid: Date/Time, Risk, Planned RR, Target %, Result Mode Toggle / Input, Result Status */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        {/* 1. Entry Date & Time */}
        <div className="min-w-0">
          <label className="block text-[11px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1 flex items-center justify-between gap-1">
            <span className="truncate">Вхід</span>
            {execution.entry_time && (
              <button
                type="button"
                onClick={handleClearEntryTime}
                className="text-[10px] text-[#5a5d64] hover:text-[#f87171] shrink-0"
                title="Очистити час"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </label>
          <div className="space-y-1">
            <ClassicDatePicker
              value={execution.entry_date}
              onChange={(val) => onUpdate({ ...execution, entry_date: val })}
              className="w-full"
            />
            <input
              type="time"
              value={execution.entry_time || ''}
              onChange={(e) =>
                onUpdate({
                  ...execution,
                  entry_time: e.target.value || undefined,
                  entry_time_source: 'manual',
                })
              }
              className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2 py-0.5 text-xs text-[#8a8d93] focus:outline-none focus:border-[#4b4e57] min-w-0"
            />
          </div>
        </div>

        {/* 2. Actual Risk % */}
        <div className="min-w-0">
          <label className="block text-[11px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1 flex items-center justify-between gap-1">
            <span className="truncate">Ризик %</span>
            {isCustomRisk && (
              <button
                type="button"
                onClick={handleResetRiskToDefault}
                className="text-[10px] text-[#fbbf24] hover:underline font-normal lowercase shrink-0"
                title="Скинути до стандартного ризику рахунку"
              >
                скинути
              </button>
            )}
          </label>
          <NumericInput
            step={0.05}
            min={0.01}
            max={100}
            allowNegative={false}
            value={execution.actual_risk_pct}
            onChange={(val) => handleRiskChange(val ?? 0)}
            className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#ededed] focus:outline-none focus:border-[#4b4e57] min-w-0"
          />
          <span className="text-[10px] text-[#5a5d64] block mt-1 truncate">
            {isCustomRisk ? 'скоригований' : 'за замовчуванням'}
          </span>
        </div>

        {/* 3. Planned RR (Primary Planning Input) */}
        <div className="min-w-0">
          <label className="block text-[11px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1 flex items-center justify-between gap-1">
            <span className="truncate">Plan RR</span>
            <span className="text-[#5a5d64] font-normal shrink-0">1:R</span>
          </label>
          <NumericInput
            step={0.1}
            min={0}
            allowNegative={false}
            value={execution.planned_rr}
            onRawChange={(raw) => handlePlannedRRChange(raw)}
            placeholder="e.g. 2.5"
            className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57] min-w-0"
          />
          <div className="text-[10px] text-[#5a5d64] mt-1 truncate">
            Ціль: <span className="text-[#8a8d93]">{targetPctDisplay !== null ? `${targetPctDisplay}%` : '—'}</span>
          </div>
        </div>

        {/* 4. Target % (Bidirectional) */}
        <div className="min-w-0">
          <label className="block text-[11px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1 flex items-center justify-between gap-1">
            <span className="truncate">Ціль %</span>
            <span className="text-[#5a5d64] font-normal shrink-0">Target</span>
          </label>
          <NumericInput
            step={0.1}
            min={0}
            allowNegative={false}
            value={execution.target_pct}
            onRawChange={(raw) => handleTargetPctChange(raw)}
            placeholder="e.g. 1.5"
            className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs font-medium text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57] min-w-0"
          />
          <div className="text-[10px] text-[#5a5d64] mt-1 truncate">
            RR: <span className="text-[#8a8d93]">{plannedRRDisplay !== null ? `1:${plannedRRDisplay}` : '—'}</span>
          </div>
        </div>

        {/* 5. Realized Result (Mode Toggle: R vs PnL %) */}
        <div className="min-w-0">
          <div className="flex items-center justify-between mb-1 gap-1">
            <label className="text-[11px] font-medium uppercase tracking-wider text-[#8a8d93] truncate">
              {resultInputMode === 'r' ? 'Результат R' : 'PnL %'}
            </label>
            <button
              type="button"
              onClick={() => setResultInputMode(resultInputMode === 'r' ? 'pnl' : 'r')}
              className="text-[10px] text-[#5a5d64] hover:text-[#8a8d93] underline shrink-0"
            >
              {resultInputMode === 'r' ? 'PnL %' : 'R'}
            </button>
          </div>

          {resultInputMode === 'r' ? (
            <NumericInput
              step={0.1}
              allowNegative={true}
              data-testid="realized-r-input"
              value={execution.realized_r}
              onRawChange={(raw) => handleRealizedRChange(raw)}
              placeholder="e.g. 2.5 або -1.0"
              className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57] min-w-0"
            />
          ) : (
            <NumericInput
              step={0.1}
              allowNegative={true}
              value={calculatedPnLPct ?? undefined}
              onRawChange={(raw) => handleRealizedPnLChange(raw)}
              placeholder="e.g. 2.5% або -1.0%"
              className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57] min-w-0"
            />
          )}

          <div className="text-[10px] text-[#5a5d64] mt-1 truncate">
            {resultInputMode === 'r' ? (
              <span>
                PnL:{' '}
                <span className={calculatedPnLPct && calculatedPnLPct > 0 ? 'text-[#34d399]' : calculatedPnLPct && calculatedPnLPct < 0 ? 'text-[#f87171]' : 'text-[#8a8d93]'}>
                  {calculatedPnLPct !== null ? `${calculatedPnLPct > 0 ? '+' : ''}${calculatedPnLPct}%` : '—'}
                </span>
              </span>
            ) : (
              <span>
                R: <span className="text-[#8a8d93]">{execution.realized_r !== undefined ? `${execution.realized_r}R` : '—'}</span>
              </span>
            )}
          </div>
        </div>

        {/* 6. Result Status */}
        <div className="min-w-0">
          <label className="block text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1 truncate">
            {isEn ? 'Result' : 'Результат'}
          </label>
          <div className="relative">
            <select
              data-testid="execution-result-select"
              value={execution.result}
              onChange={(e) => handleResultChange(e.target.value as ResultType)}
              className={`w-full appearance-none bg-[#101114] border rounded-lg pl-2.5 pr-7 py-1 text-xs font-bold tracking-wide transition-colors cursor-pointer focus:outline-none focus:ring-1 ${
                execution.result === 'Win'
                  ? 'border-emerald-500/50 text-emerald-400 focus:ring-emerald-500/40 focus:border-emerald-400 bg-emerald-950/20'
                  : execution.result === 'Lose'
                  ? 'border-rose-500/50 text-rose-400 focus:ring-rose-500/40 focus:border-rose-400 bg-rose-950/20'
                  : execution.result === 'BE'
                  ? 'border-amber-500/50 text-amber-400 focus:ring-amber-500/40 focus:border-amber-400 bg-amber-950/20'
                  : execution.result === 'Open'
                  ? 'border-blue-500/50 text-blue-400 focus:ring-blue-500/40 focus:border-blue-400 bg-blue-950/20'
                  : 'border-[#2d3038] text-[#d4d4d8] focus:ring-zinc-600 focus:border-zinc-500 bg-[#121316]'
              }`}
            >
              <option value="Unspecified" className="bg-[#121316] text-[#ededed]">Unspecified</option>
              <option value="Win" className="bg-[#121316] text-emerald-400 font-semibold">Win (Перемога)</option>
              <option value="Lose" className="bg-[#121316] text-rose-400 font-semibold">Lose (Збиток)</option>
              <option value="BE" className="bg-[#121316] text-amber-400 font-semibold">BE (Беззбиток 0R)</option>
              <option value="Open" className="bg-[#121316] text-blue-400 font-semibold">Open (Відкрита)</option>
              <option value="Missed" className="bg-[#121316] text-zinc-400">Missed (Пропущена)</option>
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
              <ChevronDown className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* Dedicated Exit Date & Time (auto-suggested on result, hidden/null if Open) */}
          {execution.result !== 'Open' && (
            <div className="mt-1 space-y-1">
              <div className="flex items-center justify-between text-[10px] text-[#8a8d93] px-0.5">
                <span className="font-medium truncate">{isEn ? 'Exit Date & Time' : 'Дата й час виходу'}</span>
                {execution.exit_date_source === 'inferred_import_same_day' ? (
                  <span
                    className="inline-flex items-center gap-0.5 text-amber-400 cursor-help"
                    title={isEn
                      ? 'Inferred exit date set from entry date during import. Adjust manually if actual day is known.'
                      : 'Орієнтовна дата закриття, встановлена за датою входу під час імпорту. Змініть її вручну, якщо відомий точний день.'}
                  >
                    <Info className="w-3 h-3 text-amber-400" />
                  </span>
                ) : (
                  <span
                    className="inline-flex items-center gap-0.5 text-gray-400 hover:text-gray-200 cursor-help"
                    title={isEn
                      ? 'Exit date & time filled automatically. Adjust if closed earlier.'
                      : 'Дата й час підставлені автоматично. Якщо угоду закрито раніше — уточніть їх.'}
                  >
                    <Info className="w-3 h-3" />
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <ClassicDatePicker
                    value={execution.exit_date || ''}
                    onChange={(val) => onUpdate({
                      ...execution,
                      exit_date: val || undefined,
                      exit_date_source: val ? 'manual' : undefined,
                    })}
                    placeholder="Дата виходу"
                    title="Дата виходу з позиції"
                    className="w-full"
                  />
                </div>
                <div>
                  <input
                    type="time"
                    data-testid={`exec-${index}-exit-time`}
                    value={execution.exit_time || ''}
                    onChange={(e) => onUpdate({ ...execution, exit_time: e.target.value || undefined })}
                    placeholder="Час виходу"
                    title="Час виходу з позиції"
                    className="w-full bg-[#121315] border border-[#26282c] rounded px-2 py-1 text-xs text-[#ededed] focus:outline-none focus:border-[#38bdf8] h-[30px]"
                  />
                </div>
              </div>
            </div>
          )}

          {statusPrompt && (
            <div className="mt-1 p-1 rounded bg-[#1e1c14] border border-[#443818] text-[10px] text-[#fbbf24] leading-tight">
              {statusPrompt}
            </div>
          )}
        </div>
      </div>

      {/* Price Levels Row (Entry Price, Stop Loss, Take Profit) synced with Position Box */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#222429]">
        <div className="min-w-0">
          <label className="text-[10px] font-bold text-[#38bdf8] uppercase tracking-wider font-mono flex items-center gap-1 mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8]" />
            Entry Price (Вхід)
          </label>
          <NumericInput
            step={0.01}
            min={0}
            allowNegative={false}
            value={execution.entry_price}
            onChange={(val) => {
              const nextEntry = val;
              const nextSl = execution.sl_price;
              const nextTp = execution.tp_price;
              let nextRr = execution.planned_rr;
              let nextTargetPct = execution.target_pct;
              if (nextEntry && nextEntry > 0 && nextSl && nextSl > 0 && nextTp && nextTp > 0) {
                const risk = execution.direction === 'Long' ? nextEntry - nextSl : nextSl - nextEntry;
                const reward = execution.direction === 'Long' ? nextTp - nextEntry : nextEntry - nextTp;
                if (risk > 0 && reward > 0) {
                  nextRr = Number((reward / risk).toFixed(2));
                  if (execution.actual_risk_pct > 0) {
                    nextTargetPct = Number((execution.actual_risk_pct * nextRr).toFixed(2));
                  }
                }
              }
              onUpdate({
                ...execution,
                entry_price: val,
                planned_rr: nextRr,
                target_pct: nextTargetPct,
              });
            }}
            placeholder="На графіку або вручну"
            className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs font-mono font-semibold text-[#38bdf8] placeholder-[#5a5d64] focus:outline-none focus:border-[#38bdf8]"
          />
        </div>

        <div className="min-w-0">
          <label className="text-[10px] font-bold text-[#f87171] uppercase tracking-wider font-mono flex items-center gap-1 mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#f87171]" />
            Stop Loss (SL)
          </label>
          <NumericInput
            step={0.01}
            min={0}
            allowNegative={false}
            value={execution.sl_price}
            onChange={(val) => {
              const nextEntry = execution.entry_price;
              const nextSl = val;
              const nextTp = execution.tp_price;
              let nextRr = execution.planned_rr;
              let nextTargetPct = execution.target_pct;
              if (nextEntry && nextEntry > 0 && nextSl && nextSl > 0 && nextTp && nextTp > 0) {
                const risk = execution.direction === 'Long' ? nextEntry - nextSl : nextSl - nextEntry;
                const reward = execution.direction === 'Long' ? nextTp - nextEntry : nextEntry - nextTp;
                if (risk > 0 && reward > 0) {
                  nextRr = Number((reward / risk).toFixed(2));
                  if (execution.actual_risk_pct > 0) {
                    nextTargetPct = Number((execution.actual_risk_pct * nextRr).toFixed(2));
                  }
                }
              }
              onUpdate({
                ...execution,
                sl_price: val,
                planned_rr: nextRr,
                target_pct: nextTargetPct,
              });
            }}
            placeholder="Рівень стопу"
            className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs font-mono font-semibold text-[#f87171] placeholder-[#5a5d64] focus:outline-none focus:border-[#f87171]"
          />
        </div>

        <div className="min-w-0">
          <label className="text-[10px] font-bold text-[#4ade80] uppercase tracking-wider font-mono flex items-center gap-1 mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#4ade80]" />
            Take Profit (TP)
          </label>
          <NumericInput
            step={0.01}
            min={0}
            allowNegative={false}
            value={execution.tp_price}
            onChange={(val) => {
              const nextEntry = execution.entry_price;
              const nextSl = execution.sl_price;
              const nextTp = val;
              let nextRr = execution.planned_rr;
              let nextTargetPct = execution.target_pct;
              if (nextEntry && nextEntry > 0 && nextSl && nextSl > 0 && nextTp && nextTp > 0) {
                const risk = execution.direction === 'Long' ? nextEntry - nextSl : nextSl - nextEntry;
                const reward = execution.direction === 'Long' ? nextTp - nextEntry : nextEntry - nextTp;
                if (risk > 0 && reward > 0) {
                  nextRr = Number((reward / risk).toFixed(2));
                  if (execution.actual_risk_pct > 0) {
                    nextTargetPct = Number((execution.actual_risk_pct * nextRr).toFixed(2));
                  }
                }
              }
              onUpdate({
                ...execution,
                tp_price: val,
                planned_rr: nextRr,
                target_pct: nextTargetPct,
              });
            }}
            placeholder="Рівень тейку"
            className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs font-mono font-semibold text-[#4ade80] placeholder-[#5a5d64] focus:outline-none focus:border-[#4ade80]"
          />
        </div>
      </div>

      {/* Exit Reason Selector & Smart Suggestion Banner */}
      <div className="pt-2.5 border-t border-[#26282c] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#8a8d93] uppercase tracking-wider flex items-center gap-1.5">
            Причина закриття (Exit Reason)
          </span>
          {execution.exit_reason && (
            <button
              type="button"
              onClick={() => {
                onUpdate({ ...execution, exit_reason: undefined });
                setExitReasonSuggestion(null);
              }}
              className="text-[10px] text-[#5a5d64] hover:text-[#f87171] underline"
            >
              Очистити
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {EXIT_REASONS.map((reason) => {
            const Icon = reason.icon;
            const isSelected = execution.exit_reason === reason.id;
            return (
              <button
                key={reason.id}
                type="button"
                data-testid={`exit-reason-${reason.id.toLowerCase().replace(/\s+/g, '-')}`}
                onClick={() => handleExitReasonSelect(reason.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition ${
                  isSelected
                    ? 'bg-[#22242a] border-[#3e4147] text-[#ededed] shadow-sm'
                    : 'bg-[#121315] border-[#26282c] text-[#8a8d93] hover:border-[#3e4147] hover:text-[#ededed]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-[#ededed]' : 'text-[#5a5d64]'}`} />
                {reason.label}
              </button>
            );
          })}
        </div>

        {/* Suggestion Confirmation Banner (When R was empty) */}
        {exitReasonSuggestion && (
          <div className="flex items-center justify-between p-2.5 rounded-md bg-[#1c1d20] border border-[#26282c] text-xs">
            <span className="text-[#ededed]">
              Запропонувати результат <span className="font-semibold text-white">{exitReasonSuggestion.suggestedR > 0 ? `+${exitReasonSuggestion.suggestedR}` : exitReasonSuggestion.suggestedR}R</span> для <span className="font-medium text-[#8a8d93]">{exitReasonSuggestion.reason}</span>?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAcceptSuggestion(exitReasonSuggestion.suggestedR)}
                className="px-2.5 py-1 rounded bg-[#ededed] hover:bg-white text-[#111213] font-semibold text-xs transition"
              >
                Підтвердити
              </button>
              <button
                type="button"
                onClick={() => setExitReasonSuggestion(null)}
                className="px-2 py-1 rounded text-[#8a8d93] hover:text-[#ededed] text-xs transition"
              >
                Ввести вручну
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quick R presets & Toggle Details */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#26282c]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-[#5a5d64] shrink-0">Швидкі R:</span>
          <button
            type="button"
            onClick={() => handleRealizedRChange('-1')}
            className="text-[11px] px-2 py-0.5 rounded border bg-[#281719] border-[#4d2729] text-[#f87171] hover:bg-[#341b1e] transition font-medium"
          >
            -1R (Loss)
          </button>
          <button
            type="button"
            onClick={() => handleRealizedRChange('0')}
            className="text-[11px] px-2 py-0.5 rounded border bg-[#262016] border-[#443818] text-[#fbbf24] hover:bg-[#32291b] transition font-medium"
          >
            0R (BE)
          </button>
          <button
            type="button"
            onClick={() => handleRealizedRChange('1.5')}
            className="text-[11px] px-2 py-0.5 rounded border bg-[#162319] border-[#284932] text-[#34d399] hover:bg-[#1e2e21] transition font-medium"
          >
            +1.5R
          </button>
          <button
            type="button"
            onClick={() => handleRealizedRChange('2')}
            className="text-[11px] px-2 py-0.5 rounded border bg-[#162319] border-[#284932] text-[#34d399] hover:bg-[#1e2e21] transition font-medium"
          >
            +2.0R
          </button>
          <button
            type="button"
            onClick={() => handleRealizedRChange('3')}
            className="text-[11px] px-2 py-0.5 rounded border bg-[#162319] border-[#284932] text-[#34d399] hover:bg-[#1e2e21] transition font-medium"
          >
            +3.0R
          </button>
          <button
            type="button"
            onClick={() => handleRealizedRChange('4')}
            className="text-[11px] px-2 py-0.5 rounded border bg-[#162319] border-[#284932] text-[#34d399] hover:bg-[#1e2e21] transition font-medium"
          >
            +4.0R
          </button>
        </div>
      </div>

      {/* Exit Documentation Section: Visible when execution is Closed */}
      {isClosed && (
        <div className="pt-2.5 border-t border-[#26282c] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#ededed] uppercase tracking-wider flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-[#38bdf8]" />
              <span>Скриншот виходу (Execution Documentation)</span>
            </span>
            <span className="text-[10px] text-[#5a5d64]">
              {execution.exit_attachment || execution.exit_attachment_id ? 'Прикріплено' : 'Необов’язково'}
            </span>
          </div>

          <input
            type="file"
            ref={exitFileInputRef}
            onChange={(e) => {
              if (e.target.files?.[0]) handleExitFileUpload(e.target.files[0]);
            }}
            accept="image/*"
            className="hidden"
          />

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
                if (e.dataTransfer.files?.[0]) handleExitFileUpload(e.dataTransfer.files[0]);
              }}
              className={`flex items-center justify-between p-2 rounded-md bg-[#121315] border transition ${
                isExitDragOver ? 'border-[#38bdf8] bg-[#1a2332]/40' : 'border-[#26282c]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-16 h-12 rounded overflow-hidden border border-[#26282c] bg-[#161719] shrink-0 cursor-pointer relative group"
                  onClick={() => {
                    const url = execution.exit_attachment?.url || `/api/v1/attachments/${execution.exit_attachment_id}`;
                    const name = execution.exit_attachment?.original_filename || `exit_${execution.exit_attachment_id}.png`;
                    onImageClick?.(url, name);
                  }}
                >
                  <img
                    src={execution.exit_attachment?.url || `/api/v1/attachments/${execution.exit_attachment_id}`}
                    alt="Exit Screenshot"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                    <Maximize2 className="w-3.5 h-3.5 text-white" />
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#ededed] truncate max-w-[220px]">
                    {execution.exit_attachment?.original_filename || `Скриншот #${execution.exit_attachment_id}`}
                  </p>
                  <span className="text-[10px] text-[#34d399] font-medium flex items-center gap-1">
                    <Check className="w-3 h-3" /> Прив'язано до рахунку
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const url = execution.exit_attachment?.url || `/api/v1/attachments/${execution.exit_attachment_id}`;
                    const name = execution.exit_attachment?.original_filename || `exit_${execution.exit_attachment_id}.png`;
                    onImageClick?.(url, name);
                  }}
                  className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20]"
                  title="Збільшити"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => exitFileInputRef.current?.click()}
                  className="p-1 rounded text-[#8a8d93] hover:text-[#38bdf8] hover:bg-[#1c1d20]"
                  title="Замінити скриншот (Ctrl+V або вибрати файл)"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onUpdate({ ...execution, exit_attachment_id: null, exit_attachment: null })}
                  className="p-1 rounded text-[#8a8d93] hover:text-[#f87171] hover:bg-[#281719]"
                  title="Видалити"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div
              tabIndex={0}
              onDragOver={(e) => {
                e.preventDefault();
                setIsExitDragOver(true);
              }}
              onDragLeave={() => setIsExitDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsExitDragOver(false);
                if (e.dataTransfer.files?.[0]) handleExitFileUpload(e.dataTransfer.files[0]);
              }}
              onPaste={handlePaste}
              onClick={() => exitFileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  exitFileInputRef.current?.click();
                }
              }}
              className={`border border-dashed rounded-md p-3 text-center cursor-pointer transition flex flex-col items-center justify-center gap-1.5 outline-none focus:ring-1 focus:ring-[#38bdf8] ${
                isExitDragOver
                  ? 'border-[#38bdf8] bg-[#1a2332]/40'
                  : 'border-[#26282c] bg-[#121315] hover:border-[#3e4147]'
              }`}
            >
              {isUploadingExitPic ? (
                <div className="flex items-center gap-2 text-xs text-[#8a8d93]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38bdf8]" />
                  <span>Завантаження скриншота...</span>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <Upload className="w-4 h-4 text-[#8a8d93]" />
                    <span className="text-xs text-[#ededed] font-medium">
                      Вставте Ctrl+V, перетягніть або виберіть скриншот
                    </span>
                  </div>
                  <span className="text-[10px] text-[#5a5d64]">
                    Підтримуються PNG, JPG, WEBP (до 15 МБ)
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Prominent Discipline Section: ALWAYS visible when execution is Closed */}
      {isClosed && (
        <div className="pt-2 border-t border-[#26282c]">
          <div className="bg-[#121315] border border-[#26282c] p-3 rounded-md space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold text-[#ededed] uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#38bdf8]" />
                <span>Оцінка дисципліни</span>
              </label>
              <span className="text-[10px] text-[#8a8d93]">
                {execution.discipline_entry === 'unrated' && execution.discipline_management === 'unrated' && execution.discipline_exit === 'unrated'
                  ? 'Не оцінено'
                  : 'Оцінено'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* Entry */}
              <div className="bg-[#161719] p-2.5 rounded-md border border-[#26282c] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#ededed] font-medium">Вхід (Entry)</span>
                  <span className={`text-[10px] font-medium px-1.5 py-0.2 rounded border ${
                    execution.discipline_entry === 'followed'
                      ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                      : execution.discipline_entry === 'deviated'
                      ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                      : 'bg-[#1c1d20] border-[#26282c] text-[#8a8d93]'
                  }`}>
                    {execution.discipline_entry === 'followed' ? 'За планом' : execution.discipline_entry === 'deviated' ? 'Порушено' : 'Не оцінено'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['followed', 'deviated', 'unrated'] as DisciplineType[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`exec-${index}-disc-entry-${mode}`}
                      onClick={() => onUpdate({ ...execution, discipline_entry: mode })}
                      className={`text-[10px] py-1 rounded border text-center transition ${
                        execution.discipline_entry === mode
                          ? mode === 'followed'
                            ? 'bg-[#162319] border-[#284932] text-[#34d399] font-semibold shadow-sm'
                            : mode === 'deviated'
                            ? 'bg-[#281719] border-[#4d2729] text-[#f87171] font-semibold shadow-sm'
                            : 'bg-[#22242a] border-[#3e4147] text-[#ededed] font-semibold'
                          : 'bg-[#121315] border-[#26282c] text-[#5a5d64] hover:text-[#8a8d93]'
                      }`}
                    >
                      {mode === 'followed' ? 'За планом' : mode === 'deviated' ? 'Порушено' : 'Не оцінено'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Management */}
              <div className="bg-[#161719] p-2.5 rounded-md border border-[#26282c] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#ededed] font-medium">Супровід</span>
                  <span className={`text-[10px] font-medium px-1.5 py-0.2 rounded border ${
                    execution.discipline_management === 'followed'
                      ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                      : execution.discipline_management === 'deviated'
                      ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                      : 'bg-[#1c1d20] border-[#26282c] text-[#8a8d93]'
                  }`}>
                    {execution.discipline_management === 'followed' ? 'За планом' : execution.discipline_management === 'deviated' ? 'Порушено' : 'Не оцінено'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['followed', 'deviated', 'unrated'] as DisciplineType[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`exec-${index}-disc-mgmt-${mode}`}
                      onClick={() => onUpdate({ ...execution, discipline_management: mode })}
                      className={`text-[10px] py-1 rounded border text-center transition ${
                        execution.discipline_management === mode
                          ? mode === 'followed'
                            ? 'bg-[#162319] border-[#284932] text-[#34d399] font-semibold shadow-sm'
                            : mode === 'deviated'
                            ? 'bg-[#281719] border-[#4d2729] text-[#f87171] font-semibold shadow-sm'
                            : 'bg-[#22242a] border-[#3e4147] text-[#ededed] font-semibold'
                          : 'bg-[#121315] border-[#26282c] text-[#5a5d64] hover:text-[#8a8d93]'
                      }`}
                    >
                      {mode === 'followed' ? 'За планом' : mode === 'deviated' ? 'Порушено' : 'Не оцінено'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Exit */}
              <div className="bg-[#161719] p-2.5 rounded-md border border-[#26282c] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#ededed] font-medium">Вихід (Exit)</span>
                  <span className={`text-[10px] font-medium px-1.5 py-0.2 rounded border ${
                    execution.discipline_exit === 'followed'
                      ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                      : execution.discipline_exit === 'deviated'
                      ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                      : 'bg-[#1c1d20] border-[#26282c] text-[#8a8d93]'
                  }`}>
                    {execution.discipline_exit === 'followed' ? 'За планом' : execution.discipline_exit === 'deviated' ? 'Порушено' : 'Не оцінено'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['followed', 'deviated', 'unrated'] as DisciplineType[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`exec-${index}-disc-exit-${mode}`}
                      onClick={() => onUpdate({ ...execution, discipline_exit: mode })}
                      className={`text-[10px] py-1 rounded border text-center transition ${
                        execution.discipline_exit === mode
                          ? mode === 'followed'
                            ? 'bg-[#162319] border-[#284932] text-[#34d399] font-semibold shadow-sm'
                            : mode === 'deviated'
                            ? 'bg-[#281719] border-[#4d2729] text-[#f87171] font-semibold shadow-sm'
                            : 'bg-[#22242a] border-[#3e4147] text-[#ededed] font-semibold'
                          : 'bg-[#121315] border-[#26282c] text-[#5a5d64] hover:text-[#8a8d93]'
                      }`}
                    >
                      {mode === 'followed' ? 'За планом' : mode === 'deviated' ? 'Порушено' : 'Не оцінено'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Execution Comment (Permanently visible for closed execution, or when comment exists) */}
      {(isClosed || Boolean(execution.management_comment)) && (
        <div className="pt-2.5 border-t border-[#26282c] space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold text-[#ededed] uppercase tracking-wider flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-[#38bdf8]" />
              <span>{t('execution_section.comment_label', 'Коментар до виконання')}</span>
            </label>
            <span className="text-[10px] text-[#5a5d64]">
              {t('execution_section.comment_optional', 'Необов’язково')}
            </span>
          </div>
          <textarea
            rows={3}
            data-testid={`exec-${index}-comment`}
            value={execution.management_comment || ''}
            onChange={(e) => onUpdate({ ...execution, management_comment: e.target.value || undefined })}
            placeholder={t(
              'execution_section.comment_placeholder',
              'Що відбулося під час угоди? Чому прийняв рішення? Які помилки або висновки?'
            )}
            className="w-full bg-[#121315] border border-[#26282c] rounded-md p-2.5 text-xs text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#38bdf8]/60 focus:ring-1 focus:ring-[#38bdf8]/20 transition leading-relaxed resize-y"
          />
        </div>
      )}
    </div>
  );
};
