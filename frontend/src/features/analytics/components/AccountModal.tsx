import React, { useState, useEffect } from 'react';
import {
  X,
  Save,
  AlertTriangle,
  Loader2,
  Building,
  DollarSign,
  Percent,
  Shield,
  Calendar,
  Lock,
  Unlock,
  PlusCircle,
  HelpCircle,
  Compass,
  ChevronDown,
} from 'lucide-react';
import type { Account } from '../../../types/trade';
import { createAccount, updateAccount } from '../../../api/accounts';
import type {
  RulesCatalogResponse,
  ChallengeRuleVersion,
  AccountChallengeProfile,
  ApplyDiscoveredRulesResponse,
} from '../../../types/challengeRules';
import {
  fetchRulesCatalog,
  fetchRuleVersions,
  fetchAccountChallengeProfile,
  createAccountChallengeProfile,
  updateAccountChallengeProfile,
} from '../../../api/challengeRules';
import { RuleDiscoveryModal } from './RuleDiscoveryModal';

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (savedAccount: Account) => void;
  accountToEdit?: Account | null;
  onRulesApplied?: () => void;
}

const PROVIDER_PRESETS = [
  'FTMO',
  'FundingPips',
  'Topstep',
  'The Funded Trader',
  'Binance',
  'Interactive Brokers',
  'Bybit',
  'Personal',
  'Other',
];

const ACCOUNT_TYPE_PRESETS = [
  'Prop Challenge',
  'Prop Funded',
  'Personal Live',
  'Demo',
  'Evaluation Phase 1',
  'Evaluation Phase 2',
];

const CURRENCY_PRESETS = ['USD', 'EUR', 'GBP', 'USDT', 'CZK'];

const BALANCE_PRESETS = [
  { label: '5K', value: 5000 },
  { label: '10K', value: 10000 },
  { label: '25K', value: 25000 },
  { label: '50K', value: 50000 },
  { label: '100K', value: 100000 },
  { label: '200K', value: 200000 },
];

