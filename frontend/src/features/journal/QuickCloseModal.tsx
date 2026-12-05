import React, { useEffect, useState, useRef } from 'react';
import {
  X,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  MinusCircle,
  Clock,
  Calendar,
  ShieldCheck,
  Loader2,
  Tag,
  Upload,
  Trash2,
  Maximize2,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  Target,
  Hand,
  MoreHorizontal,
  Image as ImageIcon,
  Info,
} from 'lucide-react';
import { getTradeIdea, quickCloseExecution } from '../../api/journal';
import type { TradeIdeaDetail, QuickClosePayload } from '../../api/journal';
import type { DisciplineType, ResultType, ExitReasonType } from '../../types/trade';
import { uploadAttachment } from '../../api/attachments';
import { getKyivTodayDateString, getKyivNowTimeString } from '../../utils/dateTime';
import { NumericInput } from '../../components/common/NumericInput';
import { classifyFinancialResult } from '../../utils/financialClassification';
import { formatAccountDisplayName } from '../../utils/helpers';

const EXIT_REASONS: Array<{ id: ExitReasonType; label: string; icon: any }> = [
  { id: 'Stop Loss', label: 'Stop Loss', icon: ShieldAlert },
  { id: 'Take Profit', label: 'Take Profit', icon: Target },
  { id: 'Break-even Stop', label: 'BE Stop', icon: ShieldCheck },
  { id: 'Manual Exit', label: 'Manual Exit', icon: Hand },
  { id: 'Other', label: 'Other', icon: MoreHorizontal },
];

interface QuickCloseModalProps {
  ideaId: number | null;
  initialExecutionId?: number | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onImageClick?: (url: string, filename: string) => void;
}

const COMMON_TAGS = [
  'SL moved to BE',
  'Partial Close',
  'Trailing SL',
  'Early Exit',
  'Target Hit',
  'Stop Loss Hit',
  'Rule Deviation',
];

interface ExitAttachmentState {
  id: number;
  url: string;
  original_filename: string;
}

