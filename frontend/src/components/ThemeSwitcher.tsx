import React from 'react';
import { useUITheme } from '../context/UIThemeContext';
import type { UITheme } from '../context/UIThemeContext';
import { Sparkles, Layout } from 'lucide-react';

interface ThemeSwitcherProps {
  variant?: 'pill' | 'button' | 'settings-card';
  className?: string;
}

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({
  variant = 'pill',
  className = '',
}) => {
  const { theme, setTheme } = useUITheme();

  if (variant === 'settings-card') {
    return (
      <div className={`p-4 rounded-xl border ${theme === 'midnight_glass' ? 'subtle-glass border-slate-700/60' : 'bg-[#161719] border-[#26282c]'} space-y-3 ${className}`}>
        <div>
          <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#38BDF8]" />
            Interface Design
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            Choose your preferred interface theme. Settings are preserved across sessions.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setTheme('classic')}
            className={`p-3 rounded-lg border text-left transition-all flex flex-col justify-between ${
              theme === 'classic'
                ? 'bg-[#1c1d20] border-[#3e4147] shadow-sm ring-1 ring-white/20'
                : 'bg-[#111213] border-[#26282c] opacity-70 hover:opacity-100 hover:border-[#3e4147]'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Layout className="w-3.5 h-3.5 text-slate-300" />
                Classic UI
              </span>
              {theme === 'classic' && (
                <span className="text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 px-1.5 py-0.2 rounded border border-emerald-500/30">
                  Active
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Clean dark graphite design system. Fast, functional, and dependable.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTheme('midnight_glass')}
            className={`p-3 rounded-lg border text-left transition-all flex flex-col justify-between ${
              theme === 'midnight_glass'
                ? 'bg-blue-950/40 border-blue-400/50 shadow-lg shadow-blue-500/10 ring-1 ring-blue-400/30'
                : 'bg-[#111213] border-[#26282c] opacity-70 hover:opacity-100 hover:border-blue-500/40'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#38BDF8]" />
                Midnight Glass
              </span>
              {theme === 'midnight_glass' && (
                <span className="text-[10px] font-semibold bg-blue-500/20 text-blue-300 px-1.5 py-0.2 rounded border border-blue-500/30">
                  Active
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Variant B layered liquid glass with subtle ambient illumination and glass surfaces.
            </p>
          </button>
        </div>
      </div>
    );
  }

  // Default 'pill' switcher for Header
  return (
    <div
      className={`inline-flex items-center p-0.5 rounded-lg border text-xs font-medium transition-all ${
        theme === 'midnight_glass'
          ? 'bg-slate-900/60 border-slate-700/60 shadow-inner'
          : 'bg-[#161719] border-[#26282c]'
      } ${className}`}
      data-testid="theme-switcher"
    >
      <button
        type="button"
        data-testid="theme-switcher-classic"
        onClick={() => setTheme('classic')}
        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all flex items-center gap-1.5 ${
          theme === 'classic'
            ? 'bg-[#1c1d20] text-white shadow-sm border border-[#3e4147]'
            : 'text-slate-400 hover:text-slate-200 border border-transparent'
        }`}
      >
        <Layout className="w-3 h-3" />
        <span>Classic</span>
      </button>

      <button
        type="button"
        data-testid="theme-switcher-midnight"
        onClick={() => setTheme('midnight_glass')}
        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all flex items-center gap-1.5 ${
          theme === 'midnight_glass'
            ? 'bg-blue-600/40 text-blue-200 border border-blue-400/50 shadow-sm'
            : 'text-slate-400 hover:text-blue-200 border border-transparent'
        }`}
      >
        <Sparkles className="w-3 h-3 text-[#38BDF8]" />
        <span>Midnight Glass</span>
      </button>
    </div>
  );
};
