import React from 'react';
import type { BreakdownItem } from '../../../api/analytics';
import { Clock, Calendar, AlertTriangle, Globe } from 'lucide-react';

interface ExplorerTimeTabProps {
  sessions: BreakdownItem[];
  weekdays: BreakdownItem[];
  entryHours: BreakdownItem[];
  unverifiedTimeCount?: number;
}

export const ExplorerTimeTab: React.FC<ExplorerTimeTabProps> = ({
  sessions,
  weekdays,
  entryHours,
  unverifiedTimeCount = 0,
}) => {
  return (
    <div className="space-y-6">
      {/* Session Reliability Notice */}
      {unverifiedTimeCount > 0 ? (
        <div className="bg-[#1e1c14] border border-[#443818] rounded-xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#fbbf24] flex-shrink-0 mt-0.5" />
          <div className="text-xs text-[#fbbf24] space-y-1">
            <p className="font-semibold text-[#fbbf24]">
              Надійність часових даних: {unverifiedTimeCount} непідтверджених записів
            </p>
            <p className="text-[#fbbf24]/80 leading-relaxed">
              Згідно з правилом аналітичної достовірності, виконання з непідтвердженим або автоматично підставленим часом входу (джерело <code className="px-1 py-0.5 bg-[#443818] rounded text-[#fbbf24]">auto</code> чи <code className="px-1 py-0.5 bg-[#443818] rounded text-[#fbbf24]">legacy_unverified</code>) виключено з аналізу торгових сесій та погодинного розподілу, щоб запобігти спотворенню результатів.
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-[#121315] border border-[#26282c] rounded-xl p-3.5 flex items-center gap-2.5 text-xs text-[#8a8d93]">
          <Globe className="w-4 h-4 text-[#8a8d93] flex-shrink-0" />
          <span>Усі закриті угоди у вибірці мають достовірно підтверджений час входу (manual / confirmed).</span>
        </div>
      )}

      {/* 1. Trading Sessions Section */}
      <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#8a8d93]" />
            <h3 className="text-sm font-semibold text-[#ededed] uppercase tracking-wider">
              Торгові сесії (Trading Sessions: London / NY / Asia)
            </h3>
          </div>
          <span className="text-[11px] text-[#8a8d93]">
            Враховано сесій: <strong className="text-[#ededed] font-medium">{sessions.length}</strong>
          </span>
        </div>

        {sessions.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#5a5d64]">
            Немає закритих угод із підтвердженим часом для аналізу сесій
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {sessions.map((sess) => (
              <div
                key={sess.key}
                className="bg-[#121315] border border-[#26282c] rounded-xl p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold text-[#ededed] text-sm">{sess.label}</span>
                    <span
                      className={`font-mono font-bold text-sm ${
                        sess.net_r > 0 ? 'text-[#34d399]' : sess.net_r < 0 ? 'text-[#f87171]' : 'text-[#8a8d93]'
                      }`}
                    >
                      {sess.net_r > 0 ? `+${sess.net_r}R` : `${sess.net_r}R`}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#8a8d93] mb-3">
                    {sess.closed_trades} угод ({sess.wins}W / {sess.losses}L / {sess.be}BE)
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#26282c] grid grid-cols-2 gap-2 text-xs font-mono">
                  <div>
                    <span className="text-[10px] text-[#5a5d64] font-sans block">Winrate:</span>
                    <span className="font-semibold text-[#ededed]">
                      {sess.winrate !== null && sess.winrate !== undefined ? `${sess.winrate}%` : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#5a5d64] font-sans block">Expectancy:</span>
                    <span className="font-semibold text-[#ededed]">
                      {sess.expectancy !== null && sess.expectancy !== undefined
                        ? `${sess.expectancy > 0 ? `+${sess.expectancy}` : sess.expectancy}R`
                        : 'N/A'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Weekdays & Hourly Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Performance by Weekday */}
        <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#8a8d93]" />
              <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
                Результати за днями тижня (Weekday Performance)
              </h3>
            </div>
          </div>

          {weekdays.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#5a5d64]">
              Немає даних для аналізу днів тижня
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#26282c] text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider bg-[#121315]">
                    <th className="py-2.5 px-3">День</th>
                    <th className="py-2.5 px-3">Угод</th>
                    <th className="py-2.5 px-3">Winrate</th>
                    <th className="py-2.5 px-3">Expectancy</th>
                    <th className="py-2.5 px-3 text-right">Net R</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#26282c] font-mono">
                  {weekdays.map((item) => (
                    <tr key={item.key} className="hover:bg-[#1c1d20]/50 transition">
                      <td className="py-2.5 px-3 font-sans font-medium text-[#ededed]">
                        {item.label}
                      </td>
                      <td className="py-2.5 px-3 text-[#8a8d93]">
                        {item.closed_trades}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-[#ededed]">
                        {item.winrate !== null && item.winrate !== undefined ? `${item.winrate}%` : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-[#8a8d93]">
                        {item.expectancy !== null && item.expectancy !== undefined
                          ? `${item.expectancy > 0 ? `+${item.expectancy}` : item.expectancy}R`
                          : 'N/A'}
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

        {/* Performance by Entry Hour */}
        <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#8a8d93]" />
              <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
                Розподіл за годинами входу (Entry Hour)
              </h3>
            </div>
          </div>

          {entryHours.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#5a5d64]">
              Немає підтвердженого часу для аналізу годин
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#161719]">
                  <tr className="border-b border-[#26282c] text-[10px] font-medium text-[#8a8d93] uppercase tracking-wider bg-[#121315]">
                    <th className="py-2 px-3">Година (Київ)</th>
                    <th className="py-2 px-3">Угод</th>
                    <th className="py-2 px-3">Winrate</th>
                    <th className="py-2 px-3">Expectancy</th>
                    <th className="py-2 px-3 text-right">Net R</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#26282c] font-mono">
                  {entryHours.map((item) => (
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
    </div>
  );
};
