import React from 'react';
import { PlusCircle, Shield, UserPlus } from 'lucide-react';
import type { ExecutionFormItem, Account } from '../../../types/trade';
import { MidnightExecutionCard } from './MidnightExecutionCard';
import { getLocalTodayDateString, getLocalNowTimeString } from '../../../utils/dateTime';

interface MidnightExecutionsSectionProps {
  executions: ExecutionFormItem[];
  accounts: Account[];
  draftId?: string;
  instrument?: string;
  activeExecIndex?: number;
  onSelectActiveExec?: (idx: number) => void;
  onChange: (updated: ExecutionFormItem[]) => void;
  onCreateAccount?: () => void;
  onImageClick?: (url: string, filename: string) => void;
}

export const MidnightExecutionsSection: React.FC<MidnightExecutionsSectionProps> = ({
  executions,
  accounts,
  draftId,
  instrument,
  activeExecIndex,
  onSelectActiveExec,
  onChange,
  onCreateAccount,
  onImageClick,
}) => {
  const handleUpdateExecution = (idx: number, updatedItem: ExecutionFormItem) => {
    const next = [...executions];
    next[idx] = updatedItem;
    onChange(next);
  };

  const handleRemoveExecution = (idx: number) => {
    onChange(executions.filter((_, i) => i !== idx));
  };

  const handleAddExecution = () => {
    const activeAccounts = accounts.filter((a) => a.is_active !== false);
    const pool = activeAccounts.length > 0 ? activeAccounts : accounts;
    const usedIds = new Set(executions.map((e) => e.account_id));
    const nextAcc = pool.find((a) => !usedIds.has(a.id)) || pool[0];
    const first = executions[0];

    const newItem: ExecutionFormItem = {
      account_id: nextAcc ? nextAcc.id : 1,
      direction: first ? first.direction : 'Long',
      entry_date: first ? first.entry_date : getLocalTodayDateString(),
      entry_time: first ? first.entry_time : getLocalNowTimeString(),
      timezone: first ? first.timezone : 'Europe/Kyiv',
      entry_time_source: first ? first.entry_time_source : 'auto',
      actual_risk_pct: nextAcc ? nextAcc.default_risk_pct : 1.0,
      planned_rr: first ? first.planned_rr : undefined,
      target_pct: first ? first.target_pct : undefined,
      entry_price: first ? first.entry_price : undefined,
      sl_price: first ? first.sl_price : undefined,
      tp_price: first ? first.tp_price : undefined,
      realized_r: undefined,
      result: 'Unspecified',
      discipline_entry: first ? first.discipline_entry : 'followed',
      discipline_management: first ? first.discipline_management : 'followed',
      discipline_exit: first ? first.discipline_exit : 'followed',
      management_tags: first ? [...(first.management_tags || [])] : [],
    };

    const nextList = [...executions, newItem];
    onChange(nextList);
    onSelectActiveExec?.(nextList.length - 1);
  };

  return (
    <div className="liquid-glass rounded-xl p-3 sm:p-3.5 border border-slate-700/60 shadow-lg space-y-2.5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2 border-b border-slate-800/70">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-emerald-400" />
          <h2 className="text-xs font-bold text-white tracking-wide uppercase">
            Account Executions ({executions.length})
          </h2>
          <span className="text-[10px] text-slate-400 font-normal hidden sm:inline">
            Independent risk & execution tracking per account
          </span>
        </div>

        {/* Action Buttons: Add Account Execution & Create New Account */}
        <div className="flex items-center gap-2">
          {onCreateAccount && (
            <button
              type="button"
              onClick={onCreateAccount}
              className="flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-white subtle-glass border border-slate-700/60 hover:border-slate-500 rounded-lg px-2.5 py-1 transition-all cursor-pointer"
              title="Add a new trading account"
            >
              <UserPlus className="w-3 h-3 text-[#38BDF8]" />
              <span>New Account</span>
            </button>
          )}

          <button
            type="button"
            data-testid="add-execution-btn"
            onClick={handleAddExecution}
            className="flex items-center gap-1 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 border border-emerald-500/50 rounded-lg px-3 py-1 transition-all shadow-sm shadow-emerald-600/20 cursor-pointer"
            title="Add another account execution to this trade idea"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>+ Add Account Execution</span>
          </button>
        </div>
      </div>

      {/* Execution Cards List */}
      {executions.length === 0 ? (
        <div className="subtle-glass border border-dashed border-slate-700/60 rounded-xl p-6 text-center space-y-3">
          <div className="w-10 h-10 rounded-full bg-slate-800/80 border border-slate-700 flex items-center justify-center text-[#38BDF8] mx-auto">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-white mb-0.5">
              Planned Trading Idea (0 Executions)
            </h3>
            <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
              No executions yet. The idea will be saved in Planned status until a position is opened.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddExecution}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 border border-emerald-500/50 rounded-lg px-3 py-1.5 transition-all shadow-sm shadow-emerald-600/20 cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>+ Add Execution</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {executions.map((ex, idx) => (
            <MidnightExecutionCard
              key={ex.id ?? idx}
              index={idx}
              execution={ex}
              accounts={accounts}
              draftId={draftId}
              instrument={instrument}
              isActiveOnSplitChart={activeExecIndex === idx}
              onSelectForSplitChart={() => onSelectActiveExec?.(idx)}
              onUpdate={(updated) => handleUpdateExecution(idx, updated)}
              onRemove={() => handleRemoveExecution(idx)}
              canRemove={true}
              onImageClick={onImageClick}
            />
          ))}
        </div>
      )}
    </div>
  );
};
