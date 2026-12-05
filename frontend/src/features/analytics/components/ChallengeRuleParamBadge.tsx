import React from 'react';
import type { RuleParameterValue } from '../../../types/challengeRules';
import { HelpCircle, Infinity, Check, X, Minus } from 'lucide-react';

interface ChallengeRuleParamBadgeProps {
  paramKey: string;
  value?: RuleParameterValue | null;
  unit?: string;
  label?: string;
  isOverridden?: boolean;
}

export const ChallengeRuleParamBadge: React.FC<ChallengeRuleParamBadgeProps> = ({
  paramKey,
  value,
  unit = '',
  isOverridden = false,
}) => {
  if (!value) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#121315] text-[#5a5d64] border border-[#26282c] text-xs font-mono">
        <Minus className="w-3 h-3 text-[#5a5d64]" /> N/A
      </span>
    );
  }

  // 1. Unlimited
  if (value.state === 'unlimited') {
    return (
      <span className="inline-flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded bg-[#162319] text-[#34d399] border border-[#284932] text-[11px] font-medium min-w-0 max-w-full">
        <Infinity className="w-3.5 h-3.5 shrink-0" />
        <span>Без обмежень</span>
        {isOverridden && <span className="text-[10px] text-[#fbbf24] font-normal shrink-0">(кастом)</span>}
      </span>
    );
  }

  // 2. Unknown (Never show 0%)
  if (value.state === 'unknown') {
    return (
      <span
        title="Параметр не вказаний або не підтверджений офіційними умовами"
        className="inline-flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded bg-[#1e1c14] text-[#fbbf24] border border-[#443818] text-[11px] font-medium min-w-0 max-w-full"
      >
        <HelpCircle className="w-3 h-3 shrink-0 text-[#fbbf24]" />
        <span>Невідомо</span>
        {isOverridden && <span className="text-[10px] text-[#fbbf24] font-normal shrink-0">(кастом)</span>}
      </span>
    );
  }

  // 3. Not applicable
  if (value.state === 'not_applicable') {
    return (
      <span className="inline-flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded bg-[#121315] text-[#5a5d64] border border-[#26282c] text-[11px] font-mono min-w-0 max-w-full">
        <span>N/A</span>
        {isOverridden && <span className="text-[10px] text-[#fbbf24] font-normal shrink-0 font-sans">(кастом)</span>}
      </span>
    );
  }

  // 4. Known value
  if (value.boolean_value !== undefined && value.boolean_value !== null) {
    return (
      <span
        className={`inline-flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-medium min-w-0 max-w-full ${
          value.boolean_value
            ? 'bg-[#162319] text-[#34d399] border-[#284932]'
            : 'bg-[#281719] text-[#f87171] border-[#4d2729]'
        }`}
      >
        {value.boolean_value ? (
          <>
            <Check className="w-3 h-3 shrink-0" /> <span>Дозволено</span>
          </>
        ) : (
          <>
            <X className="w-3 h-3 shrink-0" /> <span>Заборонено</span>
          </>
        )}
        {isOverridden && <span className="text-[10px] text-[#fbbf24] font-normal shrink-0 font-sans">(кастом)</span>}
      </span>
    );
  }

  if (value.numeric_value !== undefined && value.numeric_value !== null) {
    const defaultUnit =
      unit ||
      (paramKey.includes('pct')
        ? '%'
        : paramKey.includes('amount')
        ? '$'
        : paramKey.includes('days')
        ? ' дн.'
        : '');

    return (
      <span className="inline-flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded bg-[#121315] text-[#ededed] border border-[#26282c] text-[11px] font-mono font-semibold min-w-0 max-w-full">
        <span>{value.numeric_value}{defaultUnit}</span>
        {isOverridden && <span className="text-[10px] text-[#fbbf24] font-normal font-sans shrink-0">(кастом)</span>}
      </span>
    );
  }

  if (value.text_value) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded bg-[#121315] text-[#ededed] border border-[#26282c] text-[11px] font-sans min-w-0 max-w-full truncate">
        <span className="truncate">{value.text_value}</span>
        {isOverridden && <span className="text-[10px] text-[#fbbf24] font-normal shrink-0">(кастом)</span>}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#121315] text-[#5a5d64] border border-[#26282c] text-[11px] font-mono">
      N/A
    </span>
  );
};