const formatProgramName = (id: string) => {
  return id
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

const formatPhaseName = (id: string) => {
  if (id === 'step_1' || id === 'phase_1') return 'Phase 1 (Evaluation / Step 1)';
  if (id === 'step_2' || id === 'phase_2') return 'Phase 2 (Verification / Step 2)';
  if (id === 'funded') return 'Funded (Live / Stage 3)';
  return id
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  accountToEdit,
  onRulesApplied,
}) => {
  const isEdit = Boolean(accountToEdit);

  // Account Core Fields
  const [name, setName] = useState('');
  const [provider, setProvider] = useState('FTMO');
  const [customProvider, setCustomProvider] = useState('');
  const [accountType, setAccountType] = useState('Prop Challenge');
  const [customAccountType, setCustomAccountType] = useState('');
  const [initialBalance, setInitialBalance] = useState<string>('100000');
  const [currency, setCurrency] = useState('USD');
  const [defaultRiskPct, setDefaultRiskPct] = useState<string>('0.5');
  const [isActive, setIsActive] = useState<boolean>(true);

  // Challenge Profile Fields
  const [enableChallenge, setEnableChallenge] = useState<boolean>(true);
  const [catalog, setCatalog] = useState<RulesCatalogResponse | null>(null);
  const [challengeProgram, setChallengeProgram] = useState('standard');
  const [challengePhase, setChallengePhase] = useState('step_1');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [activationDate, setActivationDate] = useState('');
  const [availableVersions, setAvailableVersions] = useState<ChallengeRuleVersion[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string>('');
  const [isRulePinned, setIsRulePinned] = useState<boolean>(true);
  const [existingProfile, setExistingProfile] = useState<AccountChallengeProfile | null>(null);
  const [challengeNotes, setChallengeNotes] = useState<string>('');

  // Custom Overrides Form (for empty state or manual fine-tuning)
  const [showCustomOverrides, setShowCustomOverrides] = useState<boolean>(false);
  const [overrideProfitTarget, setOverrideProfitTarget] = useState<string>('');
  const [overrideDailyLoss, setOverrideDailyLoss] = useState<string>('');
  const [overrideMaxLoss, setOverrideMaxLoss] = useState<string>('');
  const [overrideDrawdownType, setOverrideDrawdownType] = useState<'balance' | 'trailing' | ''>('');
  const [overrideWeekendHolding, setOverrideWeekendHolding] = useState<string>('');

  const [loadingVersions, setLoadingVersions] = useState<boolean>(false);
  const [versionLoadError, setVersionLoadError] = useState<string | null>(null);
  const [reloadVersionsKey, setReloadVersionsKey] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Official Rule Discovery Modal state
  const [showDiscoveryModal, setShowDiscoveryModal] = useState<boolean>(false);

  const handleDiscoveryApplied = (_res: ApplyDiscoveredRulesResponse) => {
    if (onRulesApplied) {
      onRulesApplied();
    }
    if (accountToEdit?.id) {
      fetchAccountChallengeProfile(accountToEdit.id)
        .then((prof) => {
          if (prof) {
            setExistingProfile(prof);
            setChallengeNotes(prof.notes || '');
            if (prof.custom_overrides) {
              if (prof.custom_overrides.profit_target_pct?.numeric_value !== undefined) {
                setOverrideProfitTarget(String(prof.custom_overrides.profit_target_pct.numeric_value));
              }
              if (prof.custom_overrides.daily_loss_limit_pct?.numeric_value !== undefined) {
                setOverrideDailyLoss(String(prof.custom_overrides.daily_loss_limit_pct.numeric_value));
              }
              if (prof.custom_overrides.max_total_drawdown_pct?.numeric_value !== undefined) {
                setOverrideMaxLoss(String(prof.custom_overrides.max_total_drawdown_pct.numeric_value));
              }
              if (prof.custom_overrides.drawdown_calc_type?.text_value !== undefined) {
                const dt = prof.custom_overrides.drawdown_calc_type.text_value;
                setOverrideDrawdownType(dt === 'static_balance' || dt === 'balance' ? 'balance' : 'trailing');
              }
              if (prof.custom_overrides.weekend_holding?.boolean_value !== undefined) {
                setOverrideWeekendHolding(prof.custom_overrides.weekend_holding.boolean_value ? 'true' : 'false');
              }
              setShowCustomOverrides(true);
            }
          }
        })
        .catch(console.error);
    }
  };

  // Initialize or reset form on open
  useEffect(() => {
    if (!isOpen) return;

    setError(null);
    setShowCustomOverrides(false);

    // Fetch catalog
    fetchRulesCatalog()
      .then((cat) => setCatalog(cat))
      .catch((err) => console.error('Failed to load rules catalog:', err));

    if (accountToEdit) {
      setName(accountToEdit.name);
      if (PROVIDER_PRESETS.includes(accountToEdit.provider)) {
        setProvider(accountToEdit.provider);
        setCustomProvider('');
      } else {
        setProvider('Other');
        setCustomProvider(accountToEdit.provider);
      }

      if (ACCOUNT_TYPE_PRESETS.includes(accountToEdit.account_type)) {
        setAccountType(accountToEdit.account_type);
        setCustomAccountType('');
      } else {
        setAccountType('Other');
        setCustomAccountType(accountToEdit.account_type);
      }

      setInitialBalance(
        accountToEdit.initial_balance !== undefined && accountToEdit.initial_balance !== null
          ? String(accountToEdit.initial_balance)
          : ''
      );
      setCurrency(accountToEdit.currency || 'USD');
      setDefaultRiskPct(String(accountToEdit.default_risk_pct ?? 1.0));
      setIsActive(accountToEdit.is_active ?? true);

      // Check existing challenge profile
      fetchAccountChallengeProfile(accountToEdit.id)
        .then((prof) => {
          setExistingProfile(prof);
          if (prof) {
            setEnableChallenge(true);
            setChallengeProgram(prof.program_id);
            setChallengePhase(prof.phase_id);
            setPurchaseDate(prof.purchase_date || '');
            setActivationDate(prof.activation_date || '');
            setSelectedVersionId(prof.applied_rule_version_id ? String(prof.applied_rule_version_id) : '');
            setIsRulePinned(prof.is_rule_pinned);
            setChallengeNotes(prof.notes || '');

            // Fallback initialBalance from profile account_size if initial_balance was null/empty
            setInitialBalance((prev) => (prev ? prev : (prof.account_size ? String(prof.account_size) : '')));

            if (prof.custom_overrides && Object.keys(prof.custom_overrides).length > 0) {
              setShowCustomOverrides(true);
              const ov = prof.custom_overrides;
              if (ov.profit_target_pct?.numeric_value !== undefined) {
                setOverrideProfitTarget(String(ov.profit_target_pct.numeric_value));
              } else {
                setOverrideProfitTarget('');
              }
              if (ov.daily_loss_limit_pct?.numeric_value !== undefined) {
                setOverrideDailyLoss(String(ov.daily_loss_limit_pct.numeric_value));
              } else {
                setOverrideDailyLoss('');
              }
              if (ov.max_loss_limit_pct?.numeric_value !== undefined) {
                setOverrideMaxLoss(String(ov.max_loss_limit_pct.numeric_value));
              } else {
                setOverrideMaxLoss('');
              }
              if (ov.drawdown_calc_type?.text_value) {
                setOverrideDrawdownType(ov.drawdown_calc_type.text_value as any);
              } else {
                setOverrideDrawdownType('');
              }
              if (ov.weekend_holding?.boolean_value !== undefined) {
                setOverrideWeekendHolding(String(ov.weekend_holding.boolean_value));
              } else {
                setOverrideWeekendHolding('');
              }
            } else {
              setOverrideProfitTarget('');
              setOverrideDailyLoss('');
              setOverrideMaxLoss('');
              setOverrideDrawdownType('');
              setOverrideWeekendHolding('');
            }
          } else {
            setChallengeNotes('');
            const isProp = ['Prop Challenge', 'Evaluation Phase 1', 'Evaluation Phase 2', 'Prop Funded'].includes(
              accountToEdit.account_type
            );
            setEnableChallenge(isProp);
          }
        })
        .catch(() => {
          setExistingProfile(null);
          setChallengeNotes('');
        });
    } else {
      setName('');
      setProvider('FTMO');
      setCustomProvider('');
      setAccountType('Prop Challenge');
      setCustomAccountType('');
      setInitialBalance('100000');
      setCurrency('USD');
      setDefaultRiskPct('0.5');
      setIsActive(true);
      setEnableChallenge(true);
      setChallengeProgram('standard');
      setChallengePhase('step_1');
      setPurchaseDate('');
      setActivationDate('');
      setSelectedVersionId('');
      setIsRulePinned(true);
      setExistingProfile(null);
      setChallengeNotes('');
      setShowCustomOverrides(false);
      setOverrideProfitTarget('');
      setOverrideDailyLoss('');
      setOverrideMaxLoss('');
      setOverrideDrawdownType('');
      setOverrideWeekendHolding('');
    }
  }, [isOpen, accountToEdit]);

  // Adjust enableChallenge when accountType changes on create
  useEffect(() => {
    if (!isEdit) {
      const isProp = ['Prop Challenge', 'Evaluation Phase 1', 'Evaluation Phase 2', 'Prop Funded'].includes(
        accountType
      );
      setEnableChallenge(isProp);
    }
  }, [accountType, isEdit]);

  // Fetch available versions when provider / program / phase change
  const effectiveProviderId = (provider === 'Other' ? customProvider.trim() : provider)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');

  const effectiveProgramId = challengeProgram.trim().toLowerCase().replace(/\s+/g, '_');
  const effectivePhaseId = challengePhase.trim().toLowerCase().replace(/\s+/g, '_');

  useEffect(() => {
    if (!isOpen || !enableChallenge || !effectiveProviderId) {
      setAvailableVersions([]);
      setVersionLoadError(null);
      return;
    }

    let isMounted = true;
    setLoadingVersions(true);
    setVersionLoadError(null);

    fetchRuleVersions({
      provider_id: effectiveProviderId,
      program_id: effectiveProgramId,
      phase_id: effectivePhaseId,
    })
      .then((versions) => {
        if (!isMounted) return;
        setAvailableVersions(versions);
        if (versions.length > 0 && !selectedVersionId) {
          // Default to latest published version if available
          const latestPub = versions.find((v) => v.is_published) || versions[0];
          setSelectedVersionId(String(latestPub.id));
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        console.error('Failed to load rule versions for program:', err);
        setVersionLoadError(err?.message || 'Не вдалося завантажити правила з сервера');
      })
      .finally(() => {
        if (isMounted) setLoadingVersions(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, enableChallenge, effectiveProviderId, effectiveProgramId, effectivePhaseId, reloadVersionsKey]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Введіть назву або ідентифікатор рахунку');
      return;
    }

    const finalProvider = (provider === 'Other' ? customProvider.trim() : provider) || 'Other';
    const finalAccountType = (accountType === 'Other' ? customAccountType.trim() : accountType) || 'Prop Challenge';
    const parsedRisk = parseFloat(defaultRiskPct);
    if (isNaN(parsedRisk) || parsedRisk <= 0 || parsedRisk > 100) {
      setError('Вкажіть коректний базовий ризик від 0.01% до 100%');
      return;
    }

    const parsedBalance = initialBalance.trim() ? parseFloat(initialBalance) : undefined;
    if (parsedBalance !== undefined && (isNaN(parsedBalance) || parsedBalance < 0)) {
      setError('Вкажіть коректний початковий баланс');
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);

      // 1. Save Core Account
      let saved: Account;
      if (isEdit && accountToEdit) {
        saved = await updateAccount(accountToEdit.id, {
          name: trimmedName,
          provider: finalProvider,
          account_type: finalAccountType,
          initial_balance: parsedBalance,
          currency,
          default_risk_pct: parsedRisk,
          is_active: isActive,
        });
      } else {
        saved = await createAccount({
          name: trimmedName,
          provider: finalProvider,
          account_type: finalAccountType,
          initial_balance: parsedBalance,
          currency,
          default_risk_pct: parsedRisk,
          is_active: isActive,
        });
      }

      // 2. Handle Challenge Profile if enabled
      if (enableChallenge) {
        // Deep clone existing custom_overrides so extra parameters or inner metadata are preserved
        const mergedOverrides: Record<string, any> = existingProfile?.custom_overrides
          ? JSON.parse(JSON.stringify(existingProfile.custom_overrides))
          : {};

        if (overrideProfitTarget.trim()) {
          const val = parseFloat(overrideProfitTarget);
          mergedOverrides.profit_target_pct = {
            ...(mergedOverrides.profit_target_pct || {}),
            state: 'known',
            numeric_value: val,
            text_value: undefined,
            boolean_value: undefined,
          };
        } else if (existingProfile?.custom_overrides?.profit_target_pct) {
          delete mergedOverrides.profit_target_pct;
        }

        if (overrideDailyLoss.trim()) {
          const val = parseFloat(overrideDailyLoss);
          mergedOverrides.daily_loss_limit_pct = {
            ...(mergedOverrides.daily_loss_limit_pct || {}),
            state: 'known',
            numeric_value: val,
            text_value: undefined,
            boolean_value: undefined,
          };
        } else if (existingProfile?.custom_overrides?.daily_loss_limit_pct) {
          delete mergedOverrides.daily_loss_limit_pct;
        }

        if (overrideMaxLoss.trim()) {
          const val = parseFloat(overrideMaxLoss);
          mergedOverrides.max_loss_limit_pct = {
            ...(mergedOverrides.max_loss_limit_pct || {}),
            state: 'known',
            numeric_value: val,
            text_value: undefined,
            boolean_value: undefined,
          };
        } else if (existingProfile?.custom_overrides?.max_loss_limit_pct) {
          delete mergedOverrides.max_loss_limit_pct;
        }

        if (overrideDrawdownType) {
          mergedOverrides.drawdown_calc_type = {
            ...(mergedOverrides.drawdown_calc_type || {}),
            state: 'known',
            text_value: overrideDrawdownType,
            numeric_value: undefined,
            boolean_value: undefined,
          };
        } else if (existingProfile?.custom_overrides?.drawdown_calc_type) {
          delete mergedOverrides.drawdown_calc_type;
        }

        if (overrideWeekendHolding === 'true' || overrideWeekendHolding === 'false') {
          mergedOverrides.weekend_holding = {
            ...(mergedOverrides.weekend_holding || {}),
            state: 'known',
            boolean_value: overrideWeekendHolding === 'true',
            numeric_value: undefined,
            text_value: undefined,
          };
        } else if (existingProfile?.custom_overrides?.weekend_holding) {
          delete mergedOverrides.weekend_holding;
        }

        const customOverridesPayload = Object.keys(mergedOverrides).length > 0 ? mergedOverrides : null;
        const targetVersionIdNum = selectedVersionId ? parseInt(selectedVersionId, 10) : null;
        
        let targetApplicabilityStatus: string;
        if (existingProfile?.applicability_status) {
          if (customOverridesPayload && existingProfile.applicability_status === 'active_confirmed') {
            targetApplicabilityStatus = 'needs_verification';
          } else {
            targetApplicabilityStatus = existingProfile.applicability_status;
          }
        } else {
          targetApplicabilityStatus = customOverridesPayload
            ? 'needs_verification'
            : (targetVersionIdNum ? 'active_confirmed' : 'needs_verification');
        }

        const targetAccountSize = parsedBalance !== undefined
          ? parsedBalance
          : (existingProfile?.account_size ?? 100000);

        if (existingProfile) {
          await updateAccountChallengeProfile(saved.id, {
            provider_id: effectiveProviderId || 'other',
            program_id: effectiveProgramId || 'standard',
            phase_id: effectivePhaseId || 'step_1',
            account_size: targetAccountSize,
            purchase_date: purchaseDate || null,
            activation_date: activationDate || null,
            is_rule_pinned: isRulePinned,
            custom_overrides: customOverridesPayload,
            applicability_status: targetApplicabilityStatus,
            notes: challengeNotes.trim() || null,
          });
        } else {
          await createAccountChallengeProfile(saved.id, {
            account_id: saved.id,
            provider_id: effectiveProviderId || 'other',
            program_id: effectiveProgramId || 'standard',
            phase_id: effectivePhaseId || 'step_1',
            account_size: targetAccountSize,
            applied_rule_version_id: targetVersionIdNum,
            purchase_date: purchaseDate || null,
            activation_date: activationDate || null,
            is_rule_pinned: isRulePinned,
            custom_overrides: customOverridesPayload,
            applicability_status: targetApplicabilityStatus,
            notes: challengeNotes.trim() || null,
          });
        }
      }

      onSuccess(saved);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Не вдалося зберегти рахунок або параметри челенджу');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Program presets from catalog
  const catalogProvider = catalog?.providers?.find(
    (p) => p.provider_id.toLowerCase() === effectiveProviderId.toLowerCase()
  );
  const catalogPrograms = catalogProvider?.programs || [];
  const catalogCurrentProgram = catalogPrograms.find(
    (pr) => pr.program_id.toLowerCase() === effectiveProgramId.toLowerCase()
  );
  const catalogPhases = catalogCurrentProgram?.phases || [];

  return (
    <div
      data-testid="account-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-[#161719] border border-[#26282c] rounded-xl w-full max-w-2xl p-6 shadow-2xl relative my-8 max-h-[90vh] overflow-y-auto text-[#ededed]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#26282c] mb-5">
          <div>
            <h3 className="text-sm font-semibold text-[#ededed] tracking-wide flex items-center gap-2">
              <Building className="w-4 h-4 text-[#8a8d93]" />
              {isEdit ? 'Редагувати торговий рахунок' : 'Створити новий рахунок'}
            </h3>
            <p className="text-xs text-[#8a8d93] mt-0.5">
              Налаштування параметрів брокера, ризику та правил проп-челенджу.
            </p>
          </div>
          <button
            type="button"
            data-testid="account-modal-close-btn"
            onClick={onClose}
            className="p-1 rounded-md text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-[#281719] border border-[#4d2729] flex items-start gap-2.5 text-xs text-[#f87171] mb-4">
            <AlertTriangle className="w-4 h-4 text-[#f87171] flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Section 1: Account Core Identity */}
          <div className="space-y-4">
            <div>
              <label className="block text-[11px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1">
                Назва рахунку (Name / Alias) <span className="text-[#f87171]">*</span>
              </label>
              <input
                type="text"
                required
                data-testid="account-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. FTMO Challenge 100k (Step 1) або Personal Scalp"
                className="w-full bg-[#121315] border border-[#26282c] rounded-md px-3 py-1.5 text-xs font-semibold text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
              />
            </div>

            {/* Provider & Type */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1">
                  Брокер / Провайдер <span className="text-[#f87171]">*</span>
                </label>
                <div className="relative">
                  <select
                    value={provider}
                    data-testid="account-provider-select"
                    onChange={(e) => setProvider(e.target.value)}
                    className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] font-medium cursor-pointer"
                  >
                    {PROVIDER_PRESETS.map((p) => (
                      <option key={p} value={p} className="bg-[#121316] text-[#ededed]">
                        {p}
                      </option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
                    <ChevronDown className="w-3.5 h-3.5" />
                  </div>
                </div>
                {provider === 'Other' && (
                  <input
                    type="text"
                    required
                    data-testid="account-custom-provider"
                    value={customProvider}
                    onChange={(e) => setCustomProvider(e.target.value)}
                    placeholder="Вкажіть назву брокера"
                    className="w-full mt-1.5 bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
                  />
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1">
                  Тип рахунку <span className="text-[#f87171]">*</span>
                </label>
                <div className="relative">
                  <select
                    value={accountType}
                    data-testid="account-type-select"
                    onChange={(e) => setAccountType(e.target.value)}
                    className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] font-medium cursor-pointer"
                  >
                    {ACCOUNT_TYPE_PRESETS.map((t) => (
                      <option key={t} value={t} className="bg-[#121316] text-[#ededed]">
                        {t}
                      </option>
                    ))}
                    <option value="Other" className="bg-[#121316] text-[#ededed]">Інший (вказати вручну)</option>
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
                    <ChevronDown className="w-3.5 h-3.5" />
                  </div>
                </div>
                {accountType === 'Other' && (
                  <input
                    type="text"
                    required
                    data-testid="account-custom-type"
                    value={customAccountType}
                    onChange={(e) => setCustomAccountType(e.target.value)}
                    placeholder="Вкажіть тип"
                    className="w-full mt-1.5 bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
                  />
                )}
              </div>
            </div>

            {/* Financial Parameters */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1 flex items-center gap-1">
                  <DollarSign className="w-3 h-3 text-[#8a8d93]" />
                  Початковий баланс (Initial)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  data-testid="account-balance-input"
                  value={initialBalance}
                  onChange={(e) => setInitialBalance(e.target.value)}
                  placeholder="100000"
                  className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] font-mono [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                {/* Balance Presets */}
                <div className="flex items-center gap-1 flex-wrap mt-1.5">
                  {BALANCE_PRESETS.map((p) => {
                    const isSelected = parseFloat(initialBalance) === p.value;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        data-testid={`preset-balance-${p.label.toLowerCase()}`}
                        onClick={() => setInitialBalance(String(p.value))}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono transition border ${
                          isSelected
                            ? 'bg-[#ededed] text-[#111213] border-[#ededed] font-bold'
                            : 'bg-[#161719] text-[#8a8d93] border-[#26282c] hover:text-[#ededed] hover:border-[#3e4147]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-[#5a5d64] mt-1 leading-tight">
                  Початковий депозит. Поточний баланс вираховується динамічно з угод.
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1">
                  Валюта
                </label>
                <div className="relative">
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] font-mono font-medium cursor-pointer"
                  >
                    {CURRENCY_PRESETS.map((c) => (
                      <option key={c} value={c} className="bg-[#121316] text-[#ededed]">
                        {c}
                      </option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
                    <ChevronDown className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1 flex items-center gap-1">
                  <Percent className="w-3 h-3 text-[#fbbf24]" />
                  Базовий ризик % <span className="text-[#f87171]">*</span>
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  max="100"
                  required
                  data-testid="account-risk-input"
                  value={defaultRiskPct}
                  onChange={(e) => setDefaultRiskPct(e.target.value)}
                  placeholder="0.5"
                  className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#fbbf24] focus:outline-none focus:border-[#4b4e57] font-mono [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Challenge Rules Profile Integration */}
          <div className="pt-3 border-t border-[#26282c]">
            <div className="flex items-center justify-between mb-3">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  data-testid="enable-challenge-checkbox"
                  checked={enableChallenge}
                  onChange={(e) => setEnableChallenge(e.target.checked)}
                  className="rounded border-[#26282c] text-[#ededed] focus:ring-0 h-4 w-4 bg-[#121315]"
                />
                <span className="text-xs font-medium text-[#ededed] flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-[#8a8d93]" />
                  Умови проп-челенджу (Challenge Rules Profile)
                </span>
              </label>
              <span className="text-[10px] text-[#5a5d64]">
                {enableChallenge ? 'Активовано для рахунку' : 'Вимкнено (звичайний рахунок)'}
              </span>
            </div>

            {enableChallenge && (
              <div className="rounded-lg bg-[#121315] border border-[#26282c] p-4 space-y-4">
                {/* Program & Phase Selector */}
                {!effectiveProviderId ? (
                  <div className="p-3 rounded-md bg-[#161719] border border-[#26282c] text-xs text-[#8a8d93]">
                    Оберіть брокера / провайдера вище, щоб завантажити доступні програми челенджу з реєстру.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider">
                          Програма челенджу (Program)
                        </label>
                        {catalogPrograms.length > 0 && (
                          <span className="text-[9px] text-[#5a5d64]">з каталогу або власна</span>
                        )}
                      </div>
                      {catalogPrograms.length > 0 && (
                        <div className="relative mb-1.5">
                          <select
                            data-testid="challenge-program-select"
                            value={
                              catalogPrograms.some((pr) => pr.program_id.toLowerCase() === challengeProgram.toLowerCase())
                                ? challengeProgram
                                : '__custom__'
                            }
                            onChange={(e) => {
                              if (e.target.value !== '__custom__') {
                                setChallengeProgram(e.target.value);
                              } else {
                                setChallengeProgram('');
                              }
                            }}
                            className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] font-medium cursor-pointer"
                          >
                            <option value="" className="bg-[#121316] text-[#ededed]">-- Оберіть програму з реєстру --</option>
                            {catalogPrograms.map((pr) => (
                              <option key={pr.program_id} value={pr.program_id} className="bg-[#121316] text-[#ededed]">
                                {formatProgramName(pr.program_id)}
                              </option>
                            ))}
                            <option value="__custom__" className="bg-[#121316] text-[#ededed]">+ Власна програма (Custom Program)...</option>
                          </select>
                          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
                            <ChevronDown className="w-3.5 h-3.5" />
                          </div>
                        </div>
                      )}
                      <input
                        type="text"
                        data-testid="challenge-program-input"
                        value={challengeProgram}
                        onChange={(e) => setChallengeProgram(e.target.value)}
                        placeholder={catalogPrograms.length > 0 ? "Або уточніть назву програми..." : "e.g. standard, evaluation, swing"}
                        className="w-full bg-[#161719] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] font-medium"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider">
                          Фаза / Етап (Phase)
                        </label>
                        {catalogPhases.length > 0 && (
                          <span className="text-[9px] text-[#5a5d64]">з каталогу або власна</span>
                        )}
                      </div>
                      {catalogPhases.length > 0 && (
                        <div className="relative mb-1.5">
                          <select
                            data-testid="challenge-phase-select"
                            value={
                              catalogPhases.some((ph) => ph.phase_id.toLowerCase() === challengePhase.toLowerCase())
                                ? challengePhase
                                : '__custom__'
                            }
                            onChange={(e) => {
                              if (e.target.value !== '__custom__') {
                                setChallengePhase(e.target.value);
                              } else {
                                setChallengePhase('');
                              }
                            }}
                            className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] font-medium cursor-pointer"
                          >
                            <option value="" className="bg-[#121316] text-[#ededed]">-- Оберіть фазу з реєстру --</option>
                            {catalogPhases.map((ph) => (
                              <option key={ph.phase_id} value={ph.phase_id} className="bg-[#121316] text-[#ededed]">
                                {formatPhaseName(ph.phase_id)}
                              </option>
                            ))}
                            <option value="__custom__" className="bg-[#121316] text-[#ededed]">+ Власна фаза (Custom Phase)...</option>
                          </select>
                          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
                            <ChevronDown className="w-3.5 h-3.5" />
                          </div>
                        </div>
                      )}
                      <input
                        type="text"
                        data-testid="challenge-phase-input"
                        value={challengePhase}
                        onChange={(e) => setChallengePhase(e.target.value)}
                        placeholder={catalogPhases.length > 0 ? "Або уточніть назву фази..." : "e.g. step_1, step_2, funded"}
                        className="w-full bg-[#161719] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] font-medium"
                      />
                    </div>
                  </div>
                )}

                {/* Dates & Pinned Settings */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#8a8d93]" />
                      Дата покупки (Purchase)
                    </label>
                    <input
                      type="date"
                      data-testid="challenge-purchase-date"
                      value={purchaseDate}
                      onChange={(e) => setPurchaseDate(e.target.value)}
                      className="w-full bg-[#161719] border border-[#26282c] rounded-md px-2 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#8a8d93]" />
                      Дата активації (Activation)
                    </label>
                    <input
                      type="date"
                      data-testid="challenge-activation-date"
                      value={activationDate}
                      onChange={(e) => setActivationDate(e.target.value)}
                      className="w-full bg-[#161719] border border-[#26282c] rounded-md px-2 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] font-mono"
                    />
                  </div>

                  <div className="flex flex-col justify-end">
                    <label className="flex items-center gap-2 cursor-pointer select-none p-1.5 rounded-md bg-[#161719] border border-[#26282c]">
                      <input
                        type="checkbox"
                        checked={isRulePinned}
                        onChange={(e) => setIsRulePinned(e.target.checked)}
                        className="rounded border-[#26282c] text-[#ededed] focus:ring-0 h-4 w-4 bg-[#121315]"
                      />
                      <span className="text-[11px] font-medium text-[#ededed] flex items-center gap-1">
                        {isRulePinned ? <Lock className="w-3.5 h-3.5 text-[#ededed]" /> : <Unlock className="w-3.5 h-3.5 text-[#5a5d64]" />}
                        Закріпити версію
                      </span>
                    </label>
                  </div>
                </div>

                {/* Rule Version Selector or Empty State */}
                <div>
                  <div className="flex items-center justify-between mb-1 gap-2 flex-wrap">
                    <label className="text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider">
                      Офіційна редакція правил (Rule Version)
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowDiscoveryModal(true)}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold bg-[#2a2415] hover:bg-[#382f1b] text-[#fbbf24] border border-[#523e1b] transition shadow-sm"
                        title="Знайти офіційні правила в Help Center та базі знань"
                        data-testid="discover-official-rules-btn"
                      >
                        <Compass className="w-3.5 h-3.5" />
                        <span>Знайти офіційні правила</span>
                      </button>
                      {existingProfile?.custom_overrides && Object.keys(existingProfile.custom_overrides).length > 0 && (
                        <span className="text-[10px] text-[#c084fc] font-medium flex items-center gap-1">
                          <Shield className="w-3 h-3" />
                          Кастомні правила збережено ({Object.keys(existingProfile.custom_overrides).length})
                        </span>
                      )}
                    </div>
                  </div>

                  {loadingVersions ? (
                    <div className="flex items-center gap-2 text-xs text-[#8a8d93] py-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8a8d93]" />
                      <span>Перевірка доступних правил проп-фірми...</span>
                    </div>
                  ) : versionLoadError ? (
                    <div className="p-3.5 rounded-lg bg-[#281719] border border-[#4d2729] space-y-2">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-[#f87171] flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-semibold text-[#f87171]">
                            Помилка завантаження версій правил
                          </p>
                          <p className="text-[11px] text-[#8a8d93] leading-relaxed mt-0.5">
                            {versionLoadError}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReloadVersionsKey((k) => k + 1)}
                        className="px-2.5 py-1 rounded bg-[#1c1d20] hover:bg-[#26282c] text-[#ededed] font-medium text-xs transition border border-[#26282c]"
                      >
                        Спробувати знову
                      </button>
                    </div>
                  ) : availableVersions.length > 0 ? (
                    <div className="space-y-1.5">
                      <div className="relative">
                        <select
                          value={selectedVersionId}
                          data-testid="rule-version-select"
                          onChange={(e) => setSelectedVersionId(e.target.value)}
                          className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] font-mono font-medium cursor-pointer"
                        >
                          <option value="" className="bg-[#121316] text-[#ededed]">-- Без прив'язки до офіційної версії (Лише кастом) --</option>
                          {availableVersions.map((v) => (
                            <option key={v.id} value={String(v.id)} className="bg-[#121316] text-[#ededed]">
                              {v.rule_version_id} ({v.verification_status === 'human_verified' ? '✓ Перевірено' : 'Чернетка'})
                            </option>
                          ))}
                        </select>
                        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
                          <ChevronDown className="w-3.5 h-3.5" />
                        </div>
                      </div>
                      <p className="text-[10px] text-[#5a5d64]">
                        Правила завантажуються безпосередньо з B4.3 Registry і фіксують цілі прибутку та ліміти просідання.
                      </p>
                    </div>
                  ) : (
                    /* Clean Empty State */
                    <div className="p-3.5 rounded-lg bg-[#161719] border border-[#26282c] space-y-2.5">
                      <div className="flex items-start gap-2.5">
                        <HelpCircle className="w-4 h-4 text-[#fbbf24] flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-semibold text-[#ededed]">
                            Немає офіційного шаблону для {effectiveProviderId}:{effectiveProgramId}:{effectivePhaseId}
                          </p>
                          <p className="text-[11px] text-[#8a8d93] leading-relaxed mt-0.5">
                            В офіційному реєстрі поки немає опублікованої редакції для цієї програми. Рахунок функціонує за вашими індивідуальними параметрами челенджу (Custom Overrides).
                          </p>
                        </div>
                      </div>

                      {existingProfile?.custom_overrides && Object.keys(existingProfile.custom_overrides).length > 0 && (
                        <div className="p-2 rounded bg-[#121315] border border-[#26282c] text-[11px] text-[#ededed]">
                          <div className="font-semibold text-[#c084fc] mb-1">Збережені кастомні обмеження:</div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 font-mono text-[10px] text-[#8a8d93]">
                            {existingProfile.custom_overrides.profit_target_pct?.numeric_value !== undefined && (
                              <span>Target: +{existingProfile.custom_overrides.profit_target_pct.numeric_value}%</span>
                            )}
                            {existingProfile.custom_overrides.daily_loss_limit_pct?.numeric_value !== undefined && (
                              <span>Daily Loss: -{existingProfile.custom_overrides.daily_loss_limit_pct.numeric_value}%</span>
                            )}
                            {existingProfile.custom_overrides.max_loss_limit_pct?.numeric_value !== undefined && (
                              <span>Max Loss: -{existingProfile.custom_overrides.max_loss_limit_pct.numeric_value}%</span>
                            )}
                            {existingProfile.custom_overrides.drawdown_calc_type?.text_value && (
                              <span>Drawdown: {existingProfile.custom_overrides.drawdown_calc_type.text_value}</span>
                            )}
                            {existingProfile.custom_overrides.weekend_holding?.boolean_value !== undefined && (
                              <span>Weekend: {existingProfile.custom_overrides.weekend_holding.boolean_value ? 'Allowed' : 'Forbidden'}</span>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        <button
                          type="button"
                          data-testid="discover-official-rules-empty-btn"
                          onClick={() => setShowDiscoveryModal(true)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#2a2415] hover:bg-[#382f1b] text-[#fbbf24] font-semibold text-xs transition border border-[#523e1b] shadow-sm"
                        >
                          <Compass className="w-3.5 h-3.5" />
                          <span>Знайти офіційні правила в Help Center</span>
                        </button>
                        <button
                          type="button"
                          data-testid="toggle-custom-overrides-btn"
                          onClick={() => setShowCustomOverrides(!showCustomOverrides)}
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1c1d20] hover:bg-[#26282c] text-[#ededed] font-medium text-xs transition border border-[#26282c]"
                        >
                          <PlusCircle className="w-3.5 h-3.5 text-[#8a8d93]" />
                          <span>{showCustomOverrides ? 'Приховати форму кастомних параметрів' : '+ Налаштувати умови вручну (Custom Overrides)'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Custom Overrides Form (if toggled or no official template) */}
                {showCustomOverrides && (
                  <div className="p-3.5 rounded-lg bg-[#161719] border border-[#26282c] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-medium text-[#fbbf24] uppercase tracking-wider">
                        Індивідуальні обмеження (Custom Overrides)
                      </span>
                      <span className="text-[10px] text-[#5a5d64]">Перекривають базові параметри</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[10px] text-[#8a8d93] mb-1">Таргет прибутку %</label>
                        <input
                          type="number"
                          step="0.1"
                          data-testid="custom-profit-target-input"
                          value={overrideProfitTarget}
                          onChange={(e) => setOverrideProfitTarget(e.target.value)}
                          placeholder="e.g. 10.0"
                          className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2 py-1 text-xs text-[#ededed] font-mono focus:outline-none focus:border-[#4b4e57] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#8a8d93] mb-1">Денний ліміт втрат %</label>
                        <input
                          type="number"
                          step="0.1"
                          data-testid="custom-daily-loss-input"
                          value={overrideDailyLoss}
                          onChange={(e) => setOverrideDailyLoss(e.target.value)}
                          placeholder="e.g. 5.0"
                          className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2 py-1 text-xs text-[#ededed] font-mono focus:outline-none focus:border-[#4b4e57] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#8a8d93] mb-1">Макс. втрата %</label>
                        <input
                          type="number"
                          step="0.1"
                          data-testid="custom-max-loss-input"
                          value={overrideMaxLoss}
                          onChange={(e) => setOverrideMaxLoss(e.target.value)}
                          placeholder="e.g. 10.0"
                          className="w-full bg-[#121315] border border-[#26282c] rounded-md px-2 py-1 text-xs text-[#ededed] font-mono focus:outline-none focus:border-[#4b4e57] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <div>
                        <label className="block text-[10px] text-[#8a8d93] mb-1">Тип розрахунку просідання</label>
                        <div className="relative">
                          <select
                            data-testid="custom-drawdown-type-select"
                            value={overrideDrawdownType}
                            onChange={(e) => setOverrideDrawdownType(e.target.value as any)}
                            className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-2.5 pr-7 py-1 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] cursor-pointer"
                          >
                            <option value="" className="bg-[#121316] text-[#ededed]">Не задано</option>
                            <option value="balance" className="bg-[#121316] text-[#ededed]">Статичний від балансу (Static Balance)</option>
                            <option value="trailing" className="bg-[#121316] text-[#ededed]">Ковзне від еквіті (Trailing Equity)</option>
                          </select>
                          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
                            <ChevronDown className="w-3.5 h-3.5" />
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] text-[#8a8d93] mb-1">Перенесення через вихідні</label>
                        <div className="relative">
                          <select
                            data-testid="custom-weekend-holding-select"
                            value={overrideWeekendHolding}
                            onChange={(e) => setOverrideWeekendHolding(e.target.value)}
                            className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-2.5 pr-7 py-1 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] cursor-pointer"
                          >
                            <option value="" className="bg-[#121316] text-[#ededed]">Не задано</option>
                            <option value="true" className="bg-[#121316] text-[#ededed]">Дозволено (Holding Allowed)</option>
                            <option value="false" className="bg-[#121316] text-[#ededed]">Заборонено (No Weekend Holding)</option>
                          </select>
                          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
                            <ChevronDown className="w-3.5 h-3.5" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Challenge Notes */}
                <div>
                  <label className="block text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1">
                    Примітки до челенджу / правил (Notes)
                  </label>
                  <textarea
                    rows={2}
                    data-testid="challenge-notes-input"
                    value={challengeNotes}
                    onChange={(e) => setChallengeNotes(e.target.value)}
                    placeholder="Особливі умови, регламент челенджу, промокод або нотатки..."
                    className="w-full bg-[#161719] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Active / Archive Toggle */}
          <div className="pt-2 border-t border-[#26282c]">
            <label className="flex items-center gap-3 cursor-pointer p-2.5 rounded-lg bg-[#121315] border border-[#26282c] hover:border-[#3e4147] transition">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 rounded text-[#ededed] focus:ring-0 bg-[#161719] border-[#26282c] cursor-pointer"
              />
              <div className="text-xs">
                <span className="font-semibold text-[#ededed] block">
                  {isActive ? 'Активний рахунок' : 'Архівний рахунок (прихований від нових угод)'}
                </span>
                <span className="text-[10px] text-[#5a5d64]">
                  {isActive
                    ? 'Рахунок доступний для вибору в Trade Editor та Journal.'
                    : 'Рахунок не пропонується для нових виконань, але зберігається в історії та аналітиці.'}
                </span>
              </div>
            </label>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#26282c]">
            <button
              type="button"
              data-testid="cancel-account-btn"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-md bg-[#1c1d20] hover:bg-[#26282c] text-[#8a8d93] hover:text-[#ededed] border border-[#26282c] font-medium text-xs transition"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              data-testid="submit-account-btn"
              className="flex items-center gap-1.5 px-5 py-2 rounded-md bg-[#ededed] hover:bg-white text-[#111213] font-semibold text-xs transition disabled:opacity-50"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-current" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{isEdit ? 'Зберегти зміни' : 'Створити рахунок'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Official Rule Discovery Modal */}
      <RuleDiscoveryModal
        isOpen={showDiscoveryModal}
        onClose={() => setShowDiscoveryModal(false)}
        accountId={accountToEdit?.id}
        accountName={name || accountToEdit?.name}
        providerId={effectiveProviderId || provider}
        programId={effectiveProgramId || challengeProgram}
        phaseId={effectivePhaseId || challengePhase}
        accountSize={parseFloat(initialBalance) || null}
        purchaseDate={purchaseDate || null}
        activationDate={activationDate || null}
        onAppliedSuccessfully={handleDiscoveryApplied}
      />
    </div>
  );
};

