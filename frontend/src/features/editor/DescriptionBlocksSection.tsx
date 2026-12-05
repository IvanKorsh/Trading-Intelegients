import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DescriptionBlockFormItem, SectionType } from '../../types/trade';
import { BlockEditor } from './BlockEditor';
import { PlusCircle, FileText, CheckCircle2, Layers } from 'lucide-react';

interface DescriptionBlocksSectionProps {
  blocks: DescriptionBlockFormItem[];
  draftId?: string;
  defaultAsset?: string;
  onChange: (updated: DescriptionBlockFormItem[]) => void;
  onImageClick: (url: string, filename: string) => void;
}

export const DescriptionBlocksSection: React.FC<DescriptionBlocksSectionProps> = ({
  blocks,
  draftId,
  defaultAsset,
  onChange,
  onImageClick,
}) => {
  const { t, i18n } = useTranslation(['editor', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');

  const [activeTab, setActiveTab] = useState<SectionType>('analysis');
  const [lastAddedIndex, setLastAddedIndex] = useState<number | null>(null);

  const filteredBlocks = blocks
    .map((b, originalIndex) => ({ ...b, originalIndex }))
    .filter((b) => b.section === activeTab);

  const handleUpdateBlock = (originalIndex: number, updatedBlock: DescriptionBlockFormItem) => {
    const next = [...blocks];
    next[originalIndex] = updatedBlock;
    onChange(next);
  };

  const handleRemoveBlock = (originalIndex: number) => {
    onChange(blocks.filter((_, i) => i !== originalIndex));
  };

  const handleAddBlock = () => {
    const currentSectionCount = blocks.filter((b) => b.section === activeTab).length;
    const newBlock: DescriptionBlockFormItem = {
      section: activeTab,
      order_index: currentSectionCount,
      timeframe: activeTab === 'analysis' ? (currentSectionCount === 0 ? '4H' : currentSectionCount === 1 ? '1H' : '15M') : undefined,
      content: '',
      attachment_ids: [],
      attachments_preview: [],
    };
    const nextBlocks = [...blocks, newBlock];
    setLastAddedIndex(nextBlocks.length - 1);
    onChange(nextBlocks);
  };

  const handleMoveBlock = (currentIndex: number, direction: 'up' | 'down') => {
    const sectionItems = blocks.filter((b) => b.section === activeTab);
    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;

    if (targetIndex < 0 || targetIndex >= sectionItems.length) return;

    // Swap order_index
    const itemA = sectionItems[currentIndex];
    const itemB = sectionItems[targetIndex];

    const updated = blocks.map((b) => {
      if (b === itemA) return { ...b, order_index: targetIndex };
      if (b === itemB) return { ...b, order_index: currentIndex };
      return b;
    });

    // Re-sort by order_index
    updated.sort((a, b) => a.order_index - b.order_index);
    onChange(updated);
  };

  const analysisCount = blocks.filter((b) => b.section === 'analysis').length;
  const reviewCount = blocks.filter((b) => b.section === 'review').length;

  return (
    <section className="bg-[#151619] border border-[#26282c] rounded-xl p-3 sm:p-3.5 shadow-sm space-y-3">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#24262b] pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#1c1d22] border border-[#2b2d35] flex items-center justify-center text-[#38bdf8] shadow-inner">
            <Layers className="w-3.5 h-3.5" />
          </div>
          <div>
            <h2 className="text-xs font-semibold text-[#f4f4f5] tracking-wide uppercase flex items-center gap-2">
              <span>{t('editor:sections.workspace')}</span>
              <span className="text-[10px] font-medium text-[#52525b] normal-case tracking-normal">
                (Analysis & Review)
              </span>
            </h2>
            <p className="text-[11px] text-[#71717a]">
              {t('editor:sections.workspace_desc')}
            </p>
          </div>
        </div>

        {/* Primary Workspace CTA */}
        <button
          type="button"
          data-testid="add-block-btn"
          onClick={handleAddBlock}
          className="flex items-center gap-2 text-xs font-semibold text-[#38bdf8] hover:text-white bg-[#192233] hover:bg-[#202c42] border border-[#38bdf8]/40 hover:border-[#38bdf8]/70 rounded-lg px-3.5 py-1.5 transition shadow-xs cursor-pointer"
        >
          <PlusCircle className="w-3.5 h-3.5 text-[#38bdf8]" />
          <span>{isEn ? '+ Add block' : '+ Додати блок'}</span>
        </button>
      </div>

      {/* Expressive Tab Strip: Shared Analysis vs Review */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 p-1 bg-[#101114] border border-[#24262b] rounded-lg">
          <button
            type="button"
            data-testid="analysis-tab-btn"
            onClick={() => setActiveTab('analysis')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              activeTab === 'analysis'
                ? 'bg-[#1c2433] text-[#7dd3fc] border border-[#38bdf8]/40 shadow-xs'
                : 'text-[#8a8d93] hover:text-[#f4f4f5] hover:bg-[#18191d] border border-transparent'
            }`}
          >
            <FileText className={`w-3.5 h-3.5 ${activeTab === 'analysis' ? 'text-[#38bdf8]' : 'text-[#71717a]'}`} />
            <span>Shared Analysis</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
              activeTab === 'analysis' ? 'bg-[#38bdf8]/20 text-[#38bdf8]' : 'bg-[#1e2025] text-[#71717a]'
            }`}>
              {analysisCount}
            </span>
          </button>

          <button
            type="button"
            data-testid="review-tab-btn"
            onClick={() => setActiveTab('review')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              activeTab === 'review'
                ? 'bg-[#15261e] text-[#6ee7b7] border border-[#34d399]/40 shadow-xs'
                : 'text-[#8a8d93] hover:text-[#f4f4f5] hover:bg-[#18191d] border border-transparent'
            }`}
          >
            <CheckCircle2 className={`w-3.5 h-3.5 ${activeTab === 'review' ? 'text-[#34d399]' : 'text-[#71717a]'}`} />
            <span>Review</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
              activeTab === 'review' ? 'bg-[#34d399]/20 text-[#34d399]' : 'bg-[#1e2025] text-[#71717a]'
            }`}>
              {reviewCount}
            </span>
          </button>
        </div>
      </div>

      {/* Render blocks of the active tab */}
      {filteredBlocks.length === 0 ? (
        <div className="text-center py-10 px-4 border-2 border-dashed border-[#26282c] rounded-xl text-[#71717a] text-xs bg-[#121316]/60 space-y-2">
          <p className="font-medium text-[#a1a1aa]">
            {isEn ? 'No description blocks in this section yet.' : 'Немає описів у цій секції.'}
          </p>
          <div>
            <button
              type="button"
              onClick={handleAddBlock}
              className="text-[#38bdf8] hover:text-white font-semibold underline cursor-pointer"
            >
              {isEn ? 'Add the first block' : 'Додати перший блок'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredBlocks.map((item, localIdx) => (
            <BlockEditor
              key={item.originalIndex}
              block={item}
              blockIndex={localIdx}
              totalBlocks={filteredBlocks.length}
              draftId={draftId}
              defaultAsset={defaultAsset}
              autoFocusTextarea={item.originalIndex === lastAddedIndex}
              onUpdate={(updated) => handleUpdateBlock(item.originalIndex, updated)}
              onRemove={() => handleRemoveBlock(item.originalIndex)}
              onMoveUp={() => handleMoveBlock(localIdx, 'up')}
              onMoveDown={() => handleMoveBlock(localIdx, 'down')}
              onImageClick={onImageClick}
            />
          ))}

          {/* Bottom Add Block button for convenient continuous adding */}
          <div className="pt-2 flex justify-center">
            <button
              type="button"
              data-testid="add-block-bottom-btn"
              onClick={handleAddBlock}
              className="flex items-center gap-2 text-xs font-semibold text-[#8a8d93] hover:text-[#f4f4f5] bg-[#121316] hover:bg-[#1c1d22] border border-[#26282c] hover:border-[#383a42] rounded-lg px-4 py-2 transition shadow-xs cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5 text-[#38bdf8]" />
              <span>{isEn ? '+ Add next block' : '+ Додати наступний блок'}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
