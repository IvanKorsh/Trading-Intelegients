import React from 'react';
import { useTranslation } from 'react-i18next';
import { X, Info, AlertTriangle, Calendar, ShieldCheck, LineChart } from 'lucide-react';
import type { SampleInfo } from '../../../api/analytics';

interface HistoricalDataNoticeModalProps {
  isOpen: boolean;
  onClose: () => void;
  sample?: SampleInfo | null;
}

export const HistoricalDataNoticeModal: React.FC<HistoricalDataNoticeModalProps> = ({
  isOpen,
  onClose,
  sample,
}) => {
  const { t } = useTranslation(['analytics']);
  if (!isOpen) return null;

  const fallbackCount = sample?.with_fallback_date ?? 0;
  const actualExitCount = sample?.with_actual_exit_date ?? 0;
  const excludedNoDate = sample?.excluded_no_date ?? 0;
  const excludedNullR = sample?.excluded_null_r ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-[#161719] border border-[#26282c] rounded-xl max-w-lg w-full p-5 sm:p-6 text-[#ededed] shadow-2xl relative space-y-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-labelledby="historical-modal-title"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#26282c] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#141b24] border border-[#1e3a5f] flex items-center justify-center text-[#60a5fa]">
              <Info className="w-4 h-4" />
            </div>
            <div>
              <h3 id="historical-modal-title" className="text-sm font-semibold text-[#ededed]">
                {t('analytics:notice.modal_title')}
              </h3>
              <p className="text-[11px] text-[#8a8d93]">
                {t('analytics:notice.modal_subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#26282c] transition"
            aria-label="Закрити"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Section 1: Date Fallback */}
        <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3.5 space-y-2 text-xs">
          <div className="flex items-center justify-between text-[#ededed]">
            <span className="font-semibold flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#60a5fa]" />
              {t('analytics:notice.chronology_title')}
            </span>
            <span className="font-mono text-[11px] text-[#60a5fa] bg-[#141b24] px-2 py-0.5 rounded border border-[#1e3a5f]">
              {t('analytics:notice.fallback_count_badge', { count: fallbackCount })}
            </span>
          </div>

          <p className="text-[#8a8d93] leading-relaxed text-[11px]">
            {t('analytics:notice.chronology_desc')}
          </p>

          <div className="pt-2 border-t border-[#1e2023] grid grid-cols-2 gap-2 font-mono text-[11px]">
            <div className="bg-[#161719] p-2 rounded border border-[#26282c]">
              <span className="text-[10px] text-[#5a5d64] block font-sans">{t('analytics:notice.actual_exit_label')}</span>
              <strong className="text-[#34d399]">{actualExitCount}</strong> {t('analytics:notice.actual_exit_val', { count: '' }).trim()}
            </div>
            <div className="bg-[#161719] p-2 rounded border border-[#26282c]">
              <span className="text-[10px] text-[#5a5d64] block font-sans">{t('analytics:notice.fallback_date_label')}</span>
              <strong className="text-[#60a5fa]">{fallbackCount}</strong> {t('analytics:notice.fallback_date_val', { count: '' }).trim()}
            </div>
          </div>
        </div>

        {/* Content Section 2: Execution Metrics Methodology */}
        <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3.5 space-y-1.5 text-xs">
          <div className="flex items-center gap-1.5 text-[#ededed] font-semibold">
            <LineChart className="w-3.5 h-3.5 text-[#34d399]" />
            <span>{t('analytics:notice.methodology_title')}</span>
          </div>
          <p className="text-[#8a8d93] leading-relaxed text-[11px]">
            {t('analytics:notice.methodology_desc')}
          </p>
        </div>

        {/* Content Section 2: Missing Date Warning (if any) */}
        {excludedNoDate > 0 && (
          <div className="bg-[#1e1c14] border border-[#443818] rounded-lg p-3 text-xs text-[#fbbf24] space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{t('analytics:notice.missing_alert_title', { count: excludedNoDate })}</span>
            </div>
            <p className="text-[11px] text-[#fbbf24]/80 leading-relaxed">
              {t('analytics:notice.missing_alert_desc', { count: excludedNoDate })}
            </p>
          </div>
        )}

        {/* Content Section 3: Financial Completeness */}
        <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#34d399]" />
            <span className="text-[#ededed] font-medium text-[11px]">
              {t('analytics:notice.completeness_title')}
            </span>
          </div>
          {excludedNullR === 0 ? (
            <span className="text-[10px] font-mono text-[#34d399] bg-[#142318] px-2 py-0.5 rounded border border-[#284932]">
              {t('analytics:notice.completeness_full')}
            </span>
          ) : (
            <span className="text-[10px] font-mono text-[#fbbf24] bg-[#292212] px-2 py-0.5 rounded border border-[#443818]">
              {t('analytics:notice.completeness_missing', { count: excludedNullR })}
            </span>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg text-xs font-medium bg-[#ededed] text-[#111213] hover:bg-white transition cursor-pointer select-none"
          >
            {t('analytics:notice.understand_btn')}
          </button>
        </div>
      </div>
    </div>
  );
};
