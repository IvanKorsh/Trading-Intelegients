import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RotateCcw,
  Shield,
  ArrowRight,
  Database,
  Sparkles,
  Image as ImageIcon,
  Maximize2,
  X,
  Check,
  ChevronDown,
} from 'lucide-react';
import {
  importApi,
  type UploadedFileResponse,
  type DryRunResponse,
  type DryRunRecordPreview,
  type ImportBatchSummary,
  type CommitImportResponse,
  type RollbackResponse,
} from '../../api/importBatch';
import { listInstruments, listStrategies } from '../../api/catalogs';
import { fetchAccounts } from '../../api/accounts';
import type { InstrumentCatalogItem, StrategyCatalogItem, Account } from '../../types/trade';

interface SchemaFieldDef {
  key: string;
  titleUk: string;
  descUk: string;
  required?: boolean;
}

interface SchemaGroupDef {
  groupId: string;
  titleUk: string;
  descUk: string;
  fields: SchemaFieldDef[];
}

const SCHEMA_GROUPS: SchemaGroupDef[] = [
  {
    groupId: 'core',
    titleUk: "1. Основні дані угоди",
    descUk: "Ключові параметри ідентифікації інструменту та часу відкриття/закриття угоди",
    fields: [
      { key: 'symbol', titleUk: 'Торговий інструмент (актив / тікер)', descUk: 'Тікер активу: EURUSD, XAUUSD, NAS100, BTCUSD тощо', required: true },
      { key: 'direction', titleUk: 'Напрямок позиції', descUk: 'Long (Buy / Купівля) або Short (Sell / Продаж)' },
      { key: 'entry_date', titleUk: 'Дата відкриття (входу)', descUk: 'РРРР-ММ-ДД або ДД.ММ.РРРР' },
      { key: 'entry_time', titleUk: 'Час відкриття', descUk: 'Час виконання входу (наприклад, 14:30:00)' },
      { key: 'exit_date', titleUk: 'Дата закриття (виходу)', descUk: 'Дата фіксації або виходу з позиції' },
      { key: 'exit_time', titleUk: 'Час закриття', descUk: 'Час закриття позиції' },
      { key: 'account_name', titleUk: 'Торговий рахунок', descUk: 'Назва або ID рахунку (FundingPips, KeyFunding тощо)' },
    ],
  },
  {
    groupId: 'pricing',
    titleUk: "2. Цінові рівні та обсяг",
    descUk: "Рівні цін входу, виходу, захисних ордерів та обсяг позиції",
    fields: [
      { key: 'entry_price', titleUk: 'Ціна входу', descUk: 'Фактична ціна відкриття позиції' },
      { key: 'exit_price', titleUk: 'Ціна виходу', descUk: 'Фактична ціна закриття позиції' },
      { key: 'stop_loss', titleUk: 'Stop Loss (SL)', descUk: 'Рівень захисного стоп-лосу' },
      { key: 'take_profit', titleUk: 'Take Profit (TP)', descUk: 'Рівень цільового тейк-профіту' },
      { key: 'quantity', titleUk: 'Обсяг (лоти / контракти)', descUk: 'Розмір позиції' },
    ],
  },
  {
    groupId: 'financials',
    titleUk: "3. Результати та метрики ризику",
    descUk: "Фактичний результат у R, фінансовий PnL та параметри ризик-менеджменту",
    fields: [
      { key: 'result', titleUk: 'Результат угоди', descUk: 'Win, Lose, BE (Break-Even), Missed' },
      { key: 'realized_r', titleUk: 'Фактичний результат (R)', descUk: 'Кратність ризику (+2.5R, -1.0R, 0.0R)' },
      { key: 'pnl', titleUk: 'Чистий PnL ($)', descUk: 'Фінансовий результат у валюті депозиту' },
      { key: 'planned_rr', titleUk: 'Запланований R:R', descUk: 'Планове співвідношення ризику до прибутку' },
      { key: 'risk_pct', titleUk: 'Ризик на угоду (%)', descUk: 'Відсоток від балансу (наприклад, 0.5%, 1.0%)' },
    ],
  },
  {
    groupId: 'notes',
    titleUk: "4. Стратегія, аналіз та коментарі",
    descUk: "Сетапи, фактори контексту, нотатки аналізу та виходу",
    fields: [
      { key: 'strategy_name', titleUk: 'Стратегія / Сетап', descUk: 'Назва торгової моделі або сетапу' },
      { key: 'setup_factors', titleUk: 'Фактори сетапу (теги)', descUk: 'Конфлюенси: FVG, Liquidity Sweep, OB, MSB тощо' },
      { key: 'shared_analysis_notes', titleUk: 'Аналіз ринку та сетапу', descUk: 'Передумови входу, HTF контекст (Trading Idea)' },
      { key: 'management_notes', titleUk: 'Нотатки менеджменту', descUk: 'Супровід позиції, часткові закриття, перенос SL' },
      { key: 'exit_notes', titleUk: 'Коментар щодо закриття', descUk: 'Причини виходу, дисципліна, помилки' },
      { key: 'notes', titleUk: 'Загальні нотатки', descUk: 'Додатковий опис, психологія, рефлексія' },
    ],
  },
  {
    groupId: 'legacy',
    titleUk: "5. Вкладення та резервні поля",
    descUk: "Резервне зіставлення скриншотів для архівів без вбудованого маніфесту",
    fields: [
      { key: 'screenshot', titleUk: 'Скриншот угоди (резервне)', descUk: 'Зіставлення з колонок CSV за назвою файлу' },
    ],
  },
];

const formatBytes = (bytes: number): string => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
};

