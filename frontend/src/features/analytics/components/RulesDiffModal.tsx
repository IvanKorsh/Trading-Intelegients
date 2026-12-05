import React, { useState, useEffect } from 'react';
import {
  X,
  ArrowRight,
  ShieldCheck,
  AlertTriangle,
  Lock,
  Loader2,
  FileText,
  ExternalLink,
} from 'lucide-react';
import type {
  VersionComparisonResponse,
  RuleParameterDiff,
} from '../../../types/challengeRules';
import { compareRuleVersions, selectRuleVersion } from '../../../api/challengeRules';
import { ChallengeRuleParamBadge } from './ChallengeRuleParamBadge';

interface RulesDiffModalProps {
  isOpen: boolean;
  onClose: () => void;
  accountId: number;
  currentVersionSlug: string;
  targetVersionSlug: string;
  isRulePinned: boolean;
  onSuccess: () => void;
}

export const RulesDiffModal: React.FC<RulesDiffModalProps> = ({
  isOpen,
  onClose,
  accountId,
  currentVersionSlug,
  targetVersionSlug,
  isRulePinned,
  onSuccess,
}) => {
  const [diff, setDiff] = useState<VersionComparisonResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmOverridePin, setConfirmOverridePin] = useState(false);
  const [switchNotes, setSwitchNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !currentVersionSlug || !targetVersionSlug) return;

    let isMounted = true;
    setLoading(true);
    setError(null);
    setConfirmOverridePin(false);
    setSwitchNotes('');

    compareRuleVersions(currentVersionSlug, targetVersionSlug)
      .then((res) => {
        if (isMounted) setDiff(res);
      })
      .catch((err: any) => {
        if (isMounted) setError(err?.message || 'Не вдалося завантажити порівняння версій');
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, currentVersionSlug, targetVersionSlug]);

  if (!isOpen) return null;

  const handleApplyUpdate = async () => {
    if (isRulePinned && !confirmOverridePin) {
      setError('Підтвердіть перемикання закріпленої версії перед збереженням');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      await selectRuleVersion(accountId, {
        rule_version_id: targetVersionSlug,
        override_pin: isRulePinned ? confirmOverridePin : false,
        notes: switchNotes.trim() || undefined,
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Помилка при застосуванні версії');
    } finally {
      setSubmitting(false);
    }
  };

  const renderDirectionBadge = (dir: string) => {
    switch (dir) {
      case 'more_restrictive':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#281719] text-[#f87171] border border-[#4d2729]">
            Суворіше
          </span>
        );
      case 'less_restrictive':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#162319] text-[#34d399] border border-[#284932]">
            М'якше
          </span>
        );
      case 'neutral':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#1c1d20] text-[#8a8d93] border border-[#26282c]">
            Нейтрально
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#1e1c14] text-[#fbbf24] border border-[#443818]">
            Невизначено
          </span>
        );
    }
  };

  const renderSeverityBadge = (sev: string) => {
    switch (sev) {
      case 'critical':
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase bg-[#281719] text-[#f87171] border border-[#4d2729]">
            Critical
          </span>
        );
      case 'major':
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase bg-[#1e1c14] text-[#fbbf24] border border-[#443818]">
            Major
          </span>
        );
      case 'minor':
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-medium uppercase bg-[#161d28] text-[#93c5fd] border border-[#1e3a5f]">
            Minor
          </span>
        );
      default:
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-medium uppercase bg-[#1c1d20] text-[#8a8d93] border border-[#26282c]">
            Info
          </span>
        );
    }
  };

  return (
    <div
      data-testid="rules-diff-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div className="bg-[#161719] border border-[#26282c] rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden text-[#ededed]">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-4 border-b border-[#26282c] bg-[#111213]">
          <div>
            <h3 className="text-sm font-semibold text-[#ededed] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#8a8d93]" />
              Порівняння редакцій правил (Version Diff)
            </h3>
            <div className="flex items-center gap-2 text-xs text-[#8a8d93] font-mono mt-1">
              <span className="px-2 py-0.5 rounded bg-[#1c1d20] text-[#8a8d93] border border-[#26282c]">
                {currentVersionSlug}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#5a5d64]" />
              <span className="px-2 py-0.5 rounded bg-[#162319] text-[#34d399] border border-[#284932]">
                {targetVersionSlug}
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-[#8a8d93] hover:text-[#ededed] rounded-md hover:bg-[#1c1d20] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1 text-[#ededed]">
          {loading && (
            <div className="flex flex-col items-center justify-center py-12 gap-3 text-[#8a8d93]">
              <Loader2 className="w-6 h-6 animate-spin text-[#8a8d93]" />
              <span className="text-xs">Завантаження аналізу змін між версіями...</span>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-lg bg-[#281719] border border-[#4d2729] flex items-start gap-3 text-xs text-[#f87171]">
              <AlertTriangle className="w-4 h-4 text-[#f87171] flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#f87171] mb-0.5">Помилка порівняння версій</p>
                <p>{error}</p>
              </div>
            </div>
          )}

          {diff && !loading && (
            <>
              {/* Summary Banner */}
              <div className="p-3.5 rounded-lg bg-[#121315] border border-[#26282c] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-[#8a8d93] mb-1">Підсумок аналізу:</div>
                  <div className="text-sm font-semibold text-[#ededed]">{diff.summary}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#8a8d93]">Загальний вплив:</span>
                  {renderDirectionBadge(diff.overall_direction)}
                  {renderSeverityBadge(diff.highest_severity)}
                </div>
              </div>

              {/* Differences List */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-[#8a8d93] uppercase tracking-wider">
                  Виявлені відмінності в параметрах ({diff.differences.length})
                </h4>

                {diff.differences.length === 0 ? (
                  <div className="p-8 text-center rounded-lg bg-[#121315] border border-[#26282c] text-xs text-[#8a8d93]">
                    Між вибраними версіями немає числових чи логічних розбіжностей у параметрах.
                  </div>
                ) : (
                  <div className="divide-y divide-[#26282c] border border-[#26282c] rounded-lg overflow-hidden bg-[#121315]">
                    {diff.differences.map((d: RuleParameterDiff) => (
                      <div key={d.parameter_key} className="p-3.5 space-y-2 hover:bg-[#1c1d20]/50 transition">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[#ededed]">
                              {d.parameter_key}
                            </span>
                            {renderSeverityBadge(d.severity)}
                            {renderDirectionBadge(d.restriction_direction)}
                          </div>
                          <span className="text-[11px] text-[#8a8d93] capitalize">
                            Зміна: {d.change_type}
                          </span>
                        </div>

                        {/* Values row */}
                        <div className="flex items-center gap-3 text-xs">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-[#5a5d64]">Попереднє:</span>
                            <ChallengeRuleParamBadge paramKey={d.parameter_key} value={d.old_value} />
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-[#5a5d64]" />
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-[#34d399] font-medium">Нове:</span>
                            <ChallengeRuleParamBadge paramKey={d.parameter_key} value={d.new_value} />
                          </div>
                        </div>

                        {/* Description */}
                        <p className="text-xs text-[#8a8d93] leading-relaxed bg-[#161719] p-2 rounded border border-[#26282c]">
                          {d.description}
                        </p>

                        {/* Citations if available */}
                        {d.new_sources && d.new_sources.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-[#8a8d93]">
                            <span className="text-[10px] text-[#5a5d64]">Джерело нової редакції:</span>
                            {d.new_sources.map((s: any, idx: number) => (
                              <a
                                key={idx}
                                href={s.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#ededed] hover:underline"
                              >
                                <span>{s.clause || s.source_id}</span>
                                <ExternalLink className="w-3 h-3 text-[#8a8d93]" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pinned Protection Section */}
              {isRulePinned ? (
                <div className="p-3.5 rounded-lg bg-[#1e1c14] border border-[#443818] space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-[#fbbf24] flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-semibold text-[#fbbf24]">
                        Правила цього рахунку закріплено (Pinned Rule Protection)
                      </p>
                      <p className="text-xs text-[#fbbf24]/80 leading-relaxed mt-0.5">
                        Історичні умови захищені від випадкових змін. Для перемикання на нову редакцію потрібне явне підтвердження.
                      </p>
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 cursor-pointer text-xs text-[#ededed] select-none pt-1">
                    <input
                      type="checkbox"
                      data-testid="confirm-override-pin-checkbox"
                      checked={confirmOverridePin}
                      onChange={(e) => setConfirmOverridePin(e.target.checked)}
                      className="rounded border-[#26282c] text-[#ededed] focus:ring-0 h-4 w-4 bg-[#121315]"
                    />
                    <span className="font-medium text-[#fbbf24]">
                      Я підтверджую перемикання закріпленої версії на нову редакцію ({targetVersionSlug})
                    </span>
                  </label>

                  <div>
                    <label className="block text-[11px] font-medium text-[#8a8d93] mb-1">
                      Примітка або причина перемикання (запишеться в аудит-лог):
                    </label>
                    <input
                      type="text"
                      data-testid="switch-notes-input"
                      value={switchNotes}
                      onChange={(e) => setSwitchNotes(e.target.value)}
                      placeholder="Наприклад: Підтверджено оновлення умов за листом проп-фірми"
                      className="w-full px-3 py-1.5 rounded-md bg-[#121315] border border-[#26282c] text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-medium text-[#8a8d93] mb-1">
                    Примітка щодо зміни версії (необов'язково):
                  </label>
                  <input
                    type="text"
                    value={switchNotes}
                    onChange={(e) => setSwitchNotes(e.target.value)}
                    placeholder="Примітка до аудиту"
                    className="w-full px-3 py-1.5 rounded-md bg-[#121315] border border-[#26282c] text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
                  />
                </div>
              )}
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-3 p-4 border-t border-[#26282c] bg-[#111213]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-[#1c1d20] hover:bg-[#26282c] text-[#8a8d93] hover:text-[#ededed] text-xs font-medium border border-[#26282c] transition"
          >
            Закрити
          </button>
          <button
            type="button"
            data-testid="apply-rule-version-btn"
            disabled={submitting || (isRulePinned && !confirmOverridePin) || !diff}
            onClick={handleApplyUpdate}
            className={`flex items-center gap-1.5 px-5 py-1.5 rounded-md text-xs font-semibold transition ${
              submitting || (isRulePinned && !confirmOverridePin) || !diff
                ? 'bg-[#1c1d20] text-[#5a5d64] cursor-not-allowed border border-[#26282c]'
                : 'bg-[#ededed] hover:bg-white text-[#111213]'
            }`}
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Застосування...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Застосувати нову редакцію</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
