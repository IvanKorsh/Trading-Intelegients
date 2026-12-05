import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  LineChart,
  Loader2,
  Sparkles,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  fetchPostExitCandidates,
  fetchPostExitDetail,
  fetchDemoPostExitPreview,
  runPostExitAnalysis,
  type PostExitCandidateItem,
  type PostExitDetailResponse,
} from '../../api/postExit';
import { PostExitChartModal } from './PostExitChartModal';

interface CandidateInputForm {
  entry: string;
  sl: string;
  tp: string;
  exitPrice: string;
  exitDate: string;
  exitTime: string;
  isExpanded: boolean;
  validationError?: string;
}

function parseDecimal(str?: string): number | undefined {
  if (!str) return undefined;
  const clean = str.trim().replace(',', '.');
  const num = parseFloat(clean);
  return isNaN(num) ? undefined : num;
}

export const PostExitSection: React.FC = () => {
  const { t } = useTranslation(['review', 'common']);

  const [candidates, setCandidates] = useState<PostExitCandidateItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedChartData, setSelectedChartData] = useState<PostExitDetailResponse | null>(null);
  const [isChartModalOpen, setIsChartModalOpen] = useState(false);
  const [loadingChartId, setLoadingChartId] = useState<number | null>(null);

  // Per-candidate state for manual analysis parameters
  const [customForms, setCustomForms] = useState<Record<number, CandidateInputForm>>({});
  const [calcLoadingId, setCalcLoadingId] = useState<number | null>(null);

  const loadCandidates = async () => {
    setIsLoading(true);
    try {
      const data = await fetchPostExitCandidates();
      setCandidates(data);
    } catch (err: any) {
      console.error('Failed to load post-exit candidates:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadCandidates();
  }, []);

  const handleOpenDemo = async () => {
    try {
      setIsLoading(true);
      const demoData = await fetchDemoPostExitPreview();
      setSelectedChartData(demoData);
      setIsChartModalOpen(true);
    } catch (err: any) {
      console.error('Failed to load demo:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenChart = async (item: PostExitCandidateItem) => {
    try {
      setLoadingChartId(item.execution_id);
      const detail = await fetchPostExitDetail(item.execution_id);
      setSelectedChartData(detail);
      setIsChartModalOpen(true);
    } catch (err: any) {
      console.error('Failed to load chart detail:', err);
      alert(err?.message || 'Failed to load chart');
    } finally {
      setLoadingChartId(null);
    }
  };

  const toggleForm = (executionId: number, item: PostExitCandidateItem) => {
    setCustomForms((prev) => {
      const curr = prev[executionId] || {
        entry: '',
        sl: '',
        tp: '',
        exitPrice: '',
        exitDate: item.exit_date || '',
        exitTime: item.exit_time || '',
        isExpanded: false,
      };
      return {
        ...prev,
        [executionId]: {
          ...curr,
          isExpanded: !curr.isExpanded,
        },
      };
    });
  };

  const updateFormField = (executionId: number, field: keyof CandidateInputForm, val: any) => {
    setCustomForms((prev) => {
      const curr = prev[executionId] || {
        entry: '',
        sl: '',
        tp: '',
        exitPrice: '',
        exitDate: '',
        exitTime: '',
        isExpanded: true,
      };
      return {
        ...prev,
        [executionId]: {
          ...curr,
          [field]: val,
          validationError: undefined,
        },
      };
    });
  };

  const handleCalculateForCandidate = async (item: PostExitCandidateItem) => {
    const f = customForms[item.execution_id] || {
      entry: '',
      sl: '',
      tp: '',
      exitPrice: '',
      exitDate: item.exit_date || '',
      exitTime: item.exit_time || '',
      isExpanded: true,
    };

    const entryVal = parseDecimal(f.entry);
    const slVal = parseDecimal(f.sl);
    const tpVal = parseDecimal(f.tp);
    const exitPriceVal = parseDecimal(f.exitPrice);
    const dateVal = f.exitDate.trim() || item.exit_date || undefined;
    const timeVal = f.exitTime.trim() || item.exit_time || undefined;

    // Strict Validation
    if (entryVal === undefined || entryVal <= 0 || slVal === undefined || slVal <= 0) {
      updateFormField(item.execution_id, 'validationError', 'Введіть коректні додатні значення Entry та Initial SL.');
      return;
    }

    if (Math.abs(entryVal - slVal) < 1e-6) {
      updateFormField(item.execution_id, 'validationError', 'Ціна входу та Initial SL не можуть збігатися (нульовий ризик).');
      return;
    }

    const isLong = item.direction.toLowerCase() === 'long';
    if (isLong && slVal >= entryVal) {
      updateFormField(item.execution_id, 'validationError', 'Для Long-позиції Initial SL має бути суворо нижче ціни входу (Entry).');
      return;
    }
    if (!isLong && slVal <= entryVal) {
      updateFormField(item.execution_id, 'validationError', 'Для Short-позиції Initial SL має бути суворо вище ціни входу (Entry).');
      return;
    }

    if (!timeVal) {
      updateFormField(item.execution_id, 'validationError', 'Вкажіть точний час закриття (exit_time у форматі HH:MM).');
      return;
    }

    try {
      setCalcLoadingId(item.execution_id);
      const result = await runPostExitAnalysis(item.execution_id, {
        entry_price: entryVal,
        initial_sl: slVal,
        planned_tp: tpVal,
        exit_price: exitPriceVal,
        exit_date: dateVal,
        exit_time: timeVal,
      });

      if (result.status === 'insufficient_data') {
        updateFormField(item.execution_id, 'validationError', result.status_reason || 'Недостатньо даних для розрахунку.');
        return;
      }

      setSelectedChartData(result);
      setIsChartModalOpen(true);
      loadCandidates();
    } catch (err: any) {
      console.error('Failed to calculate post-exit:', err);
      updateFormField(item.execution_id, 'validationError', err?.message || 'Помилка розрахунку аналізу.');
    } finally {
      setCalcLoadingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="bg-[#161719] border border-[#26282c] rounded-xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#ededed] flex items-center gap-2">
            <span>Post-Exit Intelligence</span>
            <span className="text-xs font-normal text-[#5a5d64]">/ 4h Post-Exit Price Discovery</span>
          </h2>
          <p className="text-xs text-[#8a8d93] mt-1 max-w-2xl leading-relaxed">
            Детермінований математичний аналіз поведінки ціни протягом 4 годин після виходу з позиції. Розділяє теоретичний R від входу (утримання) та фактичний рух від точки закриття.
          </p>
          <div className="flex items-center gap-3 mt-2 text-[11px] text-[#60a5fa] font-mono">
            <span>Джерело: Binance Spot · BTCUSDT · 1m</span>
            <span className="text-[#5a5d64]">•</span>
            <span>Горизонт: 4 календарні години (240 M1 свічок)</span>
          </div>
        </div>

        <button
          type="button"
          data-testid="post-exit-demo-btn"
          onClick={handleOpenDemo}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141b24] hover:bg-[#1a2533] border border-[#1e3a5f] hover:border-[#38bdf8] text-xs font-medium text-[#93c5fd] transition cursor-pointer select-none shadow-sm"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#38bdf8]" />
          <span>Переглянути інтерактивну демонстрацію</span>
        </button>
      </div>

      {/* Candidates List */}
      <div className="space-y-3">
        {isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-[#8a8d93]">
            <Loader2 className="w-5 h-5 animate-spin text-[#38bdf8]" />
            <span className="text-xs">{t('common:loading', 'Завантаження...')}</span>
          </div>
        ) : candidates.length === 0 ? (
          <div className="bg-[#161719] border border-[#26282c] rounded-xl p-8 text-center text-[#5a5d64] space-y-2">
            <LineChart className="w-8 h-8 mx-auto opacity-30 text-[#8a8d93]" />
            <p className="text-xs font-semibold text-[#8a8d93]">Угод BTCUSDT не знайдено</p>
            <p className="text-[11px] text-[#5a5d64]">
              Створіть або закрийте угоду по BTCUSDT для перегляду 4h аналізу.
            </p>
          </div>
        ) : (
          candidates.map((item) => {
            const isReady = item.status === 'ready' || item.status === 'needs_review';
            const isPending = item.status === 'pending';
            const formState = customForms[item.execution_id] || {
              entry: '',
              sl: '',
              tp: '',
              exitPrice: '',
              exitDate: item.exit_date || '',
              exitTime: item.exit_time || '',
              isExpanded: false,
            };

            return (
              <div
                key={item.execution_id}
                data-testid={`post-exit-card-${item.execution_id}`}
                className="bg-[#161719] border border-[#26282c] rounded-xl p-4 shadow-sm space-y-3 transition"
              >
                {/* Header row */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26282c]/60 pb-2.5">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-bold text-[#ededed] flex items-center gap-1.5">
                      {item.symbol} • {item.direction}
                      <span className="text-[10px] text-[#8a8d93] font-normal">#{item.execution_id}</span>
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-[#121315] border border-[#26282c] text-[#8a8d93]">
                      {item.account_name}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] font-medium text-[#fbbf24]">
                      {item.exit_reason || 'Exit'}
                    </span>
                    {item.realized_r !== null && (
                      <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${
                        item.realized_r > 0 ? 'bg-[#162319] border-[#284932] text-[#34d399]' :
                        item.realized_r < 0 ? 'bg-[#281719] border-[#4d2729] text-[#f87171]' :
                        'bg-[#121315] border-[#26282c] text-[#8a8d93]'
                      }`}>
                        {item.realized_r > 0 ? `+${item.realized_r}` : item.realized_r}R
                      </span>
                    )}
                  </div>

                  {/* Status Badge */}
                  <div>
                    {isReady ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#34d399] bg-[#162319] border border-[#284932] px-2.5 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Готово (Ready)</span>
                      </span>
                    ) : isPending ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#60a5fa] bg-[#141b24] border border-[#1e3a5f] px-2.5 py-0.5 rounded-full">
                        <Clock className="w-3 h-3" />
                        <span>Pending (4h вікно триває)</span>
                      </span>
                    ) : item.status === 'incomplete_data' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#f87171] bg-[#2a1719] border border-[#4d2729] px-2.5 py-0.5 rounded-full">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Неповні дані ринку</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#fbbf24] bg-[#28251a] border border-[#443818] px-2.5 py-0.5 rounded-full">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Недостатньо даних</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Body details */}
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2 text-[#8a8d93] text-[11px]">
                      <span>Вихід: <strong className="text-[#ededed]">{item.exit_date || 'N/A'}</strong> {item.exit_time || <span className="text-[#f87171]">(немає часу)</span>}</span>
                      <span>•</span>
                      <span>Результат: <strong className="text-[#ededed]">{item.result}</strong></span>
                    </div>

                    {/* Pre-calculated metrics if available */}
                    {isReady && item.best_r_from_entry !== undefined && item.best_r_from_entry !== null && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                        <span className="px-2 py-0.5 rounded bg-[#121315] border border-[#26282c] text-[#8a8d93]">
                          Найкращий від входу: <strong className="text-[#34d399] font-mono">+{item.best_r_from_entry}R</strong>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#121315] border border-[#26282c] text-[#8a8d93]">
                          Найгірший від входу: <strong className="text-[#f87171] font-mono">{item.worst_r_from_entry}R</strong>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#121315] border border-[#26282c] text-[#8a8d93]">
                          R @ 4h: <strong className="text-[#ededed] font-mono">{item.r_at_4h_from_entry ?? item.r_after_4h}R</strong>
                        </span>
                        {item.post_exit_mfe_r !== null && item.post_exit_mfe_r !== undefined && (
                          <span className="px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] text-[#fbbf24]">
                            MFE від виходу: <strong className="font-mono">+{item.post_exit_mfe_r}R</strong>
                          </span>
                        )}
                      </div>
                    )}

                    {isReady && item.summary_uk && (
                      <p className="text-xs text-[#bfdbfe] bg-[#141b24] border border-[#1e3a5f]/60 p-2.5 rounded-lg leading-relaxed max-w-3xl">
                        {item.summary_uk}
                      </p>
                    )}

                    {!isReady && item.status_reason && (
                      <p className="text-[11px] text-[#8a8d93] italic">
                        {item.status_reason}
                      </p>
                    )}
                  </div>

                  {/* Actions & Trigger Button */}
                  <div className="flex items-center gap-2">
                    {isReady && (
                      <button
                        type="button"
                        data-testid={`open-post-exit-chart-btn-${item.execution_id}`}
                        onClick={() => handleOpenChart(item)}
                        disabled={loadingChartId === item.execution_id}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#ededed] hover:bg-white text-[#111213] font-semibold text-xs transition cursor-pointer shadow-sm"
                      >
                        {loadingChartId === item.execution_id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <LineChart className="w-3.5 h-3.5" />
                        )}
                        <span>Графік 4h</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleForm(item.execution_id, item)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#161719] hover:bg-[#202225] border border-[#26282c] text-[#8a8d93] hover:text-[#ededed] text-xs font-medium transition cursor-pointer"
                      title="Ввести або змінити параметри для розрахунку"
                    >
                      <SlidersHorizontal className="w-3 h-3 text-[#38bdf8]" />
                      <span>{formState.isExpanded ? 'Згорнути' : 'Параметри аналізу'}</span>
                      {formState.isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  </div>
                </div>

                {/* Collapsible Manual Parameters Form */}
                {formState.isExpanded && (
                  <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3 space-y-3 mt-2">
                    <div className="flex items-center justify-between border-b border-[#1c1d20] pb-1.5 text-xs text-[#8a8d93]">
                      <span className="font-semibold text-[#ededed]">Параметри для розрахунку 4h Post-Exit аналізу:</span>
                      <span className="text-[10px] text-[#5a5d64]">* Значення не змінюють запис у БД і діють для поточного сеансу</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                      {/* Entry Price */}
                      <div>
                        <label className="block text-[10px] text-[#8a8d93] mb-1 font-medium">
                          Entry Price <span className="text-[#38bdf8]">*</span>
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="напр. 68000"
                          value={formState.entry}
                          onChange={(e) => updateFormField(item.execution_id, 'entry', e.target.value)}
                          className="w-full bg-[#161719] border border-[#26282c] rounded px-2 py-1 text-xs text-[#ededed] focus:outline-none focus:border-[#38bdf8]"
                        />
                      </div>

                      {/* Initial SL */}
                      <div>
                        <label className="block text-[10px] text-[#8a8d93] mb-1 font-medium">
                          Initial SL <span className="text-[#f87171]">*</span>
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder={item.direction.toLowerCase() === 'long' ? '< Entry' : '> Entry'}
                          value={formState.sl}
                          onChange={(e) => updateFormField(item.execution_id, 'sl', e.target.value)}
                          className="w-full bg-[#161719] border border-[#26282c] rounded px-2 py-1 text-xs text-[#ededed] focus:outline-none focus:border-[#38bdf8]"
                        />
                      </div>

                      {/* Planned TP */}
                      <div>
                        <label className="block text-[10px] text-[#8a8d93] mb-1 font-medium">
                          Planned TP <span className="text-[#5a5d64]">(опція)</span>
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="напр. 69500"
                          value={formState.tp}
                          onChange={(e) => updateFormField(item.execution_id, 'tp', e.target.value)}
                          className="w-full bg-[#161719] border border-[#26282c] rounded px-2 py-1 text-xs text-[#ededed] focus:outline-none focus:border-[#38bdf8]"
                        />
                      </div>

                      {/* Exit Price */}
                      <div>
                        <label className="block text-[10px] text-[#8a8d93] mb-1 font-medium">
                          Exit Price <span className="text-[#5a5d64]">(опція)</span>
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="напр. 68000"
                          value={formState.exitPrice}
                          onChange={(e) => updateFormField(item.execution_id, 'exitPrice', e.target.value)}
                          className="w-full bg-[#161719] border border-[#26282c] rounded px-2 py-1 text-xs text-[#ededed] focus:outline-none focus:border-[#38bdf8]"
                        />
                      </div>

                      {/* Exit Date */}
                      <div>
                        <label className="block text-[10px] text-[#8a8d93] mb-1 font-medium">
                          Exit Date <span className="text-[#8a8d93]">*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="YYYY-MM-DD"
                          value={formState.exitDate}
                          onChange={(e) => updateFormField(item.execution_id, 'exitDate', e.target.value)}
                          className="w-full bg-[#161719] border border-[#26282c] rounded px-2 py-1 text-xs text-[#ededed] focus:outline-none focus:border-[#38bdf8]"
                        />
                      </div>

                      {/* Exit Time */}
                      <div>
                        <label className="block text-[10px] text-[#8a8d93] mb-1 font-medium">
                          Exit Time <span className="text-[#8a8d93]">*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="HH:MM"
                          value={formState.exitTime}
                          onChange={(e) => updateFormField(item.execution_id, 'exitTime', e.target.value)}
                          className="w-full bg-[#161719] border border-[#26282c] rounded px-2 py-1 text-xs text-[#ededed] focus:outline-none focus:border-[#38bdf8]"
                        />
                      </div>
                    </div>

                    {formState.validationError && (
                      <p className="text-[11px] text-[#f87171] bg-[#281719] border border-[#4d2729] px-2 py-1 rounded">
                        {formState.validationError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#1c1d20]">
                      <button
                        type="button"
                        onClick={() => handleCalculateForCandidate(item)}
                        disabled={calcLoadingId === item.execution_id}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-medium text-xs transition cursor-pointer shadow-sm"
                      >
                        {calcLoadingId === item.execution_id ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Розрахунок...</span>
                          </>
                        ) : (
                          <span>Розрахувати 4h аналіз</span>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Chart Modal */}
      {selectedChartData && (
        <PostExitChartModal
          isOpen={isChartModalOpen}
          onClose={() => {
            setIsChartModalOpen(false);
            setSelectedChartData(null);
          }}
          data={selectedChartData}
        />
      )}
    </div>
  );
};
