import React from 'react';
import type { BreakdownItem, SlBeComparison, PlannedVsRealizedItem } from '../../../api/analytics';
import { ShieldAlert, Tag, CheckCircle2, ArrowRight } from 'lucide-react';

interface ExplorerRiskTabProps {
  riskTiers: BreakdownItem[];
  managementTags: BreakdownItem[];
  slBeComparison?: SlBeComparison | null;
  plannedVsRealized?: PlannedVsRealizedItem[];
}

export const ExplorerRiskTab: React.FC<ExplorerRiskTabProps> = ({
  riskTiers,
  managementTags,
  slBeComparison,
  plannedVsRealized = [],
}) => {
  return (
    <div className="space-y-6">
      {/* 1. Actual Risk % Distribution */}
      <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#8a8d93]" />
            <h3 className="text-sm font-semibold text-[#ededed] uppercase tracking-wider">
              Розподіл результатів за рівнем ризику (Actual Risk %)
            </h3>
          </div>
        </div>

        {riskTiers.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#5a5d64]">
            Немає закритих угод для аналізу категорій ризику
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {riskTiers.map((tier) => (
              <div
                key={tier.key}
                className="bg-[#121315] border border-[#26282c] rounded-xl p-4 flex flex-col justify-between"
              >
                <div>
                  <span className="font-semibold text-[#ededed] text-xs block mb-1">{tier.label}</span>
                  <div
                    className={`font-mono font-bold text-xl mb-2 ${
                      tier.net_r > 0 ? 'text-[#34d399]' : tier.net_r < 0 ? 'text-[#f87171]' : 'text-[#8a8d93]'
                    }`}
                  >
                    {tier.net_r > 0 ? `+${tier.net_r}R` : `${tier.net_r}R`}
                  </div>
                  <div className="text-[11px] text-[#8a8d93] mb-3">
                    {tier.closed_trades} угод ({tier.wins}W / {tier.losses}L / {tier.be}BE)
                  </div>
                </div>

                <div className="pt-2 border-t border-[#26282c] grid grid-cols-2 gap-2 text-xs font-mono">
                  <div>
                    <span className="text-[10px] text-[#5a5d64] font-sans block">Winrate:</span>
                    <span className="font-semibold text-[#ededed]">
                      {tier.winrate !== null && tier.winrate !== undefined ? `${tier.winrate}%` : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#5a5d64] font-sans block">Expectancy:</span>
                    <span className="font-semibold text-[#ededed]">
                      {tier.expectancy !== null && tier.expectancy !== undefined
                        ? `${tier.expectancy > 0 ? `+${tier.expectancy}` : tier.expectancy}R`
                        : 'N/A'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. SL Moved to BE Analysis & Management Tags */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* SL Moved to BE vs Actual Outcome */}
        <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <CheckCircle2 className="w-4 h-4 text-[#8a8d93]" />
              <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
                Аналіз перенесення SL у BE (Stop to Breakeven)
              </h3>
            </div>
            <p className="text-xs text-[#8a8d93] mb-4 leading-relaxed">
              Окремий облік дії менеджменту (перенесення SL у BE) та фактичного фіналу. Дозволяє виявити випадки, коли передчасний безубиток «вибиває» потенційні тейк-профіти або рятує капітал.
            </p>

            {slBeComparison && slBeComparison.total_sl_moved_to_be > 0 ? (
              <div className="space-y-3">
                <div className="bg-[#121315] rounded-lg p-3.5 border border-[#26282c] flex items-center justify-between">
                  <div>
                    <span className="text-[11px] text-[#8a8d93] block">Всього перенесень у BE:</span>
                    <span className="text-xl font-mono font-bold text-[#ededed]">
                      {slBeComparison.total_sl_moved_to_be} угод
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-[#8a8d93] block">Сумарний Net R:</span>
                    <span
                      className={`text-xl font-mono font-bold ${
                        slBeComparison.net_r > 0 ? 'text-[#34d399]' : slBeComparison.net_r < 0 ? 'text-[#f87171]' : 'text-[#8a8d93]'
                      }`}
                    >
                      {slBeComparison.net_r > 0 ? `+${slBeComparison.net_r}R` : `${slBeComparison.net_r}R`}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                  <div className="bg-[#121315] p-2.5 rounded-lg border border-[#26282c]">
                    <span className="text-[#8a8d93] text-[10px] block">Закрито у 0R (BE)</span>
                    <span className="font-mono font-bold text-[#fbbf24] text-base">
                      {slBeComparison.ended_in_be_0r}
                    </span>
                  </div>
                  <div className="bg-[#121315] p-2.5 rounded-lg border border-[#26282c]">
                    <span className="text-[#8a8d93] text-[10px] block">Дійшли до TP (Win)</span>
                    <span className="font-mono font-bold text-[#34d399] text-base">
                      {slBeComparison.ended_in_win}
                    </span>
                  </div>
                  <div className="bg-[#121315] p-2.5 rounded-lg border border-[#26282c]">
                    <span className="text-[#8a8d93] text-[10px] block">Збиток / Проковз</span>
                    <span className="font-mono font-bold text-[#f87171] text-base">
                      {slBeComparison.ended_in_loss}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-[#5a5d64]">
                Немає угод із зафіксованим тегом перенесення стопу в BE
              </div>
            )}
          </div>
        </div>

        {/* Management Tags Breakdown */}
        <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-[#8a8d93]" />
              <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
                Теги супроводу (Management Tags)
              </h3>
            </div>
            <span className="text-[11px] text-[#8a8d93]">
              Всього тегів: <strong className="text-[#ededed] font-medium">{managementTags.length}</strong>
            </span>
          </div>

          {managementTags.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#5a5d64]">
              Немає закритих угод із тегами супроводу
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#161719]">
                  <tr className="border-b border-[#26282c] text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider bg-[#121315]">
                    <th className="py-2 px-3">Тег</th>
                    <th className="py-2 px-3">Угод</th>
                    <th className="py-2 px-3">Winrate</th>
                    <th className="py-2 px-3">Expectancy</th>
                    <th className="py-2 px-3 text-right">Net R</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#26282c] font-mono">
                  {managementTags.map((item) => (
                    <tr key={item.key} className="hover:bg-[#1c1d20]/50 transition">
                      <td className="py-2 px-3 font-sans font-medium text-[#ededed]">
                        {item.label}
                      </td>
                      <td className="py-2 px-3 text-[#8a8d93]">
                        {item.closed_trades}
                      </td>
                      <td className="py-2 px-3 font-medium text-[#ededed]">
                        {item.winrate !== null && item.winrate !== undefined ? `${item.winrate}%` : 'N/A'}
                      </td>
                      <td className="py-2 px-3 text-[#8a8d93]">
                        {item.expectancy !== null && item.expectancy !== undefined
                          ? `${item.expectancy > 0 ? `+${item.expectancy}` : item.expectancy}R`
                          : 'N/A'}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-bold ${
                          item.net_r > 0 ? 'text-[#34d399]' : item.net_r < 0 ? 'text-[#f87171]' : 'text-[#8a8d93]'
                        }`}
                      >
                        {item.net_r > 0 ? `+${item.net_r}R` : `${item.net_r}R`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 3. Planned RR vs Realized R Sample Inspection */}
      <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <ArrowRight className="w-4 h-4 text-[#8a8d93]" />
            <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
              Зіставлення Planned RR vs Realized R (Виконання угод)
            </h3>
          </div>
          <span className="text-[11px] text-[#8a8d93]">
            Зразків: <strong className="text-[#ededed] font-medium">{plannedVsRealized.length}</strong>
          </span>
        </div>

        <p className="text-xs text-[#8a8d93] mb-4 leading-relaxed">
          Зменшення Realized R відносно запланованого RR не вважається автоматичним порушенням плану (наприклад, частковий вихід Partial TP або обґрунтований ранній вихід за структурою ринку).
        </p>

        {plannedVsRealized.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#5a5d64]">
            Немає закритих угод із зафіксованим RR
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#161719]">
                <tr className="border-b border-[#26282c] text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider bg-[#121315]">
                  <th className="py-2 px-3">ID</th>
                  <th className="py-2 px-3">Інструмент</th>
                  <th className="py-2 px-3">Planned RR</th>
                  <th className="py-2 px-3">Realized R</th>
                  <th className="py-2 px-3">Результат</th>
                  <th className="py-2 px-3 text-right">Дельта (Realized - Planned)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#26282c] font-mono">
                {plannedVsRealized.slice(0, 30).map((row) => {
                  const delta = row.planned_rr !== null && row.planned_rr !== undefined
                    ? round(row.realized_r - row.planned_rr, 2)
                    : null;

                  return (
                    <tr key={row.execution_id} className="hover:bg-[#1c1d20]/50 transition">
                      <td className="py-2 px-3 text-[#5a5d64] font-sans">
                        #{row.execution_id}
                      </td>
                      <td className="py-2 px-3 font-sans font-medium text-[#ededed]">
                        {row.instrument}
                      </td>
                      <td className="py-2 px-3 text-[#8a8d93]">
                        {row.planned_rr !== null && row.planned_rr !== undefined ? `${row.planned_rr}R` : 'N/A'}
                      </td>
                      <td
                        className={`py-2 px-3 font-bold ${
                          row.realized_r > 0 ? 'text-[#34d399]' : row.realized_r < 0 ? 'text-[#f87171]' : 'text-[#8a8d93]'
                        }`}
                      >
                        {row.realized_r > 0 ? `+${row.realized_r}R` : `${row.realized_r}R`}
                      </td>
                      <td className="py-2 px-3 font-sans">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            row.result === 'Win'
                              ? 'bg-[#162319] text-[#34d399] border border-[#284932]'
                              : row.result === 'Lose'
                              ? 'bg-[#281719] text-[#f87171] border border-[#4d2729]'
                              : 'bg-[#1e1c14] text-[#fbbf24] border border-[#443818]'
                          }`}
                        >
                          {row.result}
                        </span>
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-bold ${
                          delta !== null && delta >= 0 ? 'text-[#34d399]' : delta !== null && delta < 0 ? 'text-[#fbbf24]' : 'text-[#5a5d64]'
                        }`}
                      >
                        {delta !== null ? (delta > 0 ? `+${delta}R` : `${delta}R`) : 'N/A'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

function round(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}
