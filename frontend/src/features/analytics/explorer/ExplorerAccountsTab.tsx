import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { BreakdownItem } from '../../../api/analytics';
import type { Account } from '../../../types/trade';
import type { AccountChallengeProfile } from '../../../types/challengeRules';
import {
  CreditCard,
  AlertTriangle,
  Plus,
  Edit,
  Archive,
  RotateCcw,
  Trash2,
  Shield,
  Lock,
  Target,
  CheckCircle2,
} from 'lucide-react';
import { formatAccountDisplayName } from '../../../utils/helpers';
import { AccountModal } from '../components/AccountModal';
import { updateAccount, deleteAccount } from '../../../api/accounts';
import { fetchAccountChallengeProfile } from '../../../api/challengeRules';

interface ExplorerAccountsTabProps {
  accountsBreakdown: BreakdownItem[];
  accountsList: Account[];
  selectedAccountId?: number | null;
  isLoading?: boolean;
  onSelectAccount?: (id: number | null) => void;
  onRefreshAccounts?: () => void;
}

export interface ProfitTargetProgress {
  status: 'in_progress' | 'achieved' | 'loss' | 'insufficient_data' | 'no_target';
  targetPct: number | null;
  achievedPct: number;
  achievedAmount: number;
  progressPct: number;
  remainingPp: number;
  reason?: string;
}

export function resolveAccountProgress(
  acc: Account,
  prof: AccountChallengeProfile | null | undefined,
  stats?: BreakdownItem
): ProfitTargetProgress {
  // 1. If backend stats already computed target_status, use authoritative values
  if (stats && stats.target_status) {
    return {
      status: stats.target_status,
      targetPct: stats.profit_target_pct ?? null,
      achievedPct: stats.achieved_profit_pct ?? 0,
      achievedAmount: stats.achieved_profit_amount ?? 0,
      progressPct: stats.target_progress_pct ?? 0,
      remainingPp: stats.remaining_pct_points ?? 0,
    };
  }

  // 2. Client fallback resolution
  const isPersonal =
    acc.account_type === 'Personal Live' ||
    acc.account_type === 'Personal' ||
    acc.account_type === 'Demo';

  let targetPct: number | null = null;
  if (prof?.custom_overrides?.profit_target_pct?.numeric_value) {
    targetPct = Number(prof.custom_overrides.profit_target_pct.numeric_value);
  }

  if (isPersonal || !targetPct || targetPct <= 0) {
    return {
      status: 'no_target',
      targetPct: null,
      achievedPct: 0,
      achievedAmount: 0,
      progressPct: 0,
      remainingPp: 0,
    };
  }

  const initBal = acc.initial_balance || prof?.account_size;
  if (!initBal || initBal <= 0) {
    return {
      status: 'insufficient_data',
      targetPct,
      achievedPct: 0,
      achievedAmount: 0,
      progressPct: 0,
      remainingPp: 0,
      reason: 'Не вказано початковий баланс рахунку',
    };
  }

  if (!stats || stats.closed_trades === 0) {
    return {
      status: 'in_progress',
      targetPct,
      achievedPct: 0,
      achievedAmount: 0,
      progressPct: 0,
      remainingPp: targetPct,
    };
  }

  return {
    status: 'insufficient_data',
    targetPct,
    achievedPct: 0,
    achievedAmount: 0,
    progressPct: 0,
    remainingPp: 0,
    reason: 'Недостатньо підтверджених фінансових даних',
  };
}

