import React, { useState, useEffect } from 'react';
import {
  Shield,
  Lock,
  ArrowUpRight,
  AlertCircle,
  Layers,
} from 'lucide-react';
import type {
  AccountChallengeProfile,
  AppliedRulesResponse,
  AvailableUpdatesResponse,
  AvailableUpdateItem,
} from '../../../types/challengeRules';
import {
  fetchAccountChallengeProfile,
  fetchAppliedRules,
  fetchAvailableUpdates,
} from '../../../api/challengeRules';
import { ChallengeRuleParamBadge } from './ChallengeRuleParamBadge';
import { RulesDiffModal } from './RulesDiffModal';
import { FullRulesDetailModal } from './FullRulesDetailModal';

interface ChallengeRulesCardProps {
  accountId: number;
  accountName: string;
  onRefreshParent?: () => void;
}

export const ChallengeRulesCard: React.FC<ChallengeRulesCardProps> = ({
  accountId,
  accountName,
  onRefreshParent,
}) => {
  const [profile, setProfile] = useState<AccountChallengeProfile | null>(null);
  const [appliedRules, setAppliedRules] = useState<AppliedRulesResponse | null>(null);
  const [availableUpdates, setAvailableUpdates] = useState<AvailableUpdatesResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [diffModalOpen, setDiffModalOpen] = useState(false);
  const [targetUpdate, setTargetUpdate] = useState<AvailableUpdateItem | null>(null);
  const [fullDetailModalOpen, setFullDetailModalOpen] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      const prof = await fetchAccountChallengeProfile(accountId);
      setProfile(prof);

      if (prof) {
        const [rules, updates] = await Promise.all([
          fetchAppliedRules(accountId).catch(() => null),
          fetchAvailableUpdates(accountId).catch(() => null),
        ]);
        setAppliedRules(rules);
        setAvailableUpdates(updates);
      }
    } catch (err) {
      console.error('Failed to load challenge card data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [accountId]);

  if (loading) {
    return (
      <div className="p-3 rounded-lg bg-[#121315] border border-[#26282c] text-xs text-[#5a5d64]">
        Завантаження правил челенджу...
      </div>
    );
  }

  // If account has no challenge profile
  if (!profile) {
    return null;
  }

  const effective = appliedRules?.effective_parameters || {};
  const overridden = new Set(appliedRules?.overridden_keys || []);

  // Check for candidate newer updates
  const currentItem = availableUpdates?.updates?.find(
    (u) => u.rule_version_id === profile.applied_rule_version_slug
  );
  const currentRevision = currentItem?.revision_number ?? 0;

  const candidateUpdate = availableUpdates?.updates?.find(
    (u) =>
      u.is_published &&
      u.revision_number > currentRevision &&
      u.rule_version_id !== profile.applied_rule_version_slug &&
      u.applicability?.status !== 'not_applicable'
  );

  const hasUpdate = Boolean(candidateUpdate);

  const handleOpenDiff = (updateItem: AvailableUpdateItem) => {
    setTargetUpdate(updateItem);
    setDiffModalOpen(true);
  };

  return (
    <div
      className="mt-3 rounded-lg bg-[#121315] border border-[#26282c] p-3 space-y-2.5"
      data-testid={`challenge-rules-card-${accountId}`}
    >
      {/* Top Bar: Profile identity, version & verification */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26282c] pb-2">
        <div className="flex items-center gap-2">
          <Shield className="w-3.5 h-3.5 text-[#8a8d93]" />
          <span className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
            {profile.provider_id} • {profile.program_id}
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#161719] text-[#8a8d93] border border-[#26282c] font-mono">
            {profile.phase_id}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {profile.is_rule_pinned && (
            <span
              className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#161719] text-[#8a8d93] border border-[#26282c]"
              title="Правила закріплено за цим рахунком"
            >
              <Lock className="w-3 h-3 text-[#8a8d93]" /> Pinned
            </span>
          )}

          {profile.applicability_status === 'needs_verification' && (
            <span
              className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#1e1c14] text-[#fbbf24] border border-[#443818]"
              title="Потрібна перевірка застосовності"
            >
              <AlertCircle className="w-3 h-3 text-[#fbbf24]" /> Needs Verification
            </span>
          )}
        </div>
      </div>

      {/* Update Available Banner if present */}
      {hasUpdate && candidateUpdate && (
        <div className="p-2.5 rounded-md bg-[#162319] border border-[#284932] flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-[#34d399]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#34d399]" />
            <span className="font-medium">Доступна нова редакція:</span>
            <span className="font-mono text-[11px] text-[#ededed]">
              {candidateUpdate.rule_version_id}
            </span>
          </div>
          <button
            type="button"
            data-testid={`view-diff-btn-${accountId}`}
            onClick={(e) => {
              e.stopPropagation();
              handleOpenDiff(candidateUpdate);
            }}
            className="flex items-center gap-1 text-xs font-medium text-[#34d399] hover:underline"
          >
            <span>Переглянути diff</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 6 Essential Challenge Parameters Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
        {/* 1. Profit Target */}
        <div className="p-2 rounded bg-[#161719] border border-[#26282c] flex flex-col justify-between">
          <span className="text-[10px] text-[#8a8d93] font-medium">Profit Target</span>
          <div className="mt-1">
            <ChallengeRuleParamBadge
              paramKey="profit_target_pct"
              value={effective.profit_target_pct || effective.profit_target_amount}
              isOverridden={overridden.has('profit_target_pct') || overridden.has('profit_target_amount')}
            />
          </div>
        </div>

        {/* 2. Daily Loss Limit */}
        <div className="p-2 rounded bg-[#161719] border border-[#26282c] flex flex-col justify-between">
          <span className="text-[10px] text-[#8a8d93] font-medium">Max Daily Loss</span>
          <div className="mt-1">
            <ChallengeRuleParamBadge
              paramKey="daily_loss_limit_pct"
              value={effective.daily_loss_limit_pct || effective.daily_loss_limit_amount}
              isOverridden={overridden.has('daily_loss_limit_pct') || overridden.has('daily_loss_limit_amount')}
            />
          </div>
        </div>

        {/* 3. Max Loss Limit */}
        <div className="p-2 rounded bg-[#161719] border border-[#26282c] flex flex-col justify-between">
          <span className="text-[10px] text-[#8a8d93] font-medium">Max Loss</span>
          <div className="mt-1">
            <ChallengeRuleParamBadge
              paramKey="max_loss_limit_pct"
              value={effective.max_loss_limit_pct || effective.max_loss_limit_amount}
              isOverridden={overridden.has('max_loss_limit_pct') || overridden.has('max_loss_limit_amount')}
            />
          </div>
        </div>

        {/* 4. Drawdown Calculation Type */}
        <div className="p-2 rounded bg-[#161719] border border-[#26282c] flex flex-col justify-between">
          <span className="text-[10px] text-[#8a8d93] font-medium">Drawdown Type</span>
          <div className="mt-1">
            <ChallengeRuleParamBadge
              paramKey="drawdown_calc_type"
              value={effective.drawdown_calc_type}
              isOverridden={overridden.has('drawdown_calc_type')}
            />
          </div>
        </div>

        {/* 5. Weekend Holding */}
        <div className="p-2 rounded bg-[#161719] border border-[#26282c] flex flex-col justify-between">
          <span className="text-[10px] text-[#8a8d93] font-medium">Weekend Holding</span>
          <div className="mt-1">
            <ChallengeRuleParamBadge
              paramKey="weekend_holding"
              value={effective.weekend_holding}
              isOverridden={overridden.has('weekend_holding')}
            />
          </div>
        </div>

        {/* 6. News Trading */}
        <div className="p-2 rounded bg-[#161719] border border-[#26282c] flex flex-col justify-between">
          <span className="text-[10px] text-[#8a8d93] font-medium">News Trading</span>
          <div className="mt-1">
            <ChallengeRuleParamBadge
              paramKey="news_trading_holding"
              value={effective.news_trading_holding}
              isOverridden={overridden.has('news_trading_holding')}
            />
          </div>
        </div>
      </div>

      {/* Footer bar: version slug & expandable detail button */}
      <div className="flex items-center justify-between pt-1 border-t border-[#26282c] text-[11px] text-[#8a8d93]">
        <span className="truncate max-w-[200px] font-mono text-[10px]" title={profile.applied_rule_version_slug || ''}>
          Версія: {profile.applied_rule_version_slug || 'Кастомні'}
        </span>

        <button
          type="button"
          data-testid={`view-full-rules-btn-${accountId}`}
          onClick={(e) => {
            e.stopPropagation();
            setFullDetailModalOpen(true);
          }}
          className="text-[#ededed] hover:underline font-medium flex items-center gap-1"
        >
          <Layers className="w-3.5 h-3.5 text-[#8a8d93]" />
          <span>Всі деталі правил →</span>
        </button>
      </div>

      {/* Modals */}
      {diffModalOpen && targetUpdate && profile.applied_rule_version_slug && (
        <RulesDiffModal
          isOpen={diffModalOpen}
          onClose={() => setDiffModalOpen(false)}
          accountId={accountId}
          currentVersionSlug={profile.applied_rule_version_slug}
          targetVersionSlug={targetUpdate.rule_version_id}
          isRulePinned={profile.is_rule_pinned}
          onSuccess={() => {
            loadData();
            if (onRefreshParent) onRefreshParent();
          }}
        />
      )}

      {fullDetailModalOpen && (
        <FullRulesDetailModal
          isOpen={fullDetailModalOpen}
          onClose={() => setFullDetailModalOpen(false)}
          profile={profile}
          accountName={accountName}
          onRefresh={() => {
            loadData();
            if (onRefreshParent) onRefreshParent();
          }}
        />
      )}
    </div>
  );
};
