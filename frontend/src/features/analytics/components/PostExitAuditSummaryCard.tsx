import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  ShieldAlert,
  ShieldCheck,
  Target,
  ArrowUpRight,
  ExternalLink,
} from 'lucide-react';

interface AuditedExecutionItem {
  execution_id: number;
  idea_id: number;
  symbol: string;
  account_name: string;
  direction: string;
  entry_date: string;
  entry_time?: string;
  exit_date?: string;
  exit_time?: string;
  result: string;
  exit_reason?: string;
  entry_price?: number;
  sl_price?: number;
  tp_price?: number;
  classification: string;
  status_level: string;
  badge_text: string;
  headline: string;
  recommendation: string;
  favorable_r: number;
  adverse_r: number;
}

interface AuditSummaryResponse {
  total_audited: number;
  bad_be_count: number;
  good_be_count: number;
  neutral_be_count: number;
  stop_hunt_count: number;
  valid_stop_count: number;
  normal_loss_count: number;
  standard_count: number;
  missed_r_from_bad_be: number;
  missed_r_from_stop_hunt: number;
  saved_r_from_good_be: number;
  be_efficiency_pct: number;
  sl_accuracy_pct: number;
  items: AuditedExecutionItem[];
}

interface PostExitAuditSummaryCardProps {
  accountId?: number;
  instrument?: string;
  onOpenTrade?: (ideaId: number) => void;
}

