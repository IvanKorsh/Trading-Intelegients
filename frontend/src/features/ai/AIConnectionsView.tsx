import React, { useState, useEffect } from 'react';
import {
  Key,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  Edit2,
  Zap,
  Power,
  Server,
  Eye,
  EyeOff,
  RefreshCw,
  Loader2,
  ChevronDown
} from 'lucide-react';
import {
  aiApi,
  type AIConnection,
  type AIConnectionCreate,
  type AIConnectionUpdate,
  type AITestConnectionResponse,
  type AIGlobalSettings,
  type AIStatusResponse,
  type AIModelInfo,
} from '../../api/ai';

const MODEL_PRESETS: Record<string, { label: string; id: string }[]> = {
  openai: [
    { label: 'GPT-4o Mini (Швидка та економна)', id: 'gpt-4o-mini' },
    { label: 'GPT-4o (Максимальна якість аналізу)', id: 'gpt-4o' },
    { label: 'o1-mini (Поглиблене міркування)', id: 'o1-mini' },
  ],
  anthropic: [
    { label: 'Claude 3.5 Sonnet (Аналітика та ментор)', id: 'claude-3-5-sonnet-20241022' },
    { label: 'Claude 3.5 Haiku (Висока швидкість)', id: 'claude-3-5-haiku-20241022' },
  ],
  gemini: [],
  custom: [
    { label: 'Local / Ollama (Llama 3 / Mistral)', id: 'llama3:8b' },
    { label: 'OpenRouter / Custom Model', id: 'custom-model' },
  ],
  mock: [
    { label: 'Mock Engine (Без викликів API)', id: 'mock' },
  ]
};

