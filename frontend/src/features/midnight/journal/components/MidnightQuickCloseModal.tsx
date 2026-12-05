import React, { useEffect, useState, useRef } from 'react';
import {
  X,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  ShieldAlert,
  Target,
  Hand,
  MoreHorizontal,
  Loader2,
  Upload,
  Trash2,
  Maximize2,
  Calendar,
  Clock,
  Zap,
  Info,
} from 'lucide-react';
import { getTradeIdea, quickCloseExecution } from '../../../../api/journal';
import type { TradeIdeaDetail, QuickClosePayload } from '../../../../api/journal';
import type { DisciplineType, ResultType, ExitReasonType } from '../../../../types/trade';
import { uploadAttachment } from '../../../../api/attachments';
import { getKyivTodayDateString, getKyivNowTimeString } from '../../../../utils/dateTime';
import { classifyFinancialResult } from '../../../../utils/financialClassification';
import { NumericInput } from '../../../../components/common/NumericInput';

const EXIT_REASONS: Array<{ id: ExitReasonType; label: string; icon: any }> = [
  { id: 'Stop Loss', label: 'Stop Loss', icon: ShieldAlert },
  { id: 'Take Profit', label: 'Take Profit', icon: Target },
  { id: 'Break-even Stop', label: 'BE Stop', icon: ShieldCheck },
  { id: 'Manual Exit', label: 'Manual Exit', icon: Hand },
  { id: 'Other', label: 'Other', icon: MoreHorizontal },
];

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

interface MidnightQuickCloseModalProps {
  ideaId: number | null;
  initialExecutionId?: number | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onImageClick?: (url: string, filename: string) => void;
}