export const PostExitAuditSummaryCard: React.FC<PostExitAuditSummaryCardProps> = ({
  accountId,
  instrument,
  onOpenTrade,
}) => {
  const [data, setData] = useState<AuditSummaryResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    async function fetchAuditSummary() {
      setIsLoading(true);
      try {
        const params = new URLSearchParams();
        if (accountId !== undefined && accountId !== null) {
          params.append('account_id', String(accountId));
        }
        if (instrument && instrument !== 'All') {
          params.append('instrument', instrument);
        }
        const res = await fetch(`/api/sandbox/audit-summary?${params.toString()}`);
        if (res.ok && !cancelled) {
          const json: AuditSummaryResponse = await res.json();
          setData(json);
        }
      } catch (e) {
        console.warn('Failed to load post-exit audit summary:', e);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    fetchAuditSummary();
    return () => {
      cancelled = true;
    };
  }, [accountId, instrument]);

  if (!data && isLoading) {
    return null;
  }

  const totalAudited = data?.total_audited || 0;

  return (
    <div
      data-testid="post-exit-audit-summary-card"
      className="bg-[#121316] border border-[#26282c] rounded-xl p-4 shadow-sm mb-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2.5 border-b border-[#1f2126]">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#162235] border border-[#253b59] flex items-center justify-center text-[#38bdf8]">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#ededed] flex items-center gap-2">
              <span>Аудит Поведінки Ціни після Виходу (2h Post-Exit)</span>
              <span className="px-2 py-0.5 rounded bg-[#1c1e24] border border-[#2e3138] text-[10px] font-mono text-[#38bdf8]">
                Перевірено: {totalAudited}
              </span>
            </h3>
            <p className="text-[11px] text-[#8a8d93]">
              Контроль якості переведення в БУ (Bad BE) та точності постановки стоп-лосів протягом 2 годин після закриття
            </p>
          </div>
        </div>
      </div>

      {/* 4 KPI Summary Blocks */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        {/* 1. Bad BE Count */}
        <div className="p-3 rounded-lg bg-[#16171b] border border-[#26282e] flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] text-[#8a8d93] mb-1">
            <span className="font-semibold uppercase tracking-wide">Погані БУ (Bad BE)</span>
            <ShieldAlert className="w-3.5 h-3.5 text-[#f87171]" />
          </div>
          <div className="flex items-baseline gap-2">
            <span
              data-testid="audit-kpi-bad-be"
              className={`text-xl font-bold font-mono ${
                (data?.bad_be_count || 0) > 0 ? 'text-[#f87171]' : 'text-[#ededed]'
              }`}
            >
              {data?.bad_be_count || 0}
            </span>
            <span className="text-[11px] font-mono text-[#fca5a5]">
              Втрачено: +{data?.missed_r_from_bad_be || 0}R
            </span>
          </div>
          <span className="text-[10px] text-[#71717a] mt-1">
            Вибило БУ, після чого ціна дійшла до TP
          </span>
        </div>

        {/* 2. Good BE Count */}
        <div className="p-3 rounded-lg bg-[#16171b] border border-[#26282e] flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] text-[#8a8d93] mb-1">
            <span className="font-semibold uppercase tracking-wide">Виправдані БУ</span>
            <ShieldCheck className="w-3.5 h-3.5 text-[#4ade80]" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold font-mono text-[#4ade80]">
              {(data?.good_be_count || 0) + (data?.neutral_be_count || 0)}
            </span>
            <span className="text-[11px] font-mono text-[#86efac]">
              Ефективність: {data?.be_efficiency_pct ?? 100}%
            </span>
          </div>
          <span className="text-[10px] text-[#71717a] mt-1">
            Врятовано від збитку: +{data?.saved_r_from_good_be || 0}R
          </span>
        </div>

        {/* 3. Stop Hunts / Early Entry */}
        <div className="p-3 rounded-lg bg-[#16171b] border border-[#26282e] flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] text-[#8a8d93] mb-1">
            <span className="font-semibold uppercase tracking-wide">Зняття Стопу (Stop Hunt)</span>
            <Target className="w-3.5 h-3.5 text-[#fbbf24]" />
          </div>
          <div className="flex items-baseline gap-2">
            <span
              data-testid="audit-kpi-stop-hunt"
              className={`text-xl font-bold font-mono ${
                (data?.stop_hunt_count || 0) > 0 ? 'text-[#fbbf24]' : 'text-[#ededed]'
              }`}
            >
              {data?.stop_hunt_count || 0}
            </span>
            <span className="text-[11px] font-mono text-[#fde68a]">
              Рух у TP: +{data?.missed_r_from_stop_hunt || 0}R
            </span>
          </div>
          <span className="text-[10px] text-[#71717a] mt-1">
            Короткий стоп або передчасний вхід до свіпу
          </span>
        </div>

        {/* 4. Valid Stops */}
        <div className="p-3 rounded-lg bg-[#16171b] border border-[#26282e] flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] text-[#8a8d93] mb-1">
            <span className="font-semibold uppercase tracking-wide">Правильні Стопи</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#38bdf8]" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold font-mono text-[#38bdf8]">
              {(data?.valid_stop_count || 0) + (data?.normal_loss_count || 0)}
            </span>
            <span className="text-[11px] font-mono text-[#93c5fd]">
              Якість SL: {data?.sl_accuracy_pct ?? 100}%
            </span>
          </div>
          <span className="text-[10px] text-[#71717a] mt-1">
            Стоп захистив капітал при зламі структури
          </span>
        </div>
      </div>

      {/* Recent Audited Executions List */}
      {data && data.items.length > 0 && (
        <div className="mt-2 pt-2 border-t border-[#1e2025]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8a8d93] mb-2">
            Останні перевірені угоди (Аудит 2h):
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {data.items.slice(0, 6).map((item) => (
              <div
                key={item.execution_id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#16171b] border border-[#24262c] text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-[#ededed]">{item.symbol}</span>
                    <span className="text-[10px] font-mono text-[#8a8d93]">{item.entry_date}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase border ${
                        item.status_level === 'danger'
                          ? 'bg-[#281417] text-[#f87171] border-[#4d1f24]'
                          : item.status_level === 'success'
                          ? 'bg-[#102319] text-[#4ade80] border-[#1b4329]'
                          : 'bg-[#162030] text-[#93c5fd] border-[#253852]'
                      }`}
                    >
                      {item.badge_text}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#a1a1aa] truncate mt-0.5">{item.headline}</p>
                </div>

                {onOpenTrade && (
                  <button
                    type="button"
                    onClick={() => onOpenTrade(item.idea_id)}
                    className="shrink-0 flex items-center gap-1 px-2 py-1 rounded bg-[#1d2026] hover:bg-[#272b33] text-[#38bdf8] text-[10px] font-medium border border-[#2e323b] transition cursor-pointer"
                    title="Відкрити угоду в редакторі з графіком"
                  >
                    <span>Графік</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
