import React, { useState } from 'react';
import type { BreakdownItem } from '../../../api/analytics';
import { Target, Zap, Info, ArrowUpDown, AlertCircle } from 'lucide-react';

interface ExplorerStrategiesTabProps {
  strategies: BreakdownItem[];
  factors: BreakdownItem[];
}

export const ExplorerStrategiesTab: React.FC<ExplorerStrategiesTabProps> = ({
  strategies,
  factors,
}) => {
  const [stratSort, setStratSort] = useState<'net_r' | 'winrate' | 'expectancy' | 'total_trades'>('net_r');
  const [stratAsc, setStratAsc] = useState<boolean>(false);

  const [factorSort, setFactorSort] = useState<'net_r' | 'winrate' | 'expectancy' | 'total_trades'>('net_r');
  const [factorAsc, setFactorAsc] = useState<boolean>(false);

  const handleStratSort = (field: 'net_r' | 'winrate' | 'expectancy' | 'total_trades') => {
    if (stratSort === field) {
      setStratAsc(!stratAsc);
    } else {
      setStratSort(field);
      setStratAsc(false);
    }
  };

  const handleFactorSort = (field: 'net_r' | 'winrate' | 'expectancy' | 'total_trades') => {
    if (factorSort === field) {
      setFactorAsc(!factorAsc);
    } else {
      setFactorSort(field);
      setFactorAsc(false);
    }
  };

  const sortedStrategies = [...strategies].sort((a, b) => {
    const valA = a[stratSort] ?? -9999;
    const valB = b[stratSort] ?? -9999;
    return stratAsc ? Number(valA) - Number(valB) : Number(valB) - Number(valA);
  });

  const sortedFactors = [...factors].sort((a, b) => {
    const valA = a[factorSort] ?? -9999;
    const valB = b[factorSort] ?? -9999;
    return factorAsc ? Number(valA) - Number(valB) : Number(valB) - Number(valA);
  });

  return (
    <div className="space-y-6">
      {/* Informational Guidance: Idea vs Execution Level Accounting */}
      <div className="bg-[#121315] border border-[#26282c] rounded-xl p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-[#8a8d93] flex-shrink-0 mt-0.5" />
        <div className="text-xs text-[#8a8d93] space-y-1">
          <p className="font-semibold text-[#ededed]">
            Рівні обліку: Торгова ідея (Setup) vs Виконання (Executions)
          </p>
          <p className="text-[#8a8d93] leading-relaxed">
            Стратегії та Setup Factors прив'язуються до канонічної торгової ідеї. Якщо одна ідея розбита на кілька виконань (або скопійована на кілька рахунків), фінансові результати агрегуються за виконанням, а фактори не дублюються як окремі сетапи.
          </p>
        </div>
      </div>

      {/* 1. Strategy Breakdown Section */}
      <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-[#8a8d93]" />
            <h3 className="text-sm font-semibold text-[#ededed] uppercase tracking-wider">
              Ефективність торгових стратегій (Strategies)
            </h3>
          </div>
          <span className="text-[11px] text-[#8a8d93]">
            Всього стратегій: <strong className="text-[#ededed] font-medium">{strategies.length}</strong>
          </span>
        </div>

        {strategies.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#5a5d64]">
            Немає закритих угод із прив'язаними стратегіями
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#26282c] text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider bg-[#121315]">
                  <th className="py-2.5 px-3">Стратегія</th>
                  <th
                    className="py-2.5 px-3 cursor-pointer hover:text-[#ededed] transition"
                    onClick={() => handleStratSort('total_trades')}
                  >
                    <div className="flex items-center gap-1">
                      <span>Угод</span>
                      <ArrowUpDown className="w-3 h-3 text-[#5a5d64]" />
                    </div>
                  </th>
                  <th
                    className="py-2.5 px-3 cursor-pointer hover:text-[#ededed] transition"
                    onClick={() => handleStratSort('winrate')}
                  >
                    <div className="flex items-center gap-1">
                      <span>Winrate</span>
                      <ArrowUpDown className="w-3 h-3 text-[#5a5d64]" />
                    </div>
                  </th>
                  <th
                    className="py-2.5 px-3 cursor-pointer hover:text-[#ededed] transition"
                    onClick={() => handleStratSort('expectancy')}
                  >
                    <div className="flex items-center gap-1">
                      <span>Expectancy</span>
                      <ArrowUpDown className="w-3 h-3 text-[#5a5d64]" />
                    </div>
                  </th>
                  <th className="py-2.5 px-3">W / L / BE</th>
                  <th
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-[#ededed] transition"
                    onClick={() => handleStratSort('net_r')}
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>Net R</span>
                      <ArrowUpDown className="w-3 h-3 text-[#5a5d64]" />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#26282c] font-mono">
                {sortedStrategies.map((item) => (
                  <tr key={item.key} className="hover:bg-[#1c1d20]/50 transition">
                    <td className="py-2.5 px-3 font-sans font-medium text-[#ededed]">
                      {item.label}
                    </td>
                    <td className="py-2.5 px-3 text-[#8a8d93]">
                      {item.closed_trades}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-[#ededed]">
                      {item.winrate !== null ? `${item.winrate}%` : 'N/A'}
                    </td>
                    <td className="py-2.5 px-3 text-[#8a8d93]">
                      {item.expectancy !== null && item.expectancy !== undefined ? `${item.expectancy > 0 ? `+${item.expectancy}` : item.expectancy}R` : 'N/A'}
                    </td>
                    <td className="py-2.5 px-3 text-[#8a8d93] text-[11px]">
                      <span className="text-[#34d399] font-medium">{item.wins}W</span>
                      {' / '}
                      <span className="text-[#f87171] font-medium">{item.losses}L</span>
                      {' / '}
                      <span className="text-[#5a5d64]">{item.be}BE</span>
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-bold ${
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

      {/* 2. Setup Factors Breakdown Section */}
      <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#8a8d93]" />
            <h3 className="text-sm font-semibold text-[#ededed] uppercase tracking-wider">
              Фактори сетапу (Setup Factors / Confluences)
            </h3>
          </div>
          <span className="text-[11px] text-[#8a8d93]">
            Всього факторів: <strong className="text-[#ededed] font-medium">{factors.length}</strong>
          </span>
        </div>

        {factors.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#5a5d64]">
            Немає закритих угод із призначеними факторами сетапу
          </div>
        ) : (
          <div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#26282c] text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider bg-[#121315]">
                    <th className="py-2.5 px-3">Фактор сетапу</th>
                    <th
                      className="py-2.5 px-3 cursor-pointer hover:text-[#ededed] transition"
                      onClick={() => handleFactorSort('total_trades')}
                    >
                      <div className="flex items-center gap-1">
                        <span>Угод</span>
                        <ArrowUpDown className="w-3 h-3 text-[#5a5d64]" />
                      </div>
                    </th>
                    <th
                      className="py-2.5 px-3 cursor-pointer hover:text-[#ededed] transition"
                      onClick={() => handleFactorSort('winrate')}
                    >
                      <div className="flex items-center gap-1">
                        <span>Winrate</span>
                        <ArrowUpDown className="w-3 h-3 text-[#5a5d64]" />
                      </div>
                    </th>
                    <th
                      className="py-2.5 px-3 cursor-pointer hover:text-[#ededed] transition"
                      onClick={() => handleFactorSort('expectancy')}
                    >
                      <div className="flex items-center gap-1">
                        <span>Expectancy</span>
                        <ArrowUpDown className="w-3 h-3 text-[#5a5d64]" />
                      </div>
                    </th>
                    <th className="py-2.5 px-3">Profit Factor</th>
                    <th className="py-2.5 px-3">W / L / BE</th>
                    <th
                      className="py-2.5 px-3 text-right cursor-pointer hover:text-[#ededed] transition"
                      onClick={() => handleFactorSort('net_r')}
                    >
                      <div className="flex items-center justify-end gap-1">
                        <span>Net R</span>
                        <ArrowUpDown className="w-3 h-3 text-[#5a5d64]" />
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#26282c] font-mono">
                  {sortedFactors.map((item) => (
                    <tr key={item.key} className="hover:bg-[#1c1d20]/50 transition">
                      <td className="py-2.5 px-3 font-sans font-medium text-[#ededed]">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#8a8d93]" />
                          {item.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#8a8d93]">
                        {item.closed_trades}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-[#ededed]">
                        {item.winrate !== null ? `${item.winrate}%` : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-[#8a8d93]">
                        {item.expectancy !== null && item.expectancy !== undefined ? `${item.expectancy > 0 ? `+${item.expectancy}` : item.expectancy}R` : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-[#8a8d93]">
                        {item.profit_factor !== null ? item.profit_factor : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-[#8a8d93] text-[11px]">
                        <span className="text-[#34d399] font-medium">{item.wins}W</span>
                        {' / '}
                        <span className="text-[#f87171] font-medium">{item.losses}L</span>
                        {' / '}
                        <span className="text-[#5a5d64]">{item.be}BE</span>
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold ${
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

            <div className="mt-4 p-3 rounded-lg bg-[#121315] border border-[#26282c] flex items-center gap-2 text-[11px] text-[#8a8d93]">
              <AlertCircle className="w-4 h-4 text-[#5a5d64] flex-shrink-0" />
              <span>
                Оскільки одна угода може містити декілька факторів одночасно (наприклад, FVG + Liquidity Sweep), сума результатів факторів не дорівнює загальному Net R портфеля.
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
