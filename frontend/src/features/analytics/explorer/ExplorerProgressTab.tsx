import React from 'react';
import type {
  DisciplineMatrixCell,
  RecentVsPriorComparison,
  DataCompletenessInfo,
  EdgeConcentration,
  ProgressMetric,
} from '../../../api/analytics';
import { Target, CheckCircle, AlertTriangle, TrendingUp, Compass, Database } from 'lucide-react';

interface ExplorerProgressTabProps {
  progress?: ProgressMetric | null;
  edge?: EdgeConcentration | null;
  disciplineEntry: DisciplineMatrixCell[];
  disciplineMgmt: DisciplineMatrixCell[];
  disciplineExit: DisciplineMatrixCell[];
  recentVsPrior?: RecentVsPriorComparison | null;
  dataCompleteness?: DataCompletenessInfo | null;
  totalEligibleTrades?: number;
}

export const ExplorerProgressTab: React.FC<ExplorerProgressTabProps> = ({
  progress,
  edge,
  disciplineEntry,
  disciplineMgmt,
  disciplineExit,
  recentVsPrior,
  dataCompleteness,
  totalEligibleTrades = 0,
}) => {
  const isSmallSample = totalEligibleTrades < 20;

  return (
    <div className="space-y-6">
      {/* 1. Small Sample Caution Notice */}
      {isSmallSample && (
        <div className="bg-[#1e1c14] border border-[#443818] rounded-xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#fbbf24] flex-shrink-0 mt-0.5" />
          <div className="text-xs text-[#fbbf24] space-y-1">
            <p className="font-semibold text-[#fbbf24]">
              Попередження: Мала вибірка ({totalEligibleTrades} / 20 угод)
            </p>
            <p className="text-[#fbbf24]/80 leading-relaxed">
              Статистичні висновки щодо прогресу та ковзного маточікування потребують щонайменше 20 закритих угод. На малих вибірках категоричні судження вимкнено для запобігання хибній інтерпретації випадкових серій.
            </p>
          </div>
        </div>
      )}

      {/* 2. Rolling Expectancy & Recent vs Prior Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Rolling Expectancy Card */}
        <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <TrendingUp className="w-4 h-4 text-[#8a8d93]" />
              <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
                Ковзне маточікування (Rolling Expectancy 20)
              </h3>
            </div>

            <div className="bg-[#121315] border border-[#26282c] rounded-lg p-4 mb-4">
              <span className="text-[10px] text-[#8a8d93] uppercase font-medium block mb-1">
                Поточне Rolling Exp (останні 20 угод)
              </span>
              <div className="text-2xl font-bold font-mono text-[#34d399]">
                {progress?.rolling_expectancy_20 !== null && progress?.rolling_expectancy_20 !== undefined
                  ? `${progress.rolling_expectancy_20}R`
                  : 'N/A (< 20 угод)'}
              </div>
            </div>

            <div className="text-xs text-[#8a8d93] space-y-1 leading-relaxed">
              <p>
                Статус тренду:{' '}
                <strong
                  className={`font-mono font-medium ${
                    progress?.trend === 'improving'
                      ? 'text-[#34d399]'
                      : progress?.trend === 'deteriorating'
                      ? 'text-[#f87171]'
                      : 'text-[#ededed]'
                  }`}
                >
                  {progress?.trend === 'improving'
                    ? 'Покращення (Improving)'
                    : progress?.trend === 'deteriorating'
                    ? 'Погіршення (Deteriorating)'
                    : progress?.trend === 'neutral'
                    ? 'Стабільний (Neutral)'
                    : 'Недостатньо даних (< 25 угод)'}
                </strong>
              </p>
              <p className="text-[11px] text-[#5a5d64]">
                Розраховується як середній Realized R у ковзному вікні розміром 20 виконань.
              </p>
            </div>
          </div>
        </div>

        {/* Recent 20 vs Prior 20 Comparison */}
        <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Target className="w-4 h-4 text-[#8a8d93]" />
              <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
                Порівняння блоків: Останні 20 vs Попередні 20
              </h3>
            </div>

            {recentVsPrior && recentVsPrior.eligible ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {/* Recent 20 */}
                  <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3">
                    <span className="text-[10px] text-[#8a8d93] font-medium block uppercase mb-1">
                      Останні 20 угод
                    </span>
                    <div className="text-lg font-mono font-bold text-[#ededed]">
                      {recentVsPrior.recent_20_net_r !== null ? `${recentVsPrior.recent_20_net_r}R` : 'N/A'}
                    </div>
                    <div className="text-[11px] text-[#8a8d93] mt-1 font-mono">
                      Exp: <strong className="text-[#ededed] font-medium">{recentVsPrior.recent_20_exp}R</strong> | WR: <strong className="text-[#ededed] font-medium">{recentVsPrior.recent_20_winrate}%</strong>
                    </div>
                  </div>

                  {/* Prior 20 */}
                  <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3">
                    <span className="text-[10px] text-[#8a8d93] font-medium block uppercase mb-1">
                      Попередні 20 угод
                    </span>
                    <div className="text-lg font-mono font-bold text-[#8a8d93]">
                      {recentVsPrior.prior_20_net_r !== null ? `${recentVsPrior.prior_20_net_r}R` : 'N/A'}
                    </div>
                    <div className="text-[11px] text-[#8a8d93] mt-1 font-mono">
                      Exp: <strong className="text-[#ededed] font-medium">{recentVsPrior.prior_20_exp}R</strong> | WR: <strong className="text-[#ededed] font-medium">{recentVsPrior.prior_20_winrate}%</strong>
                    </div>
                  </div>
                </div>

                <div className="bg-[#121315] rounded-lg p-2.5 border border-[#26282c] flex items-center justify-between text-xs">
                  <span className="text-[#8a8d93]">Динаміка маточікування (Δ Exp):</span>
                  <span
                    className={`font-mono font-bold ${
                      (recentVsPrior.delta_exp || 0) > 0
                        ? 'text-[#34d399]'
                        : (recentVsPrior.delta_exp || 0) < 0
                        ? 'text-[#f87171]'
                        : 'text-[#8a8d93]'
                    }`}
                  >
                    {recentVsPrior.delta_exp !== null && recentVsPrior.delta_exp !== undefined ? (recentVsPrior.delta_exp > 0 ? `+${recentVsPrior.delta_exp}R` : `${recentVsPrior.delta_exp}R`) : 'N/A'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-[#5a5d64]">
                Потрібно щонайменше 40 закритих угод для об'єктивного порівняння двох послідовних блоків по 20
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. Edge Concentration Risk */}
      {edge && (
        <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <Compass className="w-4 h-4 text-[#8a8d93]" />
            <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
              Концентрація прибутку (Edge Concentration)
            </h3>
          </div>

          {edge.eligible ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
              <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3">
                <span className="text-[10px] text-[#8a8d93] block font-medium uppercase mb-0.5">
                  Частка топ-5% у прибутку
                </span>
                <span className="text-xl font-mono font-bold text-[#ededed]">
                  {edge.top_5_pct_wins_share}%
                </span>
              </div>
              <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3">
                <span className="text-[10px] text-[#8a8d93] block font-medium uppercase mb-0.5">
                  Кількість топ-угод
                </span>
                <span className="text-xl font-mono font-bold text-[#ededed]">
                  {edge.top_trades_count}
                </span>
              </div>
              <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3">
                <span className="text-[10px] text-[#8a8d93] block font-medium uppercase mb-0.5">
                  Оцінка стійкості
                </span>
                <span
                  className={`text-sm font-semibold block mt-1 ${
                    (edge.top_5_pct_wins_share || 0) > 50 ? 'text-[#fbbf24]' : 'text-[#34d399]'
                  }`}
                >
                  {edge.interpretation}
                </span>
              </div>
            </div>
          ) : (
            <div className="py-4 text-center text-xs text-[#5a5d64]">
              {edge.reason || 'Недостатньо прибуткових угод для розрахунку концентрації краю'}
            </div>
          )}
        </div>
      )}

      {/* 4. Discipline Matrices: Entry, Management, Exit */}
      <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-[#8a8d93]" />
            <h3 className="text-sm font-semibold text-[#ededed] uppercase tracking-wider">
              Матриця торговельної дисципліни (3 фази: Вхід / Супровід / Вихід)
            </h3>
          </div>
        </div>

        <p className="text-xs text-[#8a8d93] mb-4 leading-relaxed">
          Облік ведеться окремо для кожної фази (Дотримано плану vs Відхилення) та фактичного результату. Відхилення без оцінки (unrated) виключені з матриць.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Phase 1: Entry */}
          <DisciplinePhaseCard title="1. Дисципліна входу (Entry)" cells={disciplineEntry} />

          {/* Phase 2: Management */}
          <DisciplinePhaseCard title="2. Дисципліна супроводу (Management)" cells={disciplineMgmt} />

          {/* Phase 3: Exit */}
          <DisciplinePhaseCard title="3. Дисципліна виходу (Exit)" cells={disciplineExit} />
        </div>
      </div>

      {/* 5. Data Completeness Inspection */}
      {dataCompleteness && (
        <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <Database className="w-4 h-4 text-[#8a8d93]" />
            <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
              Повнота заповнення журнальних даних (Data Completeness)
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
            <div className="bg-[#121315] p-2.5 rounded-lg border border-[#26282c]">
              <span className="text-[10px] text-[#5a5d64] font-sans block">Підтверджений час:</span>
              <span className="font-semibold text-[#ededed]">
                {dataCompleteness.with_confirmed_time} / {dataCompleteness.total_executions}
              </span>
            </div>
            <div className="bg-[#121315] p-2.5 rounded-lg border border-[#26282c]">
              <span className="text-[10px] text-[#5a5d64] font-sans block">Planned RR:</span>
              <span className="font-semibold text-[#ededed]">
                {dataCompleteness.with_planned_rr} / {dataCompleteness.total_executions}
              </span>
            </div>
            <div className="bg-[#121315] p-2.5 rounded-lg border border-[#26282c]">
              <span className="text-[10px] text-[#5a5d64] font-sans block">Оцінка дисципліни:</span>
              <span className="font-semibold text-[#ededed]">
                {dataCompleteness.with_entry_discipline} / {dataCompleteness.total_executions}
              </span>
            </div>
            <div className="bg-[#121315] p-2.5 rounded-lg border border-[#26282c]">
              <span className="text-[10px] text-[#5a5d64] font-sans block">Теги супроводу:</span>
              <span className="font-semibold text-[#ededed]">
                {dataCompleteness.with_management_tags} / {dataCompleteness.total_executions}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const DisciplinePhaseCard: React.FC<{ title: string; cells: DisciplineMatrixCell[] }> = ({ title, cells }) => {
  const followed = cells.filter((c) => c.discipline_status === 'followed');
  const deviated = cells.filter((c) => c.discipline_status === 'deviated');

  const totalFollowedCount = followed.reduce((sum, c) => sum + c.count, 0);
  const totalFollowedNetR = round(followed.reduce((sum, c) => sum + c.net_r, 0), 2);

  const totalDeviatedCount = deviated.reduce((sum, c) => sum + c.count, 0);
  const totalDeviatedNetR = round(deviated.reduce((sum, c) => sum + c.net_r, 0), 2);

  return (
    <div className="bg-[#121315] border border-[#26282c] rounded-xl p-4 flex flex-col justify-between">
      <div>
        <h4 className="text-xs font-semibold text-[#ededed] mb-3">{title}</h4>

        {/* Followed Plan Block */}
        <div className="bg-[#161719] rounded-lg p-2.5 border border-[#284932] mb-2.5">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-semibold text-[#34d399]">За планом:</span>
            <span className="font-mono font-bold text-[#ededed]">
              {totalFollowedCount} угод ({totalFollowedNetR > 0 ? `+${totalFollowedNetR}R` : `${totalFollowedNetR}R`})
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#8a8d93] font-mono">
            <span>
              {followed.find((c) => c.result_type === 'Win')?.count || 0}W /{' '}
              {followed.find((c) => c.result_type === 'Lose')?.count || 0}L /{' '}
              {followed.find((c) => c.result_type === 'BE')?.count || 0}BE
            </span>
          </div>
        </div>

        {/* Deviated Plan Block */}
        <div className="bg-[#161719] rounded-lg p-2.5 border border-[#4d2729]">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-semibold text-[#f87171]">Відхилення:</span>
            <span className="font-mono font-bold text-[#ededed]">
              {totalDeviatedCount} угод ({totalDeviatedNetR > 0 ? `+${totalDeviatedNetR}R` : `${totalDeviatedNetR}R`})
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#8a8d93] font-mono">
            <span>
              {deviated.find((c) => c.result_type === 'Win')?.count || 0}W /{' '}
              {deviated.find((c) => c.result_type === 'Lose')?.count || 0}L /{' '}
              {deviated.find((c) => c.result_type === 'BE')?.count || 0}BE
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

function round(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}
