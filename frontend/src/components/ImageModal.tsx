import React, { useEffect, useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react';

export interface GalleryImage {
  src: string;
  alt?: string;
  section?: 'analysis' | 'review' | string;
}

interface ImageModalProps {
  src: string | null;
  alt?: string;
  images?: GalleryImage[];
  initialIndex?: number;
  onClose: () => void;
}

export const ImageModal: React.FC<ImageModalProps> = ({
  src,
  alt,
  images = [],
  initialIndex = 0,
  onClose,
}) => {
  const [currentIndex, setCurrentIndex] = useState<number>(initialIndex);
  const [scale, setScale] = useState<number>(1);

  // Sync index when initialIndex or src changes
  useEffect(() => {
    if (images.length > 0) {
      if (initialIndex >= 0 && initialIndex < images.length) {
        setCurrentIndex(initialIndex);
      } else if (src) {
        const found = images.findIndex((img) => img.src === src);
        if (found !== -1) setCurrentIndex(found);
      }
    }
  }, [src, initialIndex, images]);

  // Reset scale when image changes
  useEffect(() => {
    setScale(1);
  }, [currentIndex, src]);

  const activeImage =
    images.length > 0 && currentIndex >= 0 && currentIndex < images.length
      ? images[currentIndex]
      : src
      ? { src, alt }
      : null;

  const hasNext = images.length > 1 && currentIndex < images.length - 1;
  const hasPrev = images.length > 1 && currentIndex > 0;

  const handleNext = () => {
    if (hasNext) setCurrentIndex((prev) => prev + 1);
  };

  const handlePrev = () => {
    if (hasPrev) setCurrentIndex((prev) => prev - 1);
  };

  const zoomIn = () => setScale((s) => Math.min(s + 0.25, 3.0));
  const zoomOut = () => setScale((s) => Math.max(s - 0.25, 0.5));
  const resetZoom = () => setScale(1);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') handleNext();
      if (e.key === 'ArrowLeft') handlePrev();
      if (e.key === '+' || e.key === '=') zoomIn();
      if (e.key === '-') zoomOut();
      if (e.key === '0') resetZoom();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, hasNext, hasPrev]);

  if (!activeImage) return null;

  return (
    <div
      data-testid="image-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4 animate-fade-in select-none"
      onClick={onClose}
    >
      <div
        className="relative max-w-7xl w-full max-h-[94vh] flex flex-col bg-[#161719] rounded-xl overflow-hidden border border-[#26282c] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#121315] border-b border-[#26282c] text-xs">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-[#ededed] tracking-wide truncate max-w-md">
              {activeImage.alt || 'Скриншот'}
            </span>
            {activeImage.section && (
              <span className="px-2 py-0.5 rounded text-[10px] uppercase font-medium bg-[#161719] border border-[#26282c] text-[#8a8d93]">
                {activeImage.section === 'analysis' ? 'Аналіз' : 'Review'}
              </span>
            )}
            {images.length > 1 && (
              <span className="text-[#8a8d93] font-mono text-[11px]">
                {currentIndex + 1} / {images.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Zoom Controls */}
            <div className="flex items-center gap-1 bg-[#161719] rounded-md p-0.5 border border-[#26282c]">
              <button
                type="button"
                data-testid="zoom-out-btn"
                onClick={zoomOut}
                disabled={scale <= 0.5}
                className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#26282c] disabled:opacity-40 transition"
                title="Зменшити (-)"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                data-testid="zoom-reset-btn"
                onClick={resetZoom}
                className="px-1.5 py-0.5 font-mono text-[11px] text-[#8a8d93] hover:text-[#ededed]"
                title="Скинути масштаб (0)"
              >
                {Math.round(scale * 100)}%
              </button>
              <button
                type="button"
                data-testid="zoom-in-btn"
                onClick={zoomIn}
                disabled={scale >= 3.0}
                className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#26282c] disabled:opacity-40 transition"
                title="Збільшити (+)"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={resetZoom}
                className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#26282c] transition"
                title="Скинути до 100%"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              data-testid="image-modal-close-btn"
              className="p-1.5 rounded-md bg-[#161719] hover:bg-[#26282c] text-[#8a8d93] hover:text-[#ededed] border border-[#26282c] transition ml-2"
              title="Закрити (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Viewport Area with Image & Navigation Chevrons */}
        <div className="relative flex-1 overflow-auto flex items-center justify-center p-4 bg-[#0d0e10] min-h-[50vh] max-h-[82vh]">
          {hasPrev && (
            <button
              type="button"
              data-testid="image-modal-prev-btn"
              onClick={handlePrev}
              className="absolute left-4 z-20 p-2.5 rounded-full bg-[#161719]/90 hover:bg-[#1c1d20] border border-[#26282c] text-[#ededed] shadow-lg transition"
              title="Попереднє зображення (←)"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          <div
            className="transition-transform duration-150 ease-out flex items-center justify-center max-w-full max-h-full"
            style={{ transform: `scale(${scale})` }}
          >
            <img
              src={activeImage.src}
              alt={activeImage.alt || 'Screenshot full view'}
              className="max-h-[78vh] max-w-full object-contain rounded-lg shadow-2xl pointer-events-auto"
            />
          </div>

          {hasNext && (
            <button
              type="button"
              data-testid="image-modal-next-btn"
              onClick={handleNext}
              className="absolute right-4 z-20 p-2.5 rounded-full bg-[#161719]/90 hover:bg-[#1c1d20] border border-[#26282c] text-[#ededed] shadow-lg transition"
              title="Наступне зображення (→)"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
