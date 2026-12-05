import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { TradeIdeaFormData, Account, DescriptionBlockFormItem, ExecutionFormItem } from '../../types/trade';
import { fetchAccounts, createAccount } from '../../api/accounts';
import { createTradeIdea, updateTradeIdea, getTradeIdea } from '../../api/journal';
import { generateUUID } from '../../utils/helpers';
import { useDraftAutosave } from './useDraftAutosave';
import { IdeaHeader } from './IdeaHeader';
import { ExecutionsList } from './ExecutionsList';
import { DescriptionBlocksSection } from './DescriptionBlocksSection';
import { ImageModal } from '../../components/ImageModal';
import { ToastContainer } from '../../components/Toast';
import type { ToastMessage } from '../../components/Toast';
import { getLocalTodayDateString, getLocalNowTimeString } from '../../utils/dateTime';
import { classifyFinancialResult } from '../../utils/financialClassification';
import { Save, RotateCcw, Cloud, Check, Loader2, ArrowLeft, PenTool, FileText, Columns } from 'lucide-react';
import { AccountModal } from '../analytics/components/AccountModal';
import { ExecutionMiniChart } from './ExecutionMiniChart';

interface TradeEditorProps {
  editIdeaId?: number | null;
  onFinishEdit?: () => void;
}

