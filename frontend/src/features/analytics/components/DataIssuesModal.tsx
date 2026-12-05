import React from 'react';
import { useTranslation } from 'react-i18next';
import { X, AlertCircle, AlertTriangle, ArrowRight, RefreshCw, PenTool, ExternalLink } from 'lucide-react';
import type { DataIssueExecution } from '../../../api/analytics';

interface DataIssuesModalProps {
  isOpen: boolean;
  onClose: () => void;
  issues: DataIssueExecution[];
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onFix: (ideaId: number, executionId: number) => void;
  accountName?: string;
  tradeSource?: string;
}

export const DataIssuesModal: React.FC<DataIssuesModalProps> = ({
  isOpen,
  onClose,
  issues,
  isLoading,
  error,
  onRetry,
  onFix,
  accountName = 'All Accounts',
  tradeSource = 'all',
}) => {
  const { t } = useTranslation(['analytics', 'common']);
  if (!isOpen) return null;

  const sourceLabel =
    tradeSource === 'native'
      ? 'Native Trades'
      : tradeSource === 'imported'
      ? 'Imported (Notion)'
      : 'All Sources';

  const formatResultBadge = (result?: string | null, r?: number | null) => {
    const rStr = r !== undefined && r !== null ? (r > 0 ? `+${r}R` : `${r}R`) : '';
    const resText = result || 'Unknown';
    if (result === 'Win') {
      return (
        <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-[#132317] text-[#34d399] border border-[#23452b]">
          {resText} {rStr ? `(${rStr})` : ''}
        </span>
      );
    }
    if (result === 'Lose') {
      return (
        <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-[#2a1417] text-[#f87171] border border-[#52242a]">
          {resText} {rStr ? `(${rStr})` : ''}
        </span>
      );
    }
    return (
      <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-[#1e1c14] text-[#fbbf24] border border-[#443818]">
        {resText} {rStr ? `(${rStr})` : ''}
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-[#161719] border border-[#26282c] rounded-xl max-w-lg w-full p-5 sm:p-6 text-[#ededed] shadow-2xl relative space-y-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-labelledby="data-issues-modal-title"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#26282c] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#1f1e16] border border-[#443818] flex items-center justify-center text-[#fbbf24]">
              <AlertCircle className="w-4 h-4" />
            </div>
            <div>
              <h3 id="data-issues-modal-title" className="text-sm font-semibold text-[#ededed]">
                {t('analytics:data_issues.modal_title')}
              </h3>
              <p className="text-[11px] text-[#8a8d93]">
                {t('analytics:data_issues.modal_subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#26282c] transition cursor-pointer"
            aria-label="Закрити"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scope Note */}
        <div className="text-[11px] text-[#8a8d93] bg-[#121315] border border-[#26282c] rounded-lg px-3 py-2">
          {t('analytics:data_issues.scope_note', { account: accountName, source: sourceLabel })}
        </div>

        {/* Content Body */}
        {error ? (
          /* Error State */
          <div className="bg-[#241416] border border-[#4d2729] rounded-lg p-4 space-y-2 text-center">
            <AlertTriangle className="w-6 h-6 text-[#f87171] mx-auto" />
            <h4 className="text-xs font-semibold text-[#ededed]">
              {t('analytics:data_issues.error_title')}
            </h4>
            <p className="text-[11px] text-[#f87171]/90">
              {error || t('analytics:data_issues.error_desc')}
            </p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#1c1d20] hover:bg-[#26282c] text-[#ededed] border border-[#3e4147] transition cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{t('analytics:data_issues.retry_btn')}</span>
              </button>
            )}
          </div>
        ) : issues.length === 0 ? (
          /* Zero Issues State */
          <div className="bg-[#121315] border border-[#26282c] rounded-lg p-6 text-center space-y-1.5">
            <div className="text-emerald-400 font-semibold text-xs">
              {t('analytics:data_issues.no_issues_title')}
            </div>
            <p className="text-[11px] text-[#8a8d93]">
              {t('analytics:data_issues.no_issues_desc')}
            </p>
          </div>
        ) : (
          /* Actionable Issues List */
          <div className="space-y-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#ededed]">
                  {t('analytics:data_issues.undated_count_title', { count: issues.length })}
                </span>
                <span className="text-[10px] font-mono text-[#fbbf24] bg-[#1e1c14] px-2 py-0.5 rounded border border-[#443818]">
                  {issues.length}
                </span>
              </div>
              <p className="text-[11px] text-[#8a8d93] leading-relaxed">
                {t('analytics:data_issues.undated_count_desc')}
              </p>
            </div>

            <div className="space-y-2 max-h-[45vh] overflow-y-auto pr-1">
              {issues.map((item) => (
                <div
                  key={item.id}
                  data-testid={`data-issue-item-${item.id}`}
                  className="bg-[#121315] border border-[#26282c] hover:border-[#383b42] rounded-lg p-3 transition space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#ededed]">
                      <strong className="font-semibold">{item.instrument || 'Unknown Symbol'}</strong>
                      <span className="text-[#5a5d64]">•</span>
                      <span className="text-[#8a8d93]">{item.account_name || 'Account'}</span>
                      <span className="text-[#5a5d64]">•</span>
                      <span className="font-mono text-[#8a8d93]">Execution #{item.id}</span>
                      {item.direction && (
                        <span
                          className={`text-[10px] font-medium px-1.5 py-0.2 rounded border ${
                            item.direction === 'Long'
                              ? 'bg-[#132317] text-[#34d399] border-[#23452b]'
                              : 'bg-[#2a1417] text-[#f87171] border-[#52242a]'
                          }`}
                        >
                          {item.direction}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#1e2023]">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-[#8a8d93]">Результат:</span>
                      {formatResultBadge(item.result, item.realized_r)}
                      {item.entry_date && (
                        <span className="text-[10px] text-[#5a5d64] hidden sm:inline">
                          Вхід: {item.entry_date}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid={`fix-issue-btn-${item.id}`}
                      onClick={() => {
                        onClose();
                        onFix(item.idea_id, item.id);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-semibold bg-[#202226] hover:bg-[#ededed] text-[#ededed] hover:text-[#111213] border border-[#3e4147] hover:border-white transition cursor-pointer shadow-xs select-none"
                      title={t('analytics:data_issues.fix_tooltip')}
                    >
                      <PenTool className="w-3 h-3" />
                      <span>{t('analytics:data_issues.fix_btn')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Safety Note & Footer */}
        <div className="pt-2 border-t border-[#26282c] flex items-center justify-between gap-3">
          <p className="text-[10px] text-[#5a5d64] max-w-xs leading-normal">
            {t('analytics:data_issues.safe_note')}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-medium bg-[#1c1d20] hover:bg-[#26282c] text-[#ededed] border border-[#26282c] transition cursor-pointer select-none"
          >
            {t('analytics:data_issues.close_btn')}
          </button>
        </div>
      </div>
    </div>
  );
};