export const AIConnectionsView: React.FC<{ onStatusChanged?: () => void }> = ({ onStatusChanged }) => {
  const [connections, setConnections] = useState<AIConnection[]>([]);
  const [status, setStatus] = useState<AIStatusResponse | null>(null);
  const [globalSettings, setGlobalSettings] = useState<AIGlobalSettings>({ ai_enabled: true });
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingConn, setEditingConn] = useState<AIConnection | null>(null);
  const [showKey, setShowKey] = useState<boolean>(false);

  // Form State
  const [formName, setFormName] = useState<string>('');
  const [formProvider, setFormProvider] = useState<string>('openai');
  const [formModel, setFormModel] = useState<string>('gpt-4o-mini');
  const [formCustomModel, setFormCustomModel] = useState<string>('');
  const [formBaseUrl, setFormBaseUrl] = useState<string>('');
  const [formApiKey, setFormApiKey] = useState<string>('');
  const [formIsActive, setFormIsActive] = useState<boolean>(false);
  const [formSubmitting, setFormSubmitting] = useState<boolean>(false);

  // Test Connection State
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ id: string; result: AITestConnectionResponse } | null>(null);
  const [modalTestLoading, setModalTestLoading] = useState<boolean>(false);
  const [modalTestResult, setModalTestResult] = useState<AITestConnectionResponse | null>(null);

  // Dynamic Model Discovery State
  const [discoveredModels, setDiscoveredModels] = useState<Record<string, AIModelInfo[]>>({});
  const [modelsLoading, setModelsLoading] = useState<boolean>(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [isManualModelInput, setIsManualModelInput] = useState<boolean>(false);

  const handleDiscoverModels = async (providerOverride?: string) => {
    const targetProvider = providerOverride || formProvider;
    setModelsLoading(true);
    setModelsError(null);
    try {
      const res = await aiApi.discoverModels({
        provider: targetProvider,
        connection_id: editingConn?.id,
        api_key: formApiKey ? formApiKey.trim() : undefined,
        base_url: formBaseUrl ? formBaseUrl.trim() : undefined,
      });

      if (res.models && res.models.length > 0) {
        setDiscoveredModels(prev => ({
          ...prev,
          [targetProvider]: res.models
        }));

        const exists = res.models.some(m => m.id === formModel);
        if (exists) {
          // Model already selected exists in discovered list
          setIsManualModelInput(false);
        } else if (!formModel || formModel === 'custom' || formProvider === 'gemini') {
          // Auto-select the first discovered model from the provider
          setFormModel(res.models[0].id);
          setFormCustomModel(res.models[0].id);
          setIsManualModelInput(false);
        } else {
          setIsManualModelInput(true);
          setFormCustomModel(formModel);
        }
      } else {
        setModelsError('Провайдер не повернув сумісних текстових моделей для генерації.');
      }
    } catch (err: any) {
      console.error('Failed to discover models:', err);
      // On error, do not overwrite or auto-select any fallback model. Keep current manual input intact.
      setModelsError(err?.message || 'Помилка отримання списку моделей від провайдера');
    } finally {
      setModelsLoading(false);
    }
  };

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [conns, st, settingsData] = await Promise.all([
        aiApi.getConnections(),
        aiApi.getStatus(),
        aiApi.getSettings(),
      ]);
      setConnections(conns);
      setStatus(st);
      setGlobalSettings(settingsData);
      if (onStatusChanged) onStatusChanged();
    } catch (err: any) {
      console.error('Failed to load AI connections:', err);
      setError(err?.message || 'Помилка завантаження налаштувань AI');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleToggleGlobalAI = async () => {
    try {
      const nextState = !globalSettings.ai_enabled;
      const updated = await aiApi.updateSettings({ ai_enabled: nextState });
      setGlobalSettings(updated);
      await loadData();
    } catch (err: any) {
      alert(`Помилка зміни глобального статусу AI: ${err?.message}`);
    }
  };

  const handleActivate = async (id: string) => {
    try {
      await aiApi.activateConnection(id);
      await loadData();
    } catch (err: any) {
      alert(`Помилка активації підключення: ${err?.message}`);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Ви дійсно бажаєте видалити підключення "${name}"? Ключ API буде також видалено з Windows Credential Manager.`)) {
      return;
    }
    try {
      await aiApi.deleteConnection(id);
      await loadData();
    } catch (err: any) {
      alert(`Помилка видалення: ${err?.message}`);
    }
  };

  const handleTestConnection = async (conn: AIConnection) => {
    setTestingId(conn.id);
    setTestResult(null);
    try {
      const res = await aiApi.testConnection({
        provider: conn.provider,
        model: conn.model,
        base_url: conn.base_url || undefined,
        connection_id: conn.id,
      });
      setTestResult({ id: conn.id, result: res });
    } catch (err: any) {
      setTestResult({
        id: conn.id,
        result: { status: 'error', latency_ms: 0, message: err?.message || 'Мережева помилка' }
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleOpenAdd = () => {
    setEditingConn(null);
    setFormName('');
    setFormProvider('openai');
    setFormModel('gpt-4o-mini');
    setFormCustomModel('');
    setFormBaseUrl('');
    setFormApiKey('');
    setFormIsActive(connections.length === 0);
    setShowKey(false);
    setModalTestResult(null);
    setModelsError(null);
    setIsManualModelInput(false);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (conn: AIConnection) => {
    setEditingConn(conn);
    setFormName(conn.name);
    setFormProvider(conn.provider);
    setFormModel(conn.model);
    setFormCustomModel(conn.model);
    setFormBaseUrl(conn.base_url);
    setFormApiKey('');
    setFormIsActive(conn.is_active);
    setShowKey(false);
    setModalTestResult(null);
    setModelsError(null);
    setIsManualModelInput(false);
    setIsModalOpen(true);
  };

  const getEffectiveModel = (): string => {
    if (isManualModelInput) {
      return formCustomModel.trim();
    }
    if (formModel === 'custom') {
      return formCustomModel.trim();
    }
    return formModel.trim();
  };

  const handleModalTest = async () => {
    const activeModel = getEffectiveModel();
    if (!activeModel) {
      alert('Вкажіть назву моделі перед тестуванням');
      return;
    }
    setModalTestLoading(true);
    setModalTestResult(null);
    try {
      const res = await aiApi.testConnection({
        provider: formProvider,
        model: activeModel,
        base_url: formBaseUrl.trim() || undefined,
        api_key: formApiKey.trim() || undefined,
        connection_id: editingConn?.id,
      });
      setModalTestResult(res);
    } catch (err: any) {
      setModalTestResult({
        status: 'error',
        latency_ms: 0,
        message: err?.message || 'Помилка виконання тесту'
      });
    } finally {
      setModalTestLoading(false);
    }
  };

  const handleSaveConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      alert('Вкажіть назву підключення');
      return;
    }
    const finalModel = getEffectiveModel();
    if (!finalModel) {
      alert('Вкажіть модель');
      return;
    }

    setFormSubmitting(true);
    try {
      if (editingConn) {
        const updatePayload: AIConnectionUpdate = {
          name: formName.trim(),
          provider: formProvider,
          model: finalModel,
          base_url: formBaseUrl.trim() || '',
          is_active: formIsActive,
        };
        if (formApiKey.trim()) {
          updatePayload.api_key = formApiKey.trim();
        }
        await aiApi.updateConnection(editingConn.id, updatePayload);
      } else {
        const createPayload: AIConnectionCreate = {
          name: formName.trim(),
          provider: formProvider,
          model: finalModel,
          base_url: formBaseUrl.trim() || undefined,
          api_key: formApiKey.trim() || undefined,
          is_active: formIsActive,
        };
        await aiApi.createConnection(createPayload);
      }
      setIsModalOpen(false);
      await loadData();
    } catch (err: any) {
      alert(`Помилка збереження: ${err?.message}`);
    } finally {
      setFormSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-rose-500/10 border border-rose-500/20 text-rose-300 rounded-xl p-4 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Top Banner / Master Switch */}
      <div className="bg-[#141517] border border-[#26282c] rounded-xl p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className={`p-2.5 rounded-lg border ${
              globalSettings.ai_enabled
                ? 'bg-blue-500/10 border-blue-500/20 text-blue-400'
                : 'bg-zinc-800/50 border-zinc-700/50 text-zinc-500'
            }`}>
              <Power className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-[#ededed]">
                  Глобальний статус інтелекту AI
                </h3>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                  globalSettings.ai_enabled
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                }`}>
                  {globalSettings.ai_enabled ? 'УВІМКНЕНО' : 'ВИМКНЕНО'}
                </span>
              </div>
              <p className="text-xs text-[#8a8d93] mt-0.5">
                Керування доступністю AI Trade Intelligence, Performance Intelligence, AI Mentor та AI Import.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              data-testid="toggle-ai-btn"
              onClick={handleToggleGlobalAI}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition border flex items-center gap-1.5 ${
                globalSettings.ai_enabled
                  ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700'
                  : 'bg-blue-600 hover:bg-blue-500 text-white border-blue-500 shadow-sm'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              {globalSettings.ai_enabled ? 'Вимкнути AI' : 'Увімкнути AI'}
            </button>

            <button
              type="button"
              data-testid="add-connection-btn"
              onClick={handleOpenAdd}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 shadow-sm flex items-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Додати підключення
            </button>
          </div>
        </div>

        {/* Security & OS Storage Badge */}
        <div className="mt-4 pt-3.5 border-t border-[#202226] flex flex-wrap items-center justify-between gap-3 text-xs text-[#8a8d93]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>
              Ключі API зберігаються виключно в <span className="text-[#ededed] font-medium">Windows Credential Manager</span> (OS Keyring) і ніколи не потрапляють у відкритому вигляді до бази даних або фронтенду.
            </span>
          </div>

          {status && (
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span>Запитів: <strong className="text-[#ededed]">{status.total_requests}</strong></span>
              <span>Токенів: <strong className="text-[#ededed]">{status.total_tokens.toLocaleString()}</strong></span>
              <span>Витрати: <strong className="text-[#ededed]">${status.total_cost_usd.toFixed(4)}</strong></span>
            </div>
          )}
        </div>
      </div>

      {/* Warning Notice about Paid Calls */}
      <div className="bg-[#18191c] border border-amber-500/20 rounded-xl p-4 flex items-start gap-3 text-xs">
        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-[#a0a3a9] leading-relaxed">
          <strong className="text-amber-300 font-medium">Попередження щодо тарифів:</strong> Кнопка «Перевірити підключення» або запуск аналітичних функцій відправляє запит до обраного провайдера (OpenAI, Anthropic, Gemini). Використовуються ваші власні API-ключі та діють тарифи відповідного сервісу. Детерміновані розрахунки в додатку залишаються 100% безкоштовними.
        </div>
      </div>

      {/* Connections List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#8a8d93]">
            Налаштовані підключення ({connections.length})
          </h4>
          <button
            onClick={loadData}
            className="text-xs text-[#8a8d93] hover:text-[#ededed] flex items-center gap-1 transition"
          >
            <RefreshCw className="w-3 h-3" />
            Оновити список
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-[#8a8d93] bg-[#141517] rounded-xl border border-[#26282c]">
            <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-400" />
            Завантаження списку підключень...
          </div>
        ) : connections.length === 0 ? (
          <div className="p-8 text-center bg-[#141517] rounded-xl border border-dashed border-[#2d3036] space-y-2">
            <Server className="w-8 h-8 text-[#555861] mx-auto" />
            <p className="text-xs font-medium text-[#ededed]">Підключень AI ще не створено</p>
            <p className="text-xs text-[#8a8d93] max-w-md mx-auto">
              Додайте підключення до OpenAI, Anthropic або Google Gemini для увімкнення розширеного AI-аналізу.
            </p>
            <button
              onClick={handleOpenAdd}
              className="mt-2 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Додати перше підключення
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {connections.map((conn) => {
              const isTesting = testingId === conn.id;
              const testInfo = testResult?.id === conn.id ? testResult.result : null;

              return (
                <div
                  key={conn.id}
                  data-testid={`ai-connection-card-${conn.id}`}
                  className={`bg-[#141517] border rounded-xl p-4 transition-all shadow-sm ${
                    conn.is_active
                      ? 'border-blue-500/40 ring-1 ring-blue-500/20'
                      : 'border-[#26282c] hover:border-[#35383e]'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-[#ededed]">{conn.name}</span>
                        
                        {conn.is_active ? (
                          <span
                            data-testid={`active-badge-${conn.id}`}
                            className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            АКТИВНЕ
                          </span>
                        ) : (
                          <button
                            data-testid={`activate-conn-${conn.id}`}
                            onClick={() => handleActivate(conn.id)}
                            className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 transition"
                          >
                            Зробити активним
                          </button>
                        )}

                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#1e2024] text-[#8a8d93] border border-[#2d3036]">
                          {conn.provider}
                        </span>

                        <span className="text-[11px] font-mono font-medium text-blue-400 bg-blue-500/5 px-2 py-0.5 rounded border border-blue-500/15">
                          {conn.model}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs text-[#8a8d93]">
                        {/* Key status */}
                        <div className="flex items-center gap-1.5">
                          <Key className="w-3.5 h-3.5 text-zinc-400" />
                          {conn.has_api_key ? (
                            <span className="text-zinc-300 font-mono text-[11px]">
                              {conn.masked_key} <span className="text-emerald-400 text-[10px]">(збережено)</span>
                            </span>
                          ) : (
                            <span className="text-amber-400 text-[11px]">Ключ не налаштовано</span>
                          )}
                        </div>

                        {/* Custom base URL */}
                        {conn.base_url && (
                          <div className="flex items-center gap-1 text-[11px] font-mono text-zinc-400">
                            <Server className="w-3 h-3" />
                            {conn.base_url}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        data-testid={`test-conn-${conn.id}`}
                        disabled={isTesting}
                        onClick={() => handleTestConnection(conn)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#1e2024] hover:bg-[#282b30] text-[#ededed] border border-[#2d3036] transition flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {isTesting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                        ) : (
                          <Zap className="w-3.5 h-3.5 text-amber-400" />
                        )}
                        <span>{isTesting ? 'Перевірка...' : 'Перевірити'}</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`edit-conn-${conn.id}`}
                        onClick={() => handleOpenEdit(conn)}
                        className="p-1.5 rounded-lg text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1e2024] transition border border-transparent hover:border-[#2d3036]"
                        title="Редагувати"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        data-testid={`delete-conn-${conn.id}`}
                        onClick={() => handleDelete(conn.id, conn.name)}
                        className="p-1.5 rounded-lg text-[#8a8d93] hover:text-rose-400 hover:bg-[#1e2024] transition border border-transparent hover:border-[#2d3036]"
                        title="Видалити"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Test Result Message Box */}
                  {testInfo && (
                    <div
                      data-testid={`test-result-${conn.id}`}
                      className={`mt-3 p-2.5 rounded-lg text-xs flex items-center justify-between border ${
                        testInfo.status === 'ok'
                          ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/20 text-rose-300'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {testInfo.status === 'ok' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        )}
                        <span>{testInfo.message}</span>
                      </div>
                      {testInfo.status === 'ok' && testInfo.latency_ms > 0 && (
                        <span className="font-mono text-[10px] text-emerald-400 shrink-0">
                          {testInfo.latency_ms} ms
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal: Add / Edit Connection */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#161719] border border-[#2d3036] rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5 animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-[#26282c]">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
                  <Key className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-[#ededed]">
                  {editingConn ? 'Редагувати підключення AI' : 'Нове підключення AI'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-[#8a8d93] hover:text-[#ededed] text-xs font-semibold px-2 py-1 rounded hover:bg-[#202226]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveConnection} className="space-y-4">
              {/* Name */}
              <div>
                <label className="block text-xs font-medium text-[#a0a3a9] mb-1">
                  Назва підключення *
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="наприклад, OpenAI Main або Claude Fast"
                  className="w-full bg-[#111213] border border-[#26282c] rounded-lg px-3 py-2 text-xs text-[#ededed] focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Provider */}
              <div>
                <label className="block text-xs font-medium text-[#a0a3a9] mb-1">
                  Провайдер AI *
                </label>
                <div className="relative">
                  <select
                    value={formProvider}
                    onChange={(e) => {
                      const p = e.target.value;
                      setFormProvider(p);
                      setModelsError(null);
                      const discovered = discoveredModels[p] || [];
                      if (discovered.length > 0) {
                        setFormModel(discovered[0].id);
                        setFormCustomModel(discovered[0].id);
                        setIsManualModelInput(false);
                      } else {
                        const presets = MODEL_PRESETS[p] || [];
                        if (presets.length > 0) {
                          setFormModel(presets[0].id);
                          setFormCustomModel(presets[0].id);
                          setIsManualModelInput(false);
                        } else {
                          // For providers without static presets (e.g. Gemini), default to manual/custom
                          setFormModel('custom');
                          setFormCustomModel('');
                          setIsManualModelInput(true);
                        }
                      }
                    }}
                    className="w-full appearance-none bg-[#111213] border border-[#26282c] rounded-lg pl-3 pr-8 py-2 text-xs text-[#ededed] focus:outline-none focus:border-blue-500 cursor-pointer"
                  >
                    <option value="openai" className="bg-[#121316] text-[#ededed]">OpenAI (GPT-4o, GPT-4o Mini)</option>
                    <option value="anthropic" className="bg-[#121316] text-[#ededed]">Anthropic (Claude 3.5 Sonnet / Haiku)</option>
                    <option value="gemini" className="bg-[#121316] text-[#ededed]">Google Gemini (Динамічний discovery через API)</option>
                    <option value="custom" className="bg-[#121316] text-[#ededed]">Custom (OpenAI-compatible / Ollama / Local)</option>
                    <option value="mock" className="bg-[#121316] text-[#ededed]">Mock Engine (Симуляція для тестів)</option>
                  </select>
                  <div className="pointer-events-none absolute right-2.5 inset-y-0 flex items-center text-[#71717a]">
                    <ChevronDown className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>

              {/* Model Selection */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-[#a0a3a9]">
                    Модель AI *
                  </label>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      data-testid="discover-models-modal-btn"
                      disabled={modelsLoading}
                      onClick={() => handleDiscoverModels()}
                      title="Отримати актуальний список моделей через API провайдера"
                      className="text-[11px] text-blue-400 hover:text-blue-300 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${modelsLoading ? 'animate-spin' : ''}`} />
                      <span>{modelsLoading ? 'Оновлення...' : 'Оновити список'}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="toggle-manual-model-btn"
                      onClick={() => {
                        const next = !isManualModelInput;
                        setIsManualModelInput(next);
                        if (next && !formCustomModel) {
                          setFormCustomModel(formModel !== 'custom' ? formModel : '');
                        }
                      }}
                      className="text-[11px] text-[#8a8d93] hover:text-[#ededed] underline transition-colors"
                    >
                      {isManualModelInput ? 'Вибрати зі списку' : 'Ввести Model ID вручну'}
                    </button>
                  </div>
                </div>

                {modelsError && (
                  <div className="mb-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <p className="font-semibold text-[11px]">Не вдалося оновити список моделей:</p>
                      <p className="text-[11px] opacity-90">{modelsError}</p>
                      <p className="text-[10px] text-[#8a8d93] mt-1">Ви можете ввести Model ID вручну нижче.</p>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  {!isManualModelInput ? (
                    <div className="relative">
                      <select
                        value={formModel}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === 'custom') {
                            setIsManualModelInput(true);
                            if (!formCustomModel) setFormCustomModel('');
                          } else {
                            setFormModel(val);
                            setFormCustomModel(val);
                          }
                        }}
                        className="w-full appearance-none bg-[#111213] border border-[#26282c] rounded-lg pl-3 pr-8 py-2 text-xs text-[#ededed] focus:outline-none focus:border-blue-500 font-mono cursor-pointer"
                      >
                        {(discoveredModels[formProvider] && discoveredModels[formProvider].length > 0) ? (
                          <>
                            <optgroup label="Доступні моделі провайдера (онлайн)" className="bg-[#121316] text-[#ededed]">
                              {discoveredModels[formProvider].map((m) => (
                                <option key={m.id} value={m.id} className="bg-[#121316] text-[#ededed]">
                                  {m.name !== m.id ? `${m.name} (${m.id})` : m.id}
                                </option>
                              ))}
                            </optgroup>
                          </>
                        ) : (MODEL_PRESETS[formProvider] && MODEL_PRESETS[formProvider].length > 0) ? (
                          <>
                            <optgroup label="Стандартні пресети" className="bg-[#121316] text-[#ededed]">
                              {MODEL_PRESETS[formProvider].map((preset) => (
                                <option key={preset.id} value={preset.id} className="bg-[#121316] text-[#ededed]">
                                  {preset.label}
                                </option>
                              ))}
                            </optgroup>
                          </>
                        ) : (
                          <option value="" disabled className="bg-[#121316] text-[#8a8d93]">-- Натисніть «Оновити список» або введіть Model ID вручну --</option>
                        )}
                        <option value="custom" className="bg-[#121316] text-[#ededed]">-- Інша модель (ввести вручну) --</option>
                      </select>
                      <div className="pointer-events-none absolute right-2.5 inset-y-0 flex items-center text-[#71717a]">
                        <ChevronDown className="w-3.5 h-3.5" />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <input
                        type="text"
                        required
                        value={formCustomModel}
                        onChange={(e) => {
                          setFormCustomModel(e.target.value);
                          setFormModel(e.target.value);
                        }}
                        placeholder="Введіть точний ідентифікатор моделі (наприклад, gemini-2.5-flash або gpt-4o)"
                        className="w-full bg-[#111213] border border-[#26282c] rounded-lg px-3 py-2 text-xs text-[#ededed] focus:outline-none focus:border-blue-500 font-mono"
                      />
                      <p className="mt-1 text-[11px] text-[#71747a]">
                        Зберігається точний ідентифікатор моделі для API-викликів.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* API Key */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-[#a0a3a9]">
                    API Ключ {editingConn ? '(залиште порожнім, щоб не змінювати)' : (formProvider === 'mock' ? '(опціонально для Mock)' : '*')}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="text-[11px] text-[#8a8d93] hover:text-[#ededed] flex items-center gap-1"
                  >
                    {showKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>{showKey ? 'Приховати' : 'Показати'}</span>
                  </button>
                </div>
                <input
                  type={showKey ? 'text' : 'password'}
                  required={!editingConn && formProvider !== 'mock'}
                  value={formApiKey}
                  onChange={(e) => setFormApiKey(e.target.value)}
                  placeholder={editingConn ? 'Введіть новий ключ для заміни...' : 'sk-...'}
                  className="w-full bg-[#111213] border border-[#26282c] rounded-lg px-3 py-2 text-xs font-mono text-[#ededed] focus:outline-none focus:border-blue-500"
                />
                <p className="text-[10px] text-[#8a8d93] mt-1">
                  Секрет буде зашифровано та збережено у вашому системному Windows Vault.
                </p>
              </div>

              {/* Custom Base URL */}
              <div>
                <label className="block text-xs font-medium text-[#a0a3a9] mb-1">
                  Custom Base URL <span className="text-[#8a8d93]">(опціонально для проксі або Ollama)</span>
                </label>
                <input
                  type="text"
                  value={formBaseUrl}
                  onChange={(e) => setFormBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1 або http://localhost:11434/v1"
                  className="w-full bg-[#111213] border border-[#26282c] rounded-lg px-3 py-2 text-xs text-[#ededed] font-mono focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Active Toggle */}
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="conn-is-active"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="rounded bg-[#111213] border-[#26282c] text-blue-600 focus:ring-0"
                />
                <label htmlFor="conn-is-active" className="text-xs text-[#ededed] cursor-pointer">
                  Зробити це підключення активним для всіх AI-модулів
                </label>
              </div>

              {/* Test probe in modal */}
              {modalTestResult && (
                <div className={`p-2.5 rounded-lg text-xs flex items-center justify-between border ${
                  modalTestResult.status === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/20 text-rose-300'
                }`}>
                  <div className="flex items-center gap-2">
                    {modalTestResult.status === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                    <span>{modalTestResult.message}</span>
                  </div>
                  {modalTestResult.latency_ms > 0 && (
                    <span className="font-mono text-[10px]">{modalTestResult.latency_ms} ms</span>
                  )}
                </div>
              )}

              {/* Modal Buttons */}
              <div className="flex items-center justify-between pt-3 border-t border-[#26282c]">
                <button
                  type="button"
                  data-testid="test-api-modal-btn"
                  disabled={modalTestLoading}
                  onClick={handleModalTest}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1e2024] hover:bg-[#282b30] text-[#ededed] border border-[#2d3036] transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  {modalTestLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                  ) : (
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  <span>{modalTestLoading ? 'Тестування...' : 'Перевірити API'}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1e2024] transition"
                  >
                    Скасувати
                  </button>
                  <button
                    type="submit"
                    disabled={formSubmitting}
                    className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 shadow-sm transition disabled:opacity-50"
                  >
                    {formSubmitting ? 'Збереження...' : (editingConn ? 'Оновити' : 'Зберегти')}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