export const ExplorerAccountsTab: React.FC<ExplorerAccountsTabProps> = ({
  accountsBreakdown,
  accountsList,
  selectedAccountId,
  isLoading = false,
  onSelectAccount,
  onRefreshAccounts,
}) => {
  const { t, i18n } = useTranslation(['analytics', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');
  const [modalOpen, setModalOpen] = useState(false);
  const [accountToEdit, setAccountToEdit] = useState<Account | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [challengeProfiles, setChallengeProfiles] = useState<
    Record<number, AccountChallengeProfile | null>
  >({});

  // Fetch challenge profiles for overview table
  const loadProfiles = () => {
    Promise.all(
      accountsList.map(async (acc) => {
        const prof = await fetchAccountChallengeProfile(acc.id).catch(() => null);
        return [acc.id, prof] as const;
      })
    ).then((entries) => {
      setChallengeProfiles(Object.fromEntries(entries));
    });
  };

  useEffect(() => {
    loadProfiles();
  }, [accountsList]);

  const handleOpenCreate = () => {
    setAccountToEdit(null);
    setModalOpen(true);
    setActionError(null);
  };

  const handleOpenEdit = (acc: Account, e: React.MouseEvent) => {
    e.stopPropagation();
    setAccountToEdit(acc);
    setModalOpen(true);
    setActionError(null);
  };

  const handleToggleArchive = async (acc: Account, e: React.MouseEvent) => {
    e.stopPropagation();
    setActionError(null);
    const nextState = !acc.is_active;
    const actionLabel = nextState ? 'розархівувати' : 'архівувати';
    if (
      !window.confirm(
        `Ви дійсно бажаєте ${actionLabel} рахунок "${formatAccountDisplayName(acc, accountsList)}"?`
      )
    ) {
      return;
    }

    try {
      await updateAccount(acc.id, { is_active: nextState });
      if (onRefreshAccounts) onRefreshAccounts();
    } catch (err: any) {
      setActionError(`Помилка: ${err?.message || 'Не вдалося змінити статус рахунку'}`);
    }
  };

  const handleDeleteAccount = async (acc: Account, e: React.MouseEvent) => {
    e.stopPropagation();
    setActionError(null);
    if (
      !window.confirm(
        `Видалити рахунок "${formatAccountDisplayName(
          acc,
          accountsList
        )}"? Ця дія незворотна (доступно лише для рахунків без угод).`
      )
    ) {
      return;
    }

    try {
      await deleteAccount(acc.id);
      if (onRefreshAccounts) onRefreshAccounts();
    } catch (err: any) {
      setActionError(err?.message || "Не вдалося видалити рахунок. Можливо, він має прив'язані угоди.");
    }
  };

  const handleModalSuccess = () => {
    setModalOpen(false);
    if (onRefreshAccounts) onRefreshAccounts();
    loadProfiles();
  };

  return (
    <div className="space-y-5">
      {/* Action Header / Management Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#161719] border border-[#26282c] rounded-lg p-3.5 shadow-sm">
        <div>
          <h3 className="text-xs font-semibold text-[#ededed] tracking-wide flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#8a8d93]" />
            Керування торговими рахунками
            <span className="text-xs font-normal text-[#8a8d93]">({accountsList.length} рахунків)</span>
          </h3>
          <p className="text-xs text-[#8a8d93] mt-0.5">
            Створення нових рахунків, налаштування базового ризику, архівація та правила челенджів проп-фірм.
          </p>
        </div>

        <button
          type="button"
          data-testid="add-account-btn"
          onClick={handleOpenCreate}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#ededed] hover:bg-white text-[#111213] font-semibold text-xs shadow-sm transition"
        >
          <Plus className="w-3.5 h-3.5 text-[#111213]" />
          <span>+ Додати рахунок</span>
        </button>
      </div>

      {actionError && (
        <div className="p-3 rounded-md bg-[#281719] border border-[#4d2729] flex items-start gap-2.5 text-xs text-[#f87171]">
          <AlertTriangle className="w-4 h-4 text-[#f87171] flex-shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Risk Notice regarding multi-account portfolios */}
      <div className="bg-[#1e1c14] border border-[#443818] rounded-lg p-3 shadow-sm flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-[#fbbf24] flex-shrink-0 mt-0.5" />
        <div className="text-xs text-[#8a8d93] space-y-0.5">
          <p className="font-semibold text-[#fbbf24]">Окремий облік рахунків (Канонічний принцип)</p>
          <p className="leading-relaxed">
            Кожен торговий рахунок (Prop, Live, Demo) має різний розмір балансу, ризик на угоду ($ або %) та валюту. Просте додавання R різних рахунків не відображає реальну портфельну дохідність. Аналізуйте метрики рахунків окремо.
          </p>
        </div>
      </div>

      {/* Account Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {accountsList.map((acc) => {
          const stats = accountsBreakdown.find((b) => String(b.key) === String(acc.id));
          const isSelected = selectedAccountId === acc.id;
          const displayName = formatAccountDisplayName(acc, accountsList);
          const prof = challengeProfiles[acc.id];

          const netR = stats ? stats.net_r : 0;
          const trades = stats ? stats.closed_trades : 0;
          const winrate = stats?.winrate ?? null;
          const exp = stats?.expectancy ?? null;
          const pf = stats?.profit_factor ?? null;

          return (
            <div
              key={acc.id}
              onClick={() => onSelectAccount && onSelectAccount(isSelected ? null : acc.id)}
              className={`bg-[#161719] border rounded-lg p-4 shadow-sm transition cursor-pointer flex flex-col justify-between ${
                acc.is_active === false ? 'opacity-60 bg-[#121315] border-[#26282c]' : ''
              } ${
                isSelected
                  ? 'border-[#ededed] ring-1 ring-[#ededed] bg-[#161719]'
                  : 'border-[#26282c] hover:border-[#3e4147]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <div className="flex items-center gap-2">
                    <CreditCard
                      className={`w-4 h-4 ${acc.is_active ? 'text-[#8a8d93]' : 'text-[#5a5d64]'}`}
                    />
                    <span className="font-semibold text-[#ededed] text-sm" data-testid="account-card-name">
                      {displayName}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {acc.is_active === false && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1e1c14] text-[#fbbf24] border border-[#443818] font-medium">
                        Архівний
                      </span>
                    )}
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#121315] text-[#8a8d93] border border-[#26282c]">
                      {acc.currency}
                    </span>
                  </div>
                </div>

                <div className="text-[11px] text-[#5a5d64] mb-2.5 flex items-center justify-between">
                  <span>{acc.account_type || 'Account'}</span>
                  <span>{acc.provider || 'Broker'}</span>
                </div>

                {/* Account Details & Management Strip */}
                <div className="flex items-center justify-between text-[11px] bg-[#121315] rounded px-2.5 py-1.5 border border-[#26282c] mb-2.5">
                  <span className="text-[#8a8d93]">
                    Базовий ризик: <strong className="text-[#fbbf24] font-mono font-medium">{acc.default_risk_pct}%</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid={`edit-account-btn-${acc.id}`}
                      onClick={(e) => handleOpenEdit(acc, e)}
                      className="text-[#8a8d93] hover:text-[#ededed] transition flex items-center gap-0.5"
                      title="Редагувати параметри"
                    >
                      <Edit className="w-3 h-3" />
                      <span className="text-[10px]">Ред.</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`archive-account-btn-${acc.id}`}
                      onClick={(e) => handleToggleArchive(acc, e)}
                      className="text-[#8a8d93] hover:text-[#fbbf24] transition flex items-center gap-0.5"
                      title={acc.is_active ? 'Архівувати рахунок' : 'Розархівувати рахунок'}
                    >
                      {acc.is_active ? <Archive className="w-3 h-3" /> : <RotateCcw className="w-3 h-3" />}
                      <span className="text-[10px]">{acc.is_active ? 'Архів' : 'Відновити'}</span>
                    </button>
                    {trades === 0 && (acc.executions_count === 0 || acc.executions_count === undefined) && (
                      <button
                        type="button"
                        data-testid={`delete-account-btn-${acc.id}`}
                        onClick={(e) => handleDeleteAccount(acc, e)}
                        className="text-[#8a8d93] hover:text-[#f87171] transition flex items-center gap-0.5"
                        title="Видалити рахунок (без угод)"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Main Hero Block: Profit Target Progress or Financial Stats */}
                {(() => {
                  const progress = resolveAccountProgress(acc, prof, stats);

                  if (progress.status === 'no_target') {
                    return (
                      <div className="bg-[#121315] rounded-md p-2.5 border border-[#26282c] mb-2.5" data-testid={`account-hero-${acc.id}`}>
                        <div className="text-[10px] font-semibold text-[#8a8d93] uppercase mb-0.5 flex items-center justify-between">
                          <span>Net Realized R</span>
                          <span className="text-[10px] text-[#5a5d64] normal-case">Без цілі челенджу</span>
                        </div>
                        <div
                          className={`text-2xl font-bold font-mono ${
                            netR > 0 ? 'text-[#34d399]' : netR < 0 ? 'text-[#f87171]' : 'text-[#ededed]'
                          }`}
                        >
                          {netR > 0 ? `+${netR}R` : `${netR}R`}
                        </div>
                      </div>
                    );
                  }

                  if (progress.status === 'insufficient_data') {
                    return (
                      <div className="bg-[#121315] rounded-md p-2.5 border border-[#26282c] mb-2.5 space-y-1.5" data-testid={`target-progress-${acc.id}`}>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8a8d93] flex items-center gap-1.5">
                            <Target className="w-3.5 h-3.5 text-[#8a8d93]" />
                            {t('analytics:accounts_tab.target_progress_title')}
                          </span>
                          {progress.targetPct !== null && (
                            <span className="text-[11px] font-mono text-[#8a8d93]">
                              {t('analytics:accounts_tab.profit_target')}: +{progress.targetPct}%
                            </span>
                          )}
                        </div>
                        <div className="py-2 px-2.5 rounded bg-[#18191c] border border-[#3e3418] flex items-center gap-2" data-testid="target-insufficient-data">
                          <AlertTriangle className="w-3.5 h-3.5 text-[#fbbf24] flex-shrink-0" />
                          <div className="text-[11px] text-[#fbbf24] font-medium leading-tight">
                            {isEn ? 'Insufficient data for target calculation' : 'Недостатньо даних для розрахунку'}
                          </div>
                        </div>
                      </div>
                    );
                  }

                  // Challenge In Progress, Loss, or Achieved
                  const isAchieved = progress.status === 'achieved';
                  const isLoss = progress.status === 'loss';
                  const clampedProgress = isLoss ? 0 : Math.min(100, Math.max(0, progress.progressPct));

                  return (
                    <div className="bg-[#121315] rounded-md p-2.5 border border-[#26282c] mb-2.5 space-y-2" data-testid={`target-progress-${acc.id}`}>
                      {/* Top status & progress percent */}
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5">
                          <Target className="w-3.5 h-3.5 text-[#8a8d93]" />
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8a8d93]">
                            {t('analytics:accounts_tab.target_progress_title')}
                          </span>
                        </div>
                        <div className="font-mono text-xs font-bold" data-testid="target-progress-percent">
                          {isAchieved ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-[#162319] text-[#34d399] border border-[#284932] text-[10px] font-semibold">
                              <CheckCircle2 className="w-3 h-3 text-[#34d399]" />
                              100% ({isEn ? 'Passed' : 'Виконано'})
                            </span>
                          ) : isLoss ? (
                            <span className="text-[#f87171]">0% ({isEn ? 'Loss' : 'Збиток'})</span>
                          ) : (
                            <span className="text-[#34d399]">{progress.progressPct}%</span>
                          )}
                        </div>
                      </div>

                      {/* Horizontal Progress Bar */}
                      <div className="w-full h-2 rounded-full bg-[#1c1d20] overflow-hidden" data-testid="target-progress-bar">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isAchieved
                              ? 'bg-[#34d399]'
                              : isLoss
                              ? 'bg-[#f87171]'
                              : 'bg-gradient-to-r from-[#22c55e] to-[#34d399]'
                          }`}
                          style={{ width: `${clampedProgress}%` }}
                        />
                      </div>

                      {/* 3-Part Metric Breakdown: Achieved % | Target % | Remaining pp */}
                      <div className="grid grid-cols-3 gap-1 pt-1 text-center font-mono border-t border-[#1c1d20]/80">
                        <div className="text-left" data-testid="target-progress-achieved">
                          <span className="text-[9px] text-[#5a5d64] block font-sans uppercase">
                            {isLoss ? (isEn ? 'Current PnL' : 'Поточний PnL') : t('analytics:accounts_tab.achieved')}
                          </span>
                          <span
                            className={`text-xs font-semibold ${
                              progress.achievedPct > 0
                                ? 'text-[#34d399]'
                                : progress.achievedPct < 0
                                ? 'text-[#f87171]'
                                : 'text-[#ededed]'
                            }`}
                          >
                            {progress.achievedPct > 0 ? `+${progress.achievedPct}%` : `${progress.achievedPct}%`}
                          </span>
                        </div>

                        <div data-testid="target-progress-target">
                          <span className="text-[9px] text-[#5a5d64] block font-sans uppercase">{t('analytics:accounts_tab.profit_target')}</span>
                          <span className="text-xs font-semibold text-[#ededed]">
                            +{progress.targetPct}%
                          </span>
                        </div>

                        <div className="text-right" data-testid="target-progress-remaining">
                          <span className="text-[9px] text-[#5a5d64] block font-sans uppercase">{t('analytics:accounts_tab.remaining')}</span>
                          <span
                            className={`text-xs font-semibold ${
                              isAchieved
                                ? 'text-[#34d399]'
                                : isLoss
                                ? 'text-[#f87171]'
                                : 'text-[#8a8d93]'
                            }`}
                          >
                            {isAchieved ? (isEn ? '0.0 pp' : '0.0 п.п.') : `+${progress.remainingPp} ${isEn ? 'pp' : 'п.п.'}`}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Secondary Stats Grid: Net Realized R, Winrate, Expectancy, Profit Factor */}
                <div className="grid grid-cols-2 gap-1.5 text-xs font-mono">
                  <div className="bg-[#121315] rounded p-2 border border-[#26282c]" data-testid={`card-net-r-${acc.id}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[#5a5d64] font-sans">Net R:</span>
                      <span className="text-[9px] text-[#5a5d64]">({trades} {t('common:metrics.trades_count').toLowerCase()})</span>
                    </div>
                    <span
                      className={`font-semibold text-sm ${
                        netR > 0 ? 'text-[#34d399]' : netR < 0 ? 'text-[#f87171]' : 'text-[#ededed]'
                      }`}
                    >
                      {netR > 0 ? `+${netR}R` : `${netR}R`}
                    </span>
                  </div>
                  <div className="bg-[#121315] rounded p-2 border border-[#26282c]" data-testid={`card-winrate-${acc.id}`}>
                    <span className="text-[10px] text-[#5a5d64] block font-sans">Winrate:</span>
                    <span className="font-semibold text-[#ededed]">
                      {isLoading && !stats ? '...' : winrate !== null ? `${winrate}%` : 'N/A'}
                    </span>
                    {stats && (
                      <span className="text-[10px] text-[#5a5d64] ml-1">
                        ({stats.wins}W/{stats.losses}L)
                      </span>
                    )}
                  </div>
                  <div className="bg-[#121315] rounded p-2 border border-[#26282c]" data-testid={`card-expectancy-${acc.id}`}>
                    <span className="text-[10px] text-[#5a5d64] block font-sans">Expectancy:</span>
                    <span className="font-semibold text-[#ededed]">
                      {isLoading && !stats ? '...' : exp !== null ? `${exp > 0 ? `+${exp}` : exp}R` : 'N/A'}
                    </span>
                  </div>
                  <div className="bg-[#121315] rounded p-2 border border-[#26282c]" data-testid={`card-pf-${acc.id}`}>
                    <span className="text-[10px] text-[#5a5d64] block font-sans">Profit Factor:</span>
                    <span className="font-semibold text-[#ededed]">
                      {isLoading && !stats ? '...' : pf !== null ? pf : 'N/A'}
                    </span>
                  </div>
                </div>

                {/* W2: Compact Challenge Context Badge */}
                {prof ? (
                  <div
                    data-testid={`account-rules-badge-${acc.id}`}
                    className="mt-2.5 px-2.5 py-1.5 rounded bg-[#121315] border border-[#26282c] flex items-center justify-between text-[11px]"
                  >
                    <span className="text-[#8a8d93] font-medium flex items-center gap-1.5">
                      <Shield className="w-3 h-3 text-[#38bdf8]" />
                      <span>{prof.provider_id.toUpperCase()}</span>
                      <span>·</span>
                      <span>{prof.program_id}</span>
                      <span>·</span>
                      <span className="font-mono text-[#38bdf8]">{prof.phase_id}</span>
                    </span>
                    {prof.applied_rule_version_slug && (
                      <span className="text-[10px] text-[#5a5d64] font-mono">{prof.applied_rule_version_slug}</span>
                    )}
                  </div>
                ) : (
                  <div className="mt-2.5 px-2.5 py-1.5 rounded bg-[#121315] border border-[#26282c] text-[10px] text-[#5a5d64] flex items-center gap-1.5">
                    <CreditCard className="w-3 h-3 text-[#5a5d64]" />
                    <span>Власний рахунок · Без обмежень челенджу</span>
                  </div>
                )}
              </div>

              <div className="mt-3 pt-2.5 border-t border-[#26282c] flex items-center justify-between text-[11px]">
                <span className="text-[#5a5d64]">
                  {isSelected ? '✓ Обраний рахунок' : 'Клікніть для фільтрації'}
                </span>
                <span className="text-[#ededed] font-medium hover:underline">
                  {isSelected ? 'Активний' : 'Обрати →'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Comparison Table with Challenge Profiles Overview */}
      {accountsBreakdown.length > 0 && (
        <div className="bg-[#161719] border border-[#26282c] rounded-lg p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h4 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
              Зведена порівняльна таблиця рахунків та челенджів
            </h4>
            <span className="text-[11px] text-[#5a5d64]">
              Канонічна статистика та Challenge Rules Registry
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#26282c] text-[10px] font-semibold text-[#8a8d93] uppercase tracking-wider bg-[#121315]">
                  <th className="py-2.5 px-3">Рахунок</th>
                  <th className="py-2.5 px-3">Challenge Profile</th>
                  <th className="py-2.5 px-3">Rule Version</th>
                  <th className="py-2.5 px-3">Прогрес до цілі</th>
                  <th className="py-2.5 px-3">Закритих угод</th>
                  <th className="py-2.5 px-3">Winrate</th>
                  <th className="py-2.5 px-3">Expectancy</th>
                  <th className="py-2.5 px-3">Profit Factor</th>
                  <th className="py-2.5 px-3">W / L / BE</th>
                  <th className="py-2.5 px-3 text-right">Net Realized R</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#26282c] font-mono">
                {accountsBreakdown.map((item) => {
                  const accId = Number(item.key);
                  const prof = challengeProfiles[accId];

                  return (
                    <tr key={item.key} className="hover:bg-[#1c1d20]/50 transition">
                      <td className="py-2.5 px-3 font-sans font-medium text-[#ededed]">
                        {item.label}
                      </td>

                      {/* Challenge Program Column */}
                      <td className="py-2.5 px-3 font-sans">
                        {prof ? (
                          <div className="flex items-center gap-1.5">
                            <Shield className="w-3.5 h-3.5 text-[#8a8d93] flex-shrink-0" />
                            <span className="text-[11px] font-medium text-[#ededed]">
                              {prof.provider_id} • {prof.program_id}
                            </span>
                            <span className="text-[10px] px-1 py-0.2 rounded bg-[#121315] text-[#8a8d93] border border-[#26282c] font-mono">
                              {prof.phase_id}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[#5a5d64] text-[11px]">Особистий рахунок</span>
                        )}
                      </td>

                      {/* Rule Version & Verification Status Column */}
                      <td className="py-2.5 px-3">
                        {prof ? (
                          <div className="flex items-center gap-2">
                            <span
                              className="text-[10px] font-mono text-[#8a8d93] max-w-[130px] truncate block"
                              title={prof.applied_rule_version_slug || 'Кастомні правила'}
                            >
                              {prof.applied_rule_version_slug || 'Custom'}
                            </span>
                            {prof.is_rule_pinned && (
                              <span title="Pinned">
                                <Lock className="w-3 h-3 text-[#8a8d93]" />
                              </span>
                            )}
                            {prof.applicability_status === 'needs_verification' && (
                              <span className="text-[9px] px-1 rounded bg-[#1e1c14] text-[#fbbf24] border border-[#443818]">
                                Verify
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#5a5d64]">—</span>
                        )}
                      </td>

                      {/* Profit Target Progress Column */}
                      <td className="py-2.5 px-3 text-[11px] font-mono">
                        {item.target_status === 'in_progress' ? (
                          <span className="text-[#34d399] font-medium">
                            +{item.achieved_profit_pct}% / +{item.profit_target_pct}% ({item.target_progress_pct}%)
                          </span>
                        ) : item.target_status === 'achieved' ? (
                          <span className="text-[#34d399] font-semibold">100% (Виконано)</span>
                        ) : item.target_status === 'loss' ? (
                          <span className="text-[#f87171]">{item.achieved_profit_pct}% (0%)</span>
                        ) : item.target_status === 'insufficient_data' ? (
                          <span className="text-[#fbbf24]">Недостатньо даних</span>
                        ) : (
                          <span className="text-[#5a5d64]">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-[#8a8d93]">{item.closed_trades}</td>
                      <td className="py-2.5 px-3 font-medium text-[#ededed]">
                        {item.winrate !== null ? `${item.winrate}%` : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-[#8a8d93]">
                        {item.expectancy !== null && item.expectancy !== undefined
                          ? `${item.expectancy > 0 ? `+${item.expectancy}` : item.expectancy}R`
                          : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-[#8a8d93]">
                        {item.profit_factor !== null ? item.profit_factor : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-[#8a8d93] text-[11px]">
                        <span className="text-[#34d399] font-medium">{item.wins}W</span>
                        {' / '}
                        <span className="text-[#f87171] font-medium">{item.losses}L</span>
                        {' / '}
                        <span className="text-[#8a8d93]">{item.be}BE</span>
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-semibold ${
                          item.net_r > 0
                            ? 'text-[#34d399]'
                            : item.net_r < 0
                            ? 'text-[#f87171]'
                            : 'text-[#ededed]'
                        }`}
                      >
                        {item.net_r > 0 ? `+${item.net_r}R` : `${item.net_r}R`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Account Modal for Add & Edit */}
      <AccountModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={handleModalSuccess}
        accountToEdit={accountToEdit}
      />
    </div>
  );
};
