import React, { createContext, useContext, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';
export type ColorTheme = 'rose' | 'green' | 'blue';

export interface ColorThemeOption {
  id: ColorTheme;
  name: string;
  subtitle: string;
  swatch: string;
  tint: string;
}

export const COLOR_THEMES: ColorThemeOption[] = [
  {
    id: 'rose',
    name: 'Lovely Rose',
    subtitle: 'Soft blush & warm rose',
    swatch: '#e11d48',
    tint: '#ffe4e6',
  },
  {
    id: 'green',
    name: 'Fresh Green',
    subtitle: 'Botanical sage & emerald',
    swatch: '#059669',
    tint: '#d1fae5',
  },
  {
    id: 'blue',
    name: 'Calm Blue',
    subtitle: 'Airy sky & ocean cobalt',
    swatch: '#2563eb',
    tint: '#dbeafe',
  },
];

const MODE_STORAGE_KEY = 'roomierader-theme-mode';
const COLOR_STORAGE_KEY = 'roomierader-color-theme';

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  colorTheme: ColorTheme;
  setColorTheme: (colorTheme: ColorTheme) => void;
  cycleColorTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(MODE_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
      if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    }
    return 'light';
  });

  const [colorTheme, setColorThemeState] = useState<ColorTheme>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(COLOR_STORAGE_KEY);
      if (saved === 'rose' || saved === 'green' || saved === 'blue') return saved;
    }
    return 'rose';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.colorTheme = colorTheme;
    try {
      window.localStorage.setItem(COLOR_STORAGE_KEY, colorTheme);
    } catch {
      // ignore storage errors
    }
  }, [colorTheme]);

  const toggleTheme = () => setThemeState((t) => (t === 'dark' ? 'light' : 'dark'));

  const cycleColorTheme = () => {
    setColorThemeState((current) => {
      const idx = COLOR_THEMES.findIndex((c) => c.id === current);
      return COLOR_THEMES[(idx + 1) % COLOR_THEMES.length].id;
    });
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme: setThemeState,
        colorTheme,
        setColorTheme: setColorThemeState,
        cycleColorTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
