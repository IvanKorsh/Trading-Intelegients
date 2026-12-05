with open('design-prototypes/r2/src/components/TradeEditor.tsx', 'r', encoding='utf-8', newline='') as f:
    text = f.read()

old_props = """interface TradeEditorProps {
  initialIdea?: TradingIdea | null;
  onSave: (savedIdea: TradingIdea) => void;
  onCancel: () => void;
  onOpenScreenshot: (url: string, title: string) => void;
  onTriggerQuickClose: (idea: TradingIdea, executionId: string) => void;
}

export const TradeEditor: React.FC<TradeEditorProps> = ({
  initialIdea,
  onSave,
  onCancel,
  onOpenScreenshot,
  onTriggerQuickClose,
}) => {"""

new_props = """interface TradeEditorProps {
  initialIdea?: TradingIdea | null;
  onSave: (savedIdea: TradingIdea) => void;
  onCancel: () => void;
  onOpenScreenshot: (url: string, title: string) => void;
  onTriggerQuickClose: (idea: TradingIdea, executionId: string) => void;
  variant?: 'A' | 'B' | 'C';
  onVariantChange?: (variant: 'A' | 'B' | 'C') => void;
}

export const TradeEditor: React.FC<TradeEditorProps> = ({
  initialIdea,
  onSave,
  onCancel,
  onOpenScreenshot,
  onTriggerQuickClose,
  variant = 'B',
  onVariantChange,
}) => {"""

old_return = """  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5 animate-fade-in">
      {/* 4.1. COMPACT HEADER */}"""

new_return = """  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5 animate-fade-in relative">
      {/* R2.2 VISUAL EXPERIMENT SELECTOR */}
      <div className="p-3 rounded-2xl liquid-glass flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl border border-slate-700/60">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
          <div>
            <div className="text-xs font-bold text-white tracking-wide flex items-center gap-2">
              <span>Liquid Glass Visual Experiment R2.2</span>
              <span className="text-[10px] px-2 py-0.2 rounded-full font-mono bg-blue-500/20 text-[#38BDF8] border border-blue-500/30">
                Active: Variant {variant}
              </span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              {variant === 'A' && 'Variant A: Dark #060A13 + Micro-Grain Noise + Crisp Specular Rim'}
              {variant === 'B' && 'Variant B: Layered Liquid Glass + Soft Gradient Under-plates + 175% Translucency'}
              {variant === 'C' && 'Variant C: Frosted Graphite #08090C + Achromatic Matte + Platinum Borders'}
            </div>
          </div>
        </div>

        {onVariantChange && (
          <div className="flex items-center gap-1.5 p-1 bg-black/40 rounded-xl border border-slate-700/60 shrink-0">
            <button
              type="button"
              onClick={() => onVariantChange('A')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                variant === 'A'
                  ? 'bg-[#3278F6] text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Variant A
            </button>
            <button
              type="button"
              onClick={() => onVariantChange('B')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                variant === 'B'
                  ? 'bg-[#3278F6] text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Variant B
            </button>
            <button
              type="button"
              onClick={() => onVariantChange('C')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                variant === 'C'
                  ? 'bg-slate-200 text-slate-950 shadow-md font-extrabold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Variant C
            </button>
          </div>
        )}
      </div>

      {/* 4.1. COMPACT HEADER */}"""

text = text.replace(old_props.replace('\n', '\r\n'), new_props.replace('\n', '\r\n'))
text = text.replace(old_return.replace('\n', '\r\n'), new_return.replace('\n', '\r\n'))

with open('design-prototypes/r2/src/components/TradeEditor.tsx', 'w', encoding='utf-8', newline='') as f:
    f.write(text)

print('TradeEditor updated successfully!')
