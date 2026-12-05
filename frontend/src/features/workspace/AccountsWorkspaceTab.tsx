import React, { useState, useEffect } from 'react';
import type { Account } from '../../types/trade';
import { fetchAccounts, updateAccount, deleteAccount } from '../../api/accounts';
import { listJournal } from '../../api/journal';
import type { JournalItem, JournalExecutionItem } from '../../api/journal';
import { formatAccountDisplayName } from '../../utils/helpers';
import { AccountModal } from '../analytics/components/AccountModal';
import { ChallengeRulesCard } from '../analytics/components/ChallengeRulesCard';
import { TradeDetailModal } from '../journal/TradeDetailModal';
import { ImageModal, type GalleryImage } from '../../components/ImageModal';
import {
  fetchAccountChallengeProfile,
  fetchAppliedRules,
} from '../../api/challengeRules';
import type {
  AccountChallengeProfile,
  AppliedRulesResponse,
} from '../../types/challengeRules';
import {
  CreditCard,
  Plus,
  Edit2,
  Archive,
  RotateCcw,
  Trash2,
  TrendingUp,
  TrendingDown,
  Layers,
  ChevronRight,
  ExternalLink,
  ArrowLeft,
  Shield,
  Lock,
  AlertTriangle,
} from 'lucide-react';

interface AccountsWorkspaceTabProps {
  onEditTrade?: (id: number) => void;
}

