import React, { useEffect, useRef, useState } from 'react';
import { Check, Palette } from 'lucide-react';
import { COLOR_THEMES, useTheme, type ColorTheme } from '../../context/ThemeContext.tsx';

interface ThemeSwitcherProps {
  align?: 'left' | 'right';
  direction?: 'down' | 'up';
  compact?: boolean;
}

export function ThemeSwitcher({
  align = 'right',
  direction = 'down',
  compact = false,
}: ThemeSwitcherProps) {
  const { colorTheme, setColorTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const current = COLOR_THEMES.find((t) => t.id === colorTheme) || COLOR_THEMES[0];

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleSelect = (id: ColorTheme) => {
    setColorTheme(id);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Change color theme (current: ${current.name})`}
        className="inline-flex items-center gap-2 rounded-lg border border-rose-200/80 bg-white/80 px-2.5 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-rose-50 hover:text-rose-900 dark:border-border-strong-dark dark:bg-card-dark dark:text-rose-100 dark:hover:bg-hover-dark whitespace-nowrap shrink-0 cursor-pointer"
      >
        <span
          aria-hidden="true"
          className="h-3 w-3 rounded-full shrink-0 border border-black/10 dark:border-white/20"
          style={{ backgroundColor: current.swatch }}
        />
        {!compact && <span className="hidden sm:inline">{current.name}</span>}
        <Palette className="h-3.5 w-3.5 text-stone-500 dark:text-rose-200/70 shrink-0" />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute z-40 w-56 rounded-2xl border border-rose-200/80 bg-white p-1.5 shadow-lg dark:border-border-strong-dark dark:bg-card-dark ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${direction === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'}`}
        >
          <p className="px-2.5 py-1.5 text-[11px] font-medium text-stone-500 dark:text-rose-200/60">
            Color Theme
          </p>
          <div className="space-y-0.5">
            {COLOR_THEMES.map((option) => {
              const active = option.id === colorTheme;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => handleSelect(option.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-rose-50 text-rose-950 dark:bg-rose-950/50 dark:text-rose-50'
                      : 'text-stone-700 hover:bg-rose-50/60 dark:text-rose-100/85 dark:hover:bg-hover-dark'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-black/10 dark:border-white/15"
                    style={{ backgroundColor: option.tint }}
                  >
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: option.swatch }}
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">{option.name}</span>
                    <span className="block truncate text-[11px] text-stone-500 dark:text-rose-200/60">
                      {option.subtitle}
                    </span>
                  </span>
                  {active && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
