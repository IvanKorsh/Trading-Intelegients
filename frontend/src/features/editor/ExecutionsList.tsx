import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ExecutionFormItem, Account } from '../../types/trade';
import { ExecutionCard } from './ExecutionCard';
import { PlusCircle, Briefcase } from 'lucide-react';
import { getLocalTodayDateString } from '../../utils/dateTime';
import { generateUUID } from '../../utils/helpers';

interface ExecutionsListProps {
  executions: ExecutionFormItem[];
  accounts: Account[];
  draftId?: string;
  instrument?: string;
  onChange: (updated: ExecutionFormItem[]) => void;
  onCreateAccount?: () => void;
  onImageClick?: (url: string, filename: string) => void;
}

export const ExecutionsList: React.FC<ExecutionsListProps> = ({
  executions,
  accounts,
  draftId,
  instrument,
  onChange,
  onCreateAccount,
  onImageClick,
}) => {
  const { t, i18n } = useTranslation(['editor', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');

  const [newlyAddedId, setNewlyAddedId] = useState<string | null>(null);

  const handleUpdateExecution = (idx: number, updatedItem: ExecutionFormItem) => {
    const next = [...executions];
    next[idx] = updatedItem;
    onChange(next);
  };

  const handleRemoveExecution = (idx: number) => {
    onChange(executions.filter((_, i) => i !== idx));
  };

  const handleAddExecution = () => {
    // Pick next available active account or first active account
    const activeAccounts = accounts.filter((a) => a.is_active !== false);
    const pool = activeAccounts.length > 0 ? activeAccounts : accounts;
    const usedIds = new Set(executions.map((e) => e.account_id));
    const nextAcc = pool.find((a) => !usedIds.has(a.id)) || pool[0];
    const first = executions[0];

    const tempId = generateUUID();
    const newItem: ExecutionFormItem = {
      account_id: nextAcc ? nextAcc.id : 1,
      direction: first ? first.direction : 'Long',
      entry_date: first ? first.entry_date : getLocalTodayDateString(),
      entry_time: first ? first.entry_time : undefined,
      timezone: first ? first.timezone : 'Europe/Kyiv',
      entry_time_source: first ? first.entry_time_source : 'auto',
      actual_risk_pct: nextAcc ? nextAcc.default_risk_pct : 1.0,
      planned_rr: first ? first.planned_rr : undefined,
      target_pct: first ? first.target_pct : undefined,
      realized_r: first ? first.realized_r : undefined,
      result: first ? first.result : 'Unspecified',
      discipline_entry: first ? first.discipline_entry : 'followed',
      discipline_management: first ? first.discipline_management : 'followed',
      discipline_exit: first ? first.discipline_exit : 'followed',
      management_tags: first ? [...(first.management_tags || [])] : [],
      client_temp_id: tempId,
    };

    setNewlyAddedId(tempId);
    // Display new execution at the top of the working list for immediate visibility
    onChange([newItem, ...executions]);
  };

  return (
    <div className="space-y-2.5">
      {/* Header bar matching section standards */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#151619] border border-[#26282c] rounded-xl px-3.5 py-2 sm:px-4 sm:py-2.5 shadow-sm">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-[#1c1d22] border border-[#2b2d35] flex items-center justify-center text-[#34d399] shadow-inner">
            <Briefcase className="w-3.5 h-3.5" />
          </div>
          <div>
            <h2 className="text-xs font-semibold text-[#f4f4f5] tracking-wide uppercase flex items-center gap-1.5">
              <span>{t('editor:sections.executions')}</span>
              <span className="text-[10px] font-medium text-[#52525b] normal-case tracking-normal">
                ({executions.length})
              </span>
            </h2>
            <p className="text-[10px] text-[#71717a]">
              {t('editor:sections.executions_desc')}
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="add-execution-btn"
          onClick={handleAddExecution}
          className="flex items-center gap-1.5 text-xs font-semibold text-[#34d399] hover:text-white bg-[#14261f] hover:bg-[#1c382b] border border-[#34d399]/40 hover:border-[#34d399]/70 rounded-lg px-2.5 py-1 transition shadow-xs cursor-pointer"
          title={isEn ? 'Add another account / execution' : 'Додати ще один рахунок / виконання до цієї угоди'}
        >
          <PlusCircle className="w-3.5 h-3.5 text-[#34d399]" />
          <span>{isEn ? '+ Add account' : '+ Додати рахунок'}</span>
        </button>
      </div>

      {executions.length === 0 ? (
        <div className="bg-[#151619] border border-dashed border-[#26282c] rounded-xl p-6 text-center">
          <div className="w-10 h-10 rounded-full bg-[#1c1d22] border border-[#2b2d35] flex items-center justify-center text-[#38bdf8] mx-auto mb-3">
            <Briefcase className="w-5 h-5" />
          </div>
          <h3 className="text-xs font-semibold text-[#ededed] mb-1">
            {isEn ? 'No Executions Added (Planned Idea)' : 'Торгова ідея без виконань (Planned)'}
          </h3>
          <p className="text-[11px] text-[#71717a] max-w-md mx-auto mb-3">
            {isEn
              ? 'This trade idea will be saved as a setup plan awaiting market entry confirmation.'
              : 'Ця ідея зберігається як запланований сетап до відкриття позиції в ринку.'}
          </p>
          <button
            type="button"
            data-testid="add-first-execution-btn"
            onClick={handleAddExecution}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#34d399] hover:text-white bg-[#14261f] hover:bg-[#1c382b] border border-[#34d399]/40 hover:border-[#34d399]/70 rounded-lg px-3.5 py-1.5 transition shadow-xs cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5 text-[#34d399]" />
            <span>{isEn ? '+ Add Execution' : '+ Додати виконання'}</span>
          </button>
        </div>
      ) : (
        executions.map((ex, idx) => (
          <ExecutionCard
            key={ex.client_temp_id || (ex.id !== undefined ? `ex-${ex.id}` : `idx-${idx}`)}
            index={idx}
            execution={ex}
            accounts={accounts}
            draftId={draftId}
            instrument={instrument}
            onUpdate={(updated) => handleUpdateExecution(idx, updated)}
            onRemove={() => handleRemoveExecution(idx)}
            canRemove={true}
            onCreateAccount={onCreateAccount}
            onAddExecution={handleAddExecution}
            onImageClick={onImageClick}
            isNewlyAdded={Boolean(ex.client_temp_id && ex.client_temp_id === newlyAddedId)}
          />
        ))
      )}
    </div>
  );
};
