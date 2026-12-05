import React, { useRef, useState, useEffect, useMemo } from 'react';
import type { DescriptionBlockFormItem, AttachmentItem } from '../../types/trade';
import { uploadAttachment } from '../../api/attachments';
import {
  Trash2,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Maximize2,
  Image as ImageIcon,
  Plus,
} from 'lucide-react';

interface BlockEditorProps {
  block: DescriptionBlockFormItem;
  blockIndex: number;
  totalBlocks: number;
  draftId?: string;
  defaultAsset?: string;
  autoFocusTextarea?: boolean;
  onUpdate: (updated: DescriptionBlockFormItem) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onImageClick: (url: string, filename: string) => void;
  onUploadStateChange?: (uploading: boolean) => void;
  onUploadError?: (error: string) => void;
}

const QUICK_TIMEFRAMES = ['Daily', '4H', '1H', '15M', '5M', '1M'];

export const BlockEditor: React.FC<BlockEditorProps> = ({
  block,
  blockIndex,
  totalBlocks,
  draftId,
  defaultAsset,
  autoFocusTextarea,
  onUpdate,
  onRemove,
  onMoveUp,
  onMoveDown,
  onImageClick,
  onUploadStateChange,
  onUploadError,
}) => {
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (autoFocusTextarea && textareaRef.current) {
      textareaRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      textareaRef.current.focus();
    }
  }, [autoFocusTextarea]);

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

  // Ctrl+V Paste handler for screenshots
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

  // Drag and Drop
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

  const uploadAndAttachFile = async (file: File) => {
    try {
      setIsUploading(true);
      onUploadStateChange?.(true);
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

      // Switch to newly uploaded image
      setActiveImgIdx(updatedPreviews.length - 1);
    } catch (err: any) {
      const msg = err.message || 'Помилка завантаження файлу';
      onUploadError?.(msg);
      alert(`Помилка завантаження скриншота: ${msg}`);
    } finally {
      setIsUploading(false);
      onUploadStateChange?.(false);
    }
  };

  const handleRemoveImage = (imgIdx: number) => {
    const updatedAttIds = block.attachment_ids.filter((_, i) => i !== imgIdx);
    const updatedPreviews = (block.attachments_preview || []).filter((_, i) => i !== imgIdx);
    onUpdate({
      ...block,
      attachment_ids: updatedAttIds,
      attachments_preview: updatedPreviews,
    });
    if (activeImgIdx >= updatedPreviews.length) {
      setActiveImgIdx(Math.max(0, updatedPreviews.length - 1));
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
      className={`bg-[#101114] border rounded-xl p-4 sm:p-5 transition-all relative shadow-sm ${
        isDragOver
          ? 'border-[#38bdf8] bg-[#141b26] ring-1 ring-[#38bdf8]/30'
          : 'border-[#26282c] hover:border-[#383a42]'
      }`}
    >
      {/* Block top bar: Title, Asset, Timeframes, Move & Delete controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#24262b] pb-2.5 mb-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#f4f4f5] bg-[#1a1b20] px-2 py-0.5 rounded-md border border-[#2f323a] shadow-xs">
            Блок #{blockIndex + 1}
          </span>

          {/* Asset input */}
          <div className="flex items-center gap-1.5 bg-[#141518] px-2 py-0.5 rounded-md border border-[#26282c]">
            <span className="text-[10px] font-semibold uppercase text-[#71717a] font-mono">
              Актив:
            </span>
            <input
              type="text"
              data-testid={`block-asset-input-${blockIndex}`}
              value={block.asset ?? ''}
              onChange={(e) => onUpdate({ ...block, asset: e.target.value.toUpperCase() })}
              placeholder={defaultAsset || 'EURUSD, DXY...'}
              title="Актив для цього блоку аналізу (за замовчуванням актив ідеї)"
              className="w-20 bg-transparent text-[11px] font-bold text-[#38bdf8] placeholder-[#52525b] uppercase focus:outline-none"
            />
          </div>

          {/* Timeframe Chips */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] font-semibold text-[#71717a] mr-0.5">TF:</span>
            {QUICK_TIMEFRAMES.map((tf) => {
              const isSelected = block.timeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  data-testid={`timeframe-btn-${tf}`}
                  onClick={() => onUpdate({ ...block, timeframe: block.timeframe === tf ? undefined : tf })}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#222736] border-[#38bdf8]/60 text-[#38bdf8] font-bold ring-1 ring-[#38bdf8]/20 shadow-xs'
                      : 'bg-[#141518] border-[#26282c] text-[#8a8d93] hover:text-[#f4f4f5] hover:border-[#383a42] hover:bg-[#1a1b20]'
                  }`}
                >
                  {tf}
                </button>
              );
            })}
            <input
              type="text"
              data-testid="block-timeframe-input"
              value={block.timeframe || ''}
              onChange={(e) => onUpdate({ ...block, timeframe: e.target.value })}
              placeholder="Свій (2H...)"
              className="w-16 bg-[#141518] border border-[#26282c] rounded-md px-1.5 py-0.5 text-[10px] text-[#f4f4f5] placeholder-[#52525b] focus:outline-none focus:border-[#38bdf8]"
            />
          </div>
        </div>

        {/* Reorder and Delete controls */}
        <div className="flex items-center gap-1">
          {blockIndex > 0 && (
            <button
              type="button"
              onClick={onMoveUp}
              className="p-1.5 text-[#8a8d93] hover:text-[#f4f4f5] rounded-md hover:bg-[#1c1d22] border border-transparent hover:border-[#2f323a] transition cursor-pointer"
              title="Перемістити вище"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          )}
          {blockIndex < totalBlocks - 1 && (
            <button
              type="button"
              onClick={onMoveDown}
              className="p-1.5 text-[#8a8d93] hover:text-[#f4f4f5] rounded-md hover:bg-[#1c1d22] border border-transparent hover:border-[#2f323a] transition cursor-pointer"
              title="Перемістити нижче"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          )}
          {totalBlocks > 1 && (
            <button
              type="button"
              onClick={onRemove}
              className="p-1.5 text-[#8a8d93] hover:text-[#f87171] rounded-md hover:bg-[#281719] border border-transparent hover:border-[#4d2528] ml-1 transition cursor-pointer"
              title="Видалити блок"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Hidden file input for manual file selection */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={(e) => {
          if (e.target.files?.[0]) uploadAndAttachFile(e.target.files[0]);
        }}
        accept="image/*"
        className="hidden"
      />

      {/* 2-Column Responsive Layout: Left 58% Notes, Right 42% Chart Dropzone/Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left Column: Commentary / Notes */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-2">
          <div className="relative flex-1 flex flex-col">
            <textarea
              ref={textareaRef}
              data-testid="block-textarea"
              value={block.content}
              onChange={(e) => onUpdate({ ...block, content: e.target.value })}
              onPaste={handlePaste}
              placeholder={`Аналітичний контекст та логіка входу ${
                block.timeframe ? `для ${block.timeframe}` : ''
              }...\n\nВставте скриншот через Ctrl+V або перетягніть праворуч!`}
              className="w-full h-full min-h-[180px] bg-[#141518] border border-[#26282c] focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8]/20 rounded-lg p-3.5 text-xs text-[#f4f4f5] placeholder-[#52525b] focus:outline-none leading-relaxed resize-y transition"
            />

            {isUploading && (
              <div className="absolute top-3 right-3 bg-[#101114]/95 border border-[#26282c] px-2.5 py-1 rounded-md flex items-center gap-1.5 text-xs text-[#f4f4f5] shadow-md backdrop-blur-xs">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38bdf8]" />
                <span>Завантаження...</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#71717a]">
            <span>Підтримується Ctrl+V у полі нотаток</span>
            {block.content && (
              <span className="text-[10px] text-[#a1a1aa] font-mono">
                {block.content.length} симв.
              </span>
            )}
          </div>
        </div>

        {/* Right Column: Chart Dropzone & Large Preview */}
        <div className="lg:col-span-5 flex flex-col justify-between">
          {attachments.length > 0 && activeAtt ? (
            <div className="space-y-2.5">
              {/* Primary Large Image Preview */}
              <div
                className="relative group rounded-lg overflow-hidden border border-[#282a30] bg-[#090a0c] h-52 sm:h-60 w-full flex items-center justify-center p-2 cursor-pointer hover:border-[#38bdf8] transition shadow-inner"
                onClick={() => onImageClick(activeAtt.url, activeAtt.original_filename)}
                title="Натисніть для перегляду у повному розмірі"
              >
                <img
                  src={activeAtt.url}
                  alt={activeAtt.original_filename}
                  className="max-h-full max-w-full object-contain select-none"
                />

                {/* Hover overlay with quick actions */}
                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-between px-2.5">
                  {attachments.length > 1 && currentImgIdx > 0 ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveImgIdx(currentImgIdx - 1);
                      }}
                      className="p-1.5 rounded-md bg-[#161719]/90 text-[#ededed] hover:text-white hover:bg-[#202227] transition"
                      title="Попереднє"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  ) : <div />}

                  <div className="flex items-center gap-2 pointer-events-auto">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onImageClick(activeAtt.url, activeAtt.original_filename);
                      }}
                      className="p-1.5 rounded-md bg-[#161719]/90 border border-[#26282c] text-[#ededed] hover:text-white hover:bg-[#202227] transition shadow-sm"
                      title="Збільшити"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveImage(currentImgIdx);
                      }}
                      className="p-1.5 rounded-md bg-[#281719]/90 border border-[#4d2729] text-[#f87171] hover:text-white hover:bg-[#3d1e21] transition shadow-sm"
                      title="Видалити скриншот"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {attachments.length > 1 && currentImgIdx < attachments.length - 1 ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveImgIdx(currentImgIdx + 1);
                      }}
                      className="p-1.5 rounded-md bg-[#161719]/90 text-[#ededed] hover:text-white hover:bg-[#202227] transition"
                      title="Наступне"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  ) : <div />}
                </div>

                {/* Bottom title strip */}
                <div className="absolute bottom-0 inset-x-0 p-1.5 bg-[#101114]/90 backdrop-blur-xs text-[10px] text-[#8a8d93] truncate border-t border-[#24262b]">
                  {activeAtt.original_filename}
                </div>
              </div>

              {/* Thumbnails row (if multiple images) or Add More button */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {attachments.map((att, i) => {
                    const isActive = i === currentImgIdx;
                    return (
                      <button
                        key={att.attachment_id}
                        type="button"
                        onClick={() => setActiveImgIdx(i)}
                        className={`h-10 w-14 rounded-md overflow-hidden border shrink-0 transition bg-[#090a0c] p-0.5 flex items-center justify-center cursor-pointer ${
                          isActive
                            ? 'border-[#38bdf8] ring-1 ring-[#38bdf8]/40'
                            : 'border-[#26282c] opacity-60 hover:opacity-100 hover:border-[#383a42]'
                        }`}
                      >
                        <img
                          src={att.url}
                          alt={att.original_filename}
                          className="max-h-full max-w-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 text-[11px] font-medium text-[#8a8d93] hover:text-[#f4f4f5] px-2.5 py-1 rounded-md bg-[#141518] border border-[#26282c] hover:border-[#383a42] hover:bg-[#1a1b20] shrink-0 transition cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-[#38bdf8]" />
                  <span>Додати</span>
                </button>
              </div>
            </div>
          ) : (
            /* Empty State: Large Prominent Upload Dropzone */
            <div
              onClick={() => fileInputRef.current?.click()}
              className="h-full min-h-[180px] border-2 border-dashed border-[#2b2d33] hover:border-[#38bdf8]/60 rounded-xl p-4 flex flex-col items-center justify-center gap-2.5 cursor-pointer transition bg-[#141518]/40 hover:bg-[#141a24] text-center group"
            >
              <div className="p-3 rounded-full bg-[#101114] border border-[#26282c] group-hover:border-[#38bdf8]/40 text-[#8a8d93] group-hover:text-[#38bdf8] transition shadow-inner">
                <ImageIcon className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#ededed] group-hover:text-white transition">
                  Додати графік (клік або Drag & Drop)
                </p>
                <p className="text-[10px] text-[#71717a] mt-0.5">
                  Прев’ю графіка відображатиметься тут у високій роздільності
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