export const MidnightQuickCloseModal: React.FC<MidnightQuickCloseModalProps> = ({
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
  const [error, setError] = useState<string | null>(null);

  // Financial fields
  const [inputMode, setInputMode] = useState<'r' | 'pnl'>('r');
  const [inputValue, setInputValue] = useState<string>('');
  const [result, setResult] = useState<ResultType>('Unspecified');

  // Exit Date & Time & Reason
  const [exitDate, setExitDate] = useState<string>('');
  const [exitTime, setExitTime] = useState<string>('');
  const [exitReason, setExitReason] = useState<ExitReasonType | undefined>(undefined);

  // Exit Screenshot
  const [exitAttachment, setExitAttachment] = useState<ExitAttachmentState | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Discipline & Management
  const [disciplineExit, setDisciplineExit] = useState<DisciplineType>('followed');
  const [managementComment, setManagementComment] = useState('');
  const [managementTags, setManagementTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');

  // Load trade idea on open
  useEffect(() => {
    if (!isOpen || !ideaId) {
      setIdea(null);
      setSelectedExId(null);
      return;
    }

    async function loadTrade() {
      try {
        setIsLoading(true);
        setError(null);
        const data = await getTradeIdea(ideaId!);
        setIdea(data);

        // Pick initial execution (prefer one with result === 'Open' or initialExecutionId)
        const openExec = data.executions.find((e) =>
          initialExecutionId ? e.id === initialExecutionId : e.result === 'Open'
        );
        const targetEx = openExec || data.executions[0];
        if (targetEx) {
          setSelectedExId(targetEx.id);
          if (targetEx.realized_r !== undefined && targetEx.realized_r !== null) {
            setInputValue(String(targetEx.realized_r));
            setInputMode('r');
            setResult(classifyFinancialResult(targetEx.realized_r));
          } else {
            setInputValue('');
            setResult('Unspecified');
          }
          if (targetEx.exit_reason) {
            setExitReason(targetEx.exit_reason as ExitReasonType);
          }
          if (targetEx.exit_attachment) {
            setExitAttachment({
              id: targetEx.exit_attachment.attachment_id,
              url: targetEx.exit_attachment.url,
              original_filename: targetEx.exit_attachment.original_filename,
            });
          } else {
            setExitAttachment(null);
          }
          setManagementComment(targetEx.management_comment || '');
          setManagementTags(targetEx.management_tags || []);
          setDisciplineExit((targetEx.discipline_exit as DisciplineType) || 'followed');
          setExitDate(targetEx.exit_date || '');
          setExitTime(targetEx.exit_time || '');
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load trade idea');
      } finally {
        setIsLoading(false);
      }
    }

    loadTrade();
  }, [isOpen, ideaId, initialExecutionId]);

  if (!isOpen || !ideaId) return null;

  const currentExecution = idea?.executions.find((e) => e.id === selectedExId) || idea?.executions[0];
  const actualRiskPct = currentExecution?.actual_risk_pct || 1.0;

  // Auto classification when inputValue changes
  const handleValueChange = (valStr: string) => {
    setInputValue(valStr);
    const num = parseFloat(valStr);
    if (!isNaN(num)) {
      if (!exitDate) setExitDate(getKyivTodayDateString());
      if (!exitTime) setExitTime(getKyivNowTimeString());
      if (inputMode === 'r') {
        const auto = classifyFinancialResult(num);
        if (auto !== 'Unspecified') setResult(auto);
      } else {
        const rEquiv = actualRiskPct > 0 ? num / actualRiskPct : 0;
        const auto = classifyFinancialResult(rEquiv);
        if (auto !== 'Unspecified') setResult(auto);
      }
    }
  };

  const handleUploadScreenshot = async (file: File) => {
    try {
      setIsUploadingScreenshot(true);
      const res = await uploadAttachment(file);
      setExitAttachment({
        id: res.id,
        url: res.url,
        original_filename: res.original_filename,
      });
    } catch (err: any) {
      setError(err.message || 'Failed to upload exit screenshot');
    } finally {
      setIsUploadingScreenshot(false);
    }
  };

  const handleCloseExecution = async () => {
    if (!selectedExId) return;

    try {
      setIsSaving(true);
      setError(null);

      let finalRealizedR: number | undefined = undefined;
      let finalPnlPct: number | undefined = undefined;

      const numVal = parseFloat(inputValue);
      if (!isNaN(numVal)) {
        if (inputMode === 'r') {
          finalRealizedR = numVal;
          finalPnlPct = Number((numVal * actualRiskPct).toFixed(2));
        } else {
          finalPnlPct = numVal;
          finalRealizedR = actualRiskPct > 0 ? Number((numVal / actualRiskPct).toFixed(2)) : undefined;
        }
      }

      const payload: QuickClosePayload = {
        exit_date: exitDate || getLocalTodayDateString(),
        exit_time: exitTime || getLocalNowTimeString(),
        result: (result === 'Unspecified' ? (finalRealizedR !== undefined ? classifyFinancialResult(finalRealizedR) : 'Win') : result) as 'Win' | 'Lose' | 'BE',
        realized_r: finalRealizedR,
        calculated_pnl_pct: finalPnlPct,
        exit_reason: exitReason,
        management_comment: managementComment.trim() || undefined,
        management_tags: managementTags,
        discipline_exit: disciplineExit,
        exit_attachment_id: exitAttachment ? exitAttachment.id : undefined,
      };

      await quickCloseExecution(selectedExId, payload);
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to close execution');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#030611]/92 backdrop-blur-xl animate-fade-in overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative max-w-lg w-full bg-[#081020]/98 backdrop-blur-2xl border border-[rgba(165,193,235,0.25)] rounded-2xl shadow-[0_25px_70px_rgba(0,0,0,0.85),inset_0_1px_1.5px_rgba(255,255,255,0.18)] p-5 my-auto max-h-[92vh] overflow-y-auto text-slate-100 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#10D6A0] animate-pulse" />
            <div>
              <h2 className="text-sm font-extrabold text-white tracking-wide uppercase">
                Quick Close Execution
              </h2>
              <div className="text-[11px] text-slate-400 font-mono">
                {idea?.instrument} · {currentExecution?.account_name || 'Account'}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white subtle-glass border border-slate-700/60"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-300 rounded-xl text-xs">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-[#38BDF8]" />
            <span className="text-xs">Loading execution details...</span>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Account Selector if trade idea has multiple executions */}
            {idea && idea.executions.length > 1 && (
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                  Select Target Account
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {idea.executions.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => setSelectedExId(ex.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                        ex.id === selectedExId
                          ? 'bg-blue-600/30 border-blue-500 text-white'
                          : 'subtle-glass border-slate-700/60 text-slate-400 hover:text-white'
                      }`}
                    >
                      {ex.account_name} ({ex.result || 'Open'})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Financial Result (Realized R / PnL) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                  Financial Outcome
                </span>
                <div className="flex items-center rounded-lg p-0.5 subtle-glass border border-slate-700/60">
                  <button
                    type="button"
                    onClick={() => setInputMode('r')}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono transition-all ${
                      inputMode === 'r' ? 'bg-[#3278F6] text-white' : 'text-slate-400'
                    }`}
                  >
                    R-Multiple
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('pnl')}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono transition-all ${
                      inputMode === 'pnl' ? 'bg-[#3278F6] text-white' : 'text-slate-400'
                    }`}
                  >
                    PnL %
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="relative">
                  <NumericInput
                    rawValue={inputValue}
                    onRawChange={(raw) => handleValueChange(raw)}
                    allowNegative={true}
                    step={0.1}
                    data-testid="quick-close-r-input"
                    placeholder={inputMode === 'r' ? '+2.1 або -1.0' : '+2.1% або -0.5%'}
                    suffix={inputMode === 'r' ? 'R' : '%'}
                    className="glass-input px-3 py-2 rounded-xl text-sm font-black font-mono text-white w-full pr-8"
                    autoFocus
                  />
                </div>

                {/* Result Pill Selection */}
                <div className="flex items-center gap-1.5">
                  {(['Win', 'BE', 'Lose'] as ResultType[]).map((res) => (
                    <button
                      key={res}
                      type="button"
                      onClick={() => {
                        setResult(res);
                        if (!exitDate) setExitDate(getKyivTodayDateString());
                        if (!exitTime) setExitTime(getKyivNowTimeString());
                      }}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-all ${
                        result === res
                          ? res === 'Win'
                            ? 'bg-emerald-500/25 border-emerald-500 text-[#10D6A0]'
                            : res === 'Lose'
                            ? 'bg-rose-500/25 border-rose-500 text-[#F65F72]'
                            : 'bg-amber-500/25 border-amber-500 text-amber-300'
                          : 'subtle-glass border-slate-700/60 text-slate-400 hover:text-white'
                      }`}
                    >
                      {res}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Exit Date & Time */}
            <div className="space-y-1">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#38BDF8]" /> Exit Date
                    </label>
                    <span
                      className="inline-flex items-center text-slate-400 hover:text-slate-200 cursor-help"
                      title="Дата й час підставлені автоматично. Якщо угоду закрито раніше — уточніть їх."
                    >
                      <Info className="w-3 h-3" />
                    </span>
                  </div>
                  <input
                    type="date"
                    value={exitDate}
                    onChange={(e) => setExitDate(e.target.value)}
                    className="glass-input px-2.5 py-1.5 rounded-xl text-xs font-mono text-white w-full"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono flex items-center gap-1">
                    <Clock className="w-3 h-3 text-[#38BDF8]" /> Exit Time
                  </label>
                  <input
                    type="time"
                    step="1"
                    value={exitTime}
                    onChange={(e) => setExitTime(e.target.value)}
                    className="glass-input px-2.5 py-1.5 rounded-xl text-xs font-mono text-white w-full"
                  />
                </div>
              </div>
            </div>

            {/* Exit Trigger Reason Buttons */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                Exit Reason Trigger
              </label>
              <div className="flex flex-wrap gap-1.5">
                {EXIT_REASONS.map((r) => {
                  const isSelected = exitReason === r.id;
                  const Icon = r.icon;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setExitReason(r.id)}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium border transition-all ${
                        isSelected
                          ? 'bg-blue-600/30 border-blue-500 text-white font-bold'
                          : 'subtle-glass border-slate-700/60 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{r.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Discipline Rating */}
            <div className="flex items-center justify-between p-2.5 rounded-xl subtle-glass border border-slate-700/60">
              <span className="text-xs font-bold text-slate-200">Exit Discipline Adherence:</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDisciplineExit('followed')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                    disciplineExit === 'followed'
                      ? 'bg-emerald-500/25 border border-emerald-500 text-[#10D6A0]'
                      : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  Followed Plan
                </button>
                <button
                  type="button"
                  onClick={() => setDisciplineExit('deviated')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                    disciplineExit === 'deviated'
                      ? 'bg-rose-500/25 border border-rose-500 text-[#F65F72]'
                      : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  Deviated
                </button>
              </div>
            </div>

            {/* Commentary / Notes */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                Exit Rationale Notes
              </label>
              <textarea
                value={managementComment}
                onChange={(e) => setManagementComment(e.target.value)}
                placeholder="Why did you exit? Did market structure break or was take profit achieved?"
                rows={2}
                className="glass-input p-2.5 rounded-xl text-xs text-white placeholder-slate-500 w-full resize-none"
              />
            </div>

            {/* Exit Screenshot Upload */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                <span>Exit Chart Screenshot</span>
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleUploadScreenshot(e.target.files[0]);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploadingScreenshot}
                  className="text-[#38BDF8] hover:underline flex items-center gap-1 font-normal lowercase"
                >
                  <Upload className="w-3 h-3" /> browse image
                </button>
              </div>

              {exitAttachment ? (
                <div className="relative group rounded-xl overflow-hidden border border-slate-700 bg-black/60 h-20 flex items-center justify-center">
                  <img
                    src={exitAttachment.url}
                    alt={exitAttachment.original_filename}
                    className="max-h-full max-w-full object-contain cursor-pointer"
                    onClick={() => onImageClick?.(exitAttachment.url, exitAttachment.original_filename)}
                  />
                  <button
                    type="button"
                    onClick={() => setExitAttachment(null)}
                    className="absolute top-1 right-1 p-1 rounded-full bg-black/70 text-rose-400 hover:text-white"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="h-16 rounded-xl border border-dashed border-slate-700/80 hover:border-slate-500 flex items-center justify-center cursor-pointer bg-slate-900/30 text-center text-xs text-slate-400"
                >
                  {isUploadingScreenshot ? (
                    <Loader2 className="w-4 h-4 text-[#38BDF8] animate-spin" />
                  ) : (
                    <span>Click to attach exit screenshot</span>
                  )}
                </div>
              )}
            </div>

            {/* Submit & Cancel Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-800/80">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl subtle-glass border border-slate-700/60 hover:border-slate-500 text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>

              <button
                type="button"
                data-testid="confirm-quick-close-btn"
                onClick={handleCloseExecution}
                disabled={isSaving}
                className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-lg shadow-emerald-500/25 transition-all disabled:opacity-50"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Closing...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirm Close</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
