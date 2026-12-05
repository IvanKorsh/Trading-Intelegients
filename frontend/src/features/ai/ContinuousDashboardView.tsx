import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Layers,
  ArrowRight,
  Target,
  RefreshCw,
  Clock,
  Sparkles,
  BarChart2,
  ChevronDown,
  ChevronUp,
  Filter,
  Languages,
  FileText
} from 'lucide-react';
import { aiApi, type ContinuousProfileResponse } from '../../api/ai';

interface ContinuousDashboardViewProps {
  profile: ContinuousProfileResponse | null;
  loading: boolean;
  onRefresh: () => void;
  onGoToBatch: () => void;
  onOpenTrade?: (ideaId: number) => void;
  tradeSource?: string;
}

export const ContinuousDashboardView: React.FC<ContinuousDashboardViewProps> = ({
  profile,
  loading,
  onRefresh,
  onGoToBatch,
  onOpenTrade,
  tradeSource,
}) => {
  const { t, i18n } = useTranslation(['ai', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');

  const [expandedPatternIndex, setExpandedPatternIndex] = useState<number | null>(null);
  const [patternFilter, setPatternFilter] = useState<string>('all');
  const [translatedProfile, setTranslatedProfile] = useState<ContinuousProfileResponse | null>(null);
  const [isTranslated, setIsTranslated] = useState<boolean>(false);
  const [translating, setTranslating] = useState<boolean>(false);

  const activeProfile = (isTranslated && translatedProfile) ? translatedProfile : profile;

  const handleTranslate = async (targetLang: 'uk' | 'en') => {
    setTranslating(true);
    try {
      const res = await aiApi.translateContent({
        content_type: 'continuous_profile',
        content_id: 'profile',
        target_language: targetLang,
      });
      if (res && res.translated_data) {
        setTranslatedProfile(res.translated_data as ContinuousProfileResponse);
        setIsTranslated(true);
      }
    } catch (err: any) {
      alert(`Помилка перекладу: ${err?.message || err}`);
    } finally {
      setTranslating(false);
    }
  };

  const categorizePattern = (name: string, desc: string): 'entry' | 'management' | 'exit' | 'psychology' => {
    const text = `${name} ${desc}`.toLowerCase();
    if (text.includes('вхід') || text.includes('entry') || text.includes('тригер') || text.includes('сетап') || text.includes('setup')) return 'entry';
    if (text.includes('менедж') || text.includes('management') || text.includes('стоп') || text.includes('stop') || text.includes('be') || text.includes('перенос') || text.includes('беззбит') || text.includes('безубит') || text.includes('break-even') || text.includes('journaling') || text.includes('документац') || text.includes('rating') || text.includes('scoring') || text.includes('стратег') || text.includes('strategy')) return 'management';
    if (text.includes('вихід') || text.includes('exit') || text.includes('тейк') || text.includes('take profit')) return 'exit';
    return 'psychology';
  };

  const filteredPatterns = useMemo(() => {
    const list = activeProfile?.behavioral_patterns || [];
    if (patternFilter === 'all') return list;
    return list.filter((p) => categorizePattern(p.name, p.description) === patternFilter);
  }, [activeProfile?.behavioral_patterns, patternFilter]);

  if (loading && !profile) {
    return (
      <div className="p-12 text-center text-xs text-[#8a8d93] bg-[#141517] rounded-xl border border-[#26282c]">
        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-400" />
        {isEn ? 'Loading trading profile...' : 'Завантаження торгового профілю...'}
      </div>
    );
  }

  const trends = activeProfile?.trend_comparison;
  const pendingCount = activeProfile?.pending_trades_count || 0;
  const confidence = activeProfile?.confidence_level || 'none';

  // Language discrepancy detection
  const originalLang = profile?.language || (profile?.summary && /[\u0400-\u04ff]/.test(profile.summary) ? 'uk' : 'en');
  const hasLangDiscrepancy = (originalLang === 'en' && !isEn) || (originalLang === 'uk' && isEn);

  const getConfidenceBadge = (lvl: string) => {
    switch (lvl) {
      case 'high':
        return <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">{isEn ? 'High Sample (30+ trades)' : 'Висока вибірка (30+ угод)'}</span>;
      case 'moderate':
        return <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-blue-500/10 text-blue-400 border border-blue-500/20">{isEn ? 'Moderate Sample (10-29 trades)' : 'Помірна вибірка (10-29 угод)'}</span>;
      case 'low':
        return <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-amber-500/10 text-amber-400 border border-amber-500/20">{isEn ? 'Small Sample (<10 trades)' : 'Мала вибірка (<10 угод)'}</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-800 text-zinc-400 border border-zinc-700">{isEn ? 'No Analyzed Data' : 'Немає проаналізованих даних'}</span>;
    }
  };

  const getTrendBadge = (trend: string) => {
    switch (trend) {
      case 'improving':
        return <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400">{isEn ? 'Improving ↑' : 'Покращується ↑'}</span>;
      case 'declining':
      case 'worsening':
        return <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-400">{isEn ? 'Worsening ↓' : 'Погіршується ↓'}</span>;
      case 'insufficient_data':
        return <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">{isEn ? 'Low Data (<20)' : 'Мало даних (<20)'}</span>;
      default:
        return <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">{isEn ? 'Stable →' : 'Стабільно →'}</span>;
    }
  };

  const getPatternTypeBadge = (type: string) => {
    switch (type) {
      case 'confirmed_fact':
        return (
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border flex items-center gap-1 font-medium bg-purple-500/15 text-purple-300 border-purple-500/30">
            <CheckCircle2 className="w-3 h-3 text-purple-400" />
            <span>{isEn ? 'Confirmed Fact' : 'Підтверджений факт'}</span>
          </span>
        );
      case 'documentation_gap':
        return (
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border flex items-center gap-1 font-medium bg-amber-500/15 text-amber-300 border-amber-500/30">
            <FileText className="w-3 h-3 text-amber-400" />
            <span>{isEn ? 'Documentation Gap' : 'Прогалина документації'}</span>
          </span>
        );
      case 'data_gap':
        return (
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border flex items-center gap-1 font-medium bg-zinc-800 text-zinc-300 border-zinc-700">
            <AlertTriangle className="w-3 h-3 text-zinc-400" />
            <span>{isEn ? 'Data Gap' : 'Брак даних'}</span>
          </span>
        );
      case 'observation':
        return (
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border flex items-center gap-1 font-medium bg-cyan-500/15 text-cyan-300 border-cyan-500/30">
            <Target className="w-3 h-3 text-cyan-400" />
            <span>{isEn ? 'Observation' : 'Спостереження'}</span>
          </span>
        );
      case 'hypothesis':
      default:
        return (
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border flex items-center gap-1 font-medium bg-blue-500/15 text-blue-300 border-blue-500/30">
            <Sparkles className="w-3 h-3 text-blue-400" />
            <span>{isEn ? 'Hypothesis' : 'Гіпотеза'}</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Scope provenance notice banner */}
      {tradeSource && activeProfile?.analyzed_source && tradeSource !== activeProfile.analyzed_source && (
        <div data-testid="ai-scope-mismatch-banner" className="bg-[#1c1810] border border-amber-500/40 rounded-xl px-4 py-2.5 flex items-center gap-2.5 text-xs text-amber-300">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {isEn
              ? `Scope Notice: Current filter is [${tradeSource}], but this profile was generated from [${activeProfile.analyzed_source}] trade data. Run batch analysis to refresh profile for this scope.`
              : `Попередження про походження даних: поточний фільтр — [${tradeSource}], але цей профіль згенеровано для вибірки [${activeProfile.analyzed_source}]. Запустіть пакетний аналіз для синхронізації з поточним джерелом.`}
          </span>
        </div>
      )}

      {/* Language translation action bar */}
      {hasLangDiscrepancy && (
        <div data-testid="ai-translation-bar" className="bg-[#18191c] border border-blue-500/30 rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-zinc-300">
            <Languages className="w-4 h-4 text-blue-400 shrink-0" />
            <span>
              {isEn
                ? (isTranslated ? 'Displaying translated profile (English).' : 'Profile is saved in original language (Ukrainian).')
                : (isTranslated ? 'Відображається перекладена версія звіту (Українська).' : 'Звіт сформовано мовою оригіналу (English).')}
            </span>
          </div>
          {isTranslated ? (
            <button
              onClick={() => setIsTranslated(false)}
              className="px-3 py-1 rounded bg-[#202226] hover:bg-[#2b2e34] text-zinc-200 text-[11px] font-medium transition cursor-pointer self-start sm:self-auto"
            >
              {isEn ? 'Show Original (Ukrainian)' : 'Показати оригінал (English)'}
            </button>
          ) : (
            <button
              onClick={() => handleTranslate(isEn ? 'en' : 'uk')}
              disabled={translating}
              className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
            >
              {translating && <RefreshCw className="w-3 h-3 animate-spin" />}
              <span>{isEn ? 'Translate to English' : 'Перекласти звіт'}</span>
            </button>
          )}
        </div>
      )}

      {/* Small sample warning banner for current source */}
      {activeProfile?.is_small_sample && (
        <div data-testid="ai-small-sample-banner" className="bg-[#1c1810] border border-amber-500/30 rounded-xl px-4 py-2.5 flex items-center gap-2.5 text-xs text-amber-300">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {isEn
              ? `Preliminary evaluation: current sample contains ${activeProfile?.total_executions ?? 0} executions. Robust statistical conclusions require 30+ trades.`
              : `Попередня оцінка дисципліни: поточна вибірка містить ${activeProfile?.total_executions ?? 0} виконань. Для впевнених висновків рекомендовано від 30+ угод.`}
          </span>
        </div>
      )}

      {/* Pending Analysis Notice Banner */}
      {pendingCount > 0 && (
        <div className="bg-[#18191c] border border-blue-500/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-xs font-semibold text-[#ededed]">
                {isEn ? `Pending trades available for analysis (${pendingCount})` : `Наявні нові або змінені угоди для аналізу (${pendingCount})`}
              </h4>
              <p className="text-xs text-[#a0a3a9] mt-0.5">
                {isEn ? 'Your trading profile will update after running batch analysis on pending executions.' : 'Ваш торговий профіль оновиться після пакетного аналізу нових виконань.'}
              </p>
            </div>
          </div>
          <button
            onClick={onGoToBatch}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition inline-flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
          >
            <span>{isEn ? 'Batch Analysis' : 'Пакетний аналіз'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Profile Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4">
          <div className="flex items-center justify-between text-[#8a8d93] mb-2">
            <span className="text-[11px] font-medium uppercase tracking-wider">{isEn ? 'Journal Trades' : 'Угод у журналі'}</span>
            <Layers className="w-4 h-4 text-zinc-500" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#ededed]">
            {activeProfile?.total_journal_trades || 0}
          </div>
          <div className="text-[11px] text-[#8a8d93] mt-1">
            {isEn ? 'Executions: ' : 'Виконань: '}<strong className="text-zinc-300 font-mono">{activeProfile?.total_executions || 0}</strong>
          </div>
        </div>

        <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4">
          <div className="flex items-center justify-between text-[#8a8d93] mb-2">
            <span className="text-[11px] font-medium uppercase tracking-wider">{isEn ? 'Analyzed' : 'Проаналізовано'}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400">
            {activeProfile?.up_to_date_count || 0}
          </div>
          <div className="text-[11px] text-[#8a8d93] mt-1">
            {isEn ? 'Pending queue: ' : 'Черга оновлення: '}<strong className="text-blue-400 font-mono">{pendingCount}</strong>
          </div>
        </div>

        <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4">
          <div className="flex items-center justify-between text-[#8a8d93] mb-2">
            <span className="text-[11px] font-medium uppercase tracking-wider">{isEn ? 'Discipline (R10)' : 'Дисципліна (R10)'}</span>
            <Target className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#ededed]">
            {trends?.rolling_10?.plan_adherence_pct !== null && trends?.rolling_10?.plan_adherence_pct !== undefined
              ? `${trends.rolling_10.plan_adherence_pct}%`
              : 'N/A'}
          </div>
          <div className="text-[11px] text-[#8a8d93] mt-1 flex items-center gap-1.5">
            <span>{isEn ? 'Trajectory:' : 'Траєкторія:'}</span>
            {getTrendBadge(trends?.discipline_trajectory || 'stable')}
          </div>
        </div>

        <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4">
          <div className="flex items-center justify-between text-[#8a8d93] mb-2">
            <span className="text-[11px] font-medium uppercase tracking-wider">{isEn ? 'Confidence' : 'Достовірність'}</span>
            <button
              onClick={onRefresh}
              title={isEn ? 'Refresh profile' : 'Оновити профіль'}
              className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-zinc-500 hover:text-blue-400 transition" />
            </button>
          </div>
          <div className="mt-1">
            {getConfidenceBadge(confidence)}
          </div>
          <div className="text-[11px] text-[#8a8d93] mt-2 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            <span>
              {activeProfile?.last_updated_at
                ? new Date(activeProfile.last_updated_at).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                : (isEn ? 'Not analyzed yet' : 'Ще не аналізувався')}
            </span>
          </div>
        </div>
      </div>

      {/* Actionable Priorities Banner */}
      {activeProfile?.actionable_priorities && activeProfile.actionable_priorities.length > 0 && (
        <div className="bg-gradient-to-r from-blue-950/20 via-[#18191c] to-[#18191c] border border-blue-500/25 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-blue-400 flex items-center gap-2">
              <Target className="w-4 h-4" />
              {isEn ? 'Process Priorities for Next Trading Period' : 'Пріоритети процесу на наступний торговий період'}
            </h3>
            <span className="text-[10px] text-[#8a8d93] font-mono">{isEn ? '1–3 core rules' : '1–3 ключові правила'}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
            {activeProfile.actionable_priorities.map((p, idx) => (
              <div key={idx} className="bg-[#111213] border border-[#26282c] rounded-lg p-3 text-xs text-[#ededed] flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-blue-500/10 text-blue-400 flex items-center justify-center font-mono text-[11px] font-bold shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{p}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Behavioral Patterns & Recurring Errors Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Behavioral Patterns */}
        <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between border-b border-[#202226] pb-2.5 gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#ededed] flex items-center gap-2">
              <TrendingUp className="w-3.5 h-3.5 text-blue-400" />
              <span>{isEn ? 'Behavioral Patterns' : 'Поведінкові патерни'} ({filteredPatterns.length})</span>
            </h3>

            {/* Category Filter Pills */}
            <div className="flex items-center gap-1 text-[10px] font-mono">
              {[
                { id: 'all', label: isEn ? 'All' : 'Всі' },
                { id: 'entry', label: isEn ? 'Entry' : 'Вхід' },
                { id: 'management', label: isEn ? 'Mgmt' : 'Супровід' },
                { id: 'exit', label: isEn ? 'Exit' : 'Вихід' },
                { id: 'psychology', label: isEn ? 'Psych' : 'Психо' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setPatternFilter(cat.id)}
                  className={`px-1.5 py-0.5 rounded transition ${
                    patternFilter === cat.id
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'text-[#8a8d93] hover:text-[#ededed] bg-[#1a1b1f]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {filteredPatterns.length === 0 ? (
            <p className="text-xs text-[#8a8d93] py-4 text-center">
              {isEn ? 'No patterns found for selected category.' : 'У цій категорії патернів ще не виявлено.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredPatterns.map((pat, idx) => {
                const isExpanded = expandedPatternIndex === idx;
                const cat = categorizePattern(pat.name, pat.description);
                const catColor =
                  cat === 'entry'
                    ? 'text-blue-400 bg-blue-500/10 border-blue-500/20'
                    : cat === 'management'
                    ? 'text-purple-400 bg-purple-500/10 border-purple-500/20'
                    : cat === 'exit'
                    ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                    : 'text-amber-400 bg-amber-500/10 border-amber-500/20';

                return (
                  <div
                    key={idx}
                    className="bg-[#18191c] border border-[#23252a] rounded-lg p-3 space-y-2 text-xs transition hover:border-[#33363e]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border font-semibold ${catColor}`}>
                          {cat === 'entry' ? (isEn ? 'Entry' : 'Вхід') : cat === 'management' ? (isEn ? 'Mgmt' : 'Супровід') : cat === 'exit' ? (isEn ? 'Exit' : 'Вихід') : (isEn ? 'Psych' : 'Психо')}
                        </span>
                        <span className="font-semibold text-[#ededed] truncate">{pat.name}</span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {getPatternTypeBadge(pat.type)}
                        {getTrendBadge(pat.trend)}
                      </div>
                    </div>

                    {/* Metadata line: Recurrence & Sample context */}
                    <div className="flex items-center gap-2 text-[10px] font-mono text-[#71747a]">
                      <span className="px-1.5 py-0.5 rounded bg-[#131416] border border-[#202226] text-zinc-300">
                        {isEn ? `${pat.recurrence_count}x detected` : `${pat.recurrence_count}x проявів`}
                      </span>
                      <span>·</span>
                      <span>
                        {isEn ? `Sample: ${pat.sample_size || pat.recurrence_count} trades` : `Вибірка: ${pat.sample_size || pat.recurrence_count} угод`}
                      </span>
                    </div>

                    <p className={`text-[#a0a3a9] leading-relaxed text-[11px] ${!isExpanded ? 'line-clamp-2' : ''}`}>
                      {pat.description}
                    </p>

                    {/* Expand/Collapse Button */}
                    <div className="flex items-center justify-between pt-1">
                      {pat.evidence_idea_ids && pat.evidence_idea_ids.length > 0 ? (
                        <div className="flex items-center gap-1.5 text-[10px] text-[#71747a]">
                          <span>{isEn ? 'Evidence:' : 'Докази:'}</span>
                          <div className="flex items-center gap-1 flex-wrap">
                            {pat.evidence_idea_ids.slice(0, isExpanded ? undefined : 3).map((id) => (
                              <button
                                key={id}
                                type="button"
                                onClick={() => onOpenTrade && onOpenTrade(id)}
                                className="px-1.5 py-0.5 bg-[#141517] hover:bg-[#202226] text-blue-400 rounded font-mono transition cursor-pointer"
                              >
                                Idea #{id}
                              </button>
                            ))}
                            {!isExpanded && pat.evidence_idea_ids.length > 3 && (
                              <span className="text-[10px] text-[#555861]">+{pat.evidence_idea_ids.length - 3}</span>
                            )}
                          </div>
                        </div>
                      ) : <span />}

                      <button
                        type="button"
                        onClick={() => setExpandedPatternIndex(isExpanded ? null : idx)}
                        className="text-[10px] text-blue-400 hover:text-blue-300 flex items-center gap-0.5 font-medium cursor-pointer"
                      >
                        <span>{isExpanded ? (isEn ? 'Hide' : 'Згорнути') : (isEn ? 'Details' : 'Деталі')}</span>
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recurring Process Errors */}
        <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#202226] pb-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#ededed] flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
              <span>{isEn ? 'Recurring Process Errors' : 'Повторювані процесні помилки'} ({activeProfile?.recurring_errors?.length || 0})</span>
            </h3>
            <span className="text-[10px] text-[#8a8d93]">{isEn ? 'Frequency & Lessons' : 'Частота та рекомендації'}</span>
          </div>

          {!activeProfile?.recurring_errors || activeProfile.recurring_errors.length === 0 ? (
            <p className="text-xs text-[#8a8d93] py-4 text-center">
              {isEn ? 'No recurring process errors detected yet.' : 'Повторюваних помилок не зафіксовано.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {activeProfile.recurring_errors.map((err, idx) => (
                <div key={idx} className="bg-[#18191c] border border-amber-500/20 rounded-lg p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-amber-200">{err.title}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded uppercase border bg-[#141517] border-[#26282c] text-[#8a8d93]">
                        {err.category}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 font-semibold">
                        {err.occurrences}x {isEn ? 'recurrence' : 'повторень'}
                      </span>
                    </div>
                  </div>
                  <p className="text-[#a0a3a9] leading-relaxed text-[11px]">
                    <strong className="text-zinc-300">{isEn ? 'Action Recommendation:' : 'Рекомендація:'}</strong> {err.recommendation}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Deterministic Trend & Comparison Table */}
      <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-[#202226] pb-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#ededed] flex items-center gap-2">
            <BarChart2 className="w-3.5 h-3.5 text-blue-400" />
            {isEn ? 'Deterministic Trends across Rolling Windows' : 'Детерміновані тренди за вікнами угод (Rolling Windows)'}
          </h3>
          <span className="text-[10px] text-[#8a8d93] font-mono">{isEn ? '100% mathematical calculation' : '100% математичний розрахунок'}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#202226] text-[#8a8d93] text-[11px] font-mono uppercase">
                <th className="py-2.5 px-3">{isEn ? 'Rolling Window' : 'Вікно вибірки'}</th>
                <th className="py-2.5 px-3">{isEn ? 'Plan Adherence' : 'Дисципліна плану'}</th>
                <th className="py-2.5 px-3">{isEn ? 'Winrate' : 'Winrate'}</th>
                <th className="py-2.5 px-3">{isEn ? 'Expectancy (R)' : 'Expectancy (R)'}</th>
                <th className="py-2.5 px-3">{isEn ? 'BE Rate (Premature / Plan)' : 'Частка BE (відхил. / план.)'}</th>
                <th className="py-2.5 px-3">{isEn ? 'Avg Risk %' : 'Сер. ризик %'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1e2024] font-mono text-[11px]">
              <tr>
                <td className="py-2.5 px-3 font-semibold text-[#ededed]">
                  {isEn ? 'Last 10 trades ' : 'Останні 10 угод '}<span className="text-[10px] text-zinc-500 font-normal">(N={trends?.rolling_10?.count ?? 0})</span>
                </td>
                <td className="py-2.5 px-3 text-blue-400">{trends?.rolling_10?.plan_adherence_pct !== null && trends?.rolling_10?.plan_adherence_pct !== undefined ? `${trends.rolling_10.plan_adherence_pct}%` : 'N/A'}</td>
                <td className="py-2.5 px-3">{trends?.rolling_10?.winrate !== null && trends?.rolling_10?.winrate !== undefined ? `${trends.rolling_10.winrate}%` : 'N/A'}</td>
                <td className="py-2.5 px-3">{trends?.rolling_10?.expectancy_r !== null && trends?.rolling_10?.expectancy_r !== undefined ? `${trends.rolling_10.expectancy_r}R` : 'N/A'}</td>
                <td className="py-2.5 px-3">
                  <span className="text-amber-400">{trends?.rolling_10?.premature_be_rate !== null && trends?.rolling_10?.premature_be_rate !== undefined ? `${trends.rolling_10.premature_be_rate}%` : '-'}</span>
                  <span className="text-zinc-600 mx-1">/</span>
                  <span className="text-emerald-400">{trends?.rolling_10?.plan_compliant_be_rate !== null && trends?.rolling_10?.plan_compliant_be_rate !== undefined ? `${trends.rolling_10.plan_compliant_be_rate}%` : '-'}</span>
                </td>
                <td className="py-2.5 px-3">{trends?.rolling_10?.avg_risk_pct !== null && trends?.rolling_10?.avg_risk_pct !== undefined ? `${trends.rolling_10.avg_risk_pct}%` : 'N/A'}</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-semibold text-[#ededed]">
                  {isEn ? 'Last 20 trades ' : 'Останні 20 угод '}<span className="text-[10px] text-zinc-500 font-normal">(N={trends?.rolling_20?.count ?? 0})</span>
                </td>
                <td className="py-2.5 px-3 text-blue-400">{trends?.rolling_20?.plan_adherence_pct !== null && trends?.rolling_20?.plan_adherence_pct !== undefined ? `${trends.rolling_20.plan_adherence_pct}%` : 'N/A'}</td>
                <td className="py-2.5 px-3">{trends?.rolling_20?.winrate !== null && trends?.rolling_20?.winrate !== undefined ? `${trends.rolling_20.winrate}%` : 'N/A'}</td>
                <td className="py-2.5 px-3">{trends?.rolling_20?.expectancy_r !== null && trends?.rolling_20?.expectancy_r !== undefined ? `${trends.rolling_20.expectancy_r}R` : 'N/A'}</td>
                <td className="py-2.5 px-3">
                  <span className="text-amber-400">{trends?.rolling_20?.premature_be_rate !== null && trends?.rolling_20?.premature_be_rate !== undefined ? `${trends.rolling_20.premature_be_rate}%` : '-'}</span>
                  <span className="text-zinc-600 mx-1">/</span>
                  <span className="text-emerald-400">{trends?.rolling_20?.plan_compliant_be_rate !== null && trends?.rolling_20?.plan_compliant_be_rate !== undefined ? `${trends.rolling_20.plan_compliant_be_rate}%` : '-'}</span>
                </td>
                <td className="py-2.5 px-3">{trends?.rolling_20?.avg_risk_pct !== null && trends?.rolling_20?.avg_risk_pct !== undefined ? `${trends.rolling_20.avg_risk_pct}%` : 'N/A'}</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-semibold text-[#ededed]">
                  {isEn ? 'Last 50 trades ' : 'Останні 50 угод '}<span className="text-[10px] text-zinc-500 font-normal">(N={trends?.rolling_50?.count ?? 0})</span>
                </td>
                <td className="py-2.5 px-3 text-blue-400">{trends?.rolling_50?.plan_adherence_pct !== null && trends?.rolling_50?.plan_adherence_pct !== undefined ? `${trends.rolling_50.plan_adherence_pct}%` : 'N/A'}</td>
                <td className="py-2.5 px-3">{trends?.rolling_50?.winrate !== null && trends?.rolling_50?.winrate !== undefined ? `${trends.rolling_50.winrate}%` : 'N/A'}</td>
                <td className="py-2.5 px-3">{trends?.rolling_50?.expectancy_r !== null && trends?.rolling_50?.expectancy_r !== undefined ? `${trends.rolling_50.expectancy_r}R` : 'N/A'}</td>
                <td className="py-2.5 px-3">
                  <span className="text-amber-400">{trends?.rolling_50?.premature_be_rate !== null && trends?.rolling_50?.premature_be_rate !== undefined ? `${trends.rolling_50.premature_be_rate}%` : '-'}</span>
                  <span className="text-zinc-600 mx-1">/</span>
                  <span className="text-emerald-400">{trends?.rolling_50?.plan_compliant_be_rate !== null && trends?.rolling_50?.plan_compliant_be_rate !== undefined ? `${trends.rolling_50.plan_compliant_be_rate}%` : '-'}</span>
                </td>
                <td className="py-2.5 px-3">{trends?.rolling_50?.avg_risk_pct !== null && trends?.rolling_50?.avg_risk_pct !== undefined ? `${trends.rolling_50.avg_risk_pct}%` : 'N/A'}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Positive Changes List */}
      {activeProfile?.positive_changes && activeProfile.positive_changes.length > 0 && (
        <div className="bg-[#141517] border border-emerald-500/20 rounded-xl p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            {isEn ? 'Confirmed Discipline Improvements' : 'Підтверджені покращення в дисципліні'}
          </h3>
          <ul className="space-y-1.5 text-xs text-[#a0a3a9]">
            {activeProfile.positive_changes.map((pos, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="text-emerald-400 mt-0.5">•</span>
                <span className="leading-relaxed">{pos}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