export const ImportView: React.FC = () => {
  const { t, i18n } = useTranslation(['import', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');
  const [activeStep, setActiveStep] = useState<'upload' | 'mapping' | 'preview' | 'history'>('upload');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Upload State
  const [file, setFile] = useState<File | null>(null);
  const [uploadData, setUploadData] = useState<UploadedFileResponse | null>(null);

  // Mapping State
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [fieldDescriptions, setFieldDescriptions] = useState<Record<string, string>>({});
  const [confidence, setConfidence] = useState<Record<string, number>>({});
  const [unmappedCols, setUnmappedCols] = useState<string[]>([]);
  const [aiReasoning, setAiReasoning] = useState<string | null>(null);

  // Catalogs for defaults
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [strategies, setStrategies] = useState<StrategyCatalogItem[]>([]);
  const [instruments, setInstruments] = useState<InstrumentCatalogItem[]>([]);

  // Default selections
  const [defaultAccountId, setDefaultAccountId] = useState<number | undefined>(undefined);
  const [defaultStrategyId, setDefaultStrategyId] = useState<number | undefined>(undefined);
  const [defaultInstrumentId, setDefaultInstrumentId] = useState<number | undefined>(undefined);
  const [conflictResolution, setConflictResolution] = useState<'skip' | 'import_as_new'>('skip');
  const [accountMapping, setAccountMapping] = useState<Record<string, number | null>>({});
  const [confirmNewAccounts, setConfirmNewAccounts] = useState(false);

  // Dry Run State
  const [dryRunData, setDryRunData] = useState<DryRunResponse | null>(null);

  // Attachment Mapper State
  const [selectedTradeForAttachments, setSelectedTradeForAttachments] = useState<DryRunRecordPreview | null>(null);
  const [attachmentDecisions, setAttachmentDecisions] = useState<
    Record<string, { relative_path: string; category: string; include: boolean }[]>
  >({});
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  // Commit / History State
  const [batches, setBatches] = useState<ImportBatchSummary[]>([]);
  const [selectedBatchForRollback, setSelectedBatchForRollback] = useState<ImportBatchSummary | null>(null);
  const [rollbackLoading, setRollbackLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load catalogs on mount
  useEffect(() => {
    loadCatalogs();
    loadBatches();
  }, []);

  const loadCatalogs = async () => {
    try {
      const [accs, strats, insts] = await Promise.all([
        fetchAccounts(),
        listStrategies({ active_only: false }),
        listInstruments({ active_only: false }),
      ]);
      setAccounts(accs);
      setStrategies(strats);
      setInstruments(insts);
    } catch (e) {
      console.error('Failed to load catalogs:', e);
    }
  };

  const loadBatches = async () => {
    try {
      const data = await importApi.getBatches();
      setBatches(data);
    } catch (e) {
      console.error('Failed to load import batches:', e);
    }
  };

  // Step 1: Upload File
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setErrorMsg(null);
    }
  };

  const handleUploadSubmit = async () => {
    if (!file) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await importApi.uploadFile(file);
      setUploadData(res);

      // Auto-request mapping suggestions
      const mapRes = await importApi.suggestMapping({
        columns: res.columns,
        sample_rows: res.preview_rows,
        use_ai: true,
      });

      setMapping(mapRes.mapping);
      setConfidence(mapRes.confidence);
      setFieldDescriptions(mapRes.field_descriptions);
      setUnmappedCols(mapRes.unmapped_columns);
      setAiReasoning(mapRes.ai_reasoning || null);

      setActiveStep('mapping');
    } catch (err: any) {
      setErrorMsg(err.message || 'Помилка завантаження файлу.');
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Dry Run Validation
  const handleDryRun = async (overrideAccountMapping?: Record<string, number | null>) => {
    if (!uploadData) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const activeAccMapping = overrideAccountMapping || accountMapping;
      const res = await importApi.dryRun({
        file_token: uploadData.file_token,
        mapping,
        default_account_id: defaultAccountId,
        default_strategy_id: defaultStrategyId,
        default_instrument_id: defaultInstrumentId,
        conflict_resolution: conflictResolution,
        account_mapping: Object.keys(activeAccMapping).length > 0 ? activeAccMapping : undefined,
      });
      setDryRunData(res);

      // Auto-populate accountMapping with candidates if not already configured
      setAccountMapping((prev) => {
        const next = { ...prev };
        if (res.summary.account_breakdown) {
          for (const [srcName, stat] of Object.entries(res.summary.account_breakdown)) {
            if (next[srcName] === undefined) {
              next[srcName] = stat.target_account_id ?? stat.matched_candidate_id ?? null;
            }
          }
        }
        return next;
      });

      // Initialize attachment decisions from dry-run preview records
      const initialDecisions: Record<string, { relative_path: string; category: string; include: boolean }[]> = {};
      for (const r of res.preview_records) {
        if (r.attachments && r.attachments.length > 0) {
          const key = r.source_record_id || `row_${r.row_index}`;
          initialDecisions[key] = r.attachments.map((att) => ({
            relative_path: att.relative_path,
            category: att.category,
            // Automatically include matched items; keep needs_manual_review unselected by default for safety
            include: att.link_status === 'matched',
          }));
        }
      }
      setAttachmentDecisions(initialDecisions);

      setActiveStep('preview');
    } catch (err: any) {
      setErrorMsg(err.message || 'Помилка валідації Dry Run.');
    } finally {
      setLoading(false);
    }
  };

  // Helper to update decisions for a single attachment
  const handleAttachmentDecisionChange = (
    tradeKey: string,
    relativePath: string,
    updates: Partial<{ category: string; include: boolean }>
  ) => {
    setAttachmentDecisions((prev) => {
      const currentList = prev[tradeKey] || [];
      const updatedList = currentList.map((item) => {
        if (item.relative_path === relativePath) {
          return { ...item, ...updates };
        }
        return item;
      });
      return { ...prev, [tradeKey]: updatedList };
    });
  };

  // Step 3: Commit Import
  const handleCommit = async () => {
    if (!uploadData) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res: CommitImportResponse = await importApi.commit({
        file_token: uploadData.file_token,
        mapping,
        batch_name: `Import_${uploadData.original_filename}`,
        default_account_id: defaultAccountId,
        default_strategy_id: defaultStrategyId,
        default_instrument_id: defaultInstrumentId,
        conflict_resolution: conflictResolution,
        attachment_decisions: attachmentDecisions,
        account_mapping: Object.keys(accountMapping).length > 0 ? accountMapping : undefined,
      });
      setSuccessMsg(
        `Імпорт успішно завершено: імпортовано ${res.imported_executions} угод, збережено ${res.imported_attachments} вкладень. Резервну копію створено.`
      );
      await loadBatches();
      setActiveStep('history');
      // Reset staging
      setUploadData(null);
      setDryRunData(null);
      setFile(null);
      setAttachmentDecisions({});
    } catch (err: any) {
      setErrorMsg(err.message || 'Помилка виконання імпорту.');
    } finally {
      setLoading(false);
    }
  };

  // Step 4: Rollback
  const handleRollbackConfirm = async () => {
    if (!selectedBatchForRollback) return;
    setRollbackLoading(true);
    setErrorMsg(null);
    try {
      const res: RollbackResponse = await importApi.rollbackBatch(selectedBatchForRollback.id);
      setSuccessMsg(res.message);
      setSelectedBatchForRollback(null);
      await loadBatches();
    } catch (err: any) {
      setErrorMsg(err.message || 'Помилка відкату імпорту.');
    } finally {
      setRollbackLoading(false);
    }
  };

  // Collect configured schema keys to identify extra unmapped fields
  const configuredSchemaKeys = new Set(SCHEMA_GROUPS.flatMap((g) => g.fields.map((f) => f.key)));
  const extraDetectedKeys = Object.keys(fieldDescriptions).filter((k) => !configuredSchemaKeys.has(k));

  const hasNewAccounts = Boolean(
    dryRunData?.summary.account_breakdown &&
      Object.entries(dryRunData.summary.account_breakdown).some(([rawName, stat]) => {
        const currentSelectedId =
          accountMapping[rawName] !== undefined
            ? accountMapping[rawName]
            : (stat.target_account_id ?? stat.matched_candidate_id ?? null);
        return currentSelectedId === null || currentSelectedId === 0;
      })
  );

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#26282c] gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-wide text-[#ededed]">Historical Trade Import</h1>
            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] text-[#8a8d93]">
              AI Attachment Engine
            </span>
          </div>
          <p className="text-xs text-[#8a8d93] mt-0.5">
            Безпечний імпорт зовнішніх торгових журналів із прив'язкою скриншотів, українською розміткою та миттєвим відкатом.
          </p>
        </div>

        {/* Step Navigation Tabs */}
        <div className="flex items-center gap-1 bg-[#141517] p-1 rounded-lg border border-[#26282c]">
          <button
            data-testid="tab-step-upload"
            onClick={() => setActiveStep('upload')}
            className={`px-3 py-1 text-xs rounded font-medium transition cursor-pointer ${
              activeStep === 'upload' ? 'bg-[#222428] text-[#ededed] shadow-sm' : 'text-[#8a8d93] hover:text-[#ededed]'
            }`}
          >
            1. {t('import:tabs.upload')}
          </button>
          <button
            data-testid="tab-step-mapping"
            disabled={!uploadData}
            onClick={() => setActiveStep('mapping')}
            className={`px-3 py-1 text-xs rounded font-medium transition cursor-pointer ${
              activeStep === 'mapping'
                ? 'bg-[#222428] text-[#ededed] shadow-sm'
                : uploadData
                ? 'text-[#8a8d93] hover:text-[#ededed]'
                : 'text-[#44464c] cursor-not-allowed'
            }`}
          >
            2. {t('import:tabs.schema')}
          </button>
          <button
            data-testid="tab-step-preview"
            disabled={!dryRunData}
            onClick={() => setActiveStep('preview')}
            className={`px-3 py-1 text-xs rounded font-medium transition cursor-pointer ${
              activeStep === 'preview'
                ? 'bg-[#222428] text-[#ededed] shadow-sm'
                : dryRunData
                ? 'text-[#8a8d93] hover:text-[#ededed]'
                : 'text-[#44464c] cursor-not-allowed'
            }`}
          >
            3. {t('import:tabs.dry_run')}
          </button>
          <button
            data-testid="tab-step-history"
            onClick={() => setActiveStep('history')}
            className={`px-3 py-1 text-xs rounded font-medium transition cursor-pointer ${
              activeStep === 'history' ? 'bg-[#222428] text-[#ededed] shadow-sm' : 'text-[#8a8d93] hover:text-[#ededed]'
            }`}
          >
            4. {t('import:tabs.history')}
          </button>
        </div>
      </div>

      {/* Global Alerts */}
      {errorMsg && (
        <div className="mt-4 p-3 rounded-md bg-[#2d1214] border border-[#ef4444]/40 text-[#fca5a5] text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <XCircle className="w-4 h-4 text-[#ef4444] shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-[#8a8d93] hover:text-[#ededed] ml-3 text-sm">
            ✕
          </button>
        </div>
      )}

      {successMsg && (
        <div className="mt-4 p-3 rounded-md bg-[#102a1e] border border-[#10b981]/40 text-[#a7f3d0] text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#10b981] shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-[#8a8d93] hover:text-[#ededed] ml-3 text-sm">
            ✕
          </button>
        </div>
      )}

      {/* STEP 1: UPLOAD */}
      {activeStep === 'upload' && (
        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-[#121316] border border-[#26282c] rounded-lg p-6">
              <h2 className="text-sm font-semibold text-[#ededed] mb-1">Вибір файлу історичного журналу</h2>
              <p className="text-xs text-[#8a8d93] mb-4">
                Завантажте експортований файл журналу. Підтримуються формати: CSV (розділювачі кома/крапка з комою,
                UTF-8/Windows-1251), XLSX, JSON, ZIP (з вкладеннями та скриншотами) та PDF.
              </p>

              {/* Drag & Drop Area */}
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-[#2b2d33] hover:border-[#3e4147] rounded-lg p-8 text-center cursor-pointer transition bg-[#16171a]/50 hover:bg-[#16171a]"
              >
                <input
                  data-testid="import-file-input"
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept=".csv,.xlsx,.json,.zip,.pdf"
                  className="hidden"
                />
                <UploadCloud className="w-10 h-10 text-[#8a8d93] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#ededed]">
                  {file ? file.name : 'Натисніть або перетягніть файл журналу сюди'}
                </p>
                <p className="text-xs text-[#8a8d93] mt-1">
                  {file ? `${(file.size / 1024).toFixed(1)} KB` : 'CSV, XLSX, JSON, ZIP (до 1 000 файлів та 50 MB)'}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#8a8d93]">Формати:</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] text-[#ededed]">
                    CSV
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] text-[#ededed]">
                    XLSX
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] text-[#ededed]">
                    JSON
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] text-[#ededed]">
                    ZIP (зі скриншотами)
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] text-[#ededed]">
                    PDF
                  </span>
                </div>

                <button
                  data-testid="inspect-mapping-btn"
                  disabled={!file || loading}
                  onClick={handleUploadSubmit}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[#ededed] text-[#0d0e10] hover:bg-white rounded-md text-xs font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {loading ? 'Аналіз структури файлу...' : 'Перейти до розмітки колонок'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Security & Architecture Guarantees */}
            <div className="space-y-4">
              <div className="bg-[#121316] border border-[#26282c] rounded-lg p-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#ededed] mb-2">
                  <Shield className="w-4 h-4 text-[#10b981]" />
                  Гарантії безпеки та цілісності даних
                </div>
                <ul className="text-[11px] text-[#8a8d93] space-y-2 leading-relaxed">
                  <li className="flex items-start gap-1.5">
                    <span className="text-[#10b981] font-bold">✓</span>
                    <span>
                      <strong className="text-[#ededed]">Автоматичний Pre-Backup:</strong> Знімок SQLite створюється перед
                      будь-яким збереженням із перевіркою PRAGMA integrity_check.
                    </span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="text-[#10b981] font-bold">✓</span>
                    <span>
                      <strong className="text-[#ededed]">Захист ZIP від атак:</strong> Підтримка до 1 000 файлів та 100 MB у розпакованому вигляді, захист від Path Traversal.
                    </span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="text-[#10b981] font-bold">✓</span>
                    <span>
                      <strong className="text-[#ededed]">Безпечний відкат (Rollback):</strong> Угоди, що були змінені або
                      перевірені вручну після імпорту, захищені від випадкового видалення.
                    </span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="text-[#10b981] font-bold">✓</span>
                    <span>
                      <strong className="text-[#ededed]">Збереження Zero R аномалій:</strong> Угоди з Realized R = 0.0 та результатом Lose/Win імпортуються точно як в оригіналі.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="bg-[#121316] border border-[#26282c] rounded-lg p-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#ededed] mb-1">
                  <Database className="w-4 h-4 text-[#3b82f6]" />
                  Збереження вихідних даних
                </div>
                <p className="text-[11px] text-[#8a8d93] leading-relaxed">
                  Усі незіставлені колонки та специфічні поля Notion надійно зберігаються у вихідному raw JSON для кожної угоди без жодної втрати інформації.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: SCHEMA MAPPING */}
      {activeStep === 'mapping' && uploadData && (
        <div className="mt-6 space-y-6">
          {/* File Overview Bar */}
          <div className="bg-[#121316] border border-[#26282c] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="p-2.5 rounded-md bg-[#1c1d20] border border-[#26282c]">
                <FileSpreadsheet className="w-5 h-5 text-[#ededed]" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#ededed]">{uploadData.original_filename}</p>
                <div className="flex items-center gap-2 mt-0.5 text-xs text-[#8a8d93]">
                  <span>
                    Формат: <strong className="text-[#ededed] uppercase">{uploadData.detected_format}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Рядків у файлі: <strong className="text-[#ededed]">{uploadData.total_rows}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Знайдено зображень: <strong className="text-[#ededed]">{uploadData.extracted_images_count}</strong>
                  </span>
                </div>
              </div>
            </div>

            {aiReasoning && (
              <div className="flex items-center gap-2 bg-[#17191d] border border-[#2b2d33] px-3 py-1.5 rounded-md text-xs text-[#8a8d93] max-w-md">
                <Sparkles className="w-4 h-4 text-[#f59e0b] shrink-0" />
                <span className="truncate">{aiReasoning}</span>
              </div>
            )}
          </div>

          {/* Attachment Mapper Status Banner */}
          {uploadData.extracted_images_count > 0 && (
            <div className="p-3 bg-[#112338] border border-[#3b82f6]/40 rounded-lg text-xs text-[#bfdbfe] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ImageIcon className="w-4 h-4 text-[#60a5fa] shrink-0" />
                <div>
                  <span className="font-semibold text-white">Attachment Mapper активний:</span>{' '}
                  <span>
                    В архіві виявлено <strong className="text-white font-mono">{uploadData.extracted_images_count}</strong> зображень.
                    Система автоматично пов'язує до 4+ скриншотів на угоду (аналіз ринку Trading Idea та виконання/вихід Execution).
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1e3a5f] border border-[#3b82f6]/40 text-[#93c5fd]">
                Multi-image Mode
              </span>
            </div>
          )}

          {/* Warnings from Parser */}
          {uploadData.warnings && uploadData.warnings.length > 0 && (
            <div className="p-3 bg-[#241a0d] border border-[#f59e0b]/40 rounded-md text-xs text-[#fde68a] space-y-1">
              {uploadData.warnings.map((w, idx) => (
                <div key={idx} className="flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#f59e0b] shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Mapping Grid & Options */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-5">
              {/* Render grouped schema fields in clear Ukrainian terminology */}
              {SCHEMA_GROUPS.map((group) => (
                <div key={group.groupId} className="bg-[#121316] border border-[#26282c] rounded-lg p-5">
                  <div className="border-b border-[#26282c] pb-2 mb-3">
                    <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">{group.titleUk}</h3>
                    <p className="text-[11px] text-[#8a8d93] mt-0.5">{group.descUk}</p>
                  </div>

                  <div className="space-y-3">
                    {group.fields.map((f) => {
                      const currentMapped = mapping[f.key] || '';
                      const conf = confidence[f.key];
                      return (
                        <div
                          key={f.key}
                          className="flex flex-col sm:flex-row sm:items-center justify-between p-2.5 rounded bg-[#16171a] border border-[#26282c] gap-2"
                        >
                          <div className="sm:w-1/2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-medium text-[#ededed]">{f.titleUk}</span>
                              <code className="text-[10px] text-[#8a8d93] bg-[#1c1d20] px-1 py-0.5 rounded border border-[#2b2d33] font-mono">
                                {f.key}
                              </code>
                              {conf !== undefined && conf > 0 && (
                                <span
                                  className={`text-[10px] font-mono px-1 rounded ${
                                    conf > 0.8
                                      ? 'bg-[#102a1e] text-[#a7f3d0] border border-[#10b981]/30'
                                      : 'bg-[#2b220d] text-[#fde68a] border border-[#f59e0b]/30'
                                  }`}
                                >
                                  {(conf * 100).toFixed(0)}% збіг
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#8a8d93] mt-0.5">{f.descUk}</p>
                          </div>

                          <div className="sm:w-1/2 flex items-center justify-end relative">
                            <select
                              value={currentMapped}
                              onChange={(e) => {
                                const val = e.target.value;
                                setMapping((prev) => {
                                  const next = { ...prev };
                                  if (val) {
                                    next[f.key] = val;
                                  } else {
                                    delete next[f.key];
                                  }
                                  return next;
                                });
                              }}
                              className="w-full appearance-none bg-[#1c1d20] border border-[#2b2d33] focus:border-[#3e4147] rounded pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] outline-none cursor-pointer"
                            >
                              <option value="" className="bg-[#121316] text-[#ededed]">-- Не зіставляти / Пропустити --</option>
                              {uploadData.columns.map((col) => (
                                <option key={col} value={col} className="bg-[#121316] text-[#ededed]">
                                  {col}
                                </option>
                              ))}
                            </select>
                            <div className="pointer-events-none absolute right-2 flex items-center text-[#71717a]">
                              <ChevronDown className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Extra detected fields from AI/backend not in primary groups */}
              {extraDetectedKeys.length > 0 && (
                <div className="bg-[#121316] border border-[#26282c] rounded-lg p-5">
                  <div className="border-b border-[#26282c] pb-2 mb-3">
                    <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
                      Додаткові виявлені поля
                    </h3>
                    <p className="text-[11px] text-[#8a8d93] mt-0.5">
                      Додаткові параметри, запропоновані автоматичним аналізом
                    </p>
                  </div>

                  <div className="space-y-3">
                    {extraDetectedKeys.map((key) => {
                      const currentMapped = mapping[key] || '';
                      const conf = confidence[key];
                      const desc = fieldDescriptions[key] || '';
                      return (
                        <div
                          key={key}
                          className="flex flex-col sm:flex-row sm:items-center justify-between p-2.5 rounded bg-[#16171a] border border-[#26282c] gap-2"
                        >
                          <div className="sm:w-1/2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <code className="text-xs text-[#ededed] bg-[#1c1d20] px-1 py-0.5 rounded border border-[#2b2d33] font-mono">
                                {key}
                              </code>
                              {conf !== undefined && conf > 0 && (
                                <span className="text-[10px] font-mono px-1 rounded bg-[#102a1e] text-[#a7f3d0] border border-[#10b981]/30">
                                  {(conf * 100).toFixed(0)}%
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#8a8d93] mt-0.5">{desc}</p>
                          </div>

                          <div className="sm:w-1/2 flex items-center justify-end relative">
                            <select
                              value={currentMapped}
                              onChange={(e) => {
                                const val = e.target.value;
                                setMapping((prev) => {
                                  const next = { ...prev };
                                  if (val) {
                                    next[key] = val;
                                  } else {
                                    delete next[key];
                                  }
                                  return next;
                                });
                              }}
                              className="w-full appearance-none bg-[#1c1d20] border border-[#2b2d33] focus:border-[#3e4147] rounded pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] outline-none cursor-pointer"
                            >
                              <option value="" className="bg-[#121316] text-[#ededed]">-- Не зіставляти --</option>
                              {uploadData.columns.map((col) => (
                                <option key={col} value={col} className="bg-[#121316] text-[#ededed]">
                                  {col}
                                </option>
                              ))}
                            </select>
                            <div className="pointer-events-none absolute right-2 flex items-center text-[#71717a]">
                              <ChevronDown className="w-3.5 h-3.5" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Catalog Defaults & Duplicate Handling Sidebar */}
            <div className="space-y-4">
              <div className="bg-[#121316] border border-[#26282c] rounded-lg p-5 space-y-4">
                <h3 className="text-xs font-semibold text-[#ededed]">Значення за замовчуванням (Catalog Defaults)</h3>
                <p className="text-[11px] text-[#8a8d93]">
                  Використовуються, якщо рядок журналу не містить рахунку, стратегії або інструменту.
                </p>

                <div>
                  <label className="text-[11px] text-[#8a8d93] block mb-1">Рахунок за замовчуванням</label>
                  <div className="relative">
                    <select
                      value={defaultAccountId ?? ''}
                      onChange={(e) => setDefaultAccountId(e.target.value ? Number(e.target.value) : undefined)}
                      className="w-full appearance-none bg-[#1c1d20] border border-[#2b2d33] rounded pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] outline-none cursor-pointer"
                    >
                      <option value="" className="bg-[#121316] text-[#ededed]">-- Автовизначення / Створити за потреби --</option>
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id} className="bg-[#121316] text-[#ededed]">
                          {acc.name} ({acc.provider})
                        </option>
                      ))}
                    </select>
                    <div className="pointer-events-none absolute right-2 inset-y-0 flex items-center text-[#71717a]">
                      <ChevronDown className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] text-[#8a8d93] block mb-1">Стратегія за замовчуванням</label>
                  <div className="relative">
                    <select
                      value={defaultStrategyId ?? ''}
                      onChange={(e) => setDefaultStrategyId(e.target.value ? Number(e.target.value) : undefined)}
                      className="w-full appearance-none bg-[#1c1d20] border border-[#2b2d33] rounded pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] outline-none cursor-pointer"
                    >
                      <option value="" className="bg-[#121316] text-[#ededed]">-- Без прив'язки / Автовизначення --</option>
                      {strategies.map((st) => (
                        <option key={st.id} value={st.id} className="bg-[#121316] text-[#ededed]">
                          {st.name}
                        </option>
                      ))}
                    </select>
                    <div className="pointer-events-none absolute right-2 inset-y-0 flex items-center text-[#71717a]">
                      <ChevronDown className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] text-[#8a8d93] block mb-1">Інструмент за замовчуванням</label>
                  <div className="relative">
                    <select
                      value={defaultInstrumentId ?? ''}
                      onChange={(e) => setDefaultInstrumentId(e.target.value ? Number(e.target.value) : undefined)}
                      className="w-full appearance-none bg-[#1c1d20] border border-[#2b2d33] rounded pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] outline-none cursor-pointer"
                    >
                      <option value="" className="bg-[#121316] text-[#ededed]">-- Створити з назви тікера --</option>
                      {instruments.map((inst) => (
                        <option key={inst.id} value={inst.id} className="bg-[#121316] text-[#ededed]">
                          {inst.symbol} ({inst.category})
                        </option>
                      ))}
                    </select>
                    <div className="pointer-events-none absolute right-2 inset-y-0 flex items-center text-[#71717a]">
                      <ChevronDown className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#26282c]">
                  <label className="text-[11px] text-[#8a8d93] block mb-1">Обробка дублікатів</label>
                  <div className="flex items-center gap-2 mt-1">
                    <button
                      onClick={() => setConflictResolution('skip')}
                      className={`flex-1 py-1 text-xs rounded border transition ${
                        conflictResolution === 'skip'
                          ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed]'
                          : 'bg-transparent border-[#26282c] text-[#8a8d93]'
                      }`}
                    >
                      Пропускати дублікати
                    </button>
                    <button
                      onClick={() => setConflictResolution('import_as_new')}
                      className={`flex-1 py-1 text-xs rounded border transition ${
                        conflictResolution === 'import_as_new'
                          ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed]'
                          : 'bg-transparent border-[#26282c] text-[#8a8d93]'
                      }`}
                    >
                      Імпортувати всі
                    </button>
                  </div>
                </div>
              </div>

              {unmappedCols.length > 0 && (
                <div className="bg-[#121316] border border-[#26282c] rounded-lg p-5">
                  <h4 className="text-xs font-semibold text-[#8a8d93] mb-1">
                    Незв'язані колонки (зберігаються у raw JSON)
                  </h4>
                  <div className="flex flex-wrap gap-1 mt-2">
                    {unmappedCols.map((c) => (
                      <span
                        key={c}
                        className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1c1d20] text-[#8a8d93] border border-[#26282c]"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Action Footer */}
          <div className="flex items-center justify-between pt-4 border-t border-[#26282c]">
            <button
              onClick={() => setActiveStep('upload')}
              className="px-4 py-2 border border-[#2b2d33] hover:bg-[#16171a] text-[#8a8d93] hover:text-[#ededed] rounded-md text-xs transition"
            >
              ← Назад до завантаження
            </button>
            <button
              data-testid="run-dry-run-btn"
              disabled={loading}
              onClick={() => handleDryRun()}
              className="flex items-center gap-1.5 px-5 py-2 bg-[#ededed] text-[#0d0e10] hover:bg-white rounded-md text-xs font-semibold transition disabled:opacity-40"
            >
              {loading ? 'Перевірка та зіставлення вкладень...' : 'Запустити валідацію (Dry Run)'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: DRY RUN PREVIEW & ATTACHMENT INSPECTION */}
      {activeStep === 'preview' && dryRunData && (
        <div className="mt-6 space-y-6">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-[#121316] border border-[#26282c] rounded-lg p-3">
              <span className="text-[11px] text-[#8a8d93] block">Всього рядків</span>
              <span className="text-base font-semibold text-[#ededed] font-mono">{dryRunData.summary.total_rows}</span>
            </div>
            <div className="bg-[#121316] border border-[#26282c] rounded-lg p-3">
              <span className="text-[11px] text-[#10b981] block">Валідні угоди</span>
              <span className="text-base font-semibold text-[#10b981] font-mono">{dryRunData.summary.valid_rows}</span>
            </div>
            <div className="bg-[#121316] border border-[#26282c] rounded-lg p-3">
              <span className="text-[11px] text-[#f59e0b] block">Попередження</span>
              <span className="text-base font-semibold text-[#f59e0b] font-mono">{dryRunData.summary.warning_rows}</span>
            </div>
            <div className="bg-[#121316] border border-[#26282c] rounded-lg p-3">
              <span className="text-[11px] text-[#ef4444] block">Помилки</span>
              <span className="text-base font-semibold text-[#ef4444] font-mono">{dryRunData.summary.error_rows}</span>
            </div>
            <div className="bg-[#121316] border border-[#26282c] rounded-lg p-3">
              <span className="text-[11px] text-[#8a8d93] block">Дублікати</span>
              <span className="text-base font-semibold text-[#ededed] font-mono">
                {dryRunData.summary.duplicate_rows}
              </span>
            </div>
            <div className="bg-[#121316] border border-[#26282c] rounded-lg p-3">
              <span className="text-[11px] text-[#8a8d93] block">Чистий PnL</span>
              <span
                className={`text-base font-semibold font-mono ${
                  dryRunData.summary.total_pnl >= 0 ? 'text-[#10b981]' : 'text-[#ef4444]'
                }`}
              >
                ${dryRunData.summary.total_pnl.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Attachment Metrics Cards */}
          {(dryRunData.summary.total_attachments_found ?? 0) > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[#101924] border border-[#3b82f6]/30 rounded-lg p-3">
                <span className="text-[11px] text-[#93c5fd] block">Всього знайдено вкладень</span>
                <span className="text-base font-semibold text-[#60a5fa] font-mono">
                  {dryRunData.summary.total_attachments_found ?? 0}
                </span>
              </div>
              <div className="bg-[#102419] border border-[#10b981]/30 rounded-lg p-3">
                <span className="text-[11px] text-[#a7f3d0] block">Прив'язано до угод</span>
                <span className="text-base font-semibold text-[#34d399] font-mono">
                  {dryRunData.summary.total_attachments_mapped ?? 0}
                </span>
              </div>
              <div className="bg-[#241a0d] border border-[#f59e0b]/30 rounded-lg p-3">
                <span className="text-[11px] text-[#fde68a] block">Потребують перевірки</span>
                <span className="text-base font-semibold text-[#fbbf24] font-mono">
                  {dryRunData.summary.attachments_need_review ?? 0}
                </span>
              </div>
              <div className="bg-[#1c1d20] border border-[#26282c] rounded-lg p-3">
                <span className="text-[11px] text-[#8a8d93] block">Без прив'язки (нераспределені)</span>
                <span className="text-base font-semibold text-[#8a8d93] font-mono">
                  {dryRunData.summary.attachments_unimportable ?? 0}
                </span>
              </div>
            </div>
          )}

          {/* Anomaly Notice Banner */}
          {dryRunData.summary.zero_r_anomalies > 0 && (
            <div className="p-3 bg-[#241a0d] border border-[#f59e0b]/40 rounded-md text-xs text-[#fde68a] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#f59e0b] shrink-0" />
              <span>
                <strong>{dryRunData.summary.zero_r_anomalies} Zero R аномалій збережено:</strong> Угоди з Realized R = 0.0
                та результатом Lose/Win будуть збережені з точними історичними значеннями без автоматичних виправлень.
              </span>
            </div>
          )}

          {/* Ambiguous Attachments Warning */}
          {(dryRunData.summary.attachments_need_review ?? 0) > 0 && (
            <div className="p-3 bg-[#241a0d] border border-[#f59e0b]/40 rounded-md text-xs text-[#fde68a] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#f59e0b] shrink-0" />
                <span>
                  <strong>{dryRunData.summary.attachments_need_review} вкладень мають статус перевірки:</strong> Для
                  декількох угод (наприклад, збіги за однією датою та інструментом) зв'язок є неоднозначним.
                  Перегляньте колонку «Вкладення» та підтвердіть або вимкніть їх імпорт.
                </span>
              </div>
            </div>
          )}

          {/* Account Mapping & Breakdown Section */}
          {dryRunData.summary.account_breakdown && Object.keys(dryRunData.summary.account_breakdown).length > 0 && (
            <div className="bg-[#121316] border border-[#26282c] rounded-lg p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#26282c] pb-3">
                <div>
                  <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
                    Прив'язка торгових рахунків (Account Mapping)
                  </h3>
                  <p className="text-[11px] text-[#8a8d93] mt-0.5">
                    Перевірте відповідність рахунків у файлі з існуючими акаунтами в системі для запобігання створення дублікатів
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1c1d20] border border-[#2b2d33] text-[#8a8d93]">
                    Виявлено джерел: {Object.keys(dryRunData.summary.account_breakdown).length}
                  </span>
                </div>
              </div>

              {/* Table: Назва у файлі → Існуючий Account → Кількість Executions */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="text-[#8a8d93] font-mono text-[11px] border-b border-[#26282c]">
                      <th className="py-2.5 px-3">Назва у файлі (джерело)</th>
                      <th className="py-2.5 px-3">Кількість угод</th>
                      <th className="py-2.5 px-3">Net PnL / Avg R</th>
                      <th className="py-2.5 px-3">Цільовий акаунт (система)</th>
                      <th className="py-2.5 px-3 text-right">Статус прив'язки</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1e2024]">
                    {Object.entries(dryRunData.summary.account_breakdown).map(([rawName, stat]) => {
                      const currentSelectedId = accountMapping[rawName] !== undefined
                        ? accountMapping[rawName]
                        : (stat.target_account_id ?? stat.matched_candidate_id ?? null);
                      const isNew = currentSelectedId === null || currentSelectedId === 0;

                      return (
                        <tr key={rawName} className="hover:bg-[#18191d] transition">
                          <td className="py-3 px-3 font-semibold text-[#ededed] font-mono">
                            {rawName}
                          </td>
                          <td className="py-3 px-3 font-mono text-[#ededed]">
                            {stat.count} угод
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px]">
                            <span className={stat.pnl >= 0 ? 'text-[#10b981]' : 'text-[#ef4444]'}>
                              {stat.pnl >= 0 ? `+$${stat.pnl.toFixed(2)}` : `-$${Math.abs(stat.pnl).toFixed(2)}`}
                            </span>
                            <span className="text-[#8a8d93] mx-1">•</span>
                            <span className="text-[#ededed]">{stat.avg_r}R</span>
                          </td>
                          <td className="py-3 px-3">
                            <div className="relative inline-block w-full max-w-xs">
                              <select
                                value={currentSelectedId === null ? 'new' : String(currentSelectedId)}
                                onChange={(e) => {
                                  const val = e.target.value === 'new' ? null : Number(e.target.value);
                                  const updated = { ...accountMapping, [rawName]: val };
                                  setAccountMapping(updated);
                                  handleDryRun(updated);
                                }}
                                className="w-full appearance-none bg-[#1c1d20] border border-[#2b2d33] focus:border-[#3b82f6] rounded pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] outline-none cursor-pointer"
                              >
                                {accounts.map((acc) => (
                                  <option key={acc.id} value={acc.id} className="bg-[#121316] text-[#ededed]">
                                    {acc.name} ({acc.provider} • ID #{acc.id})
                                  </option>
                                ))}
                                <option value="new" className="bg-[#121316] text-[#ededed]">+ Створити новий рахунок "{rawName}"</option>
                              </select>
                              <div className="pointer-events-none absolute right-2 inset-y-0 flex items-center text-[#71717a]">
                                <ChevronDown className="w-3.5 h-3.5" />
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right">
                            {isNew ? (
                              <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-[#2b220d] border border-[#f59e0b]/40 text-[#fde68a]">
                                <AlertTriangle className="w-3 h-3" /> Новий рахунок
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-[#102a1e] border border-[#10b981]/30 text-[#a7f3d0]">
                                <Check className="w-3 h-3" /> Прив'язано до ID #{currentSelectedId}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Explicit confirmation if any account is creating new */}
              {Object.entries(dryRunData.summary.account_breakdown).some(([rawName, stat]) => {
                const currentSelectedId = accountMapping[rawName] !== undefined
                  ? accountMapping[rawName]
                  : (stat.target_account_id ?? stat.matched_candidate_id ?? null);
                return currentSelectedId === null || currentSelectedId === 0;
              }) && (
                <div className="p-3 bg-[#2b170c] border border-[#f97316]/50 rounded-lg text-xs text-[#fed7aa] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#f97316] shrink-0" />
                    <span>
                      <strong>Увага:</strong> Виявлено створення нового торгового рахунку замість прив'язки до існуючого.
                      Підтвердіть створення або оберіть існуючий акаунт у таблиці вище.
                    </span>
                  </div>
                  <label className="flex items-center gap-2 shrink-0 cursor-pointer ml-4">
                    <input
                      type="checkbox"
                      checked={confirmNewAccounts}
                      onChange={(e) => setConfirmNewAccounts(e.target.checked)}
                      className="rounded border-[#f97316] bg-[#1c1d20] text-[#f97316] focus:ring-0"
                    />
                    <span className="font-semibold text-white text-[11px]">Я підтверджую створення</span>
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Preview Table */}
          <div className="bg-[#121316] border border-[#26282c] rounded-lg overflow-hidden">
            <div className="p-4 border-b border-[#26282c] flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-[#ededed]">Попередній перегляд угод перед імпортом</h3>
                <p className="text-[11px] text-[#8a8d93]">Перші 50 перевірених записів</p>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#8a8d93]">
                <span>
                  Прибуткові: <strong className="text-[#10b981]">{dryRunData.summary.win_count}</strong>
                </span>
                <span>•</span>
                <span>
                  Збиткові: <strong className="text-[#ef4444]">{dryRunData.summary.lose_count}</strong>
                </span>
                <span>•</span>
                <span>
                  BE: <strong className="text-[#ededed]">{dryRunData.summary.be_count}</strong>
                </span>
                <span>•</span>
                <span>
                  Середній R: <strong className="text-[#ededed]">{dryRunData.summary.avg_r ?? '-'}</strong>
                </span>
              </div>
            </div>

            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#16171a] border-b border-[#26282c] sticky top-0 z-10">
                  <tr className="text-[#8a8d93] font-mono text-[11px]">
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">Статус</th>
                    <th className="py-2.5 px-3">Символ</th>
                    <th className="py-2.5 px-3">Рахунок</th>
                    <th className="py-2.5 px-3">Напрямок</th>
                    <th className="py-2.5 px-3">Вхід</th>
                    <th className="py-2.5 px-3">Вихід</th>
                    <th className="py-2.5 px-3">Вхід Px</th>
                    <th className="py-2.5 px-3">Вихід Px</th>
                    <th className="py-2.5 px-3">R</th>
                    <th className="py-2.5 px-3">Результат</th>
                    <th className="py-2.5 px-3">PnL</th>
                    <th className="py-2.5 px-3">Вкладення</th>
                    <th className="py-2.5 px-3">Валідація</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1e2024] font-mono">
                  {dryRunData.preview_records.slice(0, 50).map((r) => {
                    const tradeKey = r.source_record_id || `row_${r.row_index}`;
                    const customDecisions = attachmentDecisions[tradeKey];
                    const effectiveAttachmentCount =
                      r.attachments && r.attachments.length > 0
                        ? customDecisions
                          ? customDecisions.filter((d) => d.include).length
                          : r.attachments.length
                        : r.matched_image_count;

                    const hasReviewItems = r.attachments?.some((a) => a.link_status === 'needs_manual_review');

                    return (
                      <tr key={r.row_index} className="hover:bg-[#18191d] transition">
                        <td className="py-2 px-3 text-[#5a5d63]">{r.row_index}</td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-semibold ${
                              r.status === 'valid'
                                ? 'bg-[#102a1e] text-[#10b981]'
                                : r.status === 'warning'
                                ? 'bg-[#2b220d] text-[#f59e0b]'
                                : r.status === 'duplicate'
                                ? 'bg-[#1f2229] text-[#93c5fd]'
                                : 'bg-[#2d1214] text-[#ef4444]'
                            }`}
                          >
                            {r.status === 'valid'
                              ? 'Валідна'
                              : r.status === 'warning'
                              ? 'Увага'
                              : r.status === 'duplicate'
                              ? 'Дублікат'
                              : 'Помилка'}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-semibold text-[#ededed]">{r.symbol || '-'}</td>
                        <td className="py-2 px-3 text-[#ededed] font-medium">{r.account_name || '-'}</td>
                        <td className="py-2 px-3">
                          <span className={r.direction === 'Long' ? 'text-[#10b981]' : 'text-[#ef4444]'}>
                            {r.direction || '-'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-[#8a8d93]">{r.entry_date || '-'}</td>
                        <td className="py-2 px-3 text-[#8a8d93]">{r.exit_date || '-'}</td>
                        <td className="py-2 px-3 text-[#ededed]">{r.entry_price ?? '-'}</td>
                        <td className="py-2 px-3 text-[#ededed]">{r.exit_price ?? '-'}</td>
                        <td className="py-2 px-3 text-[#ededed]">{r.realized_r ?? '-'}</td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] ${
                              r.result === 'Win'
                                ? 'bg-[#102a1e] text-[#10b981]'
                                : r.result === 'Lose'
                                ? 'bg-[#2d1214] text-[#ef4444]'
                                : 'bg-[#1c1d20] text-[#8a8d93]'
                            }`}
                          >
                            {r.result || '-'}
                          </span>
                        </td>
                        <td
                          className={`py-2 px-3 ${
                            r.pnl && r.pnl >= 0
                              ? 'text-[#10b981]'
                              : r.pnl && r.pnl < 0
                              ? 'text-[#ef4444]'
                              : 'text-[#8a8d93]'
                          }`}
                        >
                          {r.pnl !== undefined && r.pnl !== null ? `$${r.pnl.toFixed(2)}` : '-'}
                        </td>
                        <td className="py-2 px-3">
                          {r.attachments && r.attachments.length > 0 ? (
                            <button
                              onClick={() => setSelectedTradeForAttachments(r)}
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border transition text-[11px] ${
                                hasReviewItems
                                  ? 'bg-[#241a0d] border-[#f59e0b]/50 text-[#fde68a] hover:bg-[#332412]'
                                  : 'bg-[#1c1d20] border-[#2b2d33] hover:border-[#3b82f6] text-[#ededed] hover:text-[#93c5fd]'
                              }`}
                              title="Натисніть для перегляду та налаштування вкладень"
                            >
                              <ImageIcon className="w-3 h-3 text-[#3b82f6]" />
                              <span>
                                {effectiveAttachmentCount} / {r.attachments.length}
                              </span>
                              {hasReviewItems && (
                                <span title="Потребує підтвердження" className="inline-flex items-center">
                                  <AlertTriangle className="w-3 h-3 text-[#f59e0b]" />
                                </span>
                              )}
                            </button>
                          ) : (
                            <span className="text-[#44464c]">-</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-[11px] font-sans text-[#8a8d93]">
                          {r.messages.length > 0 ? (
                            <span className={r.status === 'error' ? 'text-[#ef4444]' : 'text-[#f59e0b]'}>
                              {r.messages.join('; ')}
                            </span>
                          ) : (
                            <span className="text-[#5a5d63]">Готово до імпорту</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Action Footer */}
          <div className="flex items-center justify-between pt-4 border-t border-[#26282c]">
            <button
              onClick={() => setActiveStep('mapping')}
              className="px-4 py-2 border border-[#2b2d33] hover:bg-[#16171a] text-[#8a8d93] hover:text-[#ededed] rounded-md text-xs transition"
            >
              ← Назад до розмітки
            </button>
            <div className="flex items-center gap-3">
              {!dryRunData.summary.can_commit && (
                <span className="text-xs text-[#ef4444]">Виправте помилки валідації перед імпортом.</span>
              )}
              {hasNewAccounts && !confirmNewAccounts && (
                <span className="text-xs text-[#f97316]">Підтвердіть створення нових рахунків вище.</span>
              )}
              <button
                data-testid="commit-import-btn"
                disabled={!dryRunData.summary.can_commit || loading || (hasNewAccounts && !confirmNewAccounts)}
                onClick={handleCommit}
                className="flex items-center gap-1.5 px-6 py-2 bg-[#10b981] text-[#0d0e10] hover:bg-[#059669] rounded-md text-xs font-semibold transition disabled:opacity-40"
              >
                {loading ? 'Збереження бекапу та імпорт...' : 'Підтвердити та імпортувати угоди'}
                <CheckCircle2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ATTACHMENT INSPECTOR MODAL */}
      {selectedTradeForAttachments && uploadData && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-[#121316] border border-[#26282c] rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 border-b border-[#26282c] flex items-center justify-between bg-[#16171a]">
              <div>
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#3b82f6]" />
                  <h3 className="text-sm font-semibold text-[#ededed]">
                    Вкладення угоди: {selectedTradeForAttachments.symbol || 'Угода'}{' '}
                    {selectedTradeForAttachments.direction || ''} ({selectedTradeForAttachments.entry_date || '-'})
                  </h3>
                </div>
                <div className="flex items-center gap-2 mt-1 text-[11px] text-[#8a8d93] font-mono">
                  <span>Рядок: #{selectedTradeForAttachments.row_index}</span>
                  <span>•</span>
                  <span>
                    ID джерела:{' '}
                    <strong className="text-[#ededed]">
                      {selectedTradeForAttachments.source_record_id || '-'}
                    </strong>
                  </span>
                  <span>•</span>
                  <span>
                    Notion PDF ID:{' '}
                    <strong className="text-[#ededed]">
                      {selectedTradeForAttachments.notion_page_id || '-'}
                    </strong>
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedTradeForAttachments(null)}
                className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#222428] transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              <p className="text-xs text-[#8a8d93]">
                Перевірте скриншоти, що відносяться до цієї угоди. Ви можете змінити категорію кожного зображення
                (Аналіз ринку або Скриншот виходу) або вимкнути його перед остаточним імпортом.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(selectedTradeForAttachments.attachments || []).map((att) => {
                  const tradeKey = selectedTradeForAttachments.source_record_id || `row_${selectedTradeForAttachments.row_index}`;
                  const currentTradeDecisions = attachmentDecisions[tradeKey] || [];
                  const decision = currentTradeDecisions.find((d) => d.relative_path === att.relative_path);
                  const isIncluded = decision !== undefined ? decision.include : att.link_status === 'matched';
                  const currentCategory = decision !== undefined ? decision.category : att.category;

                  const imageUrl = `/api/v1/import/staging/${uploadData.file_token}/image?path=${encodeURIComponent(
                    att.relative_path
                  )}`;

                  return (
                    <div
                      key={att.relative_path}
                      className={`rounded-lg border p-3 flex flex-col justify-between transition ${
                        isIncluded ? 'bg-[#16171a] border-[#2b2d33]' : 'bg-[#141517] border-[#26282c] opacity-60'
                      }`}
                    >
                      <div className="space-y-2">
                        {/* Image Preview Box with Lightbox Trigger */}
                        <div
                          onClick={() => setLightboxImageUrl(imageUrl)}
                          className="relative aspect-video bg-[#0a0a0c] rounded-md overflow-hidden border border-[#26282c] cursor-pointer group"
                        >
                          <img
                            src={imageUrl}
                            alt={att.original_filename}
                            className="w-full h-full object-contain transition duration-200 group-hover:scale-105"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-1.5 text-xs text-white">
                            <Maximize2 className="w-4 h-4" />
                            <span>Збільшити</span>
                          </div>
                        </div>

                        {/* File details & Status */}
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-medium text-[#ededed] truncate" title={att.original_filename}>
                              {att.original_filename}
                            </p>
                            <span className="text-[10px] text-[#8a8d93] font-mono shrink-0">
                              {formatBytes(att.file_size)}
                            </span>
                          </div>

                          <div className="mt-1 flex items-center gap-1.5">
                            {att.link_status === 'matched' ? (
                              <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-[#102a1e] border border-[#10b981]/30 text-[#a7f3d0]">
                                <Check className="w-2.5 h-2.5" /> Зіставлено автоматично
                              </span>
                            ) : att.link_status === 'needs_manual_review' ? (
                              <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-[#2b220d] border border-[#f59e0b]/40 text-[#fde68a]">
                                <AlertTriangle className="w-2.5 h-2.5" /> Потребує підтвердження
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-[#2d1214] border border-[#ef4444]/30 text-[#fca5a5]">
                                Не визначено
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Controls: Category & Include Toggle */}
                      <div className="pt-3 mt-3 border-t border-[#26282c] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] text-[#8a8d93]">Категорія:</label>
                          <div className="relative">
                            <select
                              value={currentCategory}
                              onChange={(e) =>
                                handleAttachmentDecisionChange(tradeKey, att.relative_path, {
                                  category: e.target.value,
                                })
                              }
                              className="appearance-none bg-[#1c1d20] border border-[#2b2d33] rounded pl-2 pr-6 py-1 text-xs text-[#ededed] outline-none cursor-pointer"
                            >
                              <option value="shared_analysis" className="bg-[#121316] text-[#ededed]">Аналіз / Trading Idea</option>
                              <option value="execution_exit" className="bg-[#121316] text-[#ededed]">Виконання / Вихід (Execution)</option>
                              <option value="unclassified" className="bg-[#121316] text-[#ededed]">Загальне зображення</option>
                            </select>
                            <div className="pointer-events-none absolute right-1.5 inset-y-0 flex items-center text-[#71717a]">
                              <ChevronDown className="w-3 h-3" />
                            </div>
                          </div>
                        </div>

                        <label className="flex items-center gap-2 cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            checked={isIncluded}
                            onChange={(e) =>
                              handleAttachmentDecisionChange(tradeKey, att.relative_path, {
                                include: e.target.checked,
                              })
                            }
                            className="rounded border-[#2b2d33] bg-[#1c1d20] text-[#10b981] focus:ring-0"
                          />
                          <span className="text-xs text-[#ededed]">Включити в імпорт угоди</span>
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-[#26282c] bg-[#16171a] flex items-center justify-end">
              <button
                onClick={() => setSelectedTradeForAttachments(null)}
                className="px-5 py-1.5 bg-[#ededed] text-[#0d0e10] hover:bg-white rounded text-xs font-semibold transition"
              >
                Зберегти та закрити
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FULLSCREEN LIGHTBOX ZOOM MODAL */}
      {lightboxImageUrl && (
        <div
          onClick={() => setLightboxImageUrl(null)}
          className="fixed inset-0 bg-black/90 z-60 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <div className="relative max-w-5xl max-h-[90vh] flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <img
              src={lightboxImageUrl}
              alt="Fullscreen Zoom"
              className="max-h-[85vh] max-w-full rounded object-contain shadow-2xl border border-[#26282c]"
            />
            <button
              onClick={() => setLightboxImageUrl(null)}
              className="absolute -top-10 right-0 p-1.5 rounded-full bg-[#1c1d20] text-white hover:bg-[#2b2d33] transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: BATCH HISTORY & ROLLBACK */}
      {activeStep === 'history' && (
        <div className="mt-6 space-y-6">
          <div className="bg-[#121316] border border-[#26282c] rounded-lg overflow-hidden">
            <div className="p-4 border-b border-[#26282c] flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-[#ededed]">Журнал пакетів імпорту (Batch History)</h3>
                <p className="text-[11px] text-[#8a8d93]">Всі операції імпорту з відстеженням резервних копій SQLite</p>
              </div>
              <button
                onClick={() => setActiveStep('upload')}
                className="px-3 py-1.5 bg-[#ededed] text-[#0d0e10] hover:bg-white rounded text-xs font-semibold transition"
              >
                + Новий імпорт
              </button>
            </div>

            {batches.length === 0 ? (
              <div className="p-8 text-center text-[#8a8d93] text-xs">Жодного пакету імпорту ще не збережено.</div>
            ) : (
              <div className="overflow-x-auto">
                <table data-testid="batch-history-table" className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#16171a] border-b border-[#26282c]">
                    <tr className="text-[#8a8d93] font-mono text-[11px]">
                      <th className="py-2.5 px-4">ID</th>
                      <th className="py-2.5 px-4">Дата</th>
                      <th className="py-2.5 px-4">Файл джерела</th>
                      <th className="py-2.5 px-4">Формат</th>
                      <th className="py-2.5 px-4">Імпортовано</th>
                      <th className="py-2.5 px-4">Пропущено</th>
                      <th className="py-2.5 px-4">Статус</th>
                      <th className="py-2.5 px-4">Pre-Backup</th>
                      <th className="py-2.5 px-4 text-right">Дії</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1e2024]">
                    {batches.map((b) => (
                      <tr key={b.id} className="hover:bg-[#18191d] transition">
                        <td className="py-3 px-4 font-mono text-[#5a5d63]">#{b.id}</td>
                        <td className="py-3 px-4 text-[#ededed]">{new Date(b.created_at).toLocaleString()}</td>
                        <td className="py-3 px-4 font-medium text-[#ededed]">{b.source_filename}</td>
                        <td className="py-3 px-4 uppercase font-mono text-[10px] text-[#8a8d93]">{b.file_format}</td>
                        <td className="py-3 px-4 font-mono text-[#10b981] font-semibold">{b.imported_count}</td>
                        <td className="py-3 px-4 font-mono text-[#8a8d93]">{b.skipped_count}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                              b.status === 'completed'
                                ? 'bg-[#102a1e] text-[#10b981]'
                                : b.status === 'rolled_back'
                                ? 'bg-[#2b220d] text-[#f59e0b]'
                                : 'bg-[#2d1214] text-[#ef4444]'
                            }`}
                          >
                            {b.status === 'completed' ? 'Завершено' : b.status === 'rolled_back' ? 'Відкочено' : b.status}
                          </span>
                        </td>
                        <td
                          className="py-3 px-4 font-mono text-[10px] text-[#8a8d93] truncate max-w-xs"
                          title={b.pre_backup_path}
                        >
                          {b.pre_backup_path ? b.pre_backup_path.split(/[/\\\\]/).pop() : '-'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {b.status === 'completed' && (
                            <button
                              data-testid="batch-rollback-btn"
                              onClick={() => setSelectedBatchForRollback(b)}
                              className="px-2.5 py-1 text-xs border border-[#ef4444]/40 hover:bg-[#2d1214] text-[#ef4444] rounded transition"
                            >
                              Відкат (Rollback)
                            </button>
                          )}
                          {b.status === 'rolled_back' && (
                            <span className="text-[11px] text-[#8a8d93]">Відкочено</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ROLLBACK CONFIRMATION MODAL */}
      {selectedBatchForRollback && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-[#121316] border border-[#26282c] rounded-lg max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#ef4444]">
              <RotateCcw className="w-5 h-5 shrink-0" />
              Безпечний відкат пакета імпорту #{selectedBatchForRollback.id}
            </div>
            <p className="text-xs text-[#8a8d93] leading-relaxed">
              Ви впевнені, що бажаєте відкотити пакет{' '}
              <strong className="text-[#ededed]">{selectedBatchForRollback.batch_name}</strong>?
            </p>
            <div className="bg-[#16171a] p-3 rounded border border-[#26282c] text-xs text-[#8a8d93] space-y-1.5">
              <div className="flex items-start gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#10b981] shrink-0 mt-0.5" />
                <span>
                  <strong>Захист змінених угод:</strong> Будь-яка угода, відредагована або перевірена вручну після імпорту,
                  буде збережена і не видалиться.
                </span>
              </div>
              <div className="flex items-start gap-1.5">
                <Database className="w-3.5 h-3.5 text-[#3b82f6] shrink-0 mt-0.5" />
                <span>
                  Знімок резервної копії збережено в{' '}
                  <span className="font-mono text-[10px] text-[#ededed]">
                    {selectedBatchForRollback.pre_backup_path
                      ? selectedBatchForRollback.pre_backup_path.split(/[/\\\\]/).pop()
                      : ''}
                  </span>
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                disabled={rollbackLoading}
                onClick={() => setSelectedBatchForRollback(null)}
                className="px-4 py-1.5 text-xs border border-[#2b2d33] hover:bg-[#16171a] text-[#8a8d93] hover:text-[#ededed] rounded transition"
              >
                Скасувати
              </button>
              <button
                data-testid="confirm-rollback-btn"
                disabled={rollbackLoading}
                onClick={handleRollbackConfirm}
                className="px-4 py-1.5 text-xs bg-[#ef4444] text-white hover:bg-[#dc2626] rounded font-semibold transition disabled:opacity-40"
              >
                {rollbackLoading ? 'Відкат...' : 'Підтвердити відкат'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