export const TradeEditor: React.FC<TradeEditorProps> = ({ editIdeaId, onFinishEdit }) => {
  const { t, i18n } = useTranslation(['editor', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [modalImage, setModalImage] = useState<{ src: string; alt: string } | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Split View mode: Left (Form) & Right (Interactive TradingView Chart)
  const [isSplitView, setIsSplitView] = useState<boolean>(() => {
    const saved = localStorage.getItem('trade_editor_split_view');
    return saved !== null ? saved === 'true' : true;
  });
  const [activeExecIndex, setActiveExecIndex] = useState<number>(0);

  const handleToggleSplitView = () => {
    setIsSplitView((prev) => {
      const next = !prev;
      localStorage.setItem('trade_editor_split_view', String(next));
      return next;
    });
  };

  const addToast = (type: 'success' | 'error' | 'info', text: string) => {
    const id = generateUUID();
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const initialDraftId = useMemo(() => (editIdeaId ? `draft-edit-${editIdeaId}` : 'draft-editor-main'), [editIdeaId]);

  const defaultFormData: TradeIdeaFormData = useMemo(
    () => ({
      client_id: generateUUID(),
      draft_id: initialDraftId,
      instrument: '',
      status: 'open',
      strategy_id: undefined,
      strategy_version: '',
      factor_ids: [],
      post_exit_note: '',
      executions: [
        {
          account_id: 1,
          direction: 'Long',
          entry_date: getLocalTodayDateString(),
          entry_time: getLocalNowTimeString(),
          timezone: 'Europe/Kyiv',
          entry_time_source: 'auto',
          actual_risk_pct: 1.0,
          planned_rr: undefined,
          target_pct: undefined,
          result: 'Unspecified',
          discipline_entry: 'followed',
          discipline_management: 'followed',
          discipline_exit: 'followed',
          management_tags: [],
        },
      ],
      blocks: [
        {
          section: 'analysis',
          timeframe: '4H',
          order_index: 0,
          content: '',
          attachment_ids: [],
          attachments_preview: [],
        },
      ],
    }),
    [initialDraftId]
  );

  const { data, setData, serverConfirmedAt, isSyncing, clearDraft } = useDraftAutosave(
    initialDraftId,
    defaultFormData
  );

  // Load Accounts on Mount
  useEffect(() => {
    async function initAccounts() {
      try {
        setIsLoadingAccounts(true);
        let accList = await fetchAccounts();
        if (accList.length === 0) {
          const defaultAcc = await createAccount({
            name: 'FTMO Challenge 100k',
            provider: 'FTMO',
            account_type: 'Prop Challenge',
            currency: 'USD',
            default_risk_pct: 0.5,
          });
          accList = [defaultAcc];
        }
        setAccounts(accList);

        if (!editIdeaId && data.executions.length > 0 && !accList.some((a) => a.id === data.executions[0].account_id)) {
          setData((prev) => ({
            ...prev,
            executions: prev.executions.map((e, idx) =>
              idx === 0 ? { ...e, account_id: accList[0].id, actual_risk_pct: accList[0].default_risk_pct } : e
            ),
          }));
        }
      } catch (err: any) {
        addToast('error', `Помилка завантаження рахунків: ${err.message}`);
      } finally {
        setIsLoadingAccounts(false);
      }
    }
    initAccounts();
  }, []);

  const handleAccountCreated = async (newAcc: Account) => {
    try {
      const updatedAccounts = await fetchAccounts();
      setAccounts(updatedAccounts);
      // Automatically add or select newly created account without overwriting existing execution
      setData((prev) => {
        const firstEx = prev.executions[0];
        const existingAcc = accounts.find((a) => a.id === firstEx?.account_id);

        if (prev.executions.length >= 1 && existingAcc) {
          // If execution 0 already has a valid existing account, append new account as a new execution!
          const newExecution: ExecutionFormItem = {
            ...firstEx,
            id: undefined,
            account_id: newAcc.id,
            actual_risk_pct: newAcc.default_risk_pct,
          };
          return {
            ...prev,
            executions: [...prev.executions, newExecution],
          };
        } else {
          // Initial or empty execution: select this account
          return {
            ...prev,
            executions: prev.executions.map((e, idx) => {
              if (idx !== 0) return e;
              return {
                ...e,
                account_id: newAcc.id,
                actual_risk_pct: newAcc.default_risk_pct,
              };
            }),
          };
        }
      });
      addToast('success', `Рахунок "${newAcc.name}" створено та автоматично додано до угоди!`);
    } catch (err: any) {
      addToast('error', `Не вдалося оновити список рахунків: ${err.message}`);
    }
  };

  // If editIdeaId is passed, load full data from backend
  useEffect(() => {
    if (!editIdeaId) return;

    async function loadTradeToEdit() {
      try {
        setIsSubmitting(true);
        const detail = await getTradeIdea(editIdeaId!);

        const mappedBlocks: DescriptionBlockFormItem[] = detail.blocks.map((b) => ({
          id: b.id,
          section: b.section,
          timeframe: b.timeframe,
          asset: b.asset,
          order_index: b.order_index,
          content: b.content,
          attachment_ids: b.attachments.map((a) => a.attachment_id),
          attachments_preview: b.attachments.map((a) => ({
            attachment_id: a.attachment_id,
            order_index: a.order_index,
            url: a.url,
            original_filename: a.original_filename,
            file_size: a.file_size,
          })),
        }));

        setData({
          client_id: detail.client_id,
          draft_id: initialDraftId,
          instrument: detail.instrument,
          title: detail.title,
          status: detail.status as any,
          strategy_id: detail.strategy_id,
          strategy_version: detail.strategy_version,
          is_playbook_example: detail.is_playbook_example,
          playbook_type: detail.playbook_type,
          playbook_notes: detail.playbook_notes,
          factor_ids: detail.factors ? detail.factors.map((f) => f.id) : [],
          post_exit_note: detail.post_exit_note || '',
          executions: detail.executions.map((ex) => ({
            id: ex.id,
            account_id: ex.account_id,
            direction: ex.direction,
            entry_date: ex.entry_date,
            entry_time: ex.entry_time,
            exit_date: ex.exit_date,
            exit_time: ex.exit_time,
            timezone: ex.timezone || 'Europe/Kyiv',
            entry_time_source: (ex.entry_time_source as any) || 'confirmed',
            actual_risk_pct: ex.actual_risk_pct,
            planned_rr: ex.planned_rr,
            target_pct: ex.target_pct,
            realized_r: ex.realized_r,
            calculated_pnl_pct: ex.calculated_pnl_pct,
            result: ex.result as any,
            discipline_entry: (ex.discipline_entry as any) || 'followed',
            discipline_management: (ex.discipline_management as any) || 'followed',
            discipline_exit: (ex.discipline_exit as any) || 'followed',
            management_tags: ex.management_tags || [],
            management_reason: ex.management_reason,
            management_comment: ex.management_comment,
            exit_reason: ex.exit_reason,
            exit_attachment_id: ex.exit_attachment_id,
            entry_price: ex.entry_price,
            sl_price: ex.sl_price,
            tp_price: ex.tp_price,
            post_exit_audit_json: ex.post_exit_audit_json,
            exit_attachment: ex.exit_attachment
              ? {
                  attachment_id: ex.exit_attachment.attachment_id || (ex.exit_attachment as any).id,
                  order_index: ex.exit_attachment.order_index ?? 0,
                  url: ex.exit_attachment.url,
                  original_filename: ex.exit_attachment.original_filename,
                  file_size: ex.exit_attachment.file_size,
                }
              : (ex.exit_attachment_id
                  ? {
                      attachment_id: ex.exit_attachment_id,
                      order_index: 0,
                      url: `/api/v1/attachments/${ex.exit_attachment_id}`,
                      original_filename: `exit_${ex.exit_attachment_id}.png`,
                      file_size: 0,
                    }
                  : null),
          })),
          blocks: mappedBlocks.length > 0 ? mappedBlocks : defaultFormData.blocks,
        });

        addToast('info', `Завантажено угоду #${editIdeaId} для редагування`);
      } catch (err: any) {
        addToast('error', `Не вдалося завантажити угоду: ${err.message}`);
      } finally {
        setIsSubmitting(false);
      }
    }

    loadTradeToEdit();
  }, [editIdeaId]);

  // Save / Update Trade handler
  const handleSaveTrade = async () => {
    if (isSubmittingRef.current || isSubmitting) return;

    if (!data.instrument.trim()) {
      addToast('error', 'Будь ласка, введіть інструмент (наприклад, EURUSD)');
      return;
    }

    for (const ex of data.executions) {
      if (ex.actual_risk_pct <= 0) {
        addToast('error', 'Фактичний ризик має бути більшим за 0%');
        return;
      }
    }

    try {
      isSubmittingRef.current = true;
      setIsSubmitting(true);

      // Pre-flight normalization: ensure financial result strictly follows R/PnL
      // Preserve existing execution chronological/database order while appending new executions
      const existingExecutions = data.executions.filter((e) => e.id !== undefined);
      const newExecutions = data.executions.filter((e) => e.id === undefined);
      const orderedExecutions = [...existingExecutions, ...newExecutions];

      const sanitizedExecutions = orderedExecutions.map((ex) => {
        let finalResult = ex.result;
        if (ex.realized_r !== undefined && ex.realized_r !== null) {
          const autoStatus = classifyFinancialResult(ex.realized_r);
          if (autoStatus !== 'Unspecified') {
            finalResult = autoStatus;
          }
        }
        return {
          ...ex,
          result: finalResult,
          exit_attachment_id: ex.exit_attachment_id ?? (ex.exit_attachment?.attachment_id || null),
        };
      });

      const sanitizedBlocks = data.blocks.map((b) => ({
        ...b,
        attachment_ids: b.attachment_ids && b.attachment_ids.length > 0
          ? b.attachment_ids
          : b.attachments_preview?.map((a) => a.attachment_id) || [],
      }));

      let computedStatus: any = data.status;
      if (data.status === 'missed') {
        computedStatus = 'missed';
      } else if (sanitizedExecutions.length === 0) {
        computedStatus = 'open'; // Planned
      } else if (sanitizedExecutions.some((e) => e.result === 'Open')) {
        computedStatus = 'open'; // In Progress
      } else if (sanitizedExecutions.some((e) => e.result === 'Unspecified')) {
        computedStatus = 'open'; // Incomplete / Unspecified (never closed)
      } else if (sanitizedExecutions.every((e) => e.result === 'Missed')) {
        computedStatus = 'missed';
      } else {
        computedStatus = 'closed';
      }

      const payload = {
        ...data,
        status: computedStatus,
        executions: sanitizedExecutions,
        blocks: sanitizedBlocks,
      };

      if (editIdeaId) {
        // UPDATE existing trade
        await updateTradeIdea(editIdeaId, payload);
        addToast('success', `Угоду #${editIdeaId} успішно оновлено!`);
        await clearDraft();
        if (onFinishEdit) {
          setTimeout(onFinishEdit, 500);
        }
      } else {
        // CREATE new trade
        const res = await createTradeIdea(payload);
        addToast('success', `Угоду #${res.id} (${res.instrument}) успішно збережено!`);
        await clearDraft();

        if (onFinishEdit) {
          setTimeout(onFinishEdit, 500);
        } else {
          // Reset form with a brand new draft ID
          const nextDraftId = generateUUID();
          setData({
            client_id: generateUUID(),
            draft_id: nextDraftId,
            instrument: '',
            status: 'closed',
            strategy_id: undefined,
            strategy_version: '',
            factor_ids: [],
            executions: [
              {
                account_id: accounts[0]?.id || 1,
                direction: 'Long',
                entry_date: getLocalTodayDateString(),
                entry_time: getLocalNowTimeString(),
                timezone: 'Europe/Kyiv',
                entry_time_source: 'auto',
                actual_risk_pct: accounts[0]?.default_risk_pct || 1.0,
                result: 'Unspecified',
                discipline_entry: 'followed',
                discipline_management: 'followed',
                discipline_exit: 'followed',
                management_tags: [],
              },
            ],
            blocks: [
              {
                section: 'analysis',
                timeframe: '4H',
                order_index: 0,
                content: '',
                attachment_ids: [],
                attachments_preview: [],
              },
            ],
          });
        }
      }
    } catch (err: any) {
      addToast('error', `Помилка збереження: ${err.message}`);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  // Keyboard shortcut Ctrl+S
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSaveTrade();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSaveTrade]);

  const handleResetForm = () => {
    if (confirm('Очистити поточну форму та чернетку?')) {
      clearDraft();
      setData({
        client_id: generateUUID(),
        draft_id: initialDraftId,
        instrument: '',
        status: 'closed',
        strategy_id: undefined,
        strategy_version: '',
        factor_ids: [],
        executions: [
          {
            account_id: accounts[0]?.id || 1,
            direction: 'Long',
            entry_date: getLocalTodayDateString(),
            entry_time: getLocalNowTimeString(),
            timezone: 'Europe/Kyiv',
            entry_time_source: 'auto',
            actual_risk_pct: accounts[0]?.default_risk_pct || 1.0,
            result: 'Unspecified',
            discipline_entry: 'followed',
            discipline_management: 'followed',
            discipline_exit: 'followed',
            management_tags: [],
          },
        ],
        blocks: [
          {
            section: 'analysis',
            timeframe: '4H',
            order_index: 0,
            content: '',
            attachment_ids: [],
            attachments_preview: [],
          },
        ],
      });
      addToast('info', 'Форму очищено');
    }
  };

  const isIdeaClosed = useMemo(() => {
    if (data.status === 'missed') return false;
    if (!data.executions || data.executions.length === 0) return false;
    return data.executions.every((e) => ['Win', 'Lose', 'BE'].includes(e.result));
  }, [data.status, data.executions]);

  if (isLoadingAccounts) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-[#8a8d93] gap-3">
        <Loader2 className="w-5 h-5 animate-spin text-[#8a8d93]" />
        <span className="text-xs font-medium">Завантаження Trading Intelligence V2...</span>
      </div>
    );
  }

  return (
    <div
      data-testid="trade-editor-container"
      className={`${isSplitView ? 'max-w-[1750px]' : 'max-w-7xl'} mx-auto px-3 sm:px-4 py-3 space-y-3 transition-all`}
    >
      {/* Top Action Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 bg-[#151619] border border-[#26282c] rounded-xl px-3.5 py-2 sm:px-4 sm:py-2.5 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          {editIdeaId ? (
            <button
              type="button"
              onClick={onFinishEdit}
              className="p-2 text-[#8a8d93] hover:text-[#ededed] rounded-lg hover:bg-[#1f2024] border border-[#26282c] transition shrink-0 cursor-pointer"
              title="Повернутися до журналу"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : (
            <div className="w-2.5 h-2.5 rounded-full bg-[#34d399] shadow-[0_0_8px_rgba(52,211,153,0.4)] shrink-0" />
          )}

          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-[#f4f4f5] tracking-tight flex items-center gap-2 truncate">
              {editIdeaId ? (
                <>
                  <PenTool className="w-4 h-4 text-[#38bdf8] shrink-0" />
                  <span>{t('editor:title_edit', { id: editIdeaId })}</span>
                </>
              ) : (
                <>
                  <span>Trade Editor</span>
                  <span className="text-xs font-normal text-[#52525b]">/ Core Journal</span>
                </>
              )}
            </h1>
            <p className="text-[11px] text-[#71717a] truncate">
              {editIdeaId ? t('editor:subtitle_edit') : t('editor:subtitle_new')}
            </p>
          </div>

          {/* Autosave Status Indicator */}
          <div className="hidden md:flex items-center gap-1.5 text-xs text-[#a1a1aa] bg-[#101114] px-3 py-1.5 rounded-lg border border-[#24262b] shrink-0">
            {isSyncing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 text-[#38bdf8] animate-spin" />
                <span>{isEn ? 'Syncing...' : 'Синхронізація...'}</span>
              </>
            ) : serverConfirmedAt ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#34d399]" />
                <span>{isEn ? `Saved ${serverConfirmedAt.toLocaleTimeString()}` : `Збережено о ${serverConfirmedAt.toLocaleTimeString()}`}</span>
              </>
            ) : (
              <>
                <Cloud className="w-3.5 h-3.5 text-[#52525b]" />
                <span>{isEn ? 'Autosave ready' : 'Автозбереження'}</span>
              </>
            )}
          </div>
        </div>

        {/* Header Actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          {/* Split View Toggle Button */}
          <button
            type="button"
            data-testid="toggle-split-view-btn"
            onClick={handleToggleSplitView}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer shadow-xs ${
              isSplitView
                ? 'bg-[#182333] border-[#38bdf8] text-[#38bdf8]'
                : 'bg-[#1a1b1f] border-[#2b2d33] text-[#a1a1aa] hover:text-[#f4f4f5]'
            }`}
            title={isSplitView ? 'Вимкнути Split View (1 колонка)' : 'Увімкнути Split View (Графік збоку)'}
          >
            <Columns className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isSplitView ? 'Split View' : '1 Колонка'}</span>
          </button>

          {editIdeaId ? (
            <button
              type="button"
              onClick={onFinishEdit}
              className="px-3.5 py-2 rounded-lg border border-[#2b2d33] hover:border-[#3e424c] bg-[#1a1b1f] hover:bg-[#22242a] text-xs font-semibold text-[#a1a1aa] hover:text-[#f4f4f5] transition cursor-pointer shadow-xs"
            >
              {t('common:actions.cancel')}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleResetForm}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#2b2d33] hover:border-[#3e424c] bg-[#1a1b1f] hover:bg-[#22242a] text-xs font-semibold text-[#a1a1aa] hover:text-[#f4f4f5] transition cursor-pointer shadow-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('common:actions.reset')}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="save-trade-btn"
            onClick={handleSaveTrade}
            disabled={isSubmitting}
            className="flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs transition disabled:opacity-50 disabled:cursor-not-allowed bg-[#f4f4f5] hover:bg-white text-[#09090b] shadow-md hover:shadow-lg cursor-pointer"
          >
            {isSubmitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#09090b]" />
            ) : (
              <Save className="w-3.5 h-3.5 text-[#09090b]" />
            )}
            <span>{editIdeaId ? t('editor:actions.update_btn') : t('editor:actions.save_btn')}</span>
            <span className="hidden sm:inline text-[10px] text-[#71717a] font-normal">(Ctrl+S)</span>
          </button>
        </div>
      </header>

      {/* Main Form & Split View Layout */}
      <div className={isSplitView ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start' : 'space-y-3'}>
        {/* Left Column: Full Trade Form */}
        <div className={isSplitView ? 'lg:col-span-6 space-y-3 min-w-0' : 'space-y-3'}>
          {/* 1. Form Sections: Asset, Strategy, Setup Factors, Title */}
          <IdeaHeader
            instrument={data.instrument}
            onInstrumentChange={(val) =>
              setData((prev) => ({
                ...prev,
                instrument: val,
                executions:
                  prev.instrument && prev.instrument !== val
                    ? prev.executions.map((e) => ({
                        ...e,
                        entry_price: undefined,
                        sl_price: undefined,
                        tp_price: undefined,
                        planned_rr: undefined,
                        target_pct: undefined,
                      }))
                    : prev.executions,
              }))
            }
            status={data.status}
            executionsCount={data.executions.length}
            hasOpenExecution={data.executions.some((e) => e.result === 'Open')}
            hasUnspecifiedExecution={data.executions.some((e) => e.result === 'Unspecified')}
            onToggleMissed={() =>
              setData((prev) => ({
                ...prev,
                status: prev.status === 'missed' ? 'open' : 'missed',
              }))
            }
            strategyId={data.strategy_id}
            onStrategyIdChange={(val) => setData((prev) => ({ ...prev, strategy_id: val }))}
            strategyVersion={data.strategy_version}
            onStrategyVersionChange={(val) => setData((prev) => ({ ...prev, strategy_version: val }))}
            isPlaybookExample={data.is_playbook_example}
            onIsPlaybookExampleChange={(val) => setData((prev) => ({ ...prev, is_playbook_example: val }))}
            playbookType={data.playbook_type}
            onPlaybookTypeChange={(val) => setData((prev) => ({ ...prev, playbook_type: val }))}
            playbookNotes={data.playbook_notes}
            onPlaybookNotesChange={(val) => setData((prev) => ({ ...prev, playbook_notes: val }))}
            factorIds={data.factor_ids || []}
            onFactorIdsChange={(val) => setData((prev) => ({ ...prev, factor_ids: val }))}
            title={data.title}
            onTitleChange={(val) => setData((prev) => ({ ...prev, title: val }))}
          />

          {/* 2. Shared Analysis Blocks (and Review Workspace) */}
          <DescriptionBlocksSection
            blocks={data.blocks}
            defaultAsset={data.instrument}
            draftId={data.draft_id}
            onChange={(updated) => setData((prev) => ({ ...prev, blocks: updated }))}
            onImageClick={(src, alt) => setModalImage({ src, alt })}
          />

          {/* 3. Executions Cards (1..N on Accounts) */}
          <ExecutionsList
            executions={data.executions}
            accounts={accounts}
            draftId={data.draft_id}
            instrument={data.instrument}
            onChange={(updated) => setData((prev) => ({ ...prev, executions: updated }))}
            onCreateAccount={() => setAccountModalOpen(true)}
            onImageClick={(src, alt) => setModalImage({ src, alt })}
          />

          {/* 3b. Macro Post-Exit Note (Trading Idea Conclusion) */}
          {isIdeaClosed && (
            <div className="bg-[#151619] border border-[#26282c] rounded-xl p-4 shadow-sm space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#93c5fd]">
                <FileText className="w-4 h-4 text-[#38bdf8]" />
                <span>{isEn ? 'Idea Conclusion (Post-Exit Note)' : 'Висновок по ідеї (Post-Exit Note)'}</span>
              </div>
              <p className="text-[11px] text-[#71717a]">
                {isEn
                  ? 'High-level retrospective takeaway, execution quality macro-summary, or lessons learned for the entire idea.'
                  : 'Загальний ретроспективний підсумок, якість реалізації та висновки щодо всієї торгової ідеї.'}
              </p>
              <textarea
                data-testid="trade-post-exit-note"
                rows={3}
                value={data.post_exit_note || ''}
                onChange={(e) => setData((prev) => ({ ...prev, post_exit_note: e.target.value }))}
                placeholder={
                  isEn
                    ? 'What worked, what was missed, macro conclusions...'
                    : 'Що спрацювало як очікувалось, які були помилки чи спостереження...'
                }
                className="w-full bg-[#121315] border border-[#2b2d33] focus:border-[#38bdf8] rounded-lg p-2.5 text-xs text-[#ededed] placeholder-[#71717a] focus:outline-none focus:ring-1 focus:ring-[#38bdf8] transition resize-y"
              />
            </div>
          )}

          {/* 4. Bottom Action Bar (Duplicate Save/Cancel to avoid scrolling) */}
          <div className="flex items-center justify-end gap-3 pt-3 pb-8 border-t border-[#24262b]">
            {editIdeaId ? (
              <button
                type="button"
                onClick={onFinishEdit}
                className="px-3.5 py-2 rounded-lg border border-[#2b2d33] hover:border-[#3e424c] bg-[#1a1b1f] hover:bg-[#22242a] text-xs font-semibold text-[#a1a1aa] hover:text-[#f4f4f5] transition cursor-pointer"
              >
                {t('common:actions.cancel')}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleResetForm}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#2b2d33] hover:border-[#3e424c] bg-[#1a1b1f] hover:bg-[#22242a] text-xs font-semibold text-[#a1a1aa] hover:text-[#f4f4f5] transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('common:actions.reset')}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="bottom-save-trade-btn"
              onClick={handleSaveTrade}
              disabled={isSubmitting}
              className="flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs transition disabled:opacity-50 disabled:cursor-not-allowed bg-[#f4f4f5] hover:bg-white text-[#09090b] shadow-md hover:shadow-lg cursor-pointer"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#09090b]" />
              ) : (
                <Save className="w-3.5 h-3.5 text-[#09090b]" />
              )}
              <span>{editIdeaId ? t('editor:actions.update_btn') : t('editor:actions.save_btn')}</span>
              <span className="hidden sm:inline text-[10px] text-[#71717a] font-normal">(Ctrl+S)</span>
            </button>
          </div>
        </div>

        {/* Right Column: Sticky TradingView Chart & 2H Post-Exit Audit */}
        {isSplitView && (
          <div className="lg:col-span-6 space-y-3 lg:sticky lg:top-28">
            {/* Account Selector Tabs if multiple executions */}
            {data.executions.length > 1 && (
              <div className="flex items-center gap-1.5 p-1.5 bg-[#151619] border border-[#26282c] rounded-xl overflow-x-auto text-xs">
                <span className="text-[10px] font-semibold text-[#71717a] uppercase px-2 shrink-0">
                  Виконання:
                </span>
                {data.executions.map((exec, idx) => {
                  const acc = accounts.find((a) => a.id === exec.account_id);
                  const isSelected = idx === activeExecIndex;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveExecIndex(idx)}
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer border shrink-0 ${
                        isSelected
                          ? 'bg-[#1e293b] border-[#38bdf8] text-[#38bdf8]'
                          : 'bg-[#121315] border-[#26282c] text-[#8a8d93] hover:text-white'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          exec.direction === 'Long' ? 'bg-[#34d399]' : 'bg-[#f87171]'
                        }`}
                      />
                      <span>{acc?.name || `Рахунок #${idx + 1}`}</span>
                      {exec.entry_price ? (
                        <span className="font-mono text-[10px] opacity-75">@{exec.entry_price}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}

            {/* The Live Interactive Chart */}
            {data.executions[activeExecIndex] && (
              <ExecutionMiniChart
                key={`split-chart-${activeExecIndex}-${data.executions[activeExecIndex].account_id}`}
                executionId={data.executions[activeExecIndex].id}
                symbol={data.instrument || 'BTCUSDT'}
                direction={data.executions[activeExecIndex].direction}
                actualRiskPct={data.executions[activeExecIndex].actual_risk_pct}
                plannedRr={data.executions[activeExecIndex].planned_rr}
                targetPct={data.executions[activeExecIndex].target_pct}
                initialEntryPrice={data.executions[activeExecIndex].entry_price}
                initialSlPrice={data.executions[activeExecIndex].sl_price}
                initialTpPrice={data.executions[activeExecIndex].tp_price}
                savedAuditJson={data.executions[activeExecIndex].post_exit_audit_json}
                entryDate={data.executions[activeExecIndex].entry_date}
                entryTime={data.executions[activeExecIndex].entry_time}
                exitDate={data.executions[activeExecIndex].exit_date}
                exitTime={data.executions[activeExecIndex].exit_time}
                result={data.executions[activeExecIndex].result}
                exitReason={data.executions[activeExecIndex].exit_reason}
                chartHeight={540}
                isSplitView={true}
                onEntryTimeChange={(entryDateVal, entryTimeVal) => {
                  setData((prev) => {
                    const next = [...prev.executions];
                    if (!next[activeExecIndex]) return prev;
                    next[activeExecIndex] = {
                      ...next[activeExecIndex],
                      entry_date: entryDateVal,
                      entry_time: entryTimeVal,
                      entry_time_source: 'manual',
                    };
                    return { ...prev, executions: next };
                  });
                }}
                onPriceLevelsChange={(entryP, slP, tpP, rr, targetP) => {
                  setData((prev) => {
                    const next = [...prev.executions];
                    if (!next[activeExecIndex]) return prev;
                    next[activeExecIndex] = {
                      ...next[activeExecIndex],
                      entry_price: entryP,
                      sl_price: slP,
                      tp_price: tpP,
                      planned_rr: rr,
                      target_pct: targetP,
                    };
                    return { ...prev, executions: next };
                  });
                }}
                onPlannedRrChange={(rr, targetP) => {
                  setData((prev) => {
                    const next = [...prev.executions];
                    if (!next[activeExecIndex]) return prev;
                    next[activeExecIndex] = {
                      ...next[activeExecIndex],
                      planned_rr: rr,
                      target_pct: targetP,
                    };
                    return { ...prev, executions: next };
                  });
                }}
                onAuditSaved={(auditJson) => {
                  setData((prev) => {
                    const next = [...prev.executions];
                    if (!next[activeExecIndex]) return prev;
                    next[activeExecIndex] = {
                      ...next[activeExecIndex],
                      post_exit_audit_json: auditJson,
                    };
                    return { ...prev, executions: next };
                  });
                }}
                onSaveScreenshot={async (dataUrl) => {
                  try {
                    const res = await fetch(dataUrl);
                    const blob = await res.blob();
                    const file = new File(
                      [blob],
                      `chart_${data.instrument || 'trade'}_${Date.now()}.png`,
                      { type: 'image/png' }
                    );
                    const formData = new FormData();
                    formData.append('file', file);
                    const uploadRes = await fetch('/api/v1/attachments/upload', {
                      method: 'POST',
                      body: formData,
                    });
                    if (uploadRes.ok) {
                      const uploaded = await uploadRes.json();
                      setData((prev) => {
                        const next = [...prev.executions];
                        if (!next[activeExecIndex]) return prev;
                        next[activeExecIndex] = {
                          ...next[activeExecIndex],
                          exit_attachment_id: uploaded.id,
                          exit_attachment: {
                            id: uploaded.id,
                            url: uploaded.url,
                            original_filename: uploaded.original_filename,
                            file_size: uploaded.file_size,
                          },
                        };
                        return { ...prev, executions: next };
                      });
                      addToast('success', 'Скріншот графіка збережено та прикріплено до виконання!');
                    }
                  } catch (err) {
                    console.warn('Screenshot upload failed:', err);
                  }
                }}
              />
            )}
          </div>
        )}
      </div>

      {/* Image Modal for Zooming */}
      <ImageModal
        src={modalImage?.src || null}
        alt={modalImage?.alt}
        onClose={() => setModalImage(null)}
      />

      {/* Account Creation Modal (Without losing trade draft state) */}
      <AccountModal
        isOpen={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        onSuccess={(newAcc) => {
          handleAccountCreated(newAcc);
          setAccountModalOpen(false);
        }}
      />

      {/* Toast Notifications */}
      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
};
