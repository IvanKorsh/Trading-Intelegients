import React from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, ChevronDown } from 'lucide-react';
import { useUITheme } from '../context/UIThemeContext';

interface LanguageSwitcherProps {
  className?: string;
  variant?: 'pill' | 'compact' | 'dropdown';
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  className = '',
  variant = 'pill',
}) => {
  const { i18n } = useTranslation();
  const { theme } = useUITheme();
  const currentLang = i18n.language && i18n.language.startsWith('en') ? 'en' : 'uk';

  const handleSelect = (lang: 'uk' | 'en') => {
    if (lang === currentLang) return;
    i18n.changeLanguage(lang);
  };

  const isMidnight = theme === 'midnight_glass';

  if (variant === 'dropdown') {
    return (
      <div className={`relative inline-flex items-center ${className}`}>
        <select
          value={currentLang}
          onChange={(e) => handleSelect(e.target.value as 'uk' | 'en')}
          className={`text-xs font-semibold pl-2 pr-6 py-1 rounded-md border appearance-none cursor-pointer focus:outline-none transition-all ${
            isMidnight
              ? 'subtle-glass border-slate-700/60 text-white bg-[#0A1020]'
              : 'bg-[#161719] border-[#26282c] text-[#ededed]'
          }`}
          aria-label="Select interface language"
        >
          <option value="uk" className="bg-[#111213] text-[#ededed]">🇺🇦 Українська</option>
          <option value="en" className="bg-[#111213] text-[#ededed]">🇬🇧 English</option>
        </select>
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-1.5 text-[#71717a]">
          <ChevronDown className="w-3.5 h-3.5" />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center p-0.5 rounded-lg border text-xs font-medium transition-all ${
        isMidnight
          ? 'bg-slate-900/60 border-slate-700/60 shadow-inner'
          : 'bg-[#161719] border-[#26282c]'
      } ${className}`}
      data-testid="language-switcher"
    >
      <button
        type="button"
        data-testid="lang-switch-uk"
        onClick={() => handleSelect('uk')}
        className={`px-2 py-1 rounded-md text-[11px] font-medium transition-all flex items-center gap-1 cursor-pointer select-none ${
          currentLang === 'uk'
            ? isMidnight
              ? 'bg-blue-600/40 text-blue-200 border border-blue-400/50 shadow-sm'
              : 'bg-[#1c1d20] text-white shadow-sm border border-[#3e4147]'
            : 'text-slate-400 hover:text-slate-200 border border-transparent'
        }`}
        title="Українська мова"
        aria-label="Українська мова"
      >
        <span className="text-xs leading-none">🇺🇦</span>
        <span className="font-semibold tracking-wide">UA</span>
      </button>

      <button
        type="button"
        data-testid="lang-switch-en"
        onClick={() => handleSelect('en')}
        className={`px-2 py-1 rounded-md text-[11px] font-medium transition-all flex items-center gap-1 cursor-pointer select-none ${
          currentLang === 'en'
            ? isMidnight
              ? 'bg-blue-600/40 text-blue-200 border border-blue-400/50 shadow-sm'
              : 'bg-[#1c1d20] text-white shadow-sm border border-[#3e4147]'
            : 'text-slate-400 hover:text-slate-200 border border-transparent'
        }`}
        title="English language"
        aria-label="English language"
      >
        <span className="text-xs leading-none">🇬🇧</span>
        <span className="font-semibold tracking-wide">EN</span>
      </button>
    </div>
  );
};