export const AccountsWorkspaceTab: React.FC<AccountsWorkspaceTabProps> = ({ onEditTrade }) => {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [profiles, setProfiles] = useState<Record<number, AccountChallengeProfile | null>>({});
  const [appliedRulesMap, setAppliedRulesMap] = useState<Record<number, AppliedRulesResponse | null>>({});
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [accountToEdit, setAccountToEdit] = useState<Account | null>(null);

  // Account Executions Stream State
  const [executions, setExecutions] = useState<Array<{
    ideaId: number;
    instrument: string;
    instrumentCategory: string;
    execution: JournalExecutionItem;
  }>>([]);
  const [isLoadingExecutions, setIsLoadingExecutions] = useState(false);
  const [execFilter, setExecFilter] = useState<'all' | 'open' | 'closed'>('all');

  // Trade Detail Modal State
  const [detailIdeaId, setDetailIdeaId] = useState<number | null>(null);

  // Image Lightbox State
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imageModalUrl, setImageModalUrl] = useState('');
  const [imageModalTitle, setImageModalTitle] = useState('');
  const [imageModalGallery, setImageModalGallery] = useState<GalleryImage[]>([]);
  const [imageModalIdx, setImageModalIdx] = useState(0);

  const loadAccounts = async () => {
    try {
      const data = await fetchAccounts();
      setAccounts(data);

      const profEntries = await Promise.all(
        data.map(async (acc) => {
          const prof = await fetchAccountChallengeProfile(acc.id).catch(() => null);
          return [acc.id, prof] as const;
        })
      );
      setProfiles(Object.fromEntries(profEntries));

      const rulesEntries = await Promise.all(
        data.map(async (acc) => {
          const rules = await fetchAppliedRules(acc.id).catch(() => null);
          return [acc.id, rules] as const;
        })
      );
      setAppliedRulesMap(Object.fromEntries(rulesEntries));
    } catch (err) {
      console.error('Failed to load accounts:', err);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  // When selectedAccountId changes, load its executions stream
  useEffect(() => {
    if (!selectedAccountId) {
      setExecutions([]);
      return;
    }

    const loadExecs = async () => {
      setIsLoadingExecutions(true);
      try {
        const resp = await listJournal({ account_id: selectedAccountId, limit: 100 });
        const flatExecs: Array<{
          ideaId: number;
          instrument: string;
          instrumentCategory: string;
          execution: JournalExecutionItem;
        }> = [];

        resp.items.forEach((idea: JournalItem) => {
          (idea.executions || []).forEach((ex: JournalExecutionItem) => {
            if (ex.account_id === selectedAccountId) {
              flatExecs.push({
                ideaId: idea.idea_id,
                instrument: idea.instrument,
                instrumentCategory: idea.instrument_category,
                execution: ex,
              });
            }
          });
        });

        // Sort by entry_date descending
        flatExecs.sort((a, b) => b.execution.entry_date.localeCompare(a.execution.entry_date));
        setExecutions(flatExecs);
      } catch (err) {
        console.error('Failed to load executions for account:', err);
      } finally {
        setIsLoadingExecutions(false);
      }
    };

    loadExecs();
  }, [selectedAccountId]);

  const handleOpenCreate = () => {
    setAccountToEdit(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (acc: Account, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setAccountToEdit(acc);
    setIsModalOpen(true);
  };

  const handleToggleArchive = async (acc: Account, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      await updateAccount(acc.id, { is_active: !acc.is_active });
      loadAccounts();
    } catch (err: any) {
      alert(`Помилка: ${err?.message || 'Не вдалося змінити статус'}`);
    }
  };

  const handleDelete = async (acc: Account, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!window.confirm(`Видалити рахунок "${acc.name}"? Дія незворотна (тільки для рахунків без угод).`)) return;
    try {
      await deleteAccount(acc.id);
      if (selectedAccountId === acc.id) setSelectedAccountId(null);
      loadAccounts();
    } catch (err: any) {
      alert(`Помилка: ${err?.message || 'Не вдалося видалити рахунок'}`);
    }
  };

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);

  // Compute metrics for selected account
  const closedExecs = executions.filter((e) => ['Win', 'Lose', 'BE'].includes(e.execution.result));
  const winsCount = closedExecs.filter((e) => e.execution.result === 'Win').length;
  const lossesCount = closedExecs.filter((e) => e.execution.result === 'Lose').length;
  const decidedCount = winsCount + lossesCount;
  const winrate = decidedCount > 0 ? ((winsCount / decidedCount) * 100).toFixed(1) : null;
  const sumNetR = closedExecs.reduce((acc, curr) => acc + (curr.execution.realized_r || 0), 0);
  const netR = sumNetR.toFixed(2);

  const filteredExecs = executions.filter((e) => {
    if (execFilter === 'open') return e.execution.result === 'Open';
    if (execFilter === 'closed') return ['Win', 'Lose', 'BE', 'Missed'].includes(e.execution.result);
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#161719] border border-[#26282c] rounded-lg p-3.5 shadow-sm">
        <div>
          <h3 className="text-xs font-semibold text-[#ededed] tracking-wide flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#38bdf8]" />
            Операційний хаб торгових рахунків
            <span className="text-xs font-normal text-[#8a8d93]">({accounts.length} рахунків)</span>
          </h3>
          <p className="text-xs text-[#8a8d93] mt-0.5">
            Керування рахунками, параметри ризику, правила челенджів та перегляд виконаних угод.
          </p>
        </div>

        <button
          type="button"
          data-testid="workspace-add-account-btn"
          onClick={handleOpenCreate}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#ededed] hover:bg-white text-[#111213] font-semibold text-xs shadow-sm transition"
        >
          <Plus className="w-3.5 h-3.5 text-[#111213]" />
          <span>Додати рахунок</span>
        </button>
      </div>

      {/* Main Layout: Account Grid or Account Detail View */}
      {selectedAccount ? (
        /* --- Account Detail View --- */
        <div data-testid="workspace-account-detail" className="space-y-4">
          {/* Back button & Title */}
          <div className="flex items-center justify-between bg-[#161719] border border-[#26282c] rounded-lg p-3 shadow-sm">
            <button
              type="button"
              data-testid="back-to-accounts-btn"
              onClick={() => {
                setSelectedAccountId(null);
                loadAccounts();
              }}
              className="flex items-center gap-1.5 text-xs font-medium text-[#8a8d93] hover:text-[#ededed] transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Назад до списку рахунків</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleOpenEdit(selectedAccount)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#26282c] text-xs text-[#8a8d93] hover:text-[#ededed] hover:border-[#3e4147] transition"
              >
                <Edit2 className="w-3 h-3" />
                <span>Редагувати параметри</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleArchive(selectedAccount)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#26282c] text-xs text-[#8a8d93] hover:text-[#fbbf24] hover:border-[#3e4147] transition"
              >
                {selectedAccount.is_active ? <Archive className="w-3 h-3" /> : <RotateCcw className="w-3 h-3" />}
                <span>{selectedAccount.is_active ? 'Архівувати' : 'Відновити'}</span>
              </button>
            </div>
          </div>

          {/* Account Overview Card & KPIs */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Left 2 Cols: Details & Challenge Rules */}
            <div className="lg:col-span-2 space-y-4">
              <div className="bg-[#161719] border border-[#26282c] rounded-lg p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="text-base font-bold text-[#ededed] flex items-center gap-2">
                      <span>{selectedAccount.name}</span>
                      <span className="text-xs font-normal text-[#8a8d93] font-mono">
                        ({selectedAccount.provider})
                      </span>
                    </h4>
                    <span className="text-xs text-[#8a8d93]">{selectedAccount.account_type}</span>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-medium border ${
                      selectedAccount.is_active
                        ? 'bg-[#122017] border-[#1c3624] text-[#4ade80]'
                        : 'bg-[#1c1d20] border-[#26282c] text-[#8a8d93]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        selectedAccount.is_active ? 'bg-[#22c55e]' : 'bg-[#717680]'
                      }`}
                    />
                    {selectedAccount.is_active ? 'Активний рахунок' : 'В архіві'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5 pt-2 text-xs border-t border-[#26282c]">
                  <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                    <span className="text-[10px] text-[#5a5d64] block">Баланс / Валюта</span>
                    <span className="font-mono font-semibold text-[#ededed]">
                      {selectedAccount.initial_balance
                        ? `${selectedAccount.initial_balance.toLocaleString()} ${selectedAccount.currency}`
                        : profiles[selectedAccount.id]?.account_size
                        ? `${profiles[selectedAccount.id]!.account_size.toLocaleString()} ${selectedAccount.currency}`
                        : `— ${selectedAccount.currency}`}
                    </span>
                  </div>
                  <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                    <span className="text-[10px] text-[#5a5d64] block">Базовий ризик</span>
                    <span className="font-mono font-semibold text-[#fcd34d]">
                      {selectedAccount.default_risk_pct}%
                    </span>
                  </div>
                  <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                    <span className="text-[10px] text-[#5a5d64] block">Всього угод</span>
                    <span className="font-mono font-semibold text-[#ededed]">
                      {executions.length}
                    </span>
                  </div>
                </div>
              </div>

              {/* Challenge Rules Card */}
              <ChallengeRulesCard
                accountId={selectedAccount.id}
                accountName={selectedAccount.name}
                onRefreshParent={loadAccounts}
              />
            </div>

            {/* Right Col: Performance highlights */}
            <div className="space-y-4">
              <div className="bg-[#161719] border border-[#26282c] rounded-lg p-4 space-y-3">
                <h5 className="text-xs font-semibold uppercase tracking-wider text-[#8a8d93]">
                  Результативність рахунку
                </h5>

                <div className="bg-[#121315] p-3 rounded-lg border border-[#26282c]">
                  <span className="text-[10px] text-[#8a8d93] uppercase block font-semibold">
                    Net Realized R
                  </span>
                  <div
                    className={`text-2xl font-bold font-mono ${
                      Number(netR) > 0
                        ? 'text-[#34d399]'
                        : Number(netR) < 0
                        ? 'text-[#f87171]'
                        : 'text-[#ededed]'
                    }`}
                  >
                    {Number(netR) > 0 ? `+${netR}R` : `${netR}R`}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                    <span className="text-[10px] text-[#5a5d64] block">Winrate</span>
                    <span className="font-mono font-semibold text-[#ededed]">
                      {winrate !== null ? `${winrate}%` : 'N/A'}
                    </span>
                  </div>
                  <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                    <span className="text-[10px] text-[#5a5d64] block">W / L / BE</span>
                    <span className="font-mono text-[11px] text-[#8a8d93]">
                      <span className="text-[#34d399] font-semibold">{winsCount}</span>/
                      <span className="text-[#f87171] font-semibold">{lossesCount}</span>/
                      <span>{closedExecs.length - winsCount - lossesCount}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Executions Stream Section */}
          <div className="bg-[#161719] border border-[#26282c] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26282c] pb-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#ededed] flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-[#38bdf8]" />
                <span>Стрічка виконань (Executions)</span>
                <span className="text-xs font-mono text-[#8a8d93]">({executions.length})</span>
              </h4>

              {/* Filter */}
              <div className="flex items-center rounded-md border border-[#26282c] bg-[#121315] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setExecFilter('all')}
                  className={`px-2.5 py-0.5 rounded transition ${
                    execFilter === 'all'
                      ? 'bg-[#1c1d20] text-[#ededed] font-medium'
                      : 'text-[#8a8d93] hover:text-[#ededed]'
                  }`}
                >
                  Всі ({executions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setExecFilter('open')}
                  className={`px-2.5 py-0.5 rounded transition ${
                    execFilter === 'open'
                      ? 'bg-[#1c1d20] text-[#ededed] font-medium'
                      : 'text-[#8a8d93] hover:text-[#ededed]'
                  }`}
                >
                  Відкриті ({executions.filter((e) => e.execution.result === 'Open').length})
                </button>
                <button
                  type="button"
                  onClick={() => setExecFilter('closed')}
                  className={`px-2.5 py-0.5 rounded transition ${
                    execFilter === 'closed'
                      ? 'bg-[#1c1d20] text-[#ededed] font-medium'
                      : 'text-[#8a8d93] hover:text-[#ededed]'
                  }`}
                >
                  Закриті ({closedExecs.length})
                </button>
              </div>
            </div>

            {isLoadingExecutions ? (
              <div className="py-8 text-center text-xs text-[#8a8d93]">Завантаження виконань...</div>
            ) : filteredExecs.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#5a5d64]">
                Немає виконань на цьому рахунку.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#26282c] bg-[#121315] text-[10px] font-semibold text-[#8a8d93] uppercase tracking-wider">
                      <th className="py-2.5 px-3">Дата / Час</th>
                      <th className="py-2.5 px-3">Інструмент</th>
                      <th className="py-2.5 px-3">Напрямок</th>
                      <th className="py-2.5 px-3">Ризик %</th>
                      <th className="py-2.5 px-3">Realized R</th>
                      <th className="py-2.5 px-3">PnL %</th>
                      <th className="py-2.5 px-3">Результат</th>
                      <th className="py-2.5 px-3 text-right">Ідея</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#26282c]">
                    {filteredExecs.map(({ ideaId, instrument, execution: ex }) => (
                      <tr
                        key={ex.id}
                        data-testid={`workspace-execution-row-${ex.id}`}
                        onClick={() => setDetailIdeaId(ideaId)}
                        className="hover:bg-[#121315] transition cursor-pointer group"
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="font-mono text-[#ededed]">{ex.entry_date}</span>
                          {ex.entry_time && (
                            <span className="text-[10px] text-[#5a5d64] ml-1.5">{ex.entry_time.slice(0, 5)}</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="font-semibold text-[#ededed]">{instrument}</span>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                              ex.direction === 'Long'
                                ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                                : 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                            }`}
                          >
                            {ex.direction === 'Long' ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                            {ex.direction}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[#8a8d93]">
                          {ex.actual_risk_pct}%
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap font-mono">
                          {ex.realized_r !== null && ex.realized_r !== undefined ? (
                            <span
                              className={`font-semibold ${
                                ex.realized_r > 0
                                  ? 'text-[#34d399]'
                                  : ex.realized_r < 0
                                  ? 'text-[#f87171]'
                                  : 'text-[#8a8d93]'
                              }`}
                            >
                              {ex.realized_r > 0 ? `+${ex.realized_r}R` : `${ex.realized_r}R`}
                            </span>
                          ) : (
                            <span className="text-[#5a5d64]">—</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap font-mono">
                          {ex.calculated_pnl_pct !== null && ex.calculated_pnl_pct !== undefined ? (
                            <span
                              className={
                                ex.calculated_pnl_pct > 0
                                  ? 'text-[#34d399]'
                                  : ex.calculated_pnl_pct < 0
                                  ? 'text-[#f87171]'
                                  : 'text-[#8a8d93]'
                              }
                            >
                              {ex.calculated_pnl_pct > 0 ? `+${ex.calculated_pnl_pct}%` : `${ex.calculated_pnl_pct}%`}
                            </span>
                          ) : (
                            <span className="text-[#5a5d64]">—</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              ex.result === 'Win'
                                ? 'bg-[#122017] border-[#1c3624] text-[#4ade80]'
                                : ex.result === 'Lose'
                                ? 'bg-[#241315] border-[#441d21] text-[#f87171]'
                                : ex.result === 'BE'
                                ? 'bg-[#1c1d20] border-[#2d3036] text-[#b4b7bd]'
                                : 'bg-[#131b26] border-[#1d2d42] text-[#7dd3fc]'
                            }`}
                          >
                            {ex.result}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span className="text-xs text-[#8a8d93] group-hover:text-[#38bdf8] flex items-center justify-end gap-1">
                            <span>Переглянути ідею</span>
                            <ExternalLink className="w-3 h-3" />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* --- Accounts Overview Grid --- */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {accounts.map((acc) => {
            const displayName = formatAccountDisplayName(acc, accounts);
            const prof = profiles[acc.id];
            const rules = appliedRulesMap[acc.id];
            const effective = rules?.effective_parameters || {};
            const overridden = new Set(rules?.overridden_keys || []);
            const isProp = acc.account_type?.toLowerCase().includes('challenge') ||
                           acc.account_type?.toLowerCase().includes('evaluation') ||
                           acc.account_type?.toLowerCase().includes('prop') ||
                           Boolean(prof);

            return (
              <div
                key={acc.id}
                data-testid={`workspace-account-card-${acc.id}`}
                onClick={() => setSelectedAccountId(acc.id)}
                className={`bg-[#161719] border rounded-lg p-4 shadow-sm space-y-3 cursor-pointer hover:border-[#3e4147] transition flex flex-col justify-between ${
                  acc.is_active ? 'border-[#26282c]' : 'border-[#26282c] opacity-60'
                }`}
              >
                <div className="space-y-3">
                  {/* Card Header */}
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="text-sm font-semibold text-[#ededed] flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-[#38bdf8]" />
                        <span>{displayName}</span>
                      </h4>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[11px] text-[#8a8d93]">{acc.account_type}</span>
                        {prof && (
                          <span className="text-[10px] text-[#5a5d64] font-mono">
                            {prof.provider_id.toUpperCase()} · {prof.program_id} · {prof.phase_id}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        data-testid={`account-card-edit-${acc.id}`}
                        onClick={(e) => handleOpenEdit(acc, e)}
                        className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1f2124] transition"
                        title="Редагувати"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleToggleArchive(acc, e)}
                        className="p-1 rounded text-[#8a8d93] hover:text-[#fbbf24] hover:bg-[#1f2124] transition"
                        title={acc.is_active ? 'Архівувати' : 'Відновити'}
                      >
                        {acc.is_active ? <Archive className="w-3 h-3" /> : <RotateCcw className="w-3 h-3" />}
                      </button>
                      {acc.executions_count === 0 && (
                        <button
                          type="button"
                          onClick={(e) => handleDelete(acc, e)}
                          className="p-1 rounded text-[#8a8d93] hover:text-[#f87171] hover:bg-[#1f2124] transition"
                          title="Видалити (без угод)"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Status / Rule Origin Badges */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                        acc.is_active
                          ? 'bg-[#122017] border-[#1c3624] text-[#4ade80]'
                          : 'bg-[#1c1d20] border-[#26282c] text-[#8a8d93]'
                      }`}
                    >
                      <span className={`w-1 h-1 rounded-full ${acc.is_active ? 'bg-[#22c55e]' : 'bg-[#717680]'}`} />
                      {acc.is_active ? 'Активний' : 'В архіві'}
                    </span>

                    {isProp && prof ? (
                      <>
                        {prof.applicability_status === 'active_confirmed' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#122017] border border-[#1c3624] text-[#4ade80]">
                            <Shield className="w-2.5 h-2.5" />
                            Verified
                          </span>
                        )}
                        {prof.applicability_status === 'needs_verification' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#241a12] border border-[#3d2b1b] text-[#fcd34d]">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            Needs Verification
                          </span>
                        )}
                        {(prof.applicability_status === 'overridden' || overridden.size > 0) && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#1e1b2e] border border-[#382d54] text-[#c084fc]">
                            Custom Override
                          </span>
                        )}
                        {prof.is_rule_pinned && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#131b26] border border-[#1d2d42] text-[#7dd3fc]">
                            <Lock className="w-2.5 h-2.5" />
                            Pinned
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#161719] border border-[#26282c] text-[#8a8d93]">
                        Власний рахунок: без челендж-лімітів
                      </span>
                    )}
                  </div>

                  {/* Trading Conditions & Rules Matrix */}
                  {isProp && prof ? (
                    <div className="space-y-1.5 border-t border-[#26282c] pt-2">
                      <div className="grid grid-cols-2 gap-1.5 text-xs">
                        <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                          <span className="text-[10px] text-[#5a5d64] block">Баланс / Валюта</span>
                          <span className="font-mono text-[#ededed]">
                            {acc.initial_balance
                              ? `${acc.initial_balance.toLocaleString()} ${acc.currency}`
                              : prof?.account_size
                              ? `${prof.account_size.toLocaleString()} ${acc.currency}`
                              : '—'}
                          </span>
                        </div>
                        <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                          <span className="text-[10px] text-[#5a5d64] block">Базовий ризик</span>
                          <span className="font-mono text-[#fcd34d] font-semibold">{acc.default_risk_pct}%</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-xs">
                        <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                          <span className="text-[10px] text-[#5a5d64] block">Profit Target</span>
                          <span className="font-mono text-[#34d399] font-medium">
                            {effective.profit_target_pct?.numeric_value !== undefined
                              ? `+${effective.profit_target_pct.numeric_value}%`
                              : effective.profit_target_amount?.numeric_value !== undefined
                              ? `+${effective.profit_target_amount.numeric_value} ${acc.currency}`
                              : '—'}
                          </span>
                        </div>
                        <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                          <span className="text-[10px] text-[#5a5d64] block">Max Daily Loss</span>
                          <span className="font-mono text-[#f87171] font-medium">
                            {effective.daily_loss_limit_pct?.numeric_value !== undefined
                              ? `-${effective.daily_loss_limit_pct.numeric_value}%`
                              : effective.daily_loss_limit_amount?.numeric_value !== undefined
                              ? `-${effective.daily_loss_limit_amount.numeric_value} ${acc.currency}`
                              : '—'}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-xs">
                        <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                          <span className="text-[10px] text-[#5a5d64] block">Max Loss</span>
                          <span className="font-mono text-[#f87171] font-medium">
                            {effective.max_loss_limit_pct?.numeric_value !== undefined
                              ? `-${effective.max_loss_limit_pct.numeric_value}%`
                              : effective.max_loss_limit_amount?.numeric_value !== undefined
                              ? `-${effective.max_loss_limit_amount.numeric_value} ${acc.currency}`
                              : '—'}
                          </span>
                        </div>
                        <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                          <span className="text-[10px] text-[#5a5d64] block">Drawdown Type</span>
                          <span className="text-[#ededed] font-medium truncate block">
                            {effective.drawdown_calc_type?.text_value || 'Static'}
                          </span>
                        </div>
                      </div>

                      {/* Trading Restrictions */}
                      <div className="flex items-center gap-1.5 text-[10px] pt-0.5">
                        <span className={`px-1.5 py-0.5 rounded border ${
                          effective.weekend_holding?.boolean_value === false
                            ? 'bg-[#241315] border-[#441d21] text-[#f87171]'
                            : 'bg-[#122017] border-[#1c3624] text-[#4ade80]'
                        }`}>
                          {effective.weekend_holding?.boolean_value === false ? 'No Weekend' : 'Weekend OK'}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded border ${
                          effective.news_trading_holding?.boolean_value === false
                            ? 'bg-[#241315] border-[#441d21] text-[#f87171]'
                            : 'bg-[#122017] border-[#1c3624] text-[#4ade80]'
                        }`}>
                          {effective.news_trading_holding?.boolean_value === false ? 'No News' : 'News OK'}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 text-xs border-t border-[#26282c] pt-2">
                      <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                        <span className="text-[10px] text-[#5a5d64] block">Баланс</span>
                        <span className="font-mono text-[#ededed]">
                          {acc.initial_balance ? `${acc.initial_balance.toLocaleString()} ${acc.currency}` : '—'}
                        </span>
                      </div>
                      <div className="bg-[#121315] p-2 rounded border border-[#26282c]">
                        <span className="text-[10px] text-[#5a5d64] block">Базовий ризик</span>
                        <span className="font-mono text-[#fcd34d] font-semibold">{acc.default_risk_pct}%</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-[#26282c] flex items-center justify-between text-xs text-[#8a8d93]">
                  <span>Угод: <strong className="text-[#ededed] font-mono">{acc.executions_count || 0}</strong></span>
                  <span className="text-[#38bdf8] flex items-center gap-0.5 group-hover:underline">
                    <span>Деталі та правила</span>
                    <ChevronRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Account Modal (Create / Edit) */}
      <AccountModal
        isOpen={isModalOpen}
        accountToEdit={accountToEdit}
        onClose={() => {
          setIsModalOpen(false);
          loadAccounts();
        }}
        onSuccess={() => {
          setIsModalOpen(false);
          loadAccounts();
        }}
        onRulesApplied={loadAccounts}
      />

      {/* Trade Detail Modal */}
      {detailIdeaId && (
        <TradeDetailModal
          ideaId={detailIdeaId}
          onClose={() => setDetailIdeaId(null)}
          onEdit={(id) => {
            setDetailIdeaId(null);
            if (onEditTrade) onEditTrade(id);
          }}
          onDelete={() => {
            setDetailIdeaId(null);
            loadAccounts();
          }}
          onImageClick={(url, filename, gallery, idx) => {
            setImageModalUrl(url);
            setImageModalTitle(filename);
            setImageModalGallery(gallery || []);
            setImageModalIdx(idx || 0);
            setImageModalOpen(true);
          }}
        />
      )}

      {/* Image Modal Lightbox */}
      <ImageModal
        src={imageModalOpen ? imageModalUrl : null}
        alt={imageModalTitle}
        images={imageModalGallery}
        initialIndex={imageModalIdx}
        onClose={() => {
          setImageModalOpen(false);
          setImageModalUrl('');
        }}
      />
    </div>
  );
};
