import React, { useState, useEffect } from 'react';
import {
  X,
  Shield,
  Lock,
  Unlock,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Clock,
  Loader2,
} from 'lucide-react';
import type {
  AccountChallengeProfile,
  AppliedRulesResponse,
  ChallengeRuleVersion,
} from '../../../types/challengeRules';
import {
  fetchAppliedRules,
  fetchRuleVersion,
  toggleProfilePin,
  confirmApplicability,
} from '../../../api/challengeRules';
import { ChallengeRuleParamBadge } from './ChallengeRuleParamBadge';

interface FullRulesDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: AccountChallengeProfile;
  accountName: string;
  onRefresh: () => void;
}

export const FullRulesDetailModal: React.FC<FullRulesDetailModalProps> = ({
  isOpen,
  onClose,
  profile,
  accountName,
  onRefresh,
}) => {
  const [appliedRules, setAppliedRules] = useState<AppliedRulesResponse | null>(null);
  const [ruleVersion, setRuleVersion] = useState<ChallengeRuleVersion | null>(null);
  const [loading, setLoading] = useState(false);
  const [pinLoading, setPinLoading] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmNotes, setConfirmNotes] = useState('');
  const [showConfirmInput, setShowConfirmInput] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    setLoading(true);

    Promise.all([
      fetchAppliedRules(profile.account_id),
      profile.applied_rule_version_id
        ? fetchRuleVersion(profile.applied_rule_version_id)
        : Promise.resolve(null),
    ])
      .then(([rulesRes, versionRes]) => {
        if (isMounted) {
          setAppliedRules(rulesRes);
          setRuleVersion(versionRes);
        }
      })
      .catch((err) => {
        console.error('Failed to load rules details:', err);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, profile.account_id, profile.applied_rule_version_id]);

  if (!isOpen) return null;

  const handleTogglePin = async () => {
    try {
      setPinLoading(true);
      await toggleProfilePin(profile.account_id, !profile.is_rule_pinned);
      onRefresh();
    } catch (err) {
      console.error('Failed to toggle pin:', err);
    } finally {
      setPinLoading(false);
    }
  };

  const handleConfirmApplicability = async () => {
    try {
      setConfirmLoading(true);
      await confirmApplicability(profile.account_id, confirmNotes.trim() || undefined);
      setShowConfirmInput(false);
      setConfirmNotes('');
      onRefresh();
    } catch (err) {
      console.error('Failed to confirm applicability:', err);
    } finally {
      setConfirmLoading(false);
    }
  };

  const params = appliedRules?.effective_parameters || {};
  const overriddenKeys = new Set(appliedRules?.overridden_keys || []);
  const paramEntries = Object.entries(params);

  return (
    <div
      data-testid="full-rules-detail-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div className="bg-[#161719] border border-[#26282c] rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden text-[#ededed]">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-[#26282c] bg-[#111213]">
          <div>
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#8a8d93]" />
              <h3 className="text-sm font-semibold text-[#ededed]">
                Повні правила челенджу: {accountName}
              </h3>
            </div>
            <div className="text-xs text-[#8a8d93] mt-0.5 flex items-center gap-2">
              <span className="font-medium text-[#ededed] uppercase">
                {profile.provider_id} • {profile.program_id} • {profile.phase_id}
              </span>
              <span>|</span>
              <span>Розмір: ${profile.account_size.toLocaleString()}</span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-[#8a8d93] hover:text-[#ededed] rounded-md hover:bg-[#1c1d20] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1 text-[#ededed]">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3 text-[#8a8d93]">
              <Loader2 className="w-6 h-6 animate-spin text-[#8a8d93]" />
              <span className="text-xs">Завантаження параметрів та джерел...</span>
            </div>
          ) : (
            <>
              {/* Meta strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-[#121315] border border-[#26282c] flex flex-col justify-between">
                  <span className="text-[10px] text-[#8a8d93] uppercase font-medium">Редакція правил</span>
                  <span className="text-xs font-mono font-semibold text-[#ededed] mt-1 break-all">
                    {profile.applied_rule_version_slug || 'Індивідуальні правила'}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-[#121315] border border-[#26282c] flex flex-col justify-between">
                  <span className="text-[10px] text-[#8a8d93] uppercase font-medium">Статус верифікації</span>
                  <div className="flex items-center gap-1.5 mt-1">
                    {ruleVersion?.verification_status === 'human_verified' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#34d399]">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Перевірено людиною
                      </span>
                    ) : ruleVersion?.verification_status === 'disputed' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#f87171]">
                        <AlertCircle className="w-3.5 h-3.5" /> Спірні умови
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#fbbf24]">
                        <Clock className="w-3.5 h-3.5" /> Чернетка / Не перевірено
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-[#121315] border border-[#26282c] flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-[#8a8d93] uppercase font-medium block">Захист версії</span>
                    <span className="text-xs font-medium text-[#ededed] mt-0.5 block">
                      {profile.is_rule_pinned ? '🔒 Закріплено' : '🔓 Відкріплено'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleTogglePin}
                    disabled={pinLoading}
                    className="p-1 rounded-md bg-[#1c1d20] hover:bg-[#26282c] text-[#8a8d93] hover:text-[#ededed] text-xs transition border border-[#26282c]"
                    title={profile.is_rule_pinned ? 'Відкріпити версію' : 'Закріпити версію'}
                  >
                    {profile.is_rule_pinned ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Status and Applicability warning */}
              {profile.applicability_status === 'needs_verification' && (
                <div className="p-3.5 rounded-lg bg-[#1e1c14] border border-[#443818] flex items-start justify-between gap-3 text-xs text-[#fbbf24]">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-[#fbbf24] flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-[#fbbf24]">Потрібна перевірка застосовності</p>
                      <p className="text-[#fbbf24]/80 mt-0.5 leading-relaxed">
                        Умови версії або політика grandfathering потребують вашого ручного підтвердження.
                      </p>
                      {showConfirmInput && (
                        <div className="mt-2.5 space-y-2">
                          <input
                            type="text"
                            value={confirmNotes}
                            onChange={(e) => setConfirmNotes(e.target.value)}
                            placeholder="Примітки до підтвердження (наприклад: тікет №123)"
                            className="w-full px-3 py-1.5 rounded-md bg-[#121315] border border-[#443818] text-xs text-[#ededed] focus:outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleConfirmApplicability}
                              disabled={confirmLoading}
                              className="px-3 py-1 rounded-md bg-[#fbbf24] hover:bg-amber-300 text-[#111213] font-semibold text-xs"
                            >
                              Підтвердити застосовність
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowConfirmInput(false)}
                              className="px-3 py-1 rounded-md bg-[#1c1d20] text-[#8a8d93] hover:text-[#ededed] text-xs border border-[#26282c]"
                            >
                              Скасувати
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                  {!showConfirmInput && (
                    <button
                      type="button"
                      onClick={() => setShowConfirmInput(true)}
                      className="px-3 py-1 rounded-md bg-[#fbbf24] hover:bg-amber-300 text-[#111213] font-semibold text-xs whitespace-nowrap"
                    >
                      Підтвердити
                    </button>
                  )}
                </div>
              )}

              {/* Parameters Grid */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-[#8a8d93] uppercase tracking-wider">
                    Ефективні параметри правил ({paramEntries.length})
                  </h4>
                  {overriddenKeys.size > 0 && (
                    <span className="text-[11px] text-[#fbbf24] font-medium">
                      Кастомних перевизначень: {overriddenKeys.size}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {paramEntries.map(([k, val]) => (
                    <div
                      key={k}
                      className="p-2.5 rounded-lg bg-[#121315] border border-[#26282c] flex items-center justify-between gap-3 hover:border-[#3e4147] transition"
                    >
                      <span className="font-mono text-xs text-[#ededed] truncate" title={k}>
                        {k}
                      </span>
                      <ChallengeRuleParamBadge
                        paramKey={k}
                        value={val}
                        isOverridden={overriddenKeys.has(k)}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Source References */}
              {ruleVersion && ruleVersion.sources && ruleVersion.sources.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-[#8a8d93] uppercase tracking-wider">
                    Офіційні джерела та цитати ({ruleVersion.sources.length})
                  </h4>
                  <div className="space-y-2">
                    {ruleVersion.sources.map((s) => (
                      <div
                        key={s.id}
                        className="p-2.5 rounded-lg bg-[#121315] border border-[#26282c] text-xs flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-medium text-[#ededed] flex items-center gap-2">
                            <span>{s.source_id}</span>
                            <span className="text-[10px] uppercase font-normal text-[#8a8d93] px-1.5 py-0.5 rounded bg-[#1c1d20] border border-[#26282c]">
                              {s.source_type}
                            </span>
                            {s.parameter_key && (
                              <span className="text-[10px] font-mono text-[#8a8d93]">
                                ({s.parameter_key})
                              </span>
                            )}
                          </div>
                          {s.document_clause && (
                            <p className="text-[#8a8d93] mt-0.5 text-[11px]">
                              Пункт/Клауза: <span className="text-[#ededed]">{s.document_clause}</span>
                            </p>
                          )}
                        </div>
                        <a
                          href={s.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#ededed] hover:underline font-medium"
                        >
                          <span>Посилання</span>
                          <ExternalLink className="w-3.5 h-3.5 text-[#8a8d93]" />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Audit notes history */}
              {profile.notes && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-[#8a8d93] uppercase tracking-wider">
                    Журнал аудиту та примітки
                  </h4>
                  <pre className="p-3 rounded-lg bg-[#121315] border border-[#26282c] text-[11px] text-[#8a8d93] font-mono whitespace-pre-wrap leading-relaxed max-h-36 overflow-y-auto">
                    {profile.notes}
                  </pre>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[#26282c] bg-[#111213] flex justify-end">
          <button
            type="button"
            data-testid="close-full-rules-modal-btn"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-[#1c1d20] hover:bg-[#26282c] text-[#8a8d93] hover:text-[#ededed] text-xs font-medium border border-[#26282c] transition"
          >
            Закрити
          </button>
        </div>
      </div>
    </div>
  );
};
