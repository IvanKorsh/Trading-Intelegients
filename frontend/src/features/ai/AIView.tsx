import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bot,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Send,
  RefreshCw,
  FileText,
  BarChart2,
  ExternalLink,
  Cpu,
  Layers,
  ArrowRight,
  LayoutDashboard,
  Boxes,
  ChevronDown
} from 'lucide-react';
import {
  aiApi,
  type AIStatusResponse,
  type TradeIntelligenceResponse,
  type PerformanceIntelligenceResponse,
  type MentorChatMessage,
  type MentorChatResponse,
  type ContinuousProfileResponse,
  type ContinuousQueueResponse,
  type AIModelInfo
} from '../../api/ai';
import { listJournal, type JournalItem } from '../../api/journal';
import { listStrategies } from '../../api/catalogs';
import type { StrategyCatalogItem } from '../../types/trade';
import { AIConnectionsView } from './AIConnectionsView';
import { ContinuousDashboardView } from './ContinuousDashboardView';
import { BatchAnalysisView } from './BatchAnalysisView';
import { TradeSourceFilter, getStoredTradeSource, setStoredTradeSource } from '../../components/common/TradeSourceFilter';
import type { TradeSource } from '../../components/common/TradeSourceFilter';

interface AIViewProps {
  onOpenTrade?: (ideaId: number) => void;
}

