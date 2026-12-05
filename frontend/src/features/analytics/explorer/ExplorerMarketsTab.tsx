import React, { useState } from 'react';
import type { BreakdownItem } from '../../../api/analytics';
import { Layers, ArrowUpDown, Compass } from 'lucide-react';

interface ExplorerMarketsTabProps {
  instruments: BreakdownItem[];
  categories: BreakdownItem[];
  directions: BreakdownItem[];
}

export const ExplorerMarketsTab: React.FC<ExplorerMarketsTabProps> = ({
  instruments,
  categories,
  directions,
}) => {
  const [sortField, setSortField] = useState<'net_r' | 'winrate' | 'expectancy' | 'total_trades'>('net_r');
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  const handleSort = (field: 'net_r' | 'winrate' | 'expectancy' | 'total_trades') => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const sortedInstruments = [...instruments].sort((a, b) => {
    const valA = a[sortField] ?? -9999;
    const valB = b[sortField] ?? -9999;
    return sortAsc ? Number(valA) - Number(valB) : Number(valB) - Number(valA);
  });

  return (
    <div className="space-y-6">
      {/* 1. Market Direction (Long vs Short) & Categories */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Direction: Long vs Short */}
        <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
          <h4 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-[#8a8d93]" />
            Напрямок угод (Long vs Short)
          </h4>

          {directions.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#5a5d64]">Немає закритих угод</div>
          ) : (
            <div className="space-y-3">
              {directions.map((d) => (
                <div key={d.key} className="bg-[#121315] border border-[#26282c] rounded-lg p-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-semibold text-sm text-[#ededed]">{d.label}</span>
                    <span
                      className={`font-mono font-bold text-sm ${
                        d.net_r > 0 ? 'text-[#34d399]' : d.net_r < 0 ? 'text-[#f87171]' : 'text-[#8a8d93]'
                      }`}
                    >
                      {d.net_r > 0 ? `+${d.net_r}R` : `${d.net_r}R`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#8a8d93]">
                    <span>{d.closed_trades} угод ({d.wins}W / {d.losses}L / {d.be}BE)</span>
                    <span>WR: <strong className="text-[#ededed] font-medium">{d.winrate !== null ? `${d.winrate}%` : 'N/A'}</strong> | Exp: <strong className="text-[#ededed] font-medium">{d.expectancy !== null ? `${d.expectancy}R` : 'N/A'}</strong></span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Categories: Forex, Crypto, Indices, Commodities */}
        <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
          <h4 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-[#8a8d93]" />
            Категорії інструментів (Asset Classes)
          </h4>

          {categories.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#5a5d64]">Немає закритих угод</div>
          ) : (
            <div className="space-y-2.5">
              {categories.map((c) => (
                <div key={c.key} className="bg-[#121315] border border-[#26282c] rounded-lg p-3 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-[#ededed] block">{c.label}</span>
                    <span className="text-[#5a5d64] text-[11px]">{c.closed_trades} угод</span>
                  </div>
                  <div className="text-right">
                    <div
                      className={`font-mono font-bold ${
                        c.net_r > 0 ? 'text-[#34d399]' : c.net_r < 0 ? 'text-[#f87171]' : 'text-[#8a8d93]'
                      }`}
                    >
                      {c.net_r > 0 ? `+${c.net_r}R` : `${c.net_r}R`}
                    </div>
                    <span className="text-[11px] text-[#8a8d93]">
                      WR: {c.winrate !== null ? `${c.winrate}%` : 'N/A'} | Exp: {c.expectancy !== null ? `${c.expectancy}R` : 'N/A'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 2. Detailed Instruments Table */}
      <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5 overflow-hidden">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h4 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
            Результативність за інструментами (Symbols Breakdown)
          </h4>
          <span className="text-[11px] text-[#5a5d64]">
            Клікніть на колонку для сортування
          </span>
        </div>

        {sortedInstruments.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#5a5d64]">
            Немає закритих угод із визначеними символами
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#26282c] text-[#8a8d93] font-medium uppercase text-[10px]">
                  <th className="py-2.5 px-3">Інструмент</th>
                  <th
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-[#ededed]"
                    onClick={() => handleSort('total_trades')}
                  >
                    <div className="inline-flex items-center gap-1">
                      Угод <ArrowUpDown className="w-3 h-3 text-[#5a5d64]" />
                    </div>
                  </th>
                  <th
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-[#ededed]"
                    onClick={() => handleSort('net_r')}
                  >
                    <div className="inline-flex items-center gap-1">
                      Net R <ArrowUpDown className="w-3 h-3 text-[#5a5d64]" />
                    </div>
                  </th>
                  <th
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-[#ededed]"
                    onClick={() => handleSort('winrate')}
                  >
                    <div className="inline-flex items-center gap-1">
                      Winrate <ArrowUpDown className="w-3 h-3 text-[#5a5d64]" />
                    </div>
                  </th>
                  <th
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-[#ededed]"
                    onClick={() => handleSort('expectancy')}
                  >
                    <div className="inline-flex items-center gap-1">
                      Expectancy <ArrowUpDown className="w-3 h-3 text-[#5a5d64]" />
                    </div>
                  </th>
                  <th className="py-2.5 px-3 text-right">Profit Factor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#26282c] font-mono">
                {sortedInstruments.map((item) => (
                  <tr key={item.key} className="hover:bg-[#1c1d20]/50 transition">
                    <td className="py-2 px-3 font-sans font-medium text-[#ededed]">
                      {item.label}
                    </td>
                    <td className="py-2 px-3 text-right text-[#8a8d93]">
                      {item.closed_trades}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-bold ${
                        item.net_r > 0 ? 'text-[#34d399]' : item.net_r < 0 ? 'text-[#f87171]' : 'text-[#8a8d93]'
                      }`}
                    >
                      {item.net_r > 0 ? `+${item.net_r}R` : `${item.net_r}R`}
                    </td>
                    <td className="py-2 px-3 text-right text-[#ededed]">
                      {item.winrate !== null ? `${item.winrate}%` : 'N/A'}
                    </td>
                    <td className="py-2 px-3 text-right text-[#ededed]">
                      {item.expectancy !== null ? `${item.expectancy}R` : 'N/A'}
                    </td>
                    <td className="py-2 px-3 text-right text-[#8a8d93]">
                      {item.profit_factor !== null ? item.profit_factor : 'N/A'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
