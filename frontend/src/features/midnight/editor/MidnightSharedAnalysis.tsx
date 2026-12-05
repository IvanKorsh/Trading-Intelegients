import React, { useState, useRef, useMemo } from 'react';
import {
  FileText,
  PlusCircle,
  Trash2,
  ArrowUp,
  ArrowDown,
  Upload,
  Maximize2,
  ImageIcon,
  Loader2,
  ClipboardPaste,
  Layers,
  Sparkles,
} from 'lucide-react';
import type { DescriptionBlockFormItem, SectionType, AttachmentItem } from '../../../types/trade';
import { uploadAttachment } from '../../../api/attachments';

interface MidnightSharedAnalysisProps {
  blocks: DescriptionBlockFormItem[];
  draftId?: string;
  defaultAsset?: string;
  onChange: (updated: DescriptionBlockFormItem[]) => void;
  onImageClick: (url: string, filename: string) => void;
}

const QUICK_TIMEFRAMES = ['Daily', '4H', '1H', '15M', '5M', '1M'];

export const MidnightSharedAnalysis: React.FC<MidnightSharedAnalysisProps> = ({
  blocks,
  draftId,
  defaultAsset,
  onChange,
  onImageClick,
}) => {
  const [activeTab, setActiveTab] = useState<SectionType>('analysis');
  const [uploadingBlockIndex, setUploadingBlockIndex] = useState<number | null>(null);

  const filteredBlocks = blocks
    .map((b, originalIndex) => ({ ...b, originalIndex }))
    .filter((b) => b.section === activeTab);

  const handleUpdateBlock = (originalIndex: number, updatedBlock: DescriptionBlockFormItem) => {
    const next = [...blocks];
    next[originalIndex] = updatedBlock;
    onChange(next);
  };

  const handleRemoveBlock = (originalIndex: number) => {
    if (blocks.length <= 1) return;
    onChange(blocks.filter((_, i) => i !== originalIndex));
  };

  const handleAddBlock = () => {
    const currentSectionCount = blocks.filter((b) => b.section === activeTab).length;
    const defaultTimeframe =
      activeTab === 'analysis'
        ? currentSectionCount === 0
          ? '4H'
          : currentSectionCount === 1
          ? '1H'
          : '15M'
        : undefined;

    const newBlock: DescriptionBlockFormItem = {
      section: activeTab,
      order_index: currentSectionCount,
      timeframe: defaultTimeframe,
      content: '',
      attachment_ids: [],
      attachments_preview: [],
    };
    onChange([...blocks, newBlock]);
  };

  const handleMoveBlock = (currentIndex: number, direction: 'up' | 'down') => {
    const sectionItems = blocks.filter((b) => b.section === activeTab);
    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= sectionItems.length) return;

    const itemA = sectionItems[currentIndex];
    const itemB = sectionItems[targetIndex];

    const updated = blocks.map((b) => {
      if (b === itemA) return { ...b, order_index: targetIndex };
      if (b === itemB) return { ...b, order_index: currentIndex };
      return b;
    });

    updated.sort((a, b) => a.order_index - b.order_index);
    onChange(updated);
  };

  return (
    <div className="liquid-glass rounded-xl p-3.5 sm:p-4 border border-slate-700/60 shadow-lg space-y-3">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-800/70">
        <div className="flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-[#38BDF8]" />
          <h2 className="text-xs font-bold text-white tracking-wide uppercase">
            Market Rationale & Chart Analysis
          </h2>
        </div>

        {/* Section Tabs */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="analysis-tab-btn"
            onClick={() => setActiveTab('analysis')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all border ${
              activeTab === 'analysis'
                ? 'bg-blue-600/30 border-blue-500 text-white shadow-sm shadow-blue-500/20'
                : 'subtle-glass border-slate-700/60 text-slate-400 hover:text-slate-200 hover:border-slate-600'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Shared Analysis ({blocks.filter((b) => b.section === 'analysis').length})</span>
          </button>

          <button
            type="button"
            data-testid="review-tab-btn"
            onClick={() => setActiveTab('review')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all border ${
              activeTab === 'review'
                ? 'bg-purple-600/30 border-purple-500 text-white shadow-sm shadow-purple-500/20'
                : 'subtle-glass border-slate-700/60 text-slate-400 hover:text-slate-200 hover:border-slate-600'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Post-Trade Review ({blocks.filter((b) => b.section === 'review').length})</span>
          </button>
        </div>
      </div>

      {/* Analysis Blocks List */}
      <div className="space-y-4">
        {filteredBlocks.map((b, blockIdx) => (
          <SingleBlockCard
            key={b.id || b.originalIndex}
            block={b}
            blockIndex={blockIdx}
            totalBlocks={filteredBlocks.length}
            draftId={draftId}
            defaultAsset={defaultAsset}
            isUploading={uploadingBlockIndex === b.originalIndex}
            onSetUploading={(val) => setUploadingBlockIndex(val ? b.originalIndex : null)}
            onUpdate={(updated) => handleUpdateBlock(b.originalIndex, updated)}
            onRemove={() => handleRemoveBlock(b.originalIndex)}
            onMoveUp={() => handleMoveBlock(blockIdx, 'up')}
            onMoveDown={() => handleMoveBlock(blockIdx, 'down')}
            onImageClick={onImageClick}
          />
        ))}

        {/* Add New Block Button */}
        <button
          type="button"
          data-testid="add-block-btn"
          onClick={handleAddBlock}
          className="w-full py-3 rounded-xl subtle-glass border border-dashed border-slate-700/80 hover:border-[#38BDF8] text-slate-300 hover:text-white flex items-center justify-center gap-2 text-xs font-bold transition-all group"
        >
          <PlusCircle className="w-4 h-4 text-[#38BDF8] group-hover:scale-110 transition-transform" />
          <span>+ Add Analysis Block ({activeTab === 'analysis' ? 'Another Timeframe' : 'Review Commentary'})</span>
        </button>
      </div>
    </div>
  );
};

interface SingleBlockCardProps {
  block: DescriptionBlockFormItem;
  blockIndex: number;
  totalBlocks: number;
  draftId?: string;
  defaultAsset?: string;
  isUploading: boolean;
  onSetUploading: (uploading: boolean) => void;
  onUpdate: (updated: DescriptionBlockFormItem) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onImageClick: (url: string, filename: string) => void;
}

const SingleBlockCard: React.FC<SingleBlockCardProps> = ({
  block,
  blockIndex,
  totalBlocks,
  draftId,
  defaultAsset,
  isUploading,
  onSetUploading,
  onUpdate,
  onRemove,
  onMoveUp,
  onMoveDown,
  onImageClick,
}) => {
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const attachments = useMemo(() => {
    if (block.attachments_preview && block.attachments_preview.length > 0) {
      return block.attachments_preview;
    }
    if ((block as any).attachments && (block as any).attachments.length > 0) {
      return (block as any).attachments;
    }
    if (block.attachment_ids && block.attachment_ids.length > 0) {
      return block.attachment_ids.map((id, idx) => ({
        attachment_id: id,
        order_index: idx,
        url: `/api/v1/attachments/${id}`,
        original_filename: `chart_${id}.png`,
        file_size: 0,
      }));
    }
    return [];
  }, [block.attachments_preview, (block as any).attachments, block.attachment_ids]);
  const currentImgIdx = Math.min(activeImgIdx, Math.max(0, attachments.length - 1));
  const activeAtt = attachments[currentImgIdx];

  const uploadAndAttachFile = async (file: File) => {
    try {
      onSetUploading(true);
      const res = await uploadAttachment(file, draftId);

      const newPreview: AttachmentItem = {
        attachment_id: res.id,
        order_index: block.attachments_preview?.length || 0,
        url: res.url,
        original_filename: res.original_filename,
        file_size: res.file_size,
      };

      const updatedAttIds = [...block.attachment_ids, res.id];
      const updatedPreviews = [...(block.attachments_preview || []), newPreview];

      onUpdate({
        ...block,
        attachment_ids: updatedAttIds,
        attachments_preview: updatedPreviews,
      });

      setActiveImgIdx(updatedPreviews.length - 1);
    } catch (err: any) {
      console.error('File upload failed:', err);
    } finally {
      onSetUploading(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          await uploadAndAttachFile(file);
        }
      }
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;

    for (let i = 0; i < files.length; i++) {
      if (files[i].type.startsWith('image/')) {
        await uploadAndAttachFile(files[i]);
      }
    }
  };

  const handleRemoveAttachment = (attId: number) => {
    const updatedIds = block.attachment_ids.filter((id) => id !== attId);
    const updatedPreviews = (block.attachments_preview || []).filter(
      (a) => a.attachment_id !== attId
    );
    onUpdate({
      ...block,
      attachment_ids: updatedIds,
      attachments_preview: updatedPreviews,
    });
    if (activeImgIdx >= updatedPreviews.length) {
      setActiveImgIdx(Math.max(0, updatedPreviews.length - 1));
    }
  };

  return (
    <div className="subtle-glass rounded-xl p-4 border border-slate-700/60 shadow-lg space-y-3.5">
      {/* Block Controls Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2">
          {/* Asset Selector */}
          <div className="flex items-center gap-1.5 bg-slate-900/60 px-2 py-0.5 rounded-lg border border-slate-700/60">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
              Asset:
            </span>
            <input
              type="text"
              data-testid={`midnight-block-asset-input-${blockIndex}`}
              value={block.asset ?? ''}
              onChange={(e) => onUpdate({ ...block, asset: e.target.value.toUpperCase() })}
              placeholder={defaultAsset || 'EURUSD, DXY...'}
              title="Analysis asset (independent from trade execution asset)"
              className="bg-transparent text-xs font-mono font-bold text-[#38BDF8] w-20 placeholder-slate-600 uppercase focus:outline-none"
            />
          </div>

          {/* Timeframe Selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
              TF:
            </span>
            <input
              type="text"
              value={block.timeframe || ''}
              onChange={(e) => onUpdate({ ...block, timeframe: e.target.value })}
              placeholder="e.g. 4H Context"
              className="glass-input px-2 py-0.5 rounded-lg text-xs font-mono font-bold text-[#38BDF8] w-24 placeholder-slate-600"
            />
          </div>

          {/* Quick timeframe presets */}
          <div className="hidden sm:flex items-center gap-1">
            {QUICK_TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onUpdate({ ...block, timeframe: tf })}
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded border transition-all ${
                  block.timeframe === tf
                    ? 'bg-[#3278F6]/30 border-[#3278F6] text-white font-bold'
                    : 'bg-slate-900/50 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        {/* Move up / down / remove buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={blockIndex === 0}
            className="p-1 rounded-lg subtle-glass border border-slate-700/50 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
            title="Move block up"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={blockIndex === totalBlocks - 1}
            className="p-1 rounded-lg subtle-glass border border-slate-700/50 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
            title="Move block down"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="p-1 rounded-lg subtle-glass border border-slate-700/50 text-rose-400 hover:text-rose-200 hover:border-rose-500/50 transition-colors"
            title="Remove block"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Two-Column Responsive Desktop Layout: Left Commentary / Right Screenshot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left 5 cols (40%): Commentary & Rationale with Ctrl+V support */}
        <div className="lg:col-span-5 flex flex-col justify-between space-y-2">
          <div className="flex-1 flex flex-col space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase tracking-wider font-mono">
              <span>Technical Notes</span>
              <span className="text-[10px] text-slate-500 flex items-center gap-1 font-normal lowercase">
                <ClipboardPaste className="w-3 h-3 text-[#38BDF8]" /> paste chart anytime
              </span>
            </div>
            <textarea
              data-testid={`block-content-${blockIndex}`}
              value={block.content}
              onChange={(e) => onUpdate({ ...block, content: e.target.value })}
              onPaste={handlePaste}
              placeholder="Detail the market structure, key levels swept, order flow imbalance, or execution logic. You can paste screenshots with Ctrl+V directly into this field..."
              rows={9}
              className="glass-input p-3 rounded-xl text-xs sm:text-sm text-slate-100 placeholder-slate-500 w-full flex-1 resize-y focus:ring-2 focus:ring-[#3278F6]/50 leading-relaxed font-sans"
            />
          </div>
        </div>

        {/* Right 7 cols (60%): High-Resolution Screenshot Canvas & Upload Zone */}
        <div className="lg:col-span-7 flex flex-col space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase tracking-wider font-mono">
            <span>Chart Screenshot ({attachments.length})</span>
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  uploadAndAttachFile(e.target.files[0]);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="text-[11px] text-[#38BDF8] hover:underline flex items-center gap-1 font-normal uppercase"
            >
              <Upload className="w-3 h-3" /> Upload Image
            </button>
          </div>

          {activeAtt ? (
            /* Screenshot Display Card */
            <div className="space-y-2">
              <div
                className="relative group rounded-xl overflow-hidden border border-slate-700/80 bg-[#060A13]/80 h-64 sm:h-72 w-full flex items-center justify-center cursor-pointer hover:border-[#38BDF8]/60 transition-all shadow-md"
                onClick={() => onImageClick(activeAtt.url, activeAtt.original_filename)}
              >
                <img
                  src={activeAtt.url}
                  alt={activeAtt.original_filename}
                  className="max-h-full max-w-full object-contain select-none transition-transform group-hover:scale-[1.01]"
                />
                {/* Zoom overlay banner */}
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                  <span className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700 text-white text-xs font-semibold shadow-lg">
                    <Maximize2 className="w-4 h-4 text-[#38BDF8]" />
                    Zoom Full Resolution
                  </span>
                </div>
                {/* Image info bar */}
                <div className="absolute bottom-0 inset-x-0 px-3 py-1.5 bg-[#060A13]/90 backdrop-blur-md text-[11px] text-slate-400 flex items-center justify-between border-t border-slate-800">
                  <span className="truncate max-w-[280px] font-mono">
                    {activeAtt.original_filename}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveAttachment(activeAtt.attachment_id);
                    }}
                    className="text-rose-400 hover:text-rose-300 p-0.5"
                    title="Remove this image"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Thumbnails if > 1 screenshot */}
              {attachments.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto py-1">
                  {attachments.map((att, idx) => (
                    <button
                      key={att.attachment_id}
                      type="button"
                      onClick={() => setActiveImgIdx(idx)}
                      className={`h-14 w-20 rounded-lg overflow-hidden border p-0.5 bg-black/50 shrink-0 transition-all ${
                        idx === currentImgIdx
                          ? 'border-[#38BDF8] ring-2 ring-[#38BDF8]/40'
                          : 'border-slate-800 opacity-60 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={att.url}
                        alt={att.original_filename}
                        className="w-full h-full object-cover rounded"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Upload / Drag & Drop Target */
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`h-64 sm:h-72 rounded-xl border-2 border-dashed flex flex-col items-center justify-center p-6 text-center cursor-pointer transition-all ${
                isDragOver
                  ? 'border-[#38BDF8] bg-blue-500/10'
                  : 'border-slate-700/70 hover:border-slate-500 bg-[#060A13]/50'
              }`}
            >
              {isUploading ? (
                <div className="flex flex-col items-center gap-2">
                  <Loader2 className="w-8 h-8 text-[#38BDF8] animate-spin" />
                  <span className="text-xs text-slate-300 font-semibold">
                    Uploading screenshot...
                  </span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 max-w-sm">
                  <div className="p-3 rounded-full bg-slate-800/80 border border-slate-700 text-[#38BDF8]">
                    <ImageIcon className="w-6 h-6" />
                  </div>
                  <div className="text-xs font-bold text-slate-200">
                    Drop chart screenshot here, or click to browse
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Supports PNG, JPG, WebP. You can also press <strong className="text-slate-200">Ctrl+V</strong> inside the notes box.
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
