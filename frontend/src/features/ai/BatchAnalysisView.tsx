import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  Play,
  RotateCcw,
  Clock,
  Coins,
  ShieldAlert,
  Loader2,
  ChevronDown
} from 'lucide-react';
import {
  aiApi,
  type ContinuousQueueResponse,
  type BatchAnalysisResponse,
  type ContinuousProfileResponse
} from '../../api/ai';

interface BatchAnalysisViewProps {
  queueData: ContinuousQueueResponse | null;
  profile: ContinuousProfileResponse | null;
  loading: boolean;
  onRefresh: () => void;
  onOpenTrade?: (ideaId: number) => void;
  tradeSource?: string;
}

export const BatchAnalysisView: React.FC<BatchAnalysisViewProps> = ({
  queueData,
  profile,
  loading,
  onRefresh,
  onOpenTrade,
  tradeSource,
}) => {
  const { t, i18n } = useTranslation(['ai', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');

  const [batchSize, setBatchSize] = useState<number>(10);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState<boolean>(false);
  const [batchRunning, setBatchRunning] = useState<boolean>(false);
  const [batchResult, setBatchResult] = useState<BatchAnalysisResponse | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);

  const pendingCount = queueData?.pending_count || 0;
  const itemsToProcessCount = Math.min(pendingCount, batchSize);
  const estimatedTokensForBatch = itemsToProcessCount * 750;
  const estimatedCostForBatch = (estimatedTokensForBatch / 1_000_000) * 0.35;

  const handleStartBatch = async () => {
    setIsConfirmModalOpen(false);
    setBatchRunning(true);
    setBatchError(null);
    setBatchResult(null);

    try {
      const res = await aiApi.runBatchAnalysis({
        batch_size: batchSize,
        user_confirmed_cost: true,
        trade_source: tradeSource,
        language: isEn ? 'en' : 'uk',
      });
      setBatchResult(res);
      onRefresh();
    } catch (err: any) {
      setBatchError(err?.message || 'Помилка виконання пакетного аналізу');
    } finally {
      setBatchRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Queue Status Header */}
      <div className="bg-[#141517] border border-[#26282c] rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-[#ededed]">
                Пакетний аналіз журналу угод (Batch Analysis)
              </h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
                Incremental Engine
              </span>
            </div>
            <p className="text-xs text-[#8a8d93] mt-1 max-w-2xl">
              Система автоматично виявляє нові угоди та відстежує зміни в існуючих через SHA-256 відбитки.
              Аналізуються лише незмінені нові або відредаговані записи, захищаючи від повторних витрат.
            </p>
          </div>

          <button
            onClick={onRefresh}
            disabled={loading || batchRunning}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#8a8d93] hover:text-[#ededed] bg-[#1a1b1e] border border-[#26282c] transition inline-flex items-center gap-1.5 self-start md:self-auto"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Оновити чергу
          </button>
        </div>

        {/* Queue Stats Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#202226]">
          <div className="p-3 rounded-lg bg-[#111213] border border-[#202226]">
            <span className="text-[11px] text-[#8a8d93] block">Усього угод у журналі</span>
            <span className="text-lg font-bold font-mono text-[#ededed]">{queueData?.total_journal_trades || 0}</span>
          </div>

          <div className="p-3 rounded-lg bg-[#111213] border border-[#202226]">
            <span className="text-[11px] text-[#8a8d93] block">Актуальні (Up to date)</span>
            <span className="text-lg font-bold font-mono text-emerald-400">{queueData?.up_to_date_count || 0}</span>
          </div>

          <div className="p-3 rounded-lg bg-[#111213] border border-[#202226]">
            <span className="text-[11px] text-[#8a8d93] block">Нові для аналізу</span>
            <span className="text-lg font-bold font-mono text-blue-400">{queueData?.new_count || 0}</span>
          </div>

          <div className="p-3 rounded-lg bg-[#111213] border border-[#202226]">
            <span className="text-[11px] text-[#8a8d93] block">Змінені (Stale)</span>
            <span className="text-lg font-bold font-mono text-amber-400">{queueData?.modified_count || 0}</span>
          </div>
        </div>
      </div>

      {/* Launch Control & Token Estimate Card */}
      <div className="bg-[#18191c] border border-blue-500/25 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#ededed] flex items-center gap-2">
              <Coins className="w-4 h-4 text-blue-400" />
              Кошторис токенів та налаштування пакета
            </h4>
            <p className="text-xs text-[#a0a3a9]">
              {pendingCount === 0 ? (
                <span className="text-emerald-400 font-medium">Всі угоди вже проаналізовані. Черга порожня.</span>
              ) : (
                <span>
                  У черзі <strong className="text-[#ededed] font-mono">{pendingCount}</strong> угод. Буде проаналізовано до{' '}
                  <strong className="text-[#ededed] font-mono">{itemsToProcessCount}</strong> у цьому пакеті.
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs text-[#8a8d93]">
              <span>Розмір пакета:</span>
              <div className="relative">
                <select
                  value={batchSize}
                  onChange={(e) => setBatchSize(Number(e.target.value))}
                  disabled={batchRunning}
                  className="appearance-none bg-[#111213] border border-[#26282c] rounded-md pl-2 pr-6 py-1 text-xs text-[#ededed] font-mono cursor-pointer"
                >
                  <option value={5} className="bg-[#121316] text-[#ededed]">5 угод</option>
                  <option value={10} className="bg-[#121316] text-[#ededed]">10 угод (рекомендовано)</option>
                  <option value={20} className="bg-[#121316] text-[#ededed]">20 угод</option>
                </select>
                <div className="pointer-events-none absolute right-1.5 inset-y-0 flex items-center text-[#71717a]">
                  <ChevronDown className="w-3 h-3" />
                </div>
              </div>
            </div>

            <button
              data-testid="start-batch-analysis-btn"
              onClick={() => setIsConfirmModalOpen(true)}
              disabled={pendingCount === 0 || batchRunning}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 transition inline-flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
            >
              {batchRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Обробка пакета...</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Розпочати пакетний аналіз</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Estimate Details */}
        {pendingCount > 0 && (
          <div className="bg-[#111213] border border-[#23252a] rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
            <div className="flex items-center gap-4 text-[#8a8d93]">
              <span>Орієнтовно токенів: <strong className="text-zinc-200">~{estimatedTokensForBatch.toLocaleString()}</strong></span>
              <span>Орієнтовна вартість: <strong className="text-emerald-400 font-bold">${estimatedCostForBatch.toFixed(5)}</strong></span>
            </div>
            <div className="text-[11px] text-[#71747a]">
              Ціна розраховується за тарифом активної моделі
            </div>
          </div>
        )}

        {/* Result & Progress Notice */}
        {batchRunning && (
          <div className="p-3 bg-blue-500/10 border border-blue-500/20 rounded-lg text-xs text-blue-300 flex items-center gap-2.5">
            <Loader2 className="w-4 h-4 animate-spin shrink-0 text-blue-400" />
            <span>Пакет обробляється... Результати кожного завершеного запису зберігаються автоматично.</span>
          </div>
        )}

        {batchResult && (
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-xs text-emerald-300 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Пакетний аналіз успішно завершено!</div>
              <div className="text-[11px] text-emerald-400/90 mt-0.5">
                Проаналізовано: <strong className="font-mono">{batchResult.processed_count}</strong> ідей (виконань: {batchResult.executions_count}), використано токенів: {batchResult.tokens_used.toLocaleString()} (${batchResult.cost_usd.toFixed(5)}).
              </div>
            </div>
          </div>
        )}

        {batchError && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-lg text-xs text-rose-300 flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{batchError}</span>
          </div>
        )}
      </div>

      {/* Queue Items Table */}
      <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-[#202226] pb-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#ededed]">
            Черга обробки угод ({queueData?.queue?.length || 0})
          </h4>
          <span className="text-[10px] text-[#8a8d93]">Статус за SHA-256 fingerprint</span>
        </div>

        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#202226] text-[#8a8d93] text-[11px] font-mono uppercase sticky top-0 bg-[#141517]">
                <th className="py-2 px-3">Idea ID</th>
                <th className="py-2 px-3">Інструмент</th>
                <th className="py-2 px-3">Виконань</th>
                <th className="py-2 px-3">Статус черги</th>
                <th className="py-2 px-3">Останній аналіз</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1e2024] font-mono text-[11px]">
              {queueData?.queue?.map((item) => (
                <tr key={item.idea_id} className="hover:bg-[#1a1b1e] transition">
                  <td className="py-2 px-3 font-semibold text-blue-400">
                    <button
                      onClick={() => onOpenTrade && onOpenTrade(item.idea_id)}
                      className="hover:underline flex items-center gap-1"
                    >
                      #{item.idea_id}
                    </button>
                  </td>
                  <td className="py-2 px-3 text-[#ededed]">{item.instrument}</td>
                  <td className="py-2 px-3">{item.executions_count}</td>
                  <td className="py-2 px-3">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                      item.status === 'NEW'
                        ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                        : item.status === 'MODIFIED'
                        ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                        : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    }`}>
                      {item.status === 'NEW' ? 'Нова' : item.status === 'MODIFIED' ? 'Змінено' : 'Актуальна'}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-[#71747a]">
                    {item.last_analyzed_at
                      ? new Date(item.last_analyzed_at).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Batch Runs History */}
      {profile?.runs_history && profile.runs_history.length > 0 && (
        <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#202226] pb-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#ededed] flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-zinc-400" />
              Історія пакетних запусків ({profile.runs_history.length})
            </h4>
            <span className="text-[10px] text-[#8a8d93]">Останні прогони</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#202226] text-[#8a8d93] text-[11px] font-mono uppercase">
                  <th className="py-2 px-3">Час</th>
                  <th className="py-2 px-3">Модель</th>
                  <th className="py-2 px-3">Угод / Виконань</th>
                  <th className="py-2 px-3">Токени</th>
                  <th className="py-2 px-3">Витрати</th>
                  <th className="py-2 px-3">Статус</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1e2024] font-mono text-[11px]">
                {profile.runs_history.map((run, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-3 text-[#ededed]">
                      {new Date(run.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="py-2 px-3 text-blue-400">{run.model}</td>
                    <td className="py-2 px-3">{run.ideas_count} / {run.executions_count}</td>
                    <td className="py-2 px-3">{run.tokens_used.toLocaleString()}</td>
                    <td className="py-2 px-3 text-emerald-400">${run.cost_usd.toFixed(5)}</td>
                    <td className="py-2 px-3">
                      <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                        {run.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {isConfirmModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141517] border border-[#2d3036] rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-[#ededed]">
                  Підтвердження пакетного аналізу
                </h4>
                <p className="text-xs text-[#a0a3a9] mt-1 leading-relaxed">
                  Буде виконано запит до AI-провайдера для аналізу <strong className="text-[#ededed] font-mono">{itemsToProcessCount}</strong> угод.
                </p>
              </div>
            </div>

            <div className="bg-[#18191c] border border-[#26282c] rounded-lg p-3 text-xs space-y-1.5 font-mono">
              <div className="flex justify-between text-[#8a8d93]">
                <span>Кількість угод:</span>
                <span className="text-[#ededed] font-semibold">{itemsToProcessCount}</span>
              </div>
              <div className="flex justify-between text-[#8a8d93]">
                <span>Орієнтовно токенів:</span>
                <span className="text-[#ededed]">~{estimatedTokensForBatch.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-[#8a8d93]">
                <span>Орієнтовна вартість:</span>
                <span className="text-emerald-400 font-semibold">${estimatedCostForBatch.toFixed(5)}</span>
              </div>
            </div>

            <p className="text-[11px] text-[#71747a] leading-relaxed">
              * Фінансові метрики будуть розраховані 100% безкоштовно та детерміновано через Analytics Engine. Ви платите лише за інтерпретацію та формування поведінкового профілю.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#202226]">
              <button
                type="button"
                onClick={() => setIsConfirmModalOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#8a8d93] hover:text-[#ededed] transition"
              >
                Скасувати
              </button>
              <button
                data-testid="confirm-batch-modal-btn"
                type="button"
                onClick={handleStartBatch}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition shadow-sm"
              >
                Підтверджую, запустити
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