export const QuickCloseModal: React.FC<QuickCloseModalProps> = ({
  ideaId,
  initialExecutionId,
  isOpen,
  onClose,
  onSuccess,
  onImageClick,
}) => {
  const [idea, setIdea] = useState<TradeIdeaDetail | null>(null);
  const [selectedExId, setSelectedExId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingScreenshot, setIsUploadingScreenshot] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Financial fields
  const [inputMode, setInputMode] = useState<'pnl' | 'r'>('r');
  const [inputValue, setInputValue] = useState<string>('');
  const [result, setResult] = useState<ResultType>('Unspecified');

  // Exit Date & Time & Reason
  const [exitDate, setExitDate] = useState<string>('');
  const [exitTime, setExitTime] = useState<string>('');
  const [exitReason, setExitReason] = useState<ExitReasonType | undefined>(undefined);
  const [exitReasonSuggestion, setExitReasonSuggestion] = useState<{
    reason: ExitReasonType;
    suggestedVal: number;
    mode: 'r' | 'pnl';
  } | null>(null);

  // Execution-level Exit Screenshot (BUG-008 & BUG-012)
  const [exitAttachment, setExitAttachment] = useState<ExitAttachmentState | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Discipline & Management
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [disciplineEntry, setDisciplineEntry] = useState<DisciplineType>('unrated');
  const [disciplineMgmt, setDisciplineMgmt] = useState<DisciplineType>('unrated');
  const [disciplineExit, setDisciplineExit] = useState<DisciplineType>('unrated');
  const [managementTags, setManagementTags] = useState<string[]>([]);
  const [managementComment, setManagementComment] = useState<string>('');

  // Load idea details on open
  useEffect(() => {
    if (!isOpen || !ideaId) {
      setIdea(null);
      setSelectedExId(null);
      setExitAttachment(null);
      return;
    }

    async function loadData() {
      try {
        setIsLoading(true);
        setError(null);
        const data = await getTradeIdea(ideaId!);
        setIdea(data);

        // Determine target execution
        let targetEx = data.executions.find((e) => e.id === initialExecutionId);
        if (!targetEx) {
          targetEx = data.executions.find((e) => e.result === 'Open') || data.executions[0];
        }

        if (targetEx) {
          setSelectedExId(targetEx.id);
          setExitDate(targetEx.exit_date || '');
          setExitTime(targetEx.exit_time || '');

          if (targetEx.realized_r !== null && targetEx.realized_r !== undefined) {
            setInputValue(String(targetEx.realized_r));
            setInputMode('r');
            setResult(classifyFinancialResult(targetEx.realized_r) as ResultType);
          } else if (targetEx.calculated_pnl_pct !== null && targetEx.calculated_pnl_pct !== undefined) {
            setInputValue(String(targetEx.calculated_pnl_pct));
            setInputMode('pnl');
            setResult(classifyFinancialResult(targetEx.calculated_pnl_pct) as ResultType);
          } else if (targetEx.result && targetEx.result !== 'Open' && targetEx.result !== 'Unspecified') {
            setInputValue('');
            setResult(targetEx.result as ResultType);
          } else {
            setInputValue('');
            setResult('Unspecified');
          }

          if (targetEx.discipline_entry && targetEx.discipline_entry !== 'unrated') {
            setDisciplineEntry(targetEx.discipline_entry as DisciplineType);
          }
          if (targetEx.discipline_management && targetEx.discipline_management !== 'unrated') {
            setDisciplineMgmt(targetEx.discipline_management as DisciplineType);
          }
          if (targetEx.discipline_exit && targetEx.discipline_exit !== 'unrated') {
            setDisciplineExit(targetEx.discipline_exit as DisciplineType);
          }
          if (targetEx.management_tags && Array.isArray(targetEx.management_tags)) {
            setManagementTags(targetEx.management_tags);
          }
          if (targetEx.management_comment) {
            setManagementComment(targetEx.management_comment);
          }
          if (targetEx.exit_reason) {
            setExitReason(targetEx.exit_reason as ExitReasonType);
          }

          // Hydrate exit screenshot if execution already has one
          if (targetEx.exit_attachment) {
            setExitAttachment({
              id: targetEx.exit_attachment.attachment_id,
              url: targetEx.exit_attachment.url,
              original_filename: targetEx.exit_attachment.original_filename,
            });
          } else if (targetEx.exit_attachment_id) {
            setExitAttachment({
              id: targetEx.exit_attachment_id,
              url: `/api/v1/attachments/${targetEx.exit_attachment_id}`,
              original_filename: `exit_screenshot_${targetEx.exit_attachment_id}.png`,
            });
          } else {
            setExitAttachment(null);
          }
        }
      } catch (err: any) {
        setError(err.message || 'Помилка завантаження угоди');
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, [isOpen, ideaId, initialExecutionId]);

  if (!isOpen) return null;

  const currentExecution = idea?.executions.find((e) => e.id === selectedExId) || null;
  const actualRisk = currentExecution?.actual_risk_pct || 1.0;

  // Auto-calculate financial counterpart
  let equivalentDisplay = '';
  const parsedNumeric = parseFloat(inputValue);

  if (!isNaN(parsedNumeric)) {
    if (inputMode === 'pnl') {
      const derivedR = actualRisk > 0 ? Number((parsedNumeric / actualRisk).toFixed(2)) : 0;
      equivalentDisplay = `≈ ${derivedR > 0 ? `+${derivedR}` : derivedR}R`;
    } else {
      const derivedPnL = Number((parsedNumeric * actualRisk).toFixed(2));
      equivalentDisplay = `≈ ${derivedPnL > 0 ? `+${derivedPnL}` : derivedPnL}%`;
    }
  }

  const handleValueChange = (valStr: string) => {
    setInputValue(valStr);
    const num = parseFloat(valStr);
    if (valStr.trim() === '' || isNaN(num)) {
      setResult('Unspecified');
      return;
    }
    if (!exitDate) setExitDate(getKyivTodayDateString());
    if (!exitTime) setExitTime(getKyivNowTimeString());
    const r = inputMode === 'pnl' ? (actualRisk > 0 ? num / actualRisk : 0) : num;
    const autoStatus = classifyFinancialResult(r);
    setResult(autoStatus as ResultType);
  };

  const handleExitReasonSelect = (reason: ExitReasonType) => {
    setExitReason(reason);
    if (!exitDate) setExitDate(getKyivTodayDateString());
    if (!exitTime) setExitTime(getKyivNowTimeString());
    const num = parseFloat(inputValue);
    if (!isNaN(num) && inputValue.trim() !== '') {
      setExitReasonSuggestion(null);
      return;
    }

    if (reason === 'Stop Loss') {
      const suggestedVal = inputMode === 'pnl' ? -actualRisk : -1.0;
      setExitReasonSuggestion({ reason: 'Stop Loss', suggestedVal, mode: inputMode });
    } else if (reason === 'Take Profit') {
      const plannedRR = currentExecution?.planned_rr || 2.0;
      const suggestedVal = inputMode === 'pnl' ? Number((plannedRR * actualRisk).toFixed(2)) : plannedRR;
      setExitReasonSuggestion({ reason: 'Take Profit', suggestedVal, mode: inputMode });
    } else if (reason === 'Break-even Stop') {
      setExitReasonSuggestion({ reason: 'Break-even Stop', suggestedVal: 0.0, mode: inputMode });
    } else {
      setExitReasonSuggestion(null);
    }
  };

  const handleAcceptSuggestion = (suggestedVal: number) => {
    handleValueChange(String(suggestedVal));
    setExitReasonSuggestion(null);
  };

  const handleResultButtonClick = (targetResult: 'Win' | 'Lose' | 'BE') => {
    if (!exitDate) setExitDate(getKyivTodayDateString());
    if (!exitTime) setExitTime(getKyivNowTimeString());
    if (targetResult === 'BE') {
      handleValueChange('0.0');
      return;
    }
    const num = parseFloat(inputValue);
    if (!isNaN(num) && inputValue.trim() !== '') {
      if (targetResult === 'Win' && num < 0) {
        handleValueChange(String(Math.abs(num)));
      } else if (targetResult === 'Lose' && num > 0) {
        handleValueChange(String(-Math.abs(num)));
      } else {
        const r = inputMode === 'pnl' ? (actualRisk > 0 ? num / actualRisk : 0) : num;
        setResult(classifyFinancialResult(r) as ResultType);
      }
    } else {
      setResult(targetResult);
      if (targetResult === 'Win') {
        const plannedRR = currentExecution?.planned_rr || 2.0;
        const suggestedVal = inputMode === 'pnl' ? Number((plannedRR * actualRisk).toFixed(2)) : plannedRR;
        handleValueChange(String(suggestedVal));
      } else if (targetResult === 'Lose') {
        const suggestedVal = inputMode === 'pnl' ? -actualRisk : -1.0;
        handleValueChange(String(suggestedVal));
      }
    }
  };

  const handleFileUpload = async (file: File) => {
    try {
      setIsUploadingScreenshot(true);
      setError(null);
      const res = await uploadAttachment(file);
      setExitAttachment({
        id: res.id,
        url: res.url,
        original_filename: res.original_filename,
      });
    } catch (err: any) {
      setError(err.message || 'Помилка завантаження скриншота виходу');
    } finally {
      setIsUploadingScreenshot(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          await handleFileUpload(file);
          break;
        }
      }
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0 && files[0].type.startsWith('image/')) {
      await handleFileUpload(files[0]);
    }
  };

  const handleToggleTag = (tag: string) => {
    if (managementTags.includes(tag)) {
      setManagementTags(managementTags.filter((t) => t !== tag));
    } else {
      setManagementTags([...managementTags, tag]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || isUploadingScreenshot) return;
    if (!selectedExId) {
      alert('Не обрано виконання для закриття');
      return;
    }
    if (!exitDate) {
      alert('Вкажіть дату закриття');
      return;
    }

    try {
      setIsSaving(true);
      setError(null);

      const num = parseFloat(inputValue);
      let calculatedPnL: number | undefined = undefined;
      let realizedR: number | undefined = undefined;

      if (!isNaN(num)) {
        if (inputMode === 'pnl') {
          calculatedPnL = num;
          realizedR = actualRisk > 0 ? Number((num / actualRisk).toFixed(2)) : undefined;
        } else {
          realizedR = num;
          calculatedPnL = Number((num * actualRisk).toFixed(2));
        }
      }

      const payload: QuickClosePayload = {
        exit_date: exitDate,
        exit_time: exitTime.trim() ? exitTime.trim() : undefined,
        realized_r: realizedR,
        calculated_pnl_pct: calculatedPnL,
        result: result as 'Win' | 'Lose' | 'BE',
        discipline_entry: disciplineEntry,
        discipline_management: disciplineMgmt,
        discipline_exit: disciplineExit,
        management_tags: managementTags,
        management_comment: managementComment.trim() ? managementComment.trim() : undefined,
        exit_reason: exitReason,
        exit_attachment_id: exitAttachment ? exitAttachment.id : null,
      };

      await quickCloseExecution(selectedExId, payload);
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Помилка при закритті угоди');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-3 overflow-y-auto"
      onClick={onClose}
      onPaste={handlePaste}
    >
      <div
        className="relative max-w-lg w-full bg-[#161719] border border-[#26282c] rounded-xl shadow-2xl p-3.5 sm:p-4 my-auto max-h-[96vh] overflow-y-auto text-[#ededed] space-y-2.5"
        onClick={(e) => e.stopPropagation()}
        data-testid="quick-close-modal"
      >
        {/* Compact Header */}
        <div className="flex items-center justify-between border-b border-[#26282c] pb-2">
          <div className="flex items-center gap-2">
            <div className="p-1 rounded-md bg-[#162319] border border-[#284932] text-[#34d399]">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-wide text-[#ededed] flex items-center gap-1.5">
                Швидке закриття виконання
                <span className="text-xs font-normal text-[#5a5d64]">/ Quick Close</span>
              </h2>
              <div className="text-[11px] text-[#8a8d93] flex items-center gap-2">
                <span className="font-medium text-[#ededed]">{idea?.instrument || '...'}</span>
                {idea?.instrument_category && <span>({idea.instrument_category})</span>}
                {currentExecution && (
                  <>
                    <span>•</span>
                    <span className="text-[#fbbf24] font-medium">Ризик: {actualRisk}%</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            data-testid="quick-close-close-btn"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#8a8d93] hover:text-[#ededed] hover:bg-[#26282c] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isLoading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-[#8a8d93]">
            <Loader2 className="w-5 h-5 animate-spin text-[#8a8d93]" />
            <span className="text-xs">Завантаження деталей виконання...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-2">
            {error && (
              <div className="p-2 rounded-md bg-[#281719] border border-[#4d2729] text-xs text-[#f87171]">
                {error}
              </div>
            )}

            {/* Execution Selector (If idea has multiple executions) */}
            {idea && idea.executions.length > 1 && (
              <div className="bg-[#121315] border border-[#26282c] rounded-md p-1.5 space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8a8d93] block">
                  Оберіть виконання / рахунок:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {idea.executions.map((ex) => {
                    const isSelected = ex.id === selectedExId;
                    const isOpenStatus = ex.result === 'Open';
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => setSelectedExId(ex.id)}
                        className={`text-left px-2 py-1 rounded text-xs transition border flex items-center gap-1.5 ${
                          isSelected
                            ? 'bg-[#1c1d20] border-[#38bdf8] text-[#ededed] font-medium'
                            : 'bg-[#161719] border-[#26282c] text-[#8a8d93] hover:border-[#3e4147]'
                        }`}
                      >
                        <span className="truncate max-w-[150px]">
                          {formatAccountDisplayName(
                            { id: ex.account_id, name: ex.account_name || `Рахунок #${ex.account_id}` },
                            idea.executions.map((e) => ({ id: e.account_id, name: e.account_name || `Рахунок #${e.account_id}` }))
                          )}
                        </span>
                        <span
                          className={`text-[9px] px-1 py-0.2 rounded font-semibold ${
                            isOpenStatus ? 'bg-[#162319] text-[#34d399]' : 'bg-[#121315] text-[#8a8d93]'
                          }`}
                        >
                          {isOpenStatus ? 'Open' : ex.result}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Main Result & Financial Metric (BUG-009: Compact, High contrast pills) */}
            <div className="p-2.5 rounded-lg bg-[#121315] border border-[#26282c] space-y-2">
              {/* Row 1: Bright Outcome Pills + Mode Switch */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-[#8a8d93] uppercase tracking-wider">
                    Результат:
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid="qc-result-win"
                      onClick={() => handleResultButtonClick('Win')}
                      className={`flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-semibold border transition ${
                        result === 'Win'
                          ? 'bg-[#162319] border-[#34d399] text-[#34d399] shadow-sm ring-1 ring-[#34d399]/40'
                          : 'bg-[#161719] border-[#26282c] text-[#8a8d93] hover:text-[#34d399] hover:border-[#284932]'
                      }`}
                    >
                      <TrendingUp className="w-3.5 h-3.5" />
                      Win
                    </button>
                    <button
                      type="button"
                      data-testid="qc-result-lose"
                      onClick={() => handleResultButtonClick('Lose')}
                      className={`flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-semibold border transition ${
                        result === 'Lose'
                          ? 'bg-[#281719] border-[#f87171] text-[#f87171] shadow-sm ring-1 ring-[#f87171]/40'
                          : 'bg-[#161719] border-[#26282c] text-[#8a8d93] hover:text-[#f87171] hover:border-[#4d2729]'
                      }`}
                    >
                      <TrendingDown className="w-3.5 h-3.5" />
                      Lose
                    </button>
                    <button
                      type="button"
                      data-testid="qc-result-be"
                      onClick={() => handleResultButtonClick('BE')}
                      className={`flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-semibold border transition ${
                        result === 'BE'
                          ? 'bg-[#1e1c14] border-[#fbbf24] text-[#fbbf24] shadow-sm ring-1 ring-[#fbbf24]/40'
                          : 'bg-[#161719] border-[#26282c] text-[#8a8d93] hover:text-[#fbbf24] hover:border-[#443818]'
                      }`}
                    >
                      <MinusCircle className="w-3.5 h-3.5" />
                      BE
                    </button>
                  </div>
                </div>

                {/* Mode Switch (Realized R vs PnL %) */}
                <div className="flex items-center rounded bg-[#161719] border border-[#26282c] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setInputMode('r')}
                    className={`px-2 py-0.5 rounded font-medium transition ${
                      inputMode === 'r'
                        ? 'bg-[#ededed] text-[#111213] font-semibold shadow-xs'
                        : 'text-[#8a8d93] hover:text-[#ededed]'
                    }`}
                  >
                    R
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('pnl')}
                    className={`px-2 py-0.5 rounded font-medium transition ${
                      inputMode === 'pnl'
                        ? 'bg-[#ededed] text-[#111213] font-semibold shadow-xs'
                        : 'text-[#8a8d93] hover:text-[#ededed]'
                    }`}
                  >
                    PnL %
                  </button>
                </div>
              </div>

              {/* Row 2: Metric input & Live counterpart */}
              <div className="grid grid-cols-2 gap-2 items-center">
                <div className="relative">
                  <NumericInput
                    rawValue={inputValue}
                    onRawChange={(raw) => handleValueChange(raw)}
                    allowNegative={true}
                    step={0.1}
                    data-testid="quick-close-metric-input"
                    placeholder={inputMode === 'r' ? 'e.g. +2.5 або -1.0' : 'e.g. +1.5 або -0.5'}
                    suffix={inputMode === 'r' ? 'R' : '%'}
                    className="w-full bg-[#161719] border border-[#26282c] rounded-md px-2.5 py-1 text-sm font-semibold text-[#ededed] focus:outline-none focus:border-[#4b4e57] transition"
                  />
                </div>

                <div className="flex items-center justify-between px-2.5 py-1 rounded-md bg-[#161719] border border-[#26282c] text-xs">
                  <span className="text-[#8a8d93]">Еквівалент:</span>
                  <span className="text-sm font-bold text-[#ededed]">
                    {equivalentDisplay || '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Exit Reason Chips */}
            <div className="p-2 rounded-lg bg-[#121315] border border-[#26282c] space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-[#8a8d93] uppercase tracking-wider">
                  Причина виходу (Exit Reason)
                </span>
                {exitReason && (
                  <button
                    type="button"
                    onClick={() => {
                      setExitReason(undefined);
                      setExitReasonSuggestion(null);
                    }}
                    className="text-[10px] text-[#5a5d64] hover:text-[#f87171] underline"
                  >
                    Очистити
                  </button>
                )}
              </div>

              <div className="grid grid-cols-5 gap-1">
                {EXIT_REASONS.map((reason) => {
                  const Icon = reason.icon;
                  const isSelected = exitReason === reason.id;
                  return (
                    <button
                      key={reason.id}
                      type="button"
                      data-testid={`qc-exit-reason-${reason.id.toLowerCase().replace(/\s+/g, '-')}`}
                      onClick={() => handleExitReasonSelect(reason.id)}
                      className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[11px] font-medium border transition ${
                        isSelected
                          ? 'bg-[#22242a] border-[#38bdf8] text-[#ededed]'
                          : 'bg-[#161719] border-[#26282c] text-[#8a8d93] hover:border-[#3e4147] hover:text-[#ededed]'
                      }`}
                    >
                      <Icon className={`w-3 h-3 ${isSelected ? 'text-[#38bdf8]' : 'text-[#8a8d93]'}`} />
                      <span className="truncate">{reason.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Suggestion banner */}
              {exitReasonSuggestion && (
                <div className="flex items-center justify-between p-1 rounded bg-[#1c1d20] border border-[#26282c] text-xs">
                  <span className="text-[#8a8d93] text-[11px]">
                    Запропонувати результат <strong className="text-[#ededed]">{exitReasonSuggestion.suggestedVal > 0 ? `+${exitReasonSuggestion.suggestedVal}` : exitReasonSuggestion.suggestedVal}{exitReasonSuggestion.mode === 'pnl' ? '%' : 'R'}</strong>?
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleAcceptSuggestion(exitReasonSuggestion.suggestedVal)}
                      className="px-2 py-0.5 rounded bg-[#ededed] text-[#111213] font-semibold text-[11px] hover:bg-white"
                    >
                      Так
                    </button>
                    <button
                      type="button"
                      onClick={() => setExitReasonSuggestion(null)}
                      className="px-1.5 py-0.5 rounded text-[#8a8d93] hover:text-[#ededed] text-[11px]"
                    >
                      Ні
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Exit Date & Time */}
            <div className="bg-[#121315] p-2 rounded-lg border border-[#26282c]">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex items-center justify-between mb-0.5">
                    <label className="text-[10px] font-semibold text-[#8a8d93] uppercase tracking-wider flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#8a8d93]" />
                      Дата закриття
                    </label>
                    <span
                      className="inline-flex items-center text-gray-400 hover:text-gray-200 cursor-help"
                      title="Дата й час підставлені автоматично. Якщо угоду закрито раніше — уточніть їх."
                    >
                      <Info className="w-3 h-3" />
                    </span>
                  </div>
                  <input
                    type="date"
                    required
                    data-testid="quick-close-exit-date"
                    value={exitDate}
                    onChange={(e) => setExitDate(e.target.value)}
                    className="w-full bg-[#161719] border border-[#26282c] rounded px-2 py-0.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-0.5">
                    <label className="text-[10px] font-semibold text-[#8a8d93] uppercase tracking-wider flex items-center gap-1">
                      <Clock className="w-3 h-3 text-[#8a8d93]" />
                      Час закриття
                    </label>
                    <button
                      type="button"
                      onClick={() => setExitTime(getKyivNowTimeString())}
                      className="text-[10px] text-[#8a8d93] hover:text-[#ededed] hover:underline"
                    >
                      Зараз
                    </button>
                  </div>
                  <input
                    type="time"
                    data-testid="quick-close-exit-time"
                    value={exitTime}
                    onChange={(e) => setExitTime(e.target.value)}
                    className="w-full bg-[#161719] border border-[#26282c] rounded px-2 py-0.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
                  />
                </div>
              </div>
            </div>

            {/* Exit Screenshot Zone (BUG-008 & BUG-012: At execution level, Ctrl+V / Dropzone) */}
            <div className="bg-[#121315] border border-[#26282c] p-2 rounded-lg space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-semibold text-[#ededed] uppercase tracking-wider flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#38bdf8]" />
                  <span>Скриншот виходу (Execution Documentation)</span>
                </label>
                <span className="text-[10px] text-[#5a5d64]">Ctrl+V або Drag & Drop</span>
              </div>

              <input
                type="file"
                ref={fileInputRef}
                onChange={(e) => {
                  if (e.target.files?.[0]) handleFileUpload(e.target.files[0]);
                }}
                accept="image/*"
                className="hidden"
              />

              {exitAttachment ? (
                <div className="flex items-center justify-between p-1.5 rounded-md bg-[#161719] border border-[#26282c]">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="w-14 h-10 rounded overflow-hidden border border-[#26282c] bg-[#121315] shrink-0 cursor-pointer relative group"
                      onClick={() => onImageClick?.(exitAttachment.url, exitAttachment.original_filename)}
                    >
                      <img
                        src={exitAttachment.url}
                        alt={exitAttachment.original_filename}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                        <Maximize2 className="w-3.5 h-3.5 text-white" />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#ededed] truncate max-w-[220px]">
                        {exitAttachment.original_filename}
                      </p>
                      <span className="text-[10px] text-[#34d399] font-medium flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Прикріплено до виконання
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onImageClick?.(exitAttachment.url, exitAttachment.original_filename)}
                      className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#26282c]"
                      title="Збільшити скриншот"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExitAttachment(null)}
                      className="p-1 rounded text-[#8a8d93] hover:text-[#f87171] hover:bg-[#281719]"
                      title="Видалити скриншот"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border border-dashed rounded-md p-2 text-center cursor-pointer transition flex items-center justify-center gap-2 ${
                    isDragOver
                      ? 'border-[#38bdf8] bg-[#1a2332]/40'
                      : 'border-[#26282c] bg-[#161719] hover:border-[#3e4147]'
                  }`}
                >
                  {isUploadingScreenshot ? (
                    <div className="flex items-center gap-2 text-xs text-[#8a8d93]">
                      <Loader2 className="w-4 h-4 animate-spin text-[#38bdf8]" />
                      <span>Завантаження скриншота...</span>
                    </div>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5 text-[#8a8d93]" />
                      <span className="text-xs text-[#ededed] font-medium">
                        Скриншот виходу (клік або Ctrl+V)
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Discipline Rating Strip */}
            <div className="bg-[#121315] border border-[#26282c] p-2 rounded-lg space-y-1">
              <label className="text-[10px] font-semibold text-[#ededed] uppercase tracking-wider flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#38bdf8]" />
                <span>Оцінка дисципліни</span>
              </label>

              <div className="grid grid-cols-3 gap-2">
                {/* Entry */}
                <div className="bg-[#161719] p-1.5 rounded border border-[#26282c] space-y-1">
                  <span className="text-[10px] text-[#8a8d93] block font-medium">Вхід</span>
                  <div className="grid grid-cols-3 gap-0.5">
                    {(['followed', 'deviated', 'unrated'] as DisciplineType[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        data-testid={`qc-disc-entry-${mode}`}
                        onClick={() => setDisciplineEntry(mode)}
                        className={`text-[9px] py-0.5 rounded text-center transition ${
                          disciplineEntry === mode
                            ? mode === 'followed'
                              ? 'bg-[#162319] text-[#34d399] font-bold border border-[#284932]'
                              : mode === 'deviated'
                              ? 'bg-[#281719] text-[#f87171] font-bold border border-[#4d2729]'
                              : 'bg-[#22242a] text-[#ededed] font-bold border border-[#3e4147]'
                            : 'bg-[#121315] text-[#5a5d64] hover:text-[#8a8d93]'
                        }`}
                      >
                        {mode === 'followed' ? 'План' : mode === 'deviated' ? 'Збій' : '—'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Management */}
                <div className="bg-[#161719] p-1.5 rounded border border-[#26282c] space-y-1">
                  <span className="text-[10px] text-[#8a8d93] block font-medium">Супровід</span>
                  <div className="grid grid-cols-3 gap-0.5">
                    {(['followed', 'deviated', 'unrated'] as DisciplineType[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        data-testid={`qc-disc-mgmt-${mode}`}
                        onClick={() => setDisciplineMgmt(mode)}
                        className={`text-[9px] py-0.5 rounded text-center transition ${
                          disciplineMgmt === mode
                            ? mode === 'followed'
                              ? 'bg-[#162319] text-[#34d399] font-bold border border-[#284932]'
                              : mode === 'deviated'
                              ? 'bg-[#281719] text-[#f87171] font-bold border border-[#4d2729]'
                              : 'bg-[#22242a] text-[#ededed] font-bold border border-[#3e4147]'
                            : 'bg-[#121315] text-[#5a5d64] hover:text-[#8a8d93]'
                        }`}
                      >
                        {mode === 'followed' ? 'План' : mode === 'deviated' ? 'Збій' : '—'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Exit */}
                <div className="bg-[#161719] p-1.5 rounded border border-[#26282c] space-y-1">
                  <span className="text-[10px] text-[#8a8d93] block font-medium">Вихід</span>
                  <div className="grid grid-cols-3 gap-0.5">
                    {(['followed', 'deviated', 'unrated'] as DisciplineType[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        data-testid={`qc-disc-exit-${mode}`}
                        onClick={() => setDisciplineExit(mode)}
                        className={`text-[9px] py-0.5 rounded text-center transition ${
                          disciplineExit === mode
                            ? mode === 'followed'
                              ? 'bg-[#162319] text-[#34d399] font-bold border border-[#284932]'
                              : mode === 'deviated'
                              ? 'bg-[#281719] text-[#f87171] font-bold border border-[#4d2729]'
                              : 'bg-[#22242a] text-[#ededed] font-bold border border-[#3e4147]'
                            : 'bg-[#121315] text-[#5a5d64] hover:text-[#8a8d93]'
                        }`}
                      >
                        {mode === 'followed' ? 'План' : mode === 'deviated' ? 'Збій' : '—'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Collapsible: More Details (Management Tags & Comments) */}
            <div className="border border-[#26282c] rounded-md overflow-hidden bg-[#121315]">
              <button
                type="button"
                data-testid="qc-more-details-toggle"
                onClick={() => setShowMoreDetails(!showMoreDetails)}
                className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-medium text-[#8a8d93] hover:text-[#ededed] transition"
              >
                <div className="flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-[#8a8d93]" />
                  <span>Коментар та теги менеджменту</span>
                </div>
                {showMoreDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {showMoreDetails && (
                <div className="p-2.5 border-t border-[#26282c] space-y-2 bg-[#121315]">
                  <div className="flex flex-wrap gap-1">
                    {COMMON_TAGS.map((tag) => {
                      const active = managementTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleToggleTag(tag)}
                          className={`px-2 py-0.5 rounded text-[10px] font-medium border transition ${
                            active
                              ? 'bg-[#ededed] border-[#ededed] text-[#111213] font-semibold'
                              : 'bg-[#161719] border-[#26282c] text-[#8a8d93] hover:border-[#3e4147] hover:text-[#ededed]'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    placeholder="Коментар щодо менеджменту позиції..."
                    value={managementComment}
                    onChange={(e) => setManagementComment(e.target.value)}
                    className="w-full bg-[#161719] border border-[#26282c] rounded px-2.5 py-1 text-xs text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57]"
                  />
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="pt-2 border-t border-[#26282c] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="px-3 py-1.5 rounded-md bg-transparent hover:bg-[#26282c] border border-[#26282c] text-[#8a8d93] hover:text-[#ededed] font-medium text-xs transition"
              >
                Скасувати
              </button>

              <button
                type="submit"
                disabled={isSaving || isUploadingScreenshot || !selectedExId}
                data-testid="quick-close-submit-btn"
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#ededed] hover:bg-white disabled:opacity-50 text-[#111213] font-semibold text-xs shadow-sm transition"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#111213]" />
                    Збереження...
                  </>
                ) : isUploadingScreenshot ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#111213]" />
                    Завантаження...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#111213]" />
                    Закрити виконання
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