export const AIView: React.FC<AIViewProps> = ({ onOpenTrade }) => {
  const { t, i18n } = useTranslation(['ai', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');
  const [subTab, setSubTab] = useState<'dashboard' | 'batch' | 'trade' | 'performance' | 'mentor' | 'connections'>('dashboard');
  const [tradeSource, setTradeSource] = useState<TradeSource>(getStoredTradeSource());
  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);

  // Continuous Profile & Batch Queue State
  const [continuousProfile, setContinuousProfile] = useState<ContinuousProfileResponse | null>(null);
  const [queueData, setQueueData] = useState<ContinuousQueueResponse | null>(null);
  const [continuousLoading, setContinuousLoading] = useState<boolean>(false);

  // Quick Model Switcher State
  const [discoveredModels, setDiscoveredModels] = useState<AIModelInfo[]>([]);
  const [modelsLoading, setModelsLoading] = useState<boolean>(false);
  const [modelSwitching, setModelSwitching] = useState<boolean>(false);
  const [modelSwitchNotice, setModelSwitchNotice] = useState<string | null>(null);
  const [providerError503, setProviderError503] = useState<string | null>(null);
  const [quotaError429, setQuotaError429] = useState<string | null>(null);

  // Trade Intelligence State
  const [tradeIdeas, setTradeIdeas] = useState<JournalItem[]>([]);
  const [selectedIdeaId, setSelectedIdeaId] = useState<number | null>(null);
  const [tradeAudit, setTradeAudit] = useState<TradeIntelligenceResponse | null>(null);
  const [tradeLoading, setTradeLoading] = useState<boolean>(false);
  const [tradeError, setTradeError] = useState<string | null>(null);

  // Performance Intelligence & Strategy Audit State
  const [performanceAudit, setPerformanceAudit] = useState<PerformanceIntelligenceResponse | null>(null);
  const [perfLoading, setPerfLoading] = useState<boolean>(false);
  const [perfError, setPerfError] = useState<string | null>(null);
  const [strategies, setStrategies] = useState<StrategyCatalogItem[]>([]);
  const [selectedStrategyId, setSelectedStrategyId] = useState<number | null>(null);
  const [perfAuditMode, setPerfAuditMode] = useState<'all' | 'strategy'>('all');

  // Mentor Chat State
  const [chatMessages, setChatMessages] = useState<MentorChatMessage[]>([
    {
      role: 'assistant',
      content: 'Вітаю! Я ваш AI Trading Mentor у Trading Intelligence V2. Мій фокус — якість вашого процесу виконання, дисципліна та психологічна стійкість на основі реальних даних журналу.\n\nПам\'ятайте: я не надаю торгових сигналів чи цінових прогнозів. Про що хочете поговорити?',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [inputMessage, setInputMessage] = useState<string>('');
  const [chatLoading, setChatLoading] = useState<boolean>(false);
  const [lastReferencedEntities, setLastReferencedEntities] = useState<any[]>([]);
  const [suggestedFollowups, setSuggestedFollowups] = useState<string[]>([
    'Які мої найчастіші помилки в менеджменті?',
    'Проаналізуй мою дисципліну за планом',
    'Як впоратися з бажанням відігратися після стопу?'
  ]);

  const chatEndRef = useRef<HTMLDivElement>(null);

  const loadStatus = async () => {
    try {
      const data = await aiApi.getStatus();
      setAiStatus(data);
    } catch (err: any) {
      console.error('Failed to load AI status:', err);
    }
  };

  const loadContinuousData = async () => {
    setContinuousLoading(true);
    try {
      const [prof, q] = await Promise.all([
        aiApi.getContinuousProfile(tradeSource),
        aiApi.getContinuousQueue(tradeSource)
      ]);
      setContinuousProfile(prof);
      setQueueData(q);
    } catch (err: any) {
      console.error('Failed to load continuous intelligence data:', err);
    } finally {
      setContinuousLoading(false);
    }
  };

  const loadQuickModels = async () => {
    setModelsLoading(true);
    try {
      const res = await aiApi.getAvailableModels();
      setDiscoveredModels(res.models || []);
    } catch (err: any) {
      console.error('Failed to discover models for quick switcher:', err);
    } finally {
      setModelsLoading(false);
    }
  };

  const handleQuickModelSwitch = async (newModel: string) => {
    if (!newModel || newModel === aiStatus?.model) return;
    setModelSwitching(true);
    setModelSwitchNotice(null);
    setProviderError503(null);
    try {
      await aiApi.quickSwitchModel(newModel);
      await loadStatus();
      await loadContinuousData();
      setModelSwitchNotice(`Модель перемкнуто на ${newModel}`);
      setTimeout(() => setModelSwitchNotice(null), 3500);
    } catch (err: any) {
      alert(`Помилка перемикання моделі: ${err?.message}`);
    } finally {
      setModelSwitching(false);
    }
  };

  const loadJournalIdeas = async () => {
    try {
      const res = await listJournal({ limit: 100 });
      setTradeIdeas(res.items);
      if (res.items.length > 0) {
        setSelectedIdeaId(prev => {
          if (!prev || !res.items.some(i => i.idea_id === prev)) {
            return res.items[0].idea_id;
          }
          return prev;
        });
      }
    } catch (err: any) {
      console.error('Failed to load journal ideas for AI:', err);
    }
  };

  useEffect(() => {
    loadStatus();
    loadJournalIdeas();
    loadContinuousData();
    loadQuickModels();
    listStrategies().then((strats) => {
      setStrategies(strats);
      if (strats.length > 0 && !selectedStrategyId) {
        setSelectedStrategyId(strats[0].id);
      }
    }).catch((err) => console.warn('Failed to load strategies for AI audit:', err));
  }, []);

  useEffect(() => {
    loadContinuousData();
  }, [tradeSource]);

  useEffect(() => {
    if (selectedIdeaId) {
      aiApi.getCachedTradeIntelligence(selectedIdeaId, tradeSource).then((cached) => {
        if (cached) {
          setTradeAudit(cached);
        } else {
          setTradeAudit(null);
        }
      }).catch(() => setTradeAudit(null));
    }
  }, [selectedIdeaId, tradeSource]);

  useEffect(() => {
    if (subTab === 'mentor') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, subTab]);

  // Execute Trade Intelligence
  const handleRunTradeAudit = async () => {
    if (!selectedIdeaId) return;
    setTradeLoading(true);
    setTradeError(null);
    setProviderError503(null);
    setQuotaError429(null);
    try {
      const audit = await aiApi.getTradeIntelligence(selectedIdeaId, false, isEn ? 'en' : 'uk');
      setTradeAudit(audit);
      loadStatus();
      loadContinuousData();
    } catch (err: any) {
      const msg = err?.message || 'Помилка виконання Trade Intelligence';
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('квот')) {
        setQuotaError429(msg);
      } else if (msg.includes('503') || msg.includes('Service Unavailable') || msg.includes('UNAVAILABLE')) {
        setProviderError503('Сервер AI-моделі тимчасово перевантажений (HTTP 503). Спробуйте ще раз або перемкніть модель у випадаючому списку вгорі.');
      } else {
        setTradeError(msg);
      }
    } finally {
      setTradeLoading(false);
    }
  };

  // Execute Performance Intelligence & Strategy Audit
  const handleRunPerformanceAudit = async () => {
    setPerfLoading(true);
    setPerfError(null);
    setProviderError503(null);
    setQuotaError429(null);
    try {
      const filters: Record<string, any> = {
        trade_source: tradeSource,
        language: isEn ? 'en' : 'uk'
      };
      if (perfAuditMode === 'strategy' && selectedStrategyId) {
        filters.strategy_id = selectedStrategyId;
      }
      const audit = await aiApi.getPerformanceIntelligence(filters);
      setPerformanceAudit(audit);
      loadStatus();
    } catch (err: any) {
      const msg = err?.message || 'Помилка виконання Performance Intelligence';
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('квот')) {
        setQuotaError429(msg);
      } else {
        setPerfError(msg);
      }
    } finally {
      setPerfLoading(false);
    }
  };

  // Execute Mentor Chat
  const handleSendMessage = async (customText?: string) => {
    const textToSend = customText || inputMessage;
    if (!textToSend.trim() || chatLoading) return;

    const userMsg: MentorChatMessage = {
      role: 'user',
      content: textToSend.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setChatMessages((prev) => [...prev, userMsg]);
    setInputMessage('');
    setChatLoading(true);

    try {
      const response: MentorChatResponse = await aiApi.postMentorChat({
        message: textToSend.trim(),
        history: chatMessages.slice(-4),
        idea_id: selectedIdeaId || undefined,
        trade_source: tradeSource,
        language: isEn ? 'en' : 'uk',
      });

      const assistantMsg: MentorChatMessage = {
        role: 'assistant',
        content: response.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setChatMessages((prev) => [...prev, assistantMsg]);
      setLastReferencedEntities(response.referenced_entities || []);
      if (response.suggested_followups && response.suggested_followups.length > 0) {
        setSuggestedFollowups(response.suggested_followups);
      }
      loadStatus();
    } catch (err: any) {
      const errorMsg: MentorChatMessage = {
        role: 'assistant',
        content: `Помилка зв'язку з AI Mentor: ${err?.message || 'Спробуйте ще раз'}.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setChatMessages((prev) => [...prev, errorMsg]);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 font-sans">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-[#ededed]">
              AI Intelligence
            </h1>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center gap-1">
              <Bot className="w-3 h-3" />
              Process & Discipline Mentor
            </span>
          </div>
          <p className="text-xs text-[#8a8d93] mt-1">
            Аналітика торгових рішень, виявлення повторюваних помилок та системний менторинг без генерації сигналів.
          </p>
        </div>

        {/* Sub-tab Navigation */}
        <div className="flex items-center gap-1 bg-[#141517] p-1 rounded-lg border border-[#26282c] overflow-x-auto">
          <button
            data-testid="subtab-dashboard-btn"
            onClick={() => setSubTab('dashboard')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap ${
              subTab === 'dashboard'
                ? 'bg-[#202226] text-[#ededed] shadow-sm'
                : 'text-[#8a8d93] hover:text-[#ededed]'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            {t('ai:tabs.profile')}
          </button>
          <button
            data-testid="subtab-batch-btn"
            onClick={() => setSubTab('batch')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap ${
              subTab === 'batch'
                ? 'bg-[#202226] text-[#ededed] shadow-sm'
                : 'text-[#8a8d93] hover:text-[#ededed]'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>{t('ai:tabs.batch')}</span>
            {queueData && queueData.pending_count > 0 && (
              <span className="w-4 h-4 rounded-full bg-blue-500/20 text-blue-400 text-[10px] font-mono font-bold flex items-center justify-center">
                {queueData.pending_count}
              </span>
            )}
          </button>
          <button
            data-testid="subtab-trade-btn"
            onClick={() => setSubTab('trade')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap ${
              subTab === 'trade'
                ? 'bg-[#202226] text-[#ededed] shadow-sm'
                : 'text-[#8a8d93] hover:text-[#ededed]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            {t('ai:tabs.audit')}
          </button>
          <button
            data-testid="subtab-performance-btn"
            onClick={() => {
              setSubTab('performance');
              if (!performanceAudit) handleRunPerformanceAudit();
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap ${
              subTab === 'performance'
                ? 'bg-[#202226] text-[#ededed] shadow-sm'
                : 'text-[#8a8d93] hover:text-[#ededed]'
            }`}
          >
            <BarChart2 className="w-3.5 h-3.5" />
            {isEn ? 'Metrics' : 'Метрики'}
          </button>
          <button
            data-testid="subtab-mentor-btn"
            onClick={() => setSubTab('mentor')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap ${
              subTab === 'mentor'
                ? 'bg-[#202226] text-[#ededed] shadow-sm'
                : 'text-[#8a8d93] hover:text-[#ededed]'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            {t('ai:tabs.mentor')}
          </button>
          <button
            data-testid="subtab-connections-btn"
            onClick={() => setSubTab('connections')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap ${
              subTab === 'connections'
                ? 'bg-[#202226] text-[#ededed] shadow-sm'
                : 'text-[#8a8d93] hover:text-[#ededed]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {t('ai:tabs.models')}
          </button>
        </div>
      </div>

      {/* AI Engine Status Bar with Quick Model Switcher */}
      <div className="bg-[#141517] border border-[#26282c] rounded-xl px-4 py-3 mb-6 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 text-[#a0a3a9]">
            <Cpu className="w-3.5 h-3.5 text-blue-400" />
            <span>Провайдер:</span>
            <span className="font-mono font-medium text-[#ededed] uppercase">
              {aiStatus?.provider || 'mock'}
            </span>
          </div>

          <span className="text-[#3e4147]">|</span>

          {/* Quick Model Switcher */}
          <div className="flex items-center gap-1.5">
            <span className="text-[#a0a3a9]">Модель:</span>
            <div className="relative">
              <select
                data-testid="quick-model-select"
                disabled={modelSwitching}
                value={aiStatus?.model || ''}
                onChange={(e) => handleQuickModelSwitch(e.target.value)}
                className="appearance-none bg-[#1c1d20] border border-[#2d3036] rounded-md pl-2 pr-6 py-1 text-xs text-blue-400 font-mono font-medium focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                {discoveredModels.length > 0 ? (
                  discoveredModels.map((m) => (
                    <option key={m.id} value={m.id} className="bg-[#121316] text-[#ededed]">
                      {m.name || m.id}
                    </option>
                  ))
                ) : aiStatus?.provider === 'gemini' ? (
                <>
                  <option value="gemini-3.6-flash">gemini-3.6-flash (Default)</option>
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                  <option value="gemini-3.8-flash">gemini-3.8-flash</option>
                  <option value="gemini-3.5-flash">gemini-3.5-flash</option>
                  <option value="gemini-3.5-pro">gemini-3.5-pro</option>
                  <option value="gemini-2.5-flash">gemini-2.5-flash</option>
                  <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                </>
              ) : (
                <option value={aiStatus?.model || ''}>{aiStatus?.model || 'gpt-4o-mini'}</option>
              )}
            </select>
            <div className="pointer-events-none absolute right-1.5 inset-y-0 flex items-center text-[#71717a]">
              <ChevronDown className="w-3 h-3" />
            </div>
          </div>
            <button
              data-testid="refresh-quick-models-btn"
              title="Оновити список моделей через API"
              disabled={modelsLoading}
              onClick={loadQuickModels}
              className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${modelsLoading ? 'animate-spin text-blue-400' : ''}`} />
            </button>
            {modelSwitchNotice && (
              <span className="text-[10px] text-emerald-400 font-mono bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 animate-fade-in">
                {modelSwitchNotice}
              </span>
            )}
          </div>

          <span className="text-[#3e4147]">|</span>

          <div>
            {aiStatus?.has_api_key ? (
              <span className="text-emerald-400 font-medium flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> API Key
              </span>
            ) : (
              <span className="text-amber-400/90 font-medium flex items-center gap-1">
                Ключ не вказано
              </span>
            )}
          </div>

          <span className="text-[#3e4147]">|</span>

          <div>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
              aiStatus?.ai_enabled
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                : 'bg-zinc-800 text-zinc-400 border-zinc-700'
            }`}>
              {aiStatus?.ai_enabled ? 'AI УВІМКНЕНО' : 'AI ВИМКНЕНО'}
            </span>
          </div>

          <span className="text-[#3e4147]">|</span>

          {/* Trade Source Filter */}
          <TradeSourceFilter
            value={tradeSource}
            onChange={(src) => {
              setStoredTradeSource(src);
              setTradeSource(src);
            }}
            isSmallSample={continuousProfile?.is_small_sample}
            sampleCount={continuousProfile?.total_executions}
          />
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px] text-[#8a8d93]">
          <span>Запитів: {aiStatus?.total_requests ?? 0}</span>
          <span>·</span>
          <span>Токенів: {aiStatus?.total_tokens ?? 0}</span>
          <span>·</span>
          <span>
            Витрати: ${aiStatus?.total_cost_usd?.toFixed(4) ?? '0.0000'} / ${aiStatus?.budget_limit_usd ?? '10.00'}
          </span>
          <button
            data-testid="configure-ai-btn"
            onClick={() => setSubTab('connections')}
            className="px-2 py-1 rounded bg-[#202226] hover:bg-[#2a2d33] text-[#ededed] text-[11px] font-medium border border-[#35383e] transition ml-1"
          >
            Налаштувати AI
          </button>
          <button
            onClick={() => {
              loadStatus();
              loadContinuousData();
            }}
            className="p-1 hover:text-[#ededed] transition"
            title="Оновити статус"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* 503 Provider Error Alert Banner */}
      {providerError503 && (
        <div className="mb-6 bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex items-start justify-between gap-3 text-xs text-amber-200">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-amber-300">
                Сервер AI-моделі тимчасово недоступний (HTTP 503 Service Unavailable)
              </div>
              <div className="text-[11px] text-amber-300/80 leading-relaxed">
                {providerError503}
              </div>
            </div>
          </div>
          <button
            onClick={() => setProviderError503(null)}
            className="text-xs text-amber-400 hover:text-amber-200 px-2 py-1 rounded border border-amber-500/30 cursor-pointer"
          >
            Закрити
          </button>
        </div>
      )}

      {/* 429 Quota Exceeded Alert Banner */}
      {quotaError429 && (
        <div data-testid="ai-quota-error-banner" className="mb-6 bg-rose-500/10 border border-rose-500/30 rounded-xl p-4 flex items-start justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-rose-300">
                Перевищено ліміт запитів або вичерпано квоту AI API (HTTP 429 RESOURCE_EXHAUSTED)
              </div>
              <div className="text-[11px] text-rose-300/80 leading-relaxed">
                {quotaError429}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setSubTab('connections')}
              className="text-xs text-rose-200 hover:text-white px-2.5 py-1 rounded bg-rose-500/20 border border-rose-500/40 cursor-pointer"
            >
              Налаштувати AI
            </button>
            <button
              onClick={() => setQuotaError429(null)}
              className="text-xs text-rose-400 hover:text-rose-200 px-2 py-1 rounded border border-rose-500/30 cursor-pointer"
            >
              Закрити
            </button>
          </div>
        </div>
      )}

      {/* Subtab 1: Continuous Dashboard (Primary) */}
      {subTab === 'dashboard' && (
        <ContinuousDashboardView
          profile={continuousProfile}
          loading={continuousLoading}
          onRefresh={loadContinuousData}
          onGoToBatch={() => setSubTab('batch')}
          tradeSource={tradeSource}
          onOpenTrade={(id) => {
            setSelectedIdeaId(id);
            setSubTab('trade');
          }}
        />
      )}

      {/* Subtab 2: Batch Analysis */}
      {subTab === 'batch' && (
        <BatchAnalysisView
          queueData={queueData}
          profile={continuousProfile}
          loading={continuousLoading}
          onRefresh={loadContinuousData}
          tradeSource={tradeSource}
          onOpenTrade={(id) => {
            setSelectedIdeaId(id);
            setSubTab('trade');
          }}
        />
      )}

      {/* Subtab 3: Trade Intelligence Deep Dive */}
      {subTab === 'trade' && (
        <div className="space-y-6">
          {/* Selector Card */}
          <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <label className="text-xs text-[#8a8d93] whitespace-nowrap">
                Виберіть торгову ідею:
              </label>
              <div className="relative w-full sm:w-80">
                <select
                  data-testid="trade-select-dropdown"
                  value={selectedIdeaId || ''}
                  onChange={(e) => setSelectedIdeaId(Number(e.target.value))}
                  className="w-full appearance-none bg-[#1c1d20] border border-[#26282c] rounded-lg pl-3 pr-8 py-1.5 text-xs text-[#ededed] focus:border-blue-500 focus:outline-none cursor-pointer"
                >
                  {tradeIdeas.map((idea) => (
                    <option key={idea.idea_id} value={idea.idea_id} className="bg-[#121316] text-[#ededed]">
                      #{idea.idea_id} · {idea.instrument} · {idea.title || idea.strategy_name || 'Торгова ідея'} ({idea.result || idea.status})
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute right-2.5 inset-y-0 flex items-center text-[#71717a]">
                  <ChevronDown className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>

            <button
              data-testid="run-trade-intelligence-btn"
              onClick={handleRunTradeAudit}
              disabled={tradeLoading || !selectedIdeaId}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition shadow-sm disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{tradeLoading ? 'Аудит процесу...' : 'Провести AI-аудит'}</span>
            </button>
          </div>

          {tradeError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-lg text-xs text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{tradeError}</span>
            </div>
          )}

          {/* Audit Results */}
          {tradeAudit && (
            <div className="space-y-4" data-testid="trade-intelligence-result">
              {/* Data Sufficiency Warning Banner */}
              {tradeAudit.analysis_status === 'INSUFFICIENT_DATA' && (
                <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs space-y-2">
                  <div className="flex items-center gap-2 font-bold text-amber-400">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                    <span>Недостатньо даних для повноцінного аудиту процесу (INSUFFICIENT DATA)</span>
                  </div>
                  <p className="text-[#ededed] leading-relaxed">
                    Ця торгова ідея не містить зафіксованих виконань (Executions). Об'єктивний аудит дисципліни та правил стратегії можливий лише після введення параметрів угоди.
                  </p>
                  {tradeAudit.missing_data_reasons && tradeAudit.missing_data_reasons.length > 0 && (
                    <ul className="list-disc list-inside text-[#a0a3a9] space-y-1 pt-1">
                      {tradeAudit.missing_data_reasons.map((reason, idx) => (
                        <li key={idx}>{reason}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {tradeAudit.analysis_status === 'LIMITED' && (
                <div className="p-4 bg-blue-500/10 border border-blue-500/20 rounded-xl text-xs space-y-2">
                  <div className="flex items-center gap-2 font-bold text-blue-400">
                    <Sparkles className="w-4 h-4 flex-shrink-0" />
                    <span>Частковий аудит процесу (LIMITED DATA)</span>
                  </div>
                  <p className="text-[#ededed] leading-relaxed">
                    Аудит сформовано на основі наявних параметрів угоди. Для максимальної глибини оцінки рекомендується заповнити відсутні елементи журналу:
                  </p>
                  {tradeAudit.missing_data_reasons && tradeAudit.missing_data_reasons.length > 0 && (
                    <ul className="list-disc list-inside text-[#a0a3a9] space-y-1 pt-1 font-mono text-[11px]">
                      {tradeAudit.missing_data_reasons.map((reason, idx) => (
                        <li key={idx}>{reason}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Top Overview Bar */}
              <div className="bg-[#141517] border border-[#26282c] rounded-xl p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#26282c] pb-3 mb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold font-mono text-[#ededed]">
                        {tradeAudit.instrument}
                      </span>
                      <span className="text-xs text-[#8a8d93]">
                        Ідея #{tradeAudit.idea_id}
                      </span>
                      {tradeAudit.strategy_name && (
                        <span className="text-xs px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] text-[#a0a3a9]">
                          {tradeAudit.strategy_name}
                        </span>
                      )}
                      <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                        tradeAudit.analysis_status === 'COMPLETED'
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : tradeAudit.analysis_status === 'LIMITED'
                          ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                          : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                      }`} data-testid="analysis-status-badge">
                        {tradeAudit.analysis_status}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {tradeAudit.language && tradeAudit.language !== (isEn ? 'en' : 'uk') && (
                      <button
                        onClick={async () => {
                          const targetLang = isEn ? 'en' : 'uk';
                          try {
                            const res = await aiApi.translateContent({
                              content_type: 'trade_intelligence',
                              content_id: String(tradeAudit.idea_id),
                              target_language: targetLang,
                            });
                            if (res && res.translated_data) {
                              setTradeAudit(res.translated_data as TradeIntelligenceResponse);
                            }
                          } catch (err: any) {
                            alert(`Помилка перекладу: ${err?.message || err}`);
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 text-[10px] font-medium transition cursor-pointer"
                      >
                        {isEn ? 'Translate to English' : 'Перекласти українською'}
                      </button>
                    )}
                    <span className="text-xs text-[#8a8d93]">Дотримання стратегії:</span>
                    <span className={`px-2.5 py-0.5 rounded text-xs font-bold font-mono uppercase ${
                      tradeAudit.strategy_adherence === 'high'
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        : tradeAudit.strategy_adherence === 'moderate'
                        ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                        : tradeAudit.strategy_adherence === 'unrated'
                        ? 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                        : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                    }`} data-testid="adherence-badge">
                      {tradeAudit.strategy_adherence}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[#ededed] leading-relaxed mb-4">
                  {tradeAudit.strategy_adherence_explanation}
                </p>

                {/* Process Quality Scores */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="bg-[#111213] border border-[#26282c] rounded-lg p-3">
                    <div className="flex items-center justify-between text-xs text-[#8a8d93] mb-1">
                      <span>Якість входу (Entry)</span>
                      <span className="font-mono font-bold text-[#ededed]">
                        {tradeAudit.entry_quality_score ? `${tradeAudit.entry_quality_score}/5` : '—'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#a0a3a9] mt-1">
                      {tradeAudit.entry_quality_assessment}
                    </p>
                  </div>

                  <div className="bg-[#111213] border border-[#26282c] rounded-lg p-3">
                    <div className="flex items-center justify-between text-xs text-[#8a8d93] mb-1">
                      <span>Супроводження (Management)</span>
                      <span className="font-mono font-bold text-[#ededed]">
                        {tradeAudit.management_quality_score ? `${tradeAudit.management_quality_score}/5` : '—'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#a0a3a9] mt-1">
                      {tradeAudit.management_quality_assessment}
                    </p>
                  </div>

                  <div className="bg-[#111213] border border-[#26282c] rounded-lg p-3">
                    <div className="flex items-center justify-between text-xs text-[#8a8d93] mb-1">
                      <span>Якість виходу (Exit)</span>
                      <span className="font-mono font-bold text-[#ededed]">
                        {tradeAudit.exit_quality_score ? `${tradeAudit.exit_quality_score}/5` : '—'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#a0a3a9] mt-1">
                      {tradeAudit.exit_quality_assessment}
                    </p>
                  </div>
                </div>
              </div>

              {/* Strengths & Process Violations */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 mb-3 uppercase tracking-wider">
                    <CheckCircle2 className="w-4 h-4" />
                    Сильні сторони виконання
                  </div>
                  <ul className="space-y-2 text-xs text-[#ededed]">
                    {tradeAudit.strengths.map((s, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-emerald-400 mt-0.5">•</span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-rose-400 mb-3 uppercase tracking-wider">
                    <AlertTriangle className="w-4 h-4" />
                    Виявлені відхилення процесу
                  </div>
                  {tradeAudit.process_violations.length === 0 ? (
                    <div className="text-xs text-[#8a8d93] italic">
                      Суттєвих порушень задекларованих правил стратегії не виявлено.
                    </div>
                  ) : (
                    <ul className="space-y-2 text-xs text-[#ededed]">
                      {tradeAudit.process_violations.map((v, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-rose-400 mt-0.5">•</span>
                          <span>{v}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Actionable Steps (1-3) */}
              <div className="bg-[#141517] border border-blue-500/20 rounded-xl p-5 shadow-sm">
                <div className="text-xs font-bold text-blue-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  Конкретні дії для покращення (Actionable Steps)
                </div>
                <div className="space-y-2 text-xs text-[#ededed]">
                  {tradeAudit.actionable_steps.map((step, idx) => (
                    <div key={idx} className="p-2.5 bg-[#111213] rounded-lg border border-[#26282c] flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center justify-center font-mono text-[11px] font-bold">
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Grounding Source References */}
              {tradeAudit.source_references && tradeAudit.source_references.length > 0 && (
                <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4">
                  <div className="text-[11px] font-semibold text-[#8a8d93] uppercase tracking-wider mb-2">
                    Фактичні підтвердження висновків (Source Grounding)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {tradeAudit.source_references.map((ref, idx) => (
                      <button
                        key={idx}
                        onClick={() => {
                          if (ref.id && onOpenTrade) {
                            onOpenTrade(tradeAudit.idea_id);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#1c1d20] border border-[#26282c] text-[11px] font-mono text-[#a0a3a9] hover:text-[#ededed] hover:border-[#3e4147] transition"
                        title={ref.note || ''}
                      >
                        <span>{ref.identifier}</span>
                        {ref.field && <span className="text-[#6b6e76]">({ref.field})</span>}
                        <ExternalLink className="w-3 h-3 text-[#6b6e76]" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Performance Intelligence & Strategy Audit */}
      {subTab === 'performance' && (
        <div className="space-y-6">
          <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#ededed] flex items-center gap-2">
                  <BarChart2 className="w-4 h-4 text-blue-400" />
                  <span>{perfAuditMode === 'strategy' ? 'Аудит конкретної стратегії (Strategy Audit)' : 'Системний аудит результативності та дисципліни'}</span>
                </h2>
                <p className="text-xs text-[#8a8d93] mt-0.5">
                  {perfAuditMode === 'strategy'
                    ? 'Глибокий математичний та AI аналіз ефективності окремої торгової стратегії'
                    : 'Комплексний аналіз усього журналу угод для виявлення системних звичок та ризиків'}
                </p>
              </div>

              {/* Mode Switcher Segmented Control */}
              <div className="inline-flex rounded-lg border border-[#26282c] bg-[#111213] p-1 text-xs shrink-0 self-start sm:self-auto">
                <button
                  type="button"
                  data-testid="audit-mode-all-btn"
                  onClick={() => setPerfAuditMode('all')}
                  className={`px-3 py-1 rounded-md font-medium transition ${
                    perfAuditMode === 'all'
                      ? 'bg-[#202226] text-[#ededed] shadow-sm font-semibold'
                      : 'text-[#8a8d93] hover:text-[#ededed]'
                  }`}
                >
                  Весь акаунт
                </button>
                <button
                  type="button"
                  data-testid="audit-mode-strategy-btn"
                  onClick={() => setPerfAuditMode('strategy')}
                  className={`px-3 py-1 rounded-md font-medium transition ${
                    perfAuditMode === 'strategy'
                      ? 'bg-[#202226] text-[#ededed] shadow-sm font-semibold'
                      : 'text-[#8a8d93] hover:text-[#ededed]'
                  }`}
                >
                  Окрема стратегія
                </button>
              </div>
            </div>

            {/* Strategy Selection Controls (Mode B) */}
            {perfAuditMode === 'strategy' && (
              <div className="pt-3 border-t border-[#202226] flex flex-wrap items-center gap-3">
                <div className="w-full sm:w-72">
                  <label className="block text-[11px] font-medium text-[#8a8d93] uppercase tracking-wider mb-1">
                    Оберіть стратегію для аудиту:
                  </label>
                  <div className="relative">
                    <select
                      data-testid="strategy-audit-select"
                      value={selectedStrategyId ?? ''}
                      onChange={(e) => setSelectedStrategyId(e.target.value ? Number(e.target.value) : null)}
                      className="w-full appearance-none bg-[#111213] border border-[#26282c] rounded-lg pl-3 pr-8 py-2 text-xs text-[#ededed] font-medium focus:outline-none focus:border-blue-500 cursor-pointer"
                    >
                      {strategies.length === 0 ? (
                        <option value="" className="bg-[#121316] text-[#ededed]">Немає створених стратегій</option>
                      ) : (
                        strategies.map((st) => (
                          <option key={st.id} value={st.id} className="bg-[#121316] text-[#ededed]">
                            {st.name} {!st.is_active ? '[Архів]' : ''}
                          </option>
                        ))
                      )}
                    </select>
                    <div className="pointer-events-none absolute right-2.5 inset-y-0 flex items-center text-[#71717a]">
                      <ChevronDown className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>

                <div className="flex-1 min-w-[200px] pt-4 sm:pt-0">
                  {selectedStrategyId && (
                    <div className="text-xs text-[#8a8d93]">
                      {strategies.find((s) => s.id === selectedStrategyId)?.description ? (
                        <span className="italic">
                          "{strategies.find((s) => s.id === selectedStrategyId)?.description}"
                        </span>
                      ) : (
                        <span className="text-[#5a5d64]">Опис стратегії відсутній у каталозі</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Run Audit Action CTA */}
            <div className="pt-2 flex items-center justify-between">
              <span className="text-[11px] text-[#71747a]">
                Аналіз виконується на основі детермінованих показників вибірки закритих угод
              </span>
              <button
                data-testid="run-performance-intelligence-btn"
                onClick={handleRunPerformanceAudit}
                disabled={perfLoading || (perfAuditMode === 'strategy' && !selectedStrategyId)}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition disabled:opacity-50 cursor-pointer shadow-sm"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${perfLoading ? 'animate-spin' : ''}`} />
                <span>
                  {perfLoading
                    ? 'Виконується аудит...'
                    : perfAuditMode === 'strategy'
                    ? 'Провести аудит стратегії'
                    : 'Запустити системний аудит'}
                </span>
              </button>
            </div>
          </div>

          {perfError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-lg text-xs text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{perfError}</span>
            </div>
          )}

          {performanceAudit && (
            <div className="space-y-5" data-testid="performance-intelligence-result">
              {/* Routing & Fallback Transparency Card */}
              {(performanceAudit.is_fallback || performanceAudit.requested_model) && (
                <div className="bg-[#141517] border border-[#26282c] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 flex-wrap font-mono text-[11px]">
                    <span className="text-[#8a8d93]">Модель запиту:</span>
                    <span className="text-[#ededed] font-medium px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c]">
                      {performanceAudit.requested_model || performanceAudit.model}
                    </span>
                    <span className="text-[#5a5d64]">→</span>
                    <span className="text-[#8a8d93]">Використана:</span>
                    <span className="text-blue-400 font-medium px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c]">
                      {performanceAudit.actual_model || performanceAudit.model}
                    </span>
                  </div>
                  {performanceAudit.is_fallback && (
                    <span className="text-[10px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                      ⚠️ {performanceAudit.fallback_reason || 'Резервна маршрутизація'}
                    </span>
                  )}
                </div>
              )}

              {/* Sample Eligibility Diagnostics Card */}
              {performanceAudit.sample_info && Object.keys(performanceAudit.sample_info).length > 0 && (
                <div className="bg-[#111213] border border-[#202226] rounded-xl p-3.5 text-xs space-y-2">
                  <div className="flex items-center justify-between border-b border-[#202226] pb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#a0a3a9]">
                      Діагностика допуску вибірки (Sample Eligibility Diagnostics)
                    </span>
                    <span className="text-[10px] font-mono text-emerald-400">
                      Допущено до аудиту: {performanceAudit.sample_info.eligible_closed_with_r ?? performanceAudit.sample_size} угод
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                    <div className="p-2 rounded bg-[#141517] border border-[#26282c]">
                      <span className="text-[#71747a] block text-[10px]">Всього виконань:</span>
                      <span className="text-[#ededed] font-bold text-xs">{performanceAudit.sample_info.total_executions ?? performanceAudit.sample_size}</span>
                    </div>
                    <div className="p-2 rounded bg-[#141517] border border-[#26282c]">
                      <span className="text-[#71747a] block text-[10px]">Закритих з R:</span>
                      <span className="text-emerald-400 font-bold text-xs">{performanceAudit.sample_info.eligible_closed_with_r ?? performanceAudit.sample_size}</span>
                    </div>
                    <div className="p-2 rounded bg-[#141517] border border-[#26282c]">
                      <span className="text-[#71747a] block text-[10px]">Виключено:</span>
                      <span className="text-amber-400 font-bold text-xs">
                        {(performanceAudit.sample_info.excluded_open || 0) + (performanceAudit.sample_info.excluded_missed || 0) + (performanceAudit.sample_info.excluded_null_r || 0)} (Open/Missed)
                      </span>
                    </div>
                    <div className="p-2 rounded bg-[#141517] border border-[#26282c]">
                      <span className="text-[#71747a] block text-[10px]">Мін. поріг довіри:</span>
                      <span className="text-blue-400 font-bold text-xs">20+ закритих угод</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Small Sample Warning Banner */}
              {performanceAudit.small_sample_warning && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex items-start gap-3" data-testid="small-sample-warning-banner">
                  <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                      Увага: Статистично малий розмір вибірки (N={performanceAudit.sample_size} &lt; 20)
                    </h3>
                    <p className="text-xs text-amber-200/80 mt-1 leading-relaxed">
                      Рівень статистичної достовірності оцінений як <strong>НИЗЬКИЙ</strong>.
                      Висновки щодо вінрейту, математичного сподівання та стабільності є орієнтовними.
                      Для надійного підтвердження системи рекомендується зібрати щонайменше 30 закритих угод.
                    </p>
                  </div>
                </div>
              )}

              {/* Core Metrics Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-[#141517] border border-[#26282c] rounded-xl p-3.5">
                  <span className="text-[10px] text-[#8a8d93] block">Вибірка (N)</span>
                  <span className="text-xl font-bold font-mono text-[#ededed]">
                    {performanceAudit.sample_size}
                  </span>
                </div>
                <div className="bg-[#141517] border border-[#26282c] rounded-xl p-3.5">
                  <span className="text-[10px] text-[#8a8d93] block">Вінрейт</span>
                  <span className="text-xl font-bold font-mono text-emerald-400">
                    {performanceAudit.source_metrics?.winrate_pct !== undefined && performanceAudit.source_metrics?.winrate_pct !== null
                      ? `${performanceAudit.source_metrics.winrate_pct}%`
                      : '—'}
                  </span>
                </div>
                <div className="bg-[#141517] border border-[#26282c] rounded-xl p-3.5">
                  <span className="text-[10px] text-[#8a8d93] block">Expectancy</span>
                  <span className="text-xl font-bold font-mono text-[#ededed]">
                    {performanceAudit.source_metrics?.expectancy_r !== undefined && performanceAudit.source_metrics?.expectancy_r !== null
                      ? `${performanceAudit.source_metrics.expectancy_r}R`
                      : '—'}
                  </span>
                </div>
                <div className="bg-[#141517] border border-[#26282c] rounded-xl p-3.5">
                  <span className="text-[10px] text-[#8a8d93] block">Рівень достовірності</span>
                  <span className="text-xl font-bold font-mono uppercase text-blue-400">
                    {performanceAudit.confidence_level}
                  </span>
                </div>
              </div>

              {/* Analysis Summary */}
              <div className="bg-[#141517] border border-[#26282c] rounded-xl p-5">
                <div className="text-xs font-semibold text-[#8a8d93] uppercase tracking-wider mb-2">
                  Загальний підсумок системи
                </div>
                <p className="text-xs text-[#ededed] leading-relaxed">
                  {performanceAudit.analysis_summary}
                </p>
              </div>

              {/* Discipline & Psychology Patterns */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4">
                  <div className="text-xs font-bold text-[#ededed] uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-blue-400" />
                    Дисциплінарні патерни
                  </div>
                  <ul className="space-y-1.5 text-xs text-[#a0a3a9]">
                    {performanceAudit.discipline_patterns.map((p, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-blue-400 mt-0.5">•</span>
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4">
                  <div className="text-xs font-bold text-[#ededed] uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Bot className="w-3.5 h-3.5 text-amber-400" />
                    Психологічні та поведінкові патерни
                  </div>
                  <ul className="space-y-1.5 text-xs text-[#a0a3a9]">
                    {performanceAudit.psychological_patterns.map((p, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-amber-400 mt-0.5">•</span>
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Systemic Actionable Recommendations */}
              <div className="bg-[#141517] border border-[#26282c] rounded-xl p-5">
                <div className="text-xs font-bold text-emerald-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Системні рекомендації для процесу
                </div>
                <div className="space-y-2 text-xs text-[#ededed]">
                  {performanceAudit.actionable_recommendations.map((rec, idx) => (
                    <div key={idx} className="p-2.5 bg-[#111213] rounded-lg border border-[#26282c]">
                      {rec}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: AI Mentor Chat */}
      {subTab === 'mentor' && (
        <div className="bg-[#141517] border border-[#26282c] rounded-2xl flex flex-col h-[calc(100vh-240px)] min-h-[460px] max-h-[720px] shadow-sm overflow-hidden">
          {/* Chat Messages Scroll Area (internal scrolling) */}
          <div className="flex-1 overflow-y-auto p-4 md:p-5 space-y-4 min-h-0">
            {chatMessages.map((msg, idx) => (
              <div
                key={idx}
                data-testid="mentor-message-bubble"
                className={`flex gap-3 max-w-3xl ${
                  msg.role === 'user' ? 'ml-auto flex-row-reverse' : ''
                }`}
              >
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 text-xs font-bold ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#1c1d20] border border-[#26282c] text-emerald-400'
                }`}>
                  {msg.role === 'user' ? 'Ви' : <Bot className="w-4 h-4" />}
                </div>

                <div className={`rounded-xl p-3.5 text-xs leading-relaxed space-y-2 ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#111213] border border-[#26282c] text-[#ededed]'
                }`}>
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                  <span className={`text-[10px] block text-right ${
                    msg.role === 'user' ? 'text-blue-200' : 'text-[#6b6e76]'
                  }`}>
                    {msg.timestamp}
                  </span>
                </div>
              </div>
            ))}

            {chatLoading && (
              <div className="flex gap-3 max-w-xl">
                <div className="w-7 h-7 rounded-lg bg-[#1c1d20] border border-[#26282c] flex items-center justify-center flex-shrink-0 text-emerald-400">
                  <Bot className="w-4 h-4 animate-pulse" />
                </div>
                <div className="bg-[#111213] border border-[#26282c] rounded-xl p-3.5 text-xs text-[#8a8d93] flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-400" />
                  <span>AI Mentor аналізує контекст...</span>
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Footer Area: Referenced Entities + Suggestions + Input (Always Pinned at Bottom) */}
          <div className="flex-shrink-0 bg-[#111213] border-t border-[#26282c]">
            {/* Referenced Entities Pill Bar */}
            {lastReferencedEntities.length > 0 && (
              <div className="px-4 py-1.5 border-b border-[#202226] flex items-center gap-2 overflow-x-auto text-xs">
                <span className="text-[10px] text-[#6b6e76] uppercase tracking-wider whitespace-nowrap">
                  Пов'язані дані:
                </span>
                {lastReferencedEntities.map((ent, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      if (ent.entity_type === 'idea' && onOpenTrade) {
                        onOpenTrade(ent.id);
                      }
                    }}
                    className="px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] text-[11px] font-mono text-[#a0a3a9] hover:text-[#ededed] hover:border-[#3e4147] transition flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>{ent.title}</span>
                    <ArrowRight className="w-2.5 h-2.5 text-[#6b6e76]" />
                  </button>
                ))}
              </div>
            )}

            {/* Suggested Quick Prompts (Directly above input bar) */}
            <div className="px-4 py-2 border-b border-[#202226] flex items-center gap-2 overflow-x-auto">
              <span className="text-[10px] text-[#6b6e76] uppercase tracking-wider whitespace-nowrap">
                Підказки:
              </span>
              {suggestedFollowups.map((prompt, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleSendMessage(prompt)}
                  disabled={chatLoading}
                  className="px-2.5 py-1 rounded-full bg-[#1c1d20] border border-[#26282c] text-[11px] text-[#a0a3a9] hover:text-[#ededed] hover:border-[#3e4147] transition whitespace-nowrap disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Chat Input Bar */}
            <div className="p-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  data-testid="mentor-input"
                  type="text"
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  placeholder="Запитайте ментора про дисципліну, роботу зі стопами або помилки..."
                  className="flex-1 bg-[#161719] border border-[#26282c] rounded-xl px-3.5 py-2.5 text-xs text-[#ededed] placeholder-[#6b6e76] focus:border-blue-500 focus:outline-none transition"
                />
                <button
                  type="submit"
                  data-testid="mentor-send-btn"
                  disabled={chatLoading || !inputMessage.trim()}
                  className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-40 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Надіслати</span>
                </button>
              </form>
              <div className="text-[10px] text-[#6b6e76] text-center mt-1.5">
                AI Trading Mentor не дає торгових сигналів або інвестиційних рекомендацій. Усі відповіді ґрунтуються на вашому торговельному процесі.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: AI Connections & Settings */}
      {subTab === 'connections' && (
        <AIConnectionsView onStatusChanged={loadStatus} />
      )}
    </div>
  );
};
