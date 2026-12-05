import React from 'react';
import { Sparkles, TrendingUp, Shield, Layers, ArrowUpRight, CheckCircle2 } from 'lucide-react';

export const GlassPlayground: React.FC = () => {
  const sampleCard = (
    title: string,
    tag: string,
    styleClass: string,
    subtitle: string,
    badgeColor: string,
  ) => (
    <div className={`rounded-2xl p-5 flex flex-col justify-between h-[340px] relative ${styleClass}`}>
      {/* Top Header */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${badgeColor}`}>
            {tag}
          </span>
          <span className="text-[11px] text-slate-300 font-mono">BTCUSDT · Breakout</span>
        </div>
        <h3 className="text-lg font-bold text-white tracking-tight">{title}</h3>
        <p className="text-xs text-slate-300 mt-1 leading-relaxed">{subtitle}</p>
      </div>

      {/* Center Metric Display */}
      <div className="my-auto py-2">
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-extrabold text-[#10D6A0] font-mono leading-none">
            +2.1R
          </span>
          <span className="text-sm font-semibold text-[#10D6A0] font-mono">
            (+$1,850.00)
          </span>
        </div>
        <div className="text-[11px] text-slate-300 mt-1 flex items-center gap-2">
          <span>Risk Allocated: <strong className="text-white font-mono">1.0%</strong></span>
          <span>•</span>
          <span>Account: <strong className="text-white">FundingPips 100K</strong></span>
        </div>
      </div>

      {/* Bottom Specs & Visual Indicator */}
      <div className="pt-3 border-t border-slate-700/40 flex items-center justify-between text-xs">
        <div className="flex items-center gap-1.5 text-slate-300">
          <CheckCircle2 className="w-4 h-4 text-[#10D6A0]" />
          <span>Exit Target Reached at 69,850</span>
        </div>
        <span className="text-[11px] font-mono text-slate-400">15m Entry</span>
      </div>
    </div>
  );

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Playground Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold text-[#38BDF8] tracking-wider uppercase mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Design System · Material Laboratory R2.1</span>
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">
            Glass Playground — Darker Liquid Glass Refinement
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Side-by-side evaluation of deep midnight base, restrained atmospheric lighting, and high-contrast liquid glass translucency.
          </p>
        </div>

        <div className="px-3 py-1.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-[#38BDF8] font-mono flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#38BDF8] animate-pulse"></span>
          <span>R2.1 Visual Acceptance Spec</span>
        </div>
      </div>

      {/* Ambient background demonstration notice */}
      <div className="p-3.5 rounded-xl glass-panel text-xs text-slate-300 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-[#A278F7]" />
          <span>Restrained atmospheric gradient: deep #060A13 base with subtle upper-right blue (14%) & bottom purple (7%) reflections.</span>
        </div>
        <span className="text-[11px] text-slate-400 font-mono">Apple macOS / VisionOS Pro Dark Aesthetic</span>
      </div>

      {/* 4 Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Variant 1: R1 Solid Opaque */}
        <div>
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center justify-between">
            <span>1. R1 Solid Opaque</span>
            <span className="text-[10px] text-slate-500 font-mono">0% Translucency</span>
          </div>
          {sampleCard(
            'Solid Opaque (R1)',
            'R1 BASELINE',
            'playground-r1-opaque',
            'Heavy opaque dark blue box (#101C31). Background lighting and subtle depth are completely blocked.',
            'bg-slate-700/30 text-slate-300 border-slate-600/40',
          )}
          <div className="text-[11px] text-slate-400 mt-2 px-1 space-y-0.5 font-mono">
            <div>bg: #101C31 (100% solid)</div>
            <div>backdrop-filter: none</div>
            <div>specular highlight: none</div>
          </div>
        </div>

        {/* Variant 2: Frosted Glass */}
        <div>
          <div className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2 flex items-center justify-between">
            <span>2. Frosted Glass</span>
            <span className="text-[10px] text-blue-400 font-mono">35% Translucency</span>
          </div>
          {sampleCard(
            'Frosted Glass',
            'FROSTED',
            'playground-frosted-glass',
            'Standard frosted glass with flat alpha transparency. Background shapes are blurred softly without specular depth.',
            'bg-blue-500/20 text-[#38BDF8] border-blue-500/30',
          )}
          <div className="text-[11px] text-slate-400 mt-2 px-1 space-y-0.5 font-mono">
            <div>bg: rgba(16, 28, 49, 0.65)</div>
            <div>backdrop-filter: blur(14px)</div>
            <div>specular highlight: subtle</div>
          </div>
        </div>

        {/* Variant 3: Liquid Glass (R2.1 Target) */}
        <div>
          <div className="text-xs font-bold text-[#10D6A0] uppercase tracking-wider mb-2 flex items-center justify-between">
            <span>3. Liquid Glass (R2.1)</span>
            <span className="text-[10px] text-emerald-400 font-mono">Target R2.1</span>
          </div>
          {sampleCard(
            'Liquid Glass R2.1',
            'DEEP MIDNIGHT',
            'playground-liquid-glass-r21',
            'Refined deep gradient (34% to 42%) + 22px blur + 145% saturation + delicate top specular rim + dark border.',
            'bg-emerald-500/20 text-[#10D6A0] border-emerald-500/40',
          )}
          <div className="text-[11px] text-slate-300 mt-2 px-1 space-y-0.5 font-mono">
            <div>gradient: 145deg (0.34 to 0.42)</div>
            <div>blur(22px) saturate(145%)</div>
            <div>inset: 0 1px 0 rgba(255,255,255,0.10)</div>
          </div>
        </div>

        {/* Variant 4: Liquid Glass R2.1 Hover State */}
        <div>
          <div className="text-xs font-bold text-[#A278F7] uppercase tracking-wider mb-2 flex items-center justify-between">
            <span>4. Liquid Glass Hover</span>
            <span className="text-[10px] text-purple-400 font-mono">Active Response</span>
          </div>
          {sampleCard(
            'Liquid Glass Active',
            'HOVER STATE',
            'playground-liquid-glass-r21-hover',
            'Subtle elevation with light gathering, enhanced border refraction, and crisp physical layering.',
            'bg-purple-500/20 text-[#A278F7] border-purple-500/40',
          )}
          <div className="text-[11px] text-slate-300 mt-2 px-1 space-y-0.5 font-mono">
            <div>gradient: 145deg (0.44 to 0.52)</div>
            <div>blur(24px) saturate(155%)</div>
            <div>shadow: 0 18px 40px rgba(0,0,0,0.35)</div>
          </div>
        </div>
      </div>
    </div>
  );
};