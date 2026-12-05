import React, { createContext, useContext, useState, useEffect } from 'react';

export type UITheme = 'classic' | 'midnight_glass';

interface UIThemeContextType {
  theme: UITheme;
  setTheme: (theme: UITheme) => void;
  toggleTheme: () => void;
  hasUnsavedChanges: boolean;
  setHasUnsavedChanges: (hasUnsaved: boolean) => void;
}

const UIThemeContext = createContext<UIThemeContextType | undefined>(undefined);

const THEME_STORAGE_KEY = 'trading_intel_ui_theme';

export const UIThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<UITheme>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'midnight_glass' ? 'midnight_glass' : 'classic';
    } catch {
      return 'classic';
    }
  });

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (e) {
      console.warn('Failed to save UI theme to localStorage:', e);
    }

    if (theme === 'midnight_glass') {
      document.documentElement.classList.add('theme-midnight-glass');
    } else {
      document.documentElement.classList.remove('theme-midnight-glass');
    }
  }, [theme]);

  const setTheme = (newTheme: UITheme) => {
    if (newTheme === theme) return;
    if (hasUnsavedChanges) {
      const confirmSwitch = window.confirm(
        'You have unsaved changes in your current view. Switching themes will reset the current view. Do you wish to proceed?'
      );
      if (!confirmSwitch) return;
    }
    setThemeState(newTheme);
  };

  const toggleTheme = () => {
    setTheme(theme === 'classic' ? 'midnight_glass' : 'classic');
  };

  return (
    <UIThemeContext.Provider
      value={{
        theme,
        setTheme,
        toggleTheme,
        hasUnsavedChanges,
        setHasUnsavedChanges,
      }}
    >
      {children}
    </UIThemeContext.Provider>
  );
};

export const useUITheme = () => {
  const ctx = useContext(UIThemeContext);
  if (!ctx) {
    throw new Error('useUITheme must be used within UIThemeProvider');
  }
  return ctx;
};
