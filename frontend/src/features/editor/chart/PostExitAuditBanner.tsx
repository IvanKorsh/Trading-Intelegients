import React from 'react';
import { ShieldAlert, ShieldCheck, X } from 'lucide-react';
import type { PostExitAuditResult } from './chartTypes';

interface PostExitAuditBannerProps {
  auditResult: PostExitAuditResult;
  onClose: () => void;
}

export const PostExitAuditBanner: React.FC<PostExitAuditBannerProps> = ({
  auditResult,
  onClose,
}) => {
  return (
    <div
      data-testid="post-exit-audit-panel"
      className={`px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs transition-colors ${
        auditResult.status_level === 'danger'
          ? 'bg-[#261214] border-[#4d1f23] text-[#fca5a5]'
          : auditResult.status_level === 'success'
          ? 'bg-[#102319] border-[#1b4329] text-[#86efac]'
          : 'bg-[#141d2b] border-[#22354d] text-[#93c5fd]'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {auditResult.status_level === 'danger' ? (
          <ShieldAlert className="w-4 h-4 text-[#f87171] shrink-0" />
        ) : (
          <ShieldCheck className="w-4 h-4 text-[#4ade80] shrink-0" />
        )}
        <div className="min-w-0">
          <span className="font-bold uppercase tracking-wide mr-1.5 text-[11px]">
            {auditResult.badge_text}:
          </span>
          <span className="text-[11px] font-medium opacity-95">{auditResult.headline}</span>
          <p className="text-[10px] opacity-75 mt-0.5">{auditResult.recommendation}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <span
          className="hidden sm:inline-flex items-center gap-1 font-mono text-[9px] bg-emerald-950/60 text-emerald-300 px-1.5 py-0.5 rounded border border-emerald-600/30"
          title="Результат збережено в базі даних і буде завантажено автоматично"
        >
          💾 В базі
        </span>
        <span className="font-mono text-[10px] bg-black/30 px-2 py-0.5 rounded border border-white/10">
          Макс. рух: <b>+{auditResult.favorable_r}R</b>
        </span>
        <button
          type="button"
          onClick={onClose}
          className="opacity-60 hover:opacity-100 text-xs p-0.5 cursor-pointer"
          title="Приховати звіт"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
