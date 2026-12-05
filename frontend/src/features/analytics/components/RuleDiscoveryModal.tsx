import React, { useState, useEffect } from 'react';
import {
  X,
  Compass,
  Search,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Loader2,
  Shield,
  Calendar,
  Globe,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type {
  RuleDiscoveryResponse,
  DiscoveredRuleEdition,
  DiscoveredParameterItem,
  ApplyDiscoveredRulesResponse,
} from '../../../types/challengeRules';
import {
  discoverChallengeRules,
  applyDiscoveredChallengeRules,
} from '../../../api/challengeRules';

interface RuleDiscoveryModalProps {
  isOpen: boolean;
  onClose: () => void;
  accountId?: number | null;
  accountName?: string;
  providerId: string;
  programId: string;
  phaseId: string;
  accountSize?: number | null;
  purchaseDate?: string | null;
  activationDate?: string | null;
  onAppliedSuccessfully: (res: ApplyDiscoveredRulesResponse) => void;
}

export const RuleDiscoveryModal: React.FC<RuleDiscoveryModalProps> = ({
  isOpen,
  onClose,
  accountId,
  accountName,
  providerId,
  programId,
  phaseId,
  accountSize,
  purchaseDate,
  activationDate,
  onAppliedSuccessfully,
}) => {
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [discoveryData, setDiscoveryData] = useState<RuleDiscoveryResponse | null>(null);
  const [activeEditionId, setActiveEditionId] = useState<string>('');
  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>({});
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [customUrlInput, setCustomUrlInput] = useState<string>('');
  const [resolveConflicts, setResolveConflicts] = useState<boolean>(true);
  const [userNotes, setUserNotes] = useState<string>('');
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState<boolean>(false);

  // Trigger discovery when modal opens
  useEffect(() => {
    if (!isOpen) {
      setDiscoveryData(null);
      setError(null);
      setShowConfirmDialog(false);
      return;
    }

    runDiscovery();
  }, [isOpen, providerId, programId, phaseId, accountId]);

  const runDiscovery = async (overrideUrl?: string) => {
    setLoading(true);
    setError(null);

    try {
      const resp = await discoverChallengeRules({
        provider_id: providerId,
        program_id: programId,
        phase_id: phaseId,
        account_id: accountId || null,
        account_size: accountSize || null,
        purchase_date: purchaseDate || null,
        activation_date: activationDate || null,
        custom_source_url: overrideUrl !== undefined ? overrideUrl : (customUrlInput || null),
      });

      setDiscoveryData(resp);
      const chosenId =
        resp.selected_edition_id ||
        (resp.editions.length > 0 ? resp.editions[0].edition_id : '');
      setActiveEditionId(chosenId);

      // Initialize selected keys: select all parameters by default
      const activeEd = resp.editions.find((e) => e.edition_id === chosenId);
      if (activeEd) {
        const initKeys: Record<string, boolean> = {};
        activeEd.parameters.forEach((p) => {
          initKeys[p.parameter_key] = true;
        });
        setSelectedKeys(initKeys);
      }
    } catch (err: any) {
      console.error('Failed to discover official rules:', err);
      setError(err?.message || 'Не вдалося виконати пошук офіційних правил.');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectEdition = (editionId: string) => {
    setActiveEditionId(editionId);
    const ed = discoveryData?.editions.find((e) => e.edition_id === editionId);
    if (ed) {
      const initKeys: Record<string, boolean> = {};
      ed.parameters.forEach((p) => {
        initKeys[p.parameter_key] = true;
      });
      setSelectedKeys(initKeys);
    }
  };

  const handleToggleSelectAll = () => {
    if (!activeEdition) return;
    const allSelected = activeEdition.parameters.every((p) => selectedKeys[p.parameter_key]);
    const next: Record<string, boolean> = {};
    activeEdition.parameters.forEach((p) => {
      next[p.parameter_key] = !allSelected;
    });
    setSelectedKeys(next);
  };

  const handleApply = async () => {
    if (!accountId) {
      alert('Будь ласка, спочатку збережіть рахунок, щоб застосувати правила.');
      return;
    }

    const chosenList = Object.entries(selectedKeys)
      .filter(([_, checked]) => checked)
      .map(([k]) => k);

    if (chosenList.length === 0) {
      alert('Оберіть хоча б один параметр для застосування.');
      return;
    }

    setIsApplying(true);
    try {
      const res = await applyDiscoveredChallengeRules(accountId, {
        edition_id: activeEditionId,
        selected_parameter_keys: chosenList,
        resolve_conflicts: resolveConflicts,
        notes: userNotes.trim() || undefined,
      });

      onAppliedSuccessfully(res);
      setShowConfirmDialog(false);
      onClose();
    } catch (err: any) {
      console.error('Failed to apply discovered rules:', err);
      alert(`Помилка застосування: ${err?.message || 'Невідома помилка'}`);
    } finally {
      setIsApplying(false);
    }
  };

  if (!isOpen) return null;

  const activeEdition: DiscoveredRuleEdition | undefined = discoveryData?.editions.find(
    (e) => e.edition_id === activeEditionId
  ) || discoveryData?.editions[0];

  const selectedCount = Object.values(selectedKeys).filter(Boolean).length;

  const formatParamValue = (val?: Record<string, any> | null) => {
    if (!val) return '— Не налаштовано';
    if (val.state === 'unlimited') return 'Необмежено';
    if (val.state === 'not_applicable') return 'Не застосовується';
    if (val.state === 'unknown') return 'Невідомо';
    if (val.numeric_value !== undefined && val.numeric_value !== null) {
      return `${val.numeric_value} ${val.unit || ''}`.trim();
    }
    if (val.boolean_value !== undefined && val.boolean_value !== null) {
      return val.boolean_value ? 'Дозволено' : 'Заборонено';
    }
    if (val.text_value !== undefined && val.text_value !== null) {
      return String(val.text_value);
    }
    return '—';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm overflow-y-auto"
      data-testid="rule-discovery-modal"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="relative w-full max-w-5xl rounded-xl bg-[#161719] border border-[#26282c] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#26282c] bg-[#121315]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[#2a2415] border border-[#523e1b] text-[#fbbf24]">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#ededed]">
                  Офіційний пошук та верифікація правил челенджу
                </h2>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#1c1d20] text-[#8a8d93] border border-[#26282c]">
                  Official Registry
                </span>
              </div>
              <p className="text-xs text-[#8a8d93] mt-0.5">
                Пошук у підтверджених Help Center, Terms & Conditions та публічних правилах проп-фірм.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20] transition"
            data-testid="close-discovery-modal-btn"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Info Bar */}
        <div className="px-5 py-3 border-b border-[#26282c] bg-[#141517] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[#8a8d93]">Запит:</span>
            <span className="px-2 py-0.5 rounded bg-[#1c1d20] font-semibold text-[#ededed] border border-[#26282c]">
              {providerId}
            </span>
            <span className="text-[#5a5d64]">•</span>
            <span className="px-2 py-0.5 rounded bg-[#1c1d20] font-semibold text-[#ededed] border border-[#26282c]">
              {programId}
            </span>
            <span className="text-[#5a5d64]">•</span>
            <span className="px-2 py-0.5 rounded bg-[#1c1d20] font-semibold text-[#ededed] border border-[#26282c]">
              {phaseId}
            </span>

            {discoveryData?.source_domains_queried && discoveryData.source_domains_queried.length > 0 && (
              <div className="flex items-center gap-1.5 ml-2 text-[11px] text-[#8a8d93]">
                <Globe className="w-3.5 h-3.5 text-[#38bdf8]" />
                <span>Джерела:</span>
                {discoveryData.source_domains_queried.map((dom) => (
                  <span
                    key={dom}
                    className="px-1.5 py-0.2 rounded bg-[#0f212e] text-[#38bdf8] border border-[#164e63] font-mono text-[10px]"
                  >
                    {dom}
                  </span>
                ))}
              </div>
            )}

            {/* Live Probe Status Badge */}
            {discoveryData?.live_probe_status === 'BLOCKED_BY_CLOUDFLARE_403' ? (
              <span className="ml-2 px-2 py-0.5 rounded bg-[#381a1f] text-[#f87171] border border-[#5e2930] text-[10px] font-semibold flex items-center gap-1" title="Офіційні URL захищені Cloudflare Bot Challenge; прямий Live GET повертає 403">
                <Shield className="w-3 h-3 text-[#f87171]" />
                Live: Cloudflare 403
              </span>
            ) : discoveryData?.live_probe_successful ? (
              <span className="ml-2 px-2 py-0.5 rounded bg-[#122119] text-[#4ade80] border border-[#1d4731] text-[10px] font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-[#4ade80]" />
                Live: Підтверджено
              </span>
            ) : (
              <span className="ml-2 px-2 py-0.5 rounded bg-[#2a2415] text-[#fbbf24] border border-[#523e1b] text-[10px] font-semibold flex items-center gap-1">
                <HelpCircle className="w-3 h-3 text-[#fbbf24]" />
                Режим: Curated Registry
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {discoveryData?.execution_time_ms !== undefined && (
              <span className="text-[10px] text-[#5a5d64] font-mono">
                {discoveryData.execution_time_ms} ms
              </span>
            )}
            <button
              type="button"
              onClick={() => runDiscovery()}
              disabled={loading}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1c1d20] hover:bg-[#26282c] text-[#ededed] border border-[#26282c] transition text-xs font-medium disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Оновити пошук</span>
            </button>
          </div>
        </div>

        {/* Custom URL Input Bar */}
        <div className="px-5 py-2.5 bg-[#121315] border-b border-[#26282c] flex items-center gap-2">
          <Search className="w-3.5 h-3.5 text-[#8a8d93] flex-shrink-0" />
          <input
            type="url"
            value={customUrlInput}
            onChange={(e) => setCustomUrlInput(e.target.value)}
            placeholder="Введіть пряме посилання на Help Center (e.g. https://help.fundingpips.com/en/articles/...)"
            className="flex-1 bg-[#161719] border border-[#26282c] rounded px-2.5 py-1 text-xs text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57]"
          />
          <button
            type="button"
            onClick={() => runDiscovery(customUrlInput)}
            disabled={loading || !customUrlInput.trim()}
            className="px-3 py-1 rounded bg-[#1c1d20] hover:bg-[#26282c] text-xs font-medium text-[#ededed] border border-[#26282c] transition disabled:opacity-50"
          >
            Перевірити URL
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-[#fbbf24]" />
              <p className="text-xs font-medium text-[#ededed]">
                Пошук офіційних правил у довідкових центрах та базі знань...
              </p>
              <p className="text-[11px] text-[#8a8d93]">
                Перевіряються актуальні та архівні умови для {providerId}:{programId}:{phaseId}
              </p>
            </div>
          ) : error ? (
            <div className="p-4 rounded-lg bg-[#281719] border border-[#4d2729] flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#f87171] flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-bold text-[#f87171]">Помилка пошуку правил</h3>
                <p className="text-xs text-[#8a8d93] mt-0.5">{error}</p>
                <button
                  type="button"
                  onClick={() => runDiscovery()}
                  className="mt-3 px-3 py-1 rounded bg-[#1c1d20] hover:bg-[#26282c] text-xs font-medium text-[#ededed] border border-[#26282c]"
                >
                  Спробувати знову
                </button>
              </div>
            </div>
          ) : !discoveryData || discoveryData.editions.length === 0 ? (
            <div className="p-8 rounded-lg bg-[#141517] border border-[#26282c] text-center space-y-3">
              <HelpCircle className="w-8 h-8 text-[#8a8d93] mx-auto" />
              <div>
                <p className="text-xs font-bold text-[#ededed]">
                  Офіційних редакцій правил не знайдено
                </p>
                <p className="text-[11px] text-[#8a8d93] mt-1 max-w-md mx-auto">
                  Для вказаної комбінації провайдера та фази поки немає записів в офіційному Help Center або базі знань.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Warning Messages (e.g. Cloudflare 403 block) */}
              {discoveryData.warning_messages && discoveryData.warning_messages.length > 0 && (
                <div className="p-3.5 rounded-lg bg-[#271b12] border border-[#5c3713] text-xs space-y-1.5" data-testid="discovery-warnings">
                  {discoveryData.warning_messages.map((msg, i) => (
                    <div key={i} className="flex items-start gap-2.5 text-[#fbbf24]">
                      <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-[#f59e0b]" />
                      <span className="leading-relaxed font-medium">{msg}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Editions Switcher */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap" data-testid="editions-switcher">
                  {discoveryData.editions.map((ed) => {
                    const isActive = ed.edition_id === activeEditionId;
                    return (
                      <button
                        key={ed.edition_id}
                        type="button"
                        onClick={() => handleSelectEdition(ed.edition_id)}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition border ${
                          isActive
                            ? 'bg-[#1e293b] border-[#38bdf8] text-[#38bdf8] shadow-sm'
                            : 'bg-[#121315] border-[#26282c] text-[#8a8d93] hover:text-[#ededed] hover:border-[#3e4147]'
                        }`}
                        data-testid={`edition-tab-${ed.edition_id}`}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{ed.edition_name}</span>
                        {ed.is_current ? (
                          <span className="px-1.5 py-0.2 rounded text-[9px] bg-[#164e63] text-[#38bdf8] font-semibold">
                            Актуальна
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.2 rounded text-[9px] bg-[#292524] text-[#a8a29e] font-semibold">
                            Історична
                          </span>
                        )}
                        {ed.conflicts_count > 0 && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] bg-[#451a20] text-[#f87171] font-bold">
                            {ed.conflicts_count} конфл.
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Edition Overview Banner */}
              {activeEdition && (
                <div
                  className={`p-3.5 rounded-lg border text-xs space-y-2 ${
                    activeEdition.conflicts_count > 0
                      ? 'bg-[#211518] border-[#4d2328]'
                      : 'bg-[#122119] border-[#1d4731]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      {activeEdition.conflicts_count > 0 ? (
                        <AlertTriangle className="w-4 h-4 text-[#f87171] flex-shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#4ade80] flex-shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-bold ${
                              activeEdition.conflicts_count > 0 ? 'text-[#f87171]' : 'text-[#4ade80]'
                            }`}
                          >
                            {activeEdition.conflicts_count > 0
                              ? `Виявлено ${activeEdition.conflicts_count} розбіжностей із налаштуваннями рахунку`
                              : 'Усі параметри верифіковані та узгоджені з офіційними правилами'}
                          </span>
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-[#1c1d20] text-[#8a8d93] border border-[#26282c]">
                            {activeEdition.overall_status}
                          </span>
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-[#1c1d20] text-[#8a8d93] border border-[#26282c]">
                            {activeEdition.source_origin || 'Curated'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#8a8d93] leading-relaxed mt-1">
                          {activeEdition.summary}
                        </p>
                        {activeEdition.verification_notes && (
                          <div className="p-2 mt-2 rounded bg-[#1c1d20] border border-[#26282c] text-[11px] text-[#fbbf24] flex items-start gap-2">
                            <HelpCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                            <span>{activeEdition.verification_notes}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-right text-[11px] text-[#8a8d93] flex-shrink-0">
                      <div>
                        Джерела: <span className="font-semibold text-[#ededed]">{activeEdition.sources_count}</span>
                      </div>
                      {activeEdition.effective_from && (
                        <div>
                          Діє з:{' '}
                          <span className="font-mono text-[#ededed]">
                            {String(activeEdition.effective_from)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Parameters Comparison Table */}
              {activeEdition && (
                <div className="rounded-lg border border-[#26282c] overflow-hidden bg-[#121315]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#141517] border-b border-[#26282c] text-[#8a8d93] text-[10px] uppercase tracking-wider">
                        <th className="py-2.5 px-3 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={
                              activeEdition.parameters.length > 0 &&
                              activeEdition.parameters.every((p) => selectedKeys[p.parameter_key])
                            }
                            onChange={handleToggleSelectAll}
                            className="rounded border-[#26282c] bg-[#161719] text-[#ededed] focus:ring-0 cursor-pointer"
                            title="Обрати всі параметри"
                          />
                        </th>
                        <th className="py-2.5 px-3 font-semibold">Параметр челенджу</th>
                        <th className="py-2.5 px-3 font-semibold">Поточне на рахунку</th>
                        <th className="py-2.5 px-3 font-semibold">Офіційне значення</th>
                        <th className="py-2.5 px-3 font-semibold">Статус</th>
                        <th className="py-2.5 px-3 font-semibold text-right">
                          <button
                            type="button"
                            onClick={() => {
                              const allExp = activeEdition.parameters.every((p) => expandedKeys[p.parameter_key]);
                              const next: Record<string, boolean> = {};
                              activeEdition.parameters.forEach((p) => {
                                next[p.parameter_key] = !allExp;
                              });
                              setExpandedKeys(next);
                            }}
                            className="text-[#38bdf8] hover:underline normal-case text-[10px] font-normal"
                          >
                            {activeEdition.parameters.every((p) => expandedKeys[p.parameter_key]) ? 'Згорнути всі цитати' : 'Розгорнути всі цитати'}
                          </button>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#26282c]">
                      {activeEdition.parameters.map((p: DiscoveredParameterItem) => {
                        const isSelected = !!selectedKeys[p.parameter_key];
                        const isExpanded = !!expandedKeys[p.parameter_key];
                        const isConflict = p.status === 'CONFLICT';
                        const isVerified = p.status === 'VERIFIED';
                        const isNotFound = p.status === 'NOT_FOUND';

                        return (
                          <React.Fragment key={p.parameter_key}>
                            <tr
                              className={`hover:bg-[#161719] transition cursor-pointer ${
                                isConflict ? 'bg-[#1b1416]/50' : ''
                              }`}
                              onClick={() => setExpandedKeys((prev) => ({ ...prev, [p.parameter_key]: !prev[p.parameter_key] }))}
                              data-testid={`param-row-${p.parameter_key}`}
                            >
                              <td className="py-2.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={(e) =>
                                    setSelectedKeys((prev) => ({
                                      ...prev,
                                      [p.parameter_key]: e.target.checked,
                                    }))
                                  }
                                  className="rounded border-[#26282c] bg-[#161719] text-[#ededed] focus:ring-0 cursor-pointer"
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-[#ededed] flex items-center gap-1.5">
                                  <span>{p.parameter_name}</span>
                                  {p.source_origin && (
                                    <span className="px-1.5 py-0.2 rounded bg-[#1c1d20] text-[9px] text-[#8a8d93] border border-[#26282c]">
                                      {p.source_origin === 'CURATED_REGISTRY'
                                        ? 'Curated'
                                        : p.source_origin === 'HISTORICAL_ARCHIVE'
                                        ? 'Archive'
                                        : 'Live'}
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono text-[10px] text-[#5a5d64]">
                                  {p.parameter_key}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span
                                  className={`font-mono text-xs ${
                                    isConflict ? 'text-[#f87171] font-semibold' : 'text-[#ededed]'
                                  }`}
                                >
                                  {formatParamValue(p.current_value)}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span className="font-mono text-xs font-semibold text-[#38bdf8]">
                                  {formatParamValue(p.discovered_value)}
                                </span>
                                {p.difference_description && (
                                  <span className="text-[10px] text-[#8a8d93] ml-1.5">
                                    ({p.difference_description})
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                {isConflict ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-[#381a1f] text-[#f87171] border border-[#5e2930]">
                                    <AlertTriangle className="w-3 h-3" />
                                    CONFLICT
                                  </span>
                                ) : isVerified ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-[#1c3325] text-[#4ade80] border border-[#22543d]">
                                    <CheckCircle2 className="w-3 h-3" />
                                    VERIFIED
                                  </span>
                                ) : p.status === 'SOURCE_UNAVAILABLE' ? (
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-[#382618] text-[#fb923c] border border-[#7c2d12]"
                                    title="Офіційне онлайн-джерело недоступне для Live-перевірки через Cloudflare 403"
                                  >
                                    <Shield className="w-3 h-3" />
                                    SOURCE_UNAVAILABLE
                                  </span>
                                ) : isNotFound ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-[#1c1d20] text-[#9ca3af] border border-[#26282c]">
                                    NOT_FOUND
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-[#382f1b] text-[#fbbf24] border border-[#523e1b]">
                                    UNVERIFIED
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                <div className="flex items-center justify-end gap-2">
                                  {p.source_url && (
                                    <a
                                      href={p.source_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[10px] text-[#8a8d93] hover:text-[#ededed] font-mono"
                                      title={p.source_title || 'Перейти до офіційного джерела'}
                                    >
                                      <Globe className="w-3 h-3 text-[#5a5d64]" />
                                      <span>Джерело</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                  )}
                                  {(p.proof_quote || p.document_clause || p.difference_description || p.notes) && (
                                    <button
                                      type="button"
                                      data-testid={`toggle-param-details-${p.parameter_key}`}
                                      onClick={() => setExpandedKeys((prev) => ({ ...prev, [p.parameter_key]: !prev[p.parameter_key] }))}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] text-[#38bdf8] hover:text-[#7dd3fc] bg-[#1e293b]/60 border border-[#38bdf8]/30 transition"
                                      title="Переглянути офіційну цитату та обґрунтування"
                                    >
                                      <span>{isExpanded ? 'Сховати' : 'Деталі'}</span>
                                      {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>

                            {/* Collapsible Details Drawer for Quotation and Official Proof */}
                            {isExpanded && (p.proof_quote || p.document_clause || p.difference_description || p.notes || p.source_url) && (
                              <tr className="bg-[#15171b] border-b border-[#26282c]">
                                <td colSpan={6} className="px-4 py-2.5">
                                  <div className="bg-[#181a1f] p-3 rounded-md border border-[#2a2d34] space-y-2 text-xs">
                                    {(p.difference_description || p.notes) && (
                                      <div className="text-[#f87171] flex items-start gap-1.5 font-medium">
                                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                        <span><strong>Пояснення розбіжності:</strong> {p.difference_description || p.notes}</span>
                                      </div>
                                    )}
                                    {p.proof_quote && (
                                      <div className="text-[#cbd5e1] italic pl-2.5 border-l-2 border-[#38bdf8] text-[11px] leading-relaxed">
                                        «{p.proof_quote}»
                                      </div>
                                    )}
                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#8a8d93]">
                                      {p.document_clause && (
                                        <span><strong>Розділ / пункт регламенту:</strong> {p.document_clause}</span>
                                      )}
                                      {p.source_url && (
                                        <a
                                          href={p.source_url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 text-[#38bdf8] hover:underline font-mono"
                                        >
                                          <span>Офіційний документ: {p.source_title || p.source_url}</span>
                                          <ExternalLink className="w-3 h-3" />
                                        </a>
                                      )}
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions & Safety Controls */}
        <div className="px-5 py-3 border-t border-[#26282c] bg-[#121315] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-[#ededed]">
              <input
                type="checkbox"
                checked={resolveConflicts}
                onChange={(e) => setResolveConflicts(e.target.checked)}
                className="rounded border-[#26282c] text-[#ededed] focus:ring-0 bg-[#161719]"
              />
              <span className="text-[11px] text-[#8a8d93]">
                Підтвердити відповідність (статус <span className="text-[#4ade80]">active_confirmed</span>)
              </span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isApplying}
              className="px-4 py-2 rounded-md bg-[#1c1d20] hover:bg-[#26282c] text-[#8a8d93] hover:text-[#ededed] border border-[#26282c] font-medium text-xs transition"
            >
              Закрити
            </button>
            <button
              type="button"
              disabled={isApplying || !activeEdition || selectedCount === 0 || !accountId}
              onClick={() => setShowConfirmDialog(true)}
              data-testid="apply-discovered-rules-btn"
              className="flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#fbbf24] hover:bg-[#f59e0b] text-[#1a1202] font-bold text-xs transition disabled:opacity-40 disabled:cursor-not-allowed shadow-md"
            >
              {isApplying ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Shield className="w-3.5 h-3.5" />
              )}
              <span>Застосувати обрані параметри ({selectedCount})</span>
            </button>
          </div>
        </div>

        {/* Safe Confirmation Dialog */}
        {showConfirmDialog && (
          <div
            className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm"
            data-testid="discovery-confirm-dialog"
          >
            <div className="w-full max-w-md rounded-xl bg-[#1a1b1e] border border-[#3e4147] p-5 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-[#381a1f] border border-[#5e2930] text-[#f87171]">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#ededed]">
                    Підтвердження оновлення правил
                  </h3>
                  <p className="text-xs text-[#8a8d93] mt-1 leading-relaxed">
                    Ви збираєтеся застосувати <span className="font-bold text-[#fbbf24]">{selectedCount}</span> офіційних параметрів правил челенджу для рахунку <span className="font-semibold text-[#ededed]">«{accountName || 'ID: ' + accountId}»</span>.
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[#141517] border border-[#26282c] text-[11px] text-[#8a8d93] space-y-1 font-mono">
                <div>Редакція: {activeEdition?.edition_name}</div>
                <div>Конфліктів вирішується: {activeEdition?.conflicts_count || 0}</div>
                <div>Аудит-запис: буде зафіксовано точні цитати та офіційні URL</div>
              </div>

              <div>
                <label className="block text-[11px] text-[#8a8d93] mb-1 font-medium">
                  Додаткова примітка до аудиту (необов'язково):
                </label>
                <textarea
                  rows={2}
                  value={userNotes}
                  onChange={(e) => setUserNotes(e.target.value)}
                  placeholder="Вкажіть причину або контекст оновлення (e.g. перехід на поточну редакцію 8%)..."
                  className="w-full bg-[#141517] border border-[#26282c] rounded p-2 text-xs text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmDialog(false)}
                  disabled={isApplying}
                  className="px-3 py-1.5 rounded bg-[#1c1d20] hover:bg-[#26282c] text-xs font-medium text-[#8a8d93] border border-[#26282c]"
                >
                  Скасувати
                </button>
                <button
                  type="button"
                  onClick={handleApply}
                  disabled={isApplying}
                  data-testid="confirm-apply-btn"
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#4ade80] hover:bg-[#22c55e] text-[#0f291e] font-bold text-xs transition disabled:opacity-50"
                >
                  {isApplying ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Підтвердити та застосувати</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
