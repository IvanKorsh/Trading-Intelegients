import React, { useState, useMemo } from 'react';
import type {
  AnalyticsOverviewResponse,
  AnalyticsPerformanceResponse,
  AnalyticsBreakdownsResponse,
  WindowComparisonItem,
  DisciplinePhaseComparison,
} from '../../../api/analytics';
import {
  TrendingUp,
  TrendingDown,
  Target,
  ShieldCheck,
  AlertTriangle,
  Info,
  CheckCircle,
  XCircle,
  BarChart2,
  Award,
  Flame,
  Clock,
  Layers,
} from 'lucide-react';

interface ExplorerPerformanceTabProps {
  overview: AnalyticsOverviewResponse | null;
  performance: AnalyticsPerformanceResponse | null;
  breakdowns?: AnalyticsBreakdownsResponse | null;
}

export const ExplorerPerformanceTab: React.FC<ExplorerPerformanceTabProps> = ({
  overview,
  performance,
  breakdowns,
}) => {
  // Sample window toggle: 10 | 20 | 50 (default: 20)
  const [windowSize, setWindowSize] = useState<10 | 20 | 50>(20);

  const core = overview?.core_metrics;
  const sample = overview?.sample_info;
  const totalEligible = sample?.eligible_closed_with_r || 0;

  // Window comparison data from breakdowns
  const windowComp: WindowComparisonItem | undefined =
    breakdowns?.window_comparisons?.[String(windowSize)];

  // Rolling Expectancy Series for current window
  const rollingSeries = useMemo(() => {
    if (windowSize === 10 && performance?.rolling_expectancy_series_10?.length) {
      return performance.rolling_expectancy_series_10;
    }
    if (windowSize === 50 && performance?.rolling_expectancy_series_50?.length) {
      return performance.rolling_expectancy_series_50;
    }
    return performance?.rolling_expectancy_series || [];
  }, [windowSize, performance]);

  // Mistake Evolution items
  const mistakeEvolution = breakdowns?.mistake_evolution || [];

  // Discipline vs Performance comparison
  const discVsPerf = breakdowns?.discipline_vs_performance;

  // R Distribution & Extremes
  const rDist = performance?.r_distribution;
  const maxBinCount = Math.max(1, ...(rDist?.counts || [1]));

  return (
    <div className="space-y-6">
      {/* =========================================================================
          BLOCK 01: Динаміка результативності (Performance Evolution)
          ========================================================================= */}
      <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5 space-y-4">
        {/* Header & Window Size Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#26282c] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#34d399]" />
              <h3 className="text-sm font-semibold text-[#ededed] uppercase tracking-wider">
                Динаміка результативності (Performance Evolution)
              </h3>
            </div>
            <p className="text-xs text-[#8a8d93] mt-0.5">
              Порівняння блоку останніх <strong>{windowSize}</strong> завершених угод із попередніми{' '}
              <strong>{windowSize}</strong> виконаннями
            </p>
          </div>

          {/* Window size buttons: 10 | 20 | 50 */}
          <div className="flex items-center gap-1.5 self-start sm:self-auto bg-[#121315] p-1 rounded-lg border border-[#26282c]">
            <span className="text-[10px] uppercase font-mono text-[#5a5d64] px-2 select-none">
              Вікно:
            </span>
            {([10, 20, 50] as const).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setWindowSize(size)}
                className={`px-3 py-1 rounded-md text-xs font-mono font-medium transition select-none ${
                  windowSize === size
                    ? 'bg-[#ededed] text-[#111213] font-bold shadow-sm'
                    : 'text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20]'
                }`}
                title={`Розмір порівняльної вибірки: ${size} угод`}
              >
                {size} угод
              </button>
            ))}
          </div>
        </div>

        {/* Sufficiency Status Notification */}
        {windowComp && (
          <div
            className={`px-3.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 border ${
              windowComp.status === 'full'
                ? 'bg-[#131d17] border-[#22442e] text-[#34d399]'
                : windowComp.status === 'partial'
                ? 'bg-[#1e1c14] border-[#443818] text-[#fbbf24]'
                : 'bg-[#1b1517] border-[#4a2226] text-[#f87171]'
            }`}
          >
            <div className="flex items-center gap-2">
              {windowComp.status === 'full' ? (
                <ShieldCheck className="w-4 h-4 flex-shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              )}
              <span>{windowComp.status_message}</span>
            </div>
            <span className="text-[10px] font-mono font-semibold uppercase hidden sm:inline">
              {windowComp.status === 'full'
                ? '2×N Порівняння валідне'
                : windowComp.status === 'partial'
                ? 'Часткова попередня вибірка'
                : 'Недостатній розмір вибірки'}
            </span>
          </div>
        )}

        {/* 4 Delta KPI Cards Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Card 1: Expectancy (R) */}
          <DeltaCard
            label="Expectancy (R)"
            unit="R"
            decimals={4}
            recent={windowComp?.recent.expectancy ?? null}
            prior={windowComp?.prior.expectancy ?? null}
            delta={windowComp?.delta_exp ?? null}
            windowSize={windowSize}
            recentCount={windowComp?.recent.sample_size ?? 0}
            priorCount={windowComp?.prior.sample_size ?? 0}
            positiveIsGood={true}
          />

          {/* Card 2: Winrate (%) */}
          <DeltaCard
            label="Winrate (%)"
            unit="%"
            decimals={2}
            recent={windowComp?.recent.winrate ?? null}
            prior={windowComp?.prior.winrate ?? null}
            delta={windowComp?.delta_winrate ?? null}
            windowSize={windowSize}
            recentCount={windowComp?.recent.sample_size ?? 0}
            priorCount={windowComp?.prior.sample_size ?? 0}
            positiveIsGood={true}
          />

          {/* Card 3: Profit Factor */}
          <DeltaCard
            label="Profit Factor"
            unit=""
            decimals={2}
            recent={windowComp?.recent.profit_factor ?? null}
            prior={windowComp?.prior.profit_factor ?? null}
            delta={windowComp?.delta_profit_factor ?? null}
            windowSize={windowSize}
            recentCount={windowComp?.recent.sample_size ?? 0}
            priorCount={windowComp?.prior.sample_size ?? 0}
            positiveIsGood={true}
          />

          {/* Card 4: Net Realized R */}
          <DeltaCard
            label="Net Realized R"
            unit="R"
            decimals={2}
            recent={windowComp?.recent.net_r ?? null}
            prior={windowComp?.prior.net_r ?? null}
            delta={windowComp?.delta_net_r ?? null}
            windowSize={windowSize}
            recentCount={windowComp?.recent.sample_size ?? 0}
            priorCount={windowComp?.prior.sample_size ?? 0}
            positiveIsGood={true}
          />
        </div>

        {/* Compact Rolling Expectancy Trend Chart */}
        <div className="bg-[#121315] border border-[#26282c] rounded-lg p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-3.5 h-3.5 text-[#8a8d93]" />
              <span className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
                Ковзне маточікування (Rolling Expectancy, N = {windowSize})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[#8a8d93]">Статус тренду:</span>
              <TrendBadge trend={overview?.progress_metric?.trend || 'insufficient_data'} />
            </div>
          </div>

          <p className="text-[11px] text-[#5a5d64] mb-3">
            Розраховується як середній Realized R у ковзному вікні розміром {windowSize} виконань.
            Показує динаміку математичного сподівання в часі, а не накопичений прибуток.
          </p>

          <RollingExpectancyChart
            series={rollingSeries}
            windowSize={windowSize}
            totalTrades={totalEligible}
          />
        </div>
      </div>

      {/* =========================================================================
          Desktop 2-Column Row: BLOCK 02 (Discipline) + BLOCK 03 (Mistakes)
          ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* BLOCK 02 — Дисципліна та якість виконання (Execution Discipline) */}
        <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-[#34d399]" />
                <h3 className="text-sm font-semibold text-[#ededed] uppercase tracking-wider">
                  Дисципліна виконання (3 фази)
                </h3>
              </div>
              <span className="text-[11px] text-[#8a8d93]">
                Оцінено:{' '}
                <strong className="text-[#ededed] font-medium font-mono">
                  {discVsPerf?.total_rated_count ?? 0}
                </strong>{' '}
                / {sample?.total_executions ?? 0}
              </span>
            </div>

            <p className="text-xs text-[#8a8d93] mb-4 leading-relaxed">
              Облік ведеться окремо для кожної фази (Вхід / Супровід / Вихід). Неоцінені угоди (unrated)
              не прирівнюються до виконання плану.
            </p>

            {/* 3 Phase Cards */}
            <div className="space-y-3">
              {(discVsPerf?.phases || []).map((phase) => (
                <PhaseDisciplineCard key={phase.phase_key} phase={phase} />
              ))}
            </div>
          </div>

          {/* Unrated notice if substantial */}
          {(discVsPerf?.total_unrated_count ?? 0) > 0 && (
            <div className="mt-4 pt-3 border-t border-[#26282c] text-[11px] text-[#8a8d93] flex items-center justify-between">
              <span>Без структурованої оцінки дисципліни:</span>
              <span className="font-mono text-[#fbbf24] font-medium">
                {discVsPerf?.total_unrated_count} угод
              </span>
            </div>
          )}
        </div>

        {/* BLOCK 03 — Динаміка торгових помилок (Mistake Evolution) */}
        <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#fbbf24]" />
                <h3 className="text-sm font-semibold text-[#ededed] uppercase tracking-wider">
                  Динаміка торгових помилок (Mistakes)
                </h3>
              </div>
              <span className="text-[11px] text-[#8a8d93]">
                {mistakeEvolution.length > 0 ? `${mistakeEvolution.length} категорій` : 'Детерміновано'}
              </span>
            </div>

            <p className="text-xs text-[#8a8d93] mb-4 leading-relaxed">
              Частота повторюваних поведінкових помилок та маркерів супроводу. Категорії з найбільшим
              погіршенням (+pp) відображаються першими.
            </p>

            {mistakeEvolution.length === 0 ? (
              /* Informative Empty State as specified in prompt */
              <div className="bg-[#121315] border border-[#26282c] rounded-lg p-6 text-center space-y-2 my-auto">
                <Info className="w-5 h-5 text-[#8a8d93] mx-auto opacity-70" />
                <p className="text-xs text-[#8a8d93] leading-relaxed max-w-sm mx-auto">
                  Поки недостатньо підтверджених поведінкових даних для порівняння. Після аналізу й
                  підтвердження угод тут з'явиться динаміка повторюваних помилок.
                </p>
                <span className="text-[10px] text-[#5a5d64] block">
                  Імпортовані історичні угоди не мають структурованих маркерів порушень.
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {mistakeEvolution.map((item) => (
                  <div
                    key={item.tag}
                    className="bg-[#121315] border border-[#26282c] rounded-lg p-3 flex flex-col justify-between gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#ededed] truncate" title={item.label_uk}>
                        {item.label_uk}
                      </span>
                      <span
                        className={`text-xs font-mono font-bold shrink-0 ${
                          item.delta_pp > 0
                            ? 'text-[#f87171]'
                            : item.delta_pp < 0
                            ? 'text-[#34d399]'
                            : 'text-[#8a8d93]'
                        }`}
                      >
                        {item.delta_pp > 0 ? `+${item.delta_pp} pp` : `${item.delta_pp} pp`}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#8a8d93] font-mono">
                      <span>
                        Попередні: <strong className="text-[#8a8d93]">{item.prior_pct}%</strong> ({item.prior_count})
                      </span>
                      <span>
                        Останні: <strong className="text-[#ededed]">{item.recent_pct}%</strong> ({item.recent_count})
                      </span>
                      <span
                        className={`text-[10px] uppercase font-sans font-semibold px-1.5 py-0.5 rounded ${
                          item.trend === 'deteriorating'
                            ? 'bg-[#2a171a] text-[#f87171]'
                            : item.trend === 'improving'
                            ? 'bg-[#16271c] text-[#34d399]'
                            : 'bg-[#1b1c1e] text-[#8a8d93]'
                        }`}
                      >
                        {item.trend === 'deteriorating'
                          ? 'Погіршення'
                          : item.trend === 'improving'
                          ? 'Покращення'
                          : 'Без змін'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-[#26282c] text-[11px] text-[#5a5d64]">
            Розраховується без викликів LLM API на основі фактичних журнальних тегів та оцінок.
          </div>
        </div>
      </div>

      {/* =========================================================================
          BLOCK 04: Зв'язок дисципліни з результативністю (Discipline vs Performance)
          ========================================================================= */}
      <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#26282c] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-[#60a5fa]" />
              <h3 className="text-sm font-semibold text-[#ededed] uppercase tracking-wider">
                Зв'язок дисципліни з результативністю (Discipline vs Performance)
              </h3>
            </div>
            <p className="text-xs text-[#8a8d93] mt-0.5">
              Порівняння результативності угод із дотриманням плану проти зафіксованих порушень
            </p>
          </div>

          <span className="text-[11px] text-[#8a8d93] bg-[#121315] px-2.5 py-1 rounded border border-[#26282c] font-medium self-start sm:self-auto">
            Оцінено: {discVsPerf?.total_rated_count ?? 0} угод
          </span>
        </div>

        {/* Observational Caveat Notice */}
        {discVsPerf && (
          <div className="bg-[#121820] border border-[#1e324d] rounded-lg p-3 text-xs text-[#93c5fd] flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#60a5fa] shrink-0 mt-0.5" />
            <span className="leading-relaxed">{discVsPerf.caveat_text}</span>
          </div>
        )}

        {/* Side-by-side comparison: Group A (Followed) vs Group B (Deviated) */}
        {!discVsPerf || discVsPerf.total_rated_count === 0 ? (
          <div className="py-6 text-center text-xs text-[#5a5d64] bg-[#121315] rounded-lg border border-[#26282c]">
            Недостатньо оцінених угод для побудови матриці впливу дисципліни. Заповніть фази
            виконання в журналі для активації розрахунку.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Group A: Followed */}
            <div className="bg-[#121315] border border-[#284932] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-[#34d399]" />
                  <h4 className="text-xs font-semibold text-[#34d399] uppercase tracking-wider">
                    Група А: Дотримано плану (Followed)
                  </h4>
                </div>
                <span className="text-xs font-mono font-medium text-[#ededed] bg-[#1a2e20] px-2 py-0.5 rounded">
                  {discVsPerf.followed.count} угод
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-[#161719] p-2.5 rounded border border-[#26282c]">
                  <span className="text-[10px] text-[#8a8d93] block">Expectancy:</span>
                  <span className="font-mono font-bold text-sm text-[#34d399]">
                    {discVsPerf.followed.expectancy !== null ? `${discVsPerf.followed.expectancy}R` : 'N/A'}
                  </span>
                </div>
                <div className="bg-[#161719] p-2.5 rounded border border-[#26282c]">
                  <span className="text-[10px] text-[#8a8d93] block">Winrate:</span>
                  <span className="font-mono font-bold text-sm text-[#ededed]">
                    {discVsPerf.followed.winrate !== null ? `${discVsPerf.followed.winrate}%` : 'N/A'}
                  </span>
                </div>
                <div className="bg-[#161719] p-2.5 rounded border border-[#26282c]">
                  <span className="text-[10px] text-[#8a8d93] block">Net R:</span>
                  <span className="font-mono font-bold text-sm text-[#ededed]">
                    {discVsPerf.followed.net_r > 0 ? `+${discVsPerf.followed.net_r}R` : `${discVsPerf.followed.net_r}R`}
                  </span>
                </div>
                <div className="bg-[#161719] p-2.5 rounded border border-[#26282c]">
                  <span className="text-[10px] text-[#8a8d93] block">Avg R:</span>
                  <span className="font-mono font-bold text-sm text-[#ededed]">
                    {discVsPerf.followed.avg_r !== null ? `${discVsPerf.followed.avg_r}R` : 'N/A'}
                  </span>
                </div>
              </div>

              <div className="text-[11px] text-[#8a8d93] font-mono flex items-center justify-between pt-1">
                <span>Результати:</span>
                <span>
                  {discVsPerf.followed.wins}W / {discVsPerf.followed.losses}L / {discVsPerf.followed.be}BE
                </span>
              </div>
            </div>

            {/* Group B: Deviated */}
            <div className="bg-[#121315] border border-[#4d2729] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <XCircle className="w-4 h-4 text-[#f87171]" />
                  <h4 className="text-xs font-semibold text-[#f87171] uppercase tracking-wider">
                    Група Б: Зафіксовано порушення (Deviated)
                  </h4>
                </div>
                <span className="text-xs font-mono font-medium text-[#ededed] bg-[#331a1d] px-2 py-0.5 rounded">
                  {discVsPerf.deviated.count} угод
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-[#161719] p-2.5 rounded border border-[#26282c]">
                  <span className="text-[10px] text-[#8a8d93] block">Expectancy:</span>
                  <span className="font-mono font-bold text-sm text-[#f87171]">
                    {discVsPerf.deviated.expectancy !== null ? `${discVsPerf.deviated.expectancy}R` : 'N/A'}
                  </span>
                </div>
                <div className="bg-[#161719] p-2.5 rounded border border-[#26282c]">
                  <span className="text-[10px] text-[#8a8d93] block">Winrate:</span>
                  <span className="font-mono font-bold text-sm text-[#ededed]">
                    {discVsPerf.deviated.winrate !== null ? `${discVsPerf.deviated.winrate}%` : 'N/A'}
                  </span>
                </div>
                <div className="bg-[#161719] p-2.5 rounded border border-[#26282c]">
                  <span className="text-[10px] text-[#8a8d93] block">Net R:</span>
                  <span className="font-mono font-bold text-sm text-[#ededed]">
                    {discVsPerf.deviated.net_r > 0 ? `+${discVsPerf.deviated.net_r}R` : `${discVsPerf.deviated.net_r}R`}
                  </span>
                </div>
                <div className="bg-[#161719] p-2.5 rounded border border-[#26282c]">
                  <span className="text-[10px] text-[#8a8d93] block">Avg R:</span>
                  <span className="font-mono font-bold text-sm text-[#ededed]">
                    {discVsPerf.deviated.avg_r !== null ? `${discVsPerf.deviated.avg_r}R` : 'N/A'}
                  </span>
                </div>
              </div>

              <div className="text-[11px] text-[#8a8d93] font-mono flex items-center justify-between pt-1">
                <span>Результати:</span>
                <span>
                  {discVsPerf.deviated.wins}W / {discVsPerf.deviated.losses}L / {discVsPerf.deviated.be}BE
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* =========================================================================
          BLOCK 05: Компактна статистика виконань (Compact Execution Stats)
          ========================================================================= */}
      <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#26282c] pb-3">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-[#8a8d93]" />
            <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
              Додаткова статистика виконань (Secondary Stats)
            </h3>
          </div>
          <span className="text-[11px] text-[#8a8d93]">
            Всього закритих угод: <strong className="text-[#ededed] font-medium">{totalEligible}</strong>
          </span>
        </div>

        {/* 2-Column Desktop Grid: Left: Compact R Distribution; Right: Payoff & Streaks */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left Column: Compact R Distribution */}
          <div className="bg-[#121315] border border-[#26282c] rounded-lg p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-[#ededed] uppercase tracking-wider">
                  Розподіл результатів у R
                </span>
                <span className="text-[10px] font-mono text-[#5a5d64]">
                  6 інтервалів (R Distribution)
                </span>
              </div>

              {totalEligible === 0 ? (
                <div className="py-6 text-center text-[#5a5d64] text-xs">
                  Немає закритих угод для розподілу
                </div>
              ) : (
                <div className="space-y-1.5">
                  {rDist?.bins.map((binLabel, idx) => {
                    const count = rDist.counts[idx] || 0;
                    const pct = totalEligible > 0 ? Math.round((count / totalEligible) * 100) : 0;
                    const barWidth = Math.round((count / maxBinCount) * 100);

                    let barColor = 'bg-[#3e4147]';
                    let textColor = 'text-[#8a8d93]';
                    if (binLabel.includes('+') || binLabel.includes('>')) {
                      barColor = 'bg-[#34d399]';
                      textColor = 'text-[#34d399]';
                    } else if (binLabel.includes('-') || binLabel.includes('<')) {
                      barColor = 'bg-[#f87171]';
                      textColor = 'text-[#f87171]';
                    } else {
                      barColor = 'bg-[#8a8d93]';
                      textColor = 'text-[#ededed]';
                    }

                    return (
                      <div key={binLabel} className="grid grid-cols-12 items-center gap-2 text-xs">
                        <div className="col-span-3 font-mono font-medium text-[#8a8d93] text-right text-[11px]">
                          {binLabel}
                        </div>
                        <div className="col-span-7 bg-[#161719] rounded h-3.5 p-0.5 border border-[#26282c] overflow-hidden flex items-center">
                          <div
                            className={`h-full rounded transition-all duration-300 ${barColor}`}
                            style={{ width: `${Math.max(barWidth > 0 ? 3 : 0, barWidth)}%` }}
                          />
                        </div>
                        <div className="col-span-2 font-mono font-medium text-left pl-1 text-[11px]">
                          <span className={textColor}>{count}</span>{' '}
                          <span className="text-[10px] text-[#5a5d64]">({pct}%)</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-3 pt-2 border-t border-[#26282c] text-[10px] text-[#5a5d64]">
              Повний розбиття множини R без прогалин і накладень.
            </div>
          </div>

          {/* Right Column: Payoff & Streaks Grid */}
          <div className="space-y-3">
            {/* Payoff Row */}
            <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3.5 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Award className="w-3.5 h-3.5 text-[#8a8d93]" />
                  <span className="text-xs font-semibold text-[#ededed] uppercase">
                    Payoff & Середні значення
                  </span>
                </div>
                <span className="text-[11px] font-mono text-[#8a8d93]">
                  Payoff:{' '}
                  <strong className="text-[#ededed] font-medium">
                    {core?.avg_win_r && core?.avg_loss_r
                      ? `${(Math.abs(core.avg_win_r) / Math.abs(core.avg_loss_r)).toFixed(2)}:1`
                      : 'N/A'}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-[#161719] border border-[#284932] rounded p-2">
                  <span className="text-[10px] text-[#8a8d93] uppercase block">Average Win</span>
                  <div className="text-base font-bold font-mono text-[#34d399] mt-0.5">
                    {core?.avg_win_r !== null && core?.avg_win_r !== undefined ? `+${core.avg_win_r}R` : 'N/A'}
                  </div>
                  <span className="text-[10px] text-[#5a5d64]">{core?.total_wins || 0} прибуткових</span>
                </div>

                <div className="bg-[#161719] border border-[#4d2729] rounded p-2">
                  <span className="text-[10px] text-[#8a8d93] uppercase block">Average Loss</span>
                  <div className="text-base font-bold font-mono text-[#f87171] mt-0.5">
                    {core?.avg_loss_r !== null && core?.avg_loss_r !== undefined ? `${core.avg_loss_r}R` : 'N/A'}
                  </div>
                  <span className="text-[10px] text-[#5a5d64]">{core?.total_losses || 0} збиткових</span>
                </div>
              </div>
            </div>

            {/* Streaks & Extremes Row */}
            <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3.5 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Flame className="w-3.5 h-3.5 text-[#8a8d93]" />
                  <span className="text-xs font-semibold text-[#ededed] uppercase">
                    Streaks & Екстремуми
                  </span>
                </div>
                <span className="text-[10px] text-[#5a5d64]">BE перериває стрік</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-[#161719] border border-[#26282c] rounded p-2">
                  <span className="text-[10px] text-[#8a8d93] block">Max Win Streak</span>
                  <span className="text-sm font-bold font-mono text-[#34d399]">
                    {core?.win_streak || 0} <span className="text-[10px] font-normal text-[#8a8d93]">підряд</span>
                  </span>
                </div>
                <div className="bg-[#161719] border border-[#26282c] rounded p-2">
                  <span className="text-[10px] text-[#8a8d93] block">Max Loss Streak</span>
                  <span className="text-sm font-bold font-mono text-[#f87171]">
                    {core?.loss_streak || 0} <span className="text-[10px] font-normal text-[#8a8d93]">підряд</span>
                  </span>
                </div>
                <div className="bg-[#161719] border border-[#26282c] rounded p-2">
                  <span className="text-[10px] text-[#8a8d93] block">Best Trade</span>
                  <span className="text-sm font-bold font-mono text-[#34d399]">
                    {core?.best_execution_r ? `+${core.best_execution_r}R` : 'N/A'}
                  </span>
                </div>
                <div className="bg-[#161719] border border-[#26282c] rounded p-2">
                  <span className="text-[10px] text-[#8a8d93] block">Worst Trade</span>
                  <span className="text-sm font-bold font-mono text-[#f87171]">
                    {core?.worst_execution_r ? `${core.worst_execution_r}R` : 'N/A'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// Helper Component: DeltaCard
// =========================================================================
interface DeltaCardProps {
  label: string;
  unit: string;
  decimals: number;
  recent: number | null;
  prior: number | null;
  delta: number | null;
  windowSize: number;
  recentCount: number;
  priorCount: number;
  positiveIsGood?: boolean;
}

const DeltaCard: React.FC<DeltaCardProps> = ({
  label,
  unit,
  decimals,
  recent,
  prior,
  delta,
  windowSize,
  recentCount,
  priorCount,
  positiveIsGood = true,
}) => {
  const formatVal = (val: number | null) => {
    if (val === null || val === undefined) return 'N/A';
    const sign = val > 0 && unit === 'R' ? '+' : '';
    return `${sign}${val.toFixed(decimals)}${unit}`;
  };

  const deltaColor =
    delta === null || delta === undefined || delta === 0
      ? 'text-[#8a8d93]'
      : (delta > 0 && positiveIsGood) || (delta < 0 && !positiveIsGood)
      ? 'text-[#34d399]'
      : 'text-[#f87171]';

  const DeltaIcon =
    delta === null || delta === undefined || delta === 0
      ? null
      : delta > 0
      ? TrendingUp
      : TrendingDown;

  return (
    <div className="bg-[#121315] border border-[#26282c] rounded-xl p-3.5 flex flex-col justify-between">
      <div>
        <span className="text-[10px] font-semibold text-[#8a8d93] uppercase tracking-wider block mb-1">
          {label}
        </span>
        <div className="flex items-baseline justify-between gap-1">
          <div className="text-xl font-bold font-mono text-[#ededed]">
            {formatVal(recent)}
          </div>
          {delta !== null && delta !== undefined && (
            <div className={`flex items-center gap-0.5 text-xs font-mono font-bold ${deltaColor}`}>
              {DeltaIcon && <DeltaIcon className="w-3 h-3" />}
              <span>{delta > 0 ? `+${delta.toFixed(decimals)}` : delta.toFixed(decimals)}</span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-2.5 pt-2 border-t border-[#26282c] flex items-center justify-between text-[11px] font-mono text-[#8a8d93]">
        <span>
          Попередні {priorCount > 0 ? `(${priorCount})` : ''}:{' '}
          <strong className="text-[#ededed] font-medium">{formatVal(prior)}</strong>
        </span>
        <span className="text-[10px] text-[#5a5d64]">N={recentCount}</span>
      </div>
    </div>
  );
};

// =========================================================================
// Helper Component: PhaseDisciplineCard
// =========================================================================
const PhaseDisciplineCard: React.FC<{ phase: DisciplinePhaseComparison }> = ({ phase }) => {
  const folCount = phase.followed.count;
  const devCount = phase.deviated.count;
  const ratedCount = folCount + devCount;
  const unratedCount = phase.unrated_count;

  return (
    <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3">
      <div className="flex items-center justify-between mb-2">
        <h4 className="text-xs font-semibold text-[#ededed]">{phase.phase_label_uk}</h4>
        <div className="flex items-center gap-2">
          {phase.adherence_pct !== null ? (
            <span
              className={`text-xs font-mono font-bold px-2 py-0.5 rounded ${
                phase.adherence_pct >= 80
                  ? 'bg-[#183120] text-[#34d399]'
                  : phase.adherence_pct >= 50
                  ? 'bg-[#292212] text-[#fbbf24]'
                  : 'bg-[#331a1d] text-[#f87171]'
              }`}
            >
              {phase.adherence_pct}% за планом
            </span>
          ) : (
            <span className="text-[10px] text-[#5a5d64] bg-[#1a1b1e] px-2 py-0.5 rounded">
              Немає оцінок
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="bg-[#161719] rounded p-2 border border-[#284932]">
          <div className="flex items-center justify-between text-[11px] mb-0.5">
            <span className="text-[#34d399] font-medium">Дотримано:</span>
            <span className="font-mono font-bold text-[#ededed]">{folCount}</span>
          </div>
          <div className="text-[10px] text-[#8a8d93] font-mono flex items-center justify-between">
            <span>Net R:</span>
            <span className={phase.followed.net_r >= 0 ? 'text-[#34d399]' : 'text-[#f87171]'}>
              {phase.followed.net_r > 0 ? `+${phase.followed.net_r}R` : `${phase.followed.net_r}R`}
            </span>
          </div>
        </div>

        <div className="bg-[#161719] rounded p-2 border border-[#4d2729]">
          <div className="flex items-center justify-between text-[11px] mb-0.5">
            <span className="text-[#f87171] font-medium">Відхилення:</span>
            <span className="font-mono font-bold text-[#ededed]">{devCount}</span>
          </div>
          <div className="text-[10px] text-[#8a8d93] font-mono flex items-center justify-between">
            <span>Net R:</span>
            <span className={phase.deviated.net_r >= 0 ? 'text-[#34d399]' : 'text-[#f87171]'}>
              {phase.deviated.net_r > 0 ? `+${phase.deviated.net_r}R` : `${phase.deviated.net_r}R`}
            </span>
          </div>
        </div>
      </div>

      {unratedCount > 0 && (
        <div className="mt-2 text-[10px] text-[#5a5d64] flex items-center justify-between">
          <span>Без оцінки в цій фазі:</span>
          <span className="font-mono text-[#8a8d93]">{unratedCount} угод</span>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// Helper Component: TrendBadge
// =========================================================================
const TrendBadge: React.FC<{ trend: string }> = ({ trend }) => {
  switch (trend) {
    case 'improving':
      return (
        <span className="text-[10px] font-semibold text-[#34d399] bg-[#1a2e20] px-2 py-0.5 rounded">
          Покращення (Improving)
        </span>
      );
    case 'deteriorating':
      return (
        <span className="text-[10px] font-semibold text-[#f87171] bg-[#331a1d] px-2 py-0.5 rounded">
          Погіршення (Deteriorating)
        </span>
      );
    case 'neutral':
      return (
        <span className="text-[10px] font-semibold text-[#ededed] bg-[#1a1b1e] px-2 py-0.5 rounded">
          Стабільний (Neutral)
        </span>
      );
    default:
      return (
        <span className="text-[10px] font-normal text-[#5a5d64] bg-[#121315] px-2 py-0.5 rounded">
          Недостатньо даних (&lt; 25 угод)
        </span>
      );
  }
};

// =========================================================================
// Helper Component: RollingExpectancyChart (SVG)
// =========================================================================
interface RollingExpectancyChartProps {
  series: { index: number; rolling_exp: number }[];
  windowSize: number;
  totalTrades: number;
}

const RollingExpectancyChart: React.FC<RollingExpectancyChartProps> = ({
  series,
  windowSize,
  totalTrades,
}) => {
  const [hoveredPoint, setHoveredPoint] = useState<{
    index: number;
    rolling_exp: number;
    x: number;
    y: number;
  } | null>(null);

  if (!series || series.length === 0) {
    return (
      <div className="h-32 flex flex-col items-center justify-center text-xs text-[#5a5d64] space-y-1">
        <span>Недостатньо закритих угод для побудови ковзного маточікування</span>
        <span className="text-[10px] text-[#5a5d64]/80">
          Потрібно щонайменше {windowSize} закритих угод (наявно: {totalTrades})
        </span>
      </div>
    );
  }

  const values = series.map((s) => s.rolling_exp);
  const minVal = Math.min(-0.2, ...values);
  const maxVal = Math.max(0.5, ...values);
  const range = maxVal - minVal || 1;

  const width = 800;
  const height = 140;
  const paddingX = 40;
  const paddingY = 20;

  const chartWidth = width - paddingX * 2;
  const chartHeight = height - paddingY * 2;

  const getX = (idx: number) => {
    if (series.length === 1) return paddingX + chartWidth / 2;
    return paddingX + (idx / (series.length - 1)) * chartWidth;
  };

  const getY = (val: number) => {
    return height - paddingY - ((val - minVal) / range) * chartHeight;
  };

  const zeroY = getY(0);

  // Generate path string
  const points = series.map((s, idx) => ({
    x: getX(idx),
    y: getY(s.rolling_exp),
    item: s,
  }));

  const pathD = points.reduce((acc, p, idx) => {
    return idx === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`;
  }, '');

  const areaD = `${pathD} L ${points[points.length - 1].x} ${zeroY} L ${points[0].x} ${zeroY} Z`;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-36 overflow-visible select-none"
        onMouseLeave={() => setHoveredPoint(null)}
      >
        <defs>
          <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34d399" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#34d399" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* 0R Baseline */}
        <line
          x1={paddingX}
          y1={zeroY}
          x2={width - paddingX}
          y2={zeroY}
          stroke="#3e4147"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <text
          x={paddingX - 6}
          y={zeroY + 3}
          fill="#5a5d64"
          fontSize="9"
          fontFamily="monospace"
          textAnchor="end"
        >
          0R
        </text>

        {/* Top & Bottom reference values */}
        <text
          x={paddingX - 6}
          y={getY(maxVal) + 3}
          fill="#5a5d64"
          fontSize="9"
          fontFamily="monospace"
          textAnchor="end"
        >
          {maxVal > 0 ? `+${maxVal.toFixed(2)}` : maxVal.toFixed(2)}
        </text>
        <text
          x={paddingX - 6}
          y={getY(minVal) + 3}
          fill="#5a5d64"
          fontSize="9"
          fontFamily="monospace"
          textAnchor="end"
        >
          {minVal.toFixed(2)}
        </text>

        {/* Area */}
        <path d={areaD} fill="url(#expGrad)" />

        {/* Line */}
        <path d={pathD} fill="none" stroke="#34d399" strokeWidth="2" strokeLinecap="round" />

        {/* Hover Points */}
        {points.map((p, idx) => (
          <circle
            key={idx}
            cx={p.x}
            cy={p.y}
            r={hoveredPoint?.index === p.item.index ? 5 : 2.5}
            fill={hoveredPoint?.index === p.item.index ? '#ffffff' : '#34d399'}
            stroke="#161719"
            strokeWidth="1.5"
            className="cursor-pointer transition-all"
            onMouseEnter={() =>
              setHoveredPoint({
                index: p.item.index,
                rolling_exp: p.item.rolling_exp,
                x: p.x,
                y: p.y,
              })
            }
          />
        ))}
      </svg>

      {/* Interactive Tooltip */}
      {hoveredPoint && (
        <div
          className="absolute pointer-events-none bg-[#1c1d20] border border-[#26282c] rounded px-2 py-1 text-[11px] font-mono shadow-lg transform -translate-x-1/2 -translate-y-full -mt-2 z-10"
          style={{
            left: `${(hoveredPoint.x / width) * 100}%`,
            top: `${(hoveredPoint.y / height) * 100}%`,
          }}
        >
          <div className="text-[#8a8d93] text-[9px]">Виконання #{hoveredPoint.index}</div>
          <div className="font-bold text-[#34d399]">
            Rolling Exp: {hoveredPoint.rolling_exp > 0 ? `+${hoveredPoint.rolling_exp}R` : `${hoveredPoint.rolling_exp}R`}
          </div>
        </div>
      )}
    </div>
  );
};
