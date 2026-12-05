import React from 'react';
import { HelpCircle } from 'lucide-react';

interface KpiCardProps {
  label: string;
  value: string | number;
  subValue?: string;
  statusColor?: 'emerald' | 'rose' | 'amber' | 'slate' | 'purple' | 'cyan';
  formula: string;
  sampleSize: string;
  explanation?: string;
  badge?: string;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  subValue,
  statusColor = 'slate',
  formula,
  sampleSize,
  explanation,
  badge,
}) => {
  const valueColorMap = {
    emerald: 'text-[#34d399]',
    rose: 'text-[#f87171]',
    amber: 'text-[#fbbf24]',
    purple: 'text-[#ededed]',
    cyan: 'text-[#ededed]',
    slate: 'text-[#ededed]',
  };

  const badgeColorMap = {
    emerald: 'bg-[#162319] text-[#34d399] border-[#284932]',
    rose: 'bg-[#281719] text-[#f87171] border-[#4d2729]',
    amber: 'bg-[#1e1c14] text-[#fbbf24] border-[#443818]',
    purple: 'bg-[#121315] text-[#8a8d93] border-[#26282c]',
    cyan: 'bg-[#121315] text-[#8a8d93] border-[#26282c]',
    slate: 'bg-[#121315] text-[#8a8d93] border-[#26282c]',
  };

  return (
    <div
      className="relative group rounded-lg border border-[#26282c] bg-[#161719] p-3.5 transition-all duration-150 hover:border-[#3e4147]"
    >
      <div className="flex items-center justify-between gap-1 mb-1.5">
        <span className="text-[11px] font-semibold text-[#8a8d93] uppercase tracking-wider">
          {label}
        </span>
        <div className="relative">
          <HelpCircle className="w-3.5 h-3.5 text-[#5a5d64] hover:text-[#8a8d93] cursor-help transition" />
          
          {/* Tooltip on hover */}
          <div className="pointer-events-none absolute right-0 top-6 z-50 w-64 rounded-lg bg-[#121315] border border-[#26282c] p-3 shadow-xl opacity-0 scale-95 group-hover:opacity-100 group-hover:scale-100 transition-all duration-150 text-xs">
            <div className="font-semibold text-[#ededed] mb-1 border-b border-[#26282c] pb-1">
              {label}
            </div>
            <div className="text-[#8a8d93] text-[11px] mb-2 leading-relaxed">
              <span className="text-[#ededed] font-medium">Формула:</span> {formula}
            </div>
            <div className="text-[#8a8d93] text-[11px] mb-1.5">
              <span className="text-[#ededed] font-medium">Вибірка:</span> {sampleSize}
            </div>
            {explanation && (
              <div className="text-[#fbbf24] text-[10px] leading-tight bg-[#1e1c14] border border-[#443818] rounded p-1.5 mt-2">
                {explanation}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <div className={`text-2xl font-bold tracking-tight ${valueColorMap[statusColor]}`}>
          {value}
        </div>
        {badge && (
          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${badgeColorMap[statusColor]}`}
          >
            {badge}
          </span>
        )}
      </div>

      {subValue && (
        <div className="text-[11px] font-normal text-[#8a8d93] mt-1">
          {subValue}
        </div>
      )}
    </div>
  );
};
