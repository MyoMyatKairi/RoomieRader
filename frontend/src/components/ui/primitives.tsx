import React, { useEffect, useRef, useState } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';
import { cn, getInitials, isSafeImageUrl } from '../../lib/utils.ts';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas dark:focus-visible:ring-offset-canvas-dark disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        primary:
          'bg-rose-600 text-white shadow-xs hover:bg-rose-700 dark:bg-rose-500 dark:text-white dark:hover:bg-rose-400',
        secondary:
          'bg-rose-100/90 text-rose-950 hover:bg-rose-200/80 dark:bg-rose-950/70 dark:text-rose-100 dark:hover:bg-rose-900/70',
        outline:
          'border border-rose-200/90 bg-white text-stone-800 hover:bg-rose-50/70 hover:border-rose-300 dark:border-border-strong-dark dark:bg-card-dark dark:text-rose-100 dark:hover:bg-hover-dark',
        ghost:
          'text-stone-600 hover:text-rose-900 hover:bg-rose-50 dark:text-rose-200/75 dark:hover:text-rose-50 dark:hover:bg-hover-dark',
        danger:
          'bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500',
      },
      size: {
        sm: 'h-10 px-3.5 text-sm md:h-9 md:text-xs',
        md: 'h-11 px-4 text-sm md:h-10',
        lg: 'h-12 px-6 text-base md:h-11 md:text-sm',
        icon: 'h-11 w-11 md:h-10 md:w-10',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
);
Button.displayName = 'Button';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'flex h-11 w-full rounded-xl border border-rose-200/90 bg-white px-3.5 py-2 text-base md:h-10 md:text-sm text-stone-900 placeholder:text-stone-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/25 focus-visible:border-rose-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-border-strong-dark dark:bg-input-dark dark:text-rose-50 dark:placeholder:text-rose-200/40 dark:focus-visible:border-rose-400',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'flex min-h-[96px] w-full rounded-xl border border-rose-200/90 bg-white px-3.5 py-2.5 text-base md:text-sm text-stone-900 placeholder:text-stone-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/25 focus-visible:border-rose-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-border-strong-dark dark:bg-input-dark dark:text-rose-50 dark:placeholder:text-rose-200/40 dark:focus-visible:border-rose-400',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

type SelectOption = { value: string; label: React.ReactNode; disabled?: boolean };

function collectOptions(children: React.ReactNode, out: SelectOption[] = []): SelectOption[] {
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    const el = child as React.ReactElement<any>;
    if (el.type === 'option') {
      const label = el.props.children;
      out.push({
        value: String(el.props.value ?? (typeof label === 'string' ? label : '')),
        label,
        disabled: el.props.disabled,
      });
    } else if (el.props?.children) {
      collectOptions(el.props.children, out);
    }
  });
  return out;
}

type SelectProps = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value'> & {
  value?: string | number;
  onChange?: (e: { target: { value: string; name?: string } }) => void;
};

/**
 * Custom listbox replacing the native <select>, whose OS popup is translucent,
 * overlaps the page and ignores the app theme. API stays compatible:
 * <option> children, value, onChange(e) with e.target.value.
 */
export function Select({
  className,
  children,
  value,
  onChange,
  disabled,
  name,
  id,
  ...rest
}: SelectProps) {
  const options = collectOptions(children);
  const current = String(value ?? '');
  const selected = options.find((o) => o.value === current);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; right: number; anchorRight: boolean; width: number; maxH: number; up: boolean } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = React.useId();

  const place = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 200 && above > below;
    setPos({
      top: up ? r.top - 6 : r.bottom + 6,
      left: r.left,
      right: window.innerWidth - r.right,
      // Boxes in the right half open leftwards so a wide list never leaves the screen.
      anchorRight: r.left > window.innerWidth / 2,
      width: r.width,
      maxH: Math.max(140, Math.min(288, up ? above : below)),
      up,
    });
  };

  const openList = () => {
    if (disabled) return;
    setActive(Math.max(0, options.findIndex((o) => o.value === current)));
    place();
    setOpen(true);
  };

  const choose = (opt: SelectOption) => {
    if (opt.disabled) return;
    onChange?.({ target: { value: opt.value, name } });
    setOpen(false);
    btnRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || listRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onMove = (e: Event) => {
      if (listRef.current?.contains(e.target as Node)) return;
      place();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(options.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (options[active]) choose(options[active]); }
    else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={rest['aria-label']}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        className={cn(
          'flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-rose-200/90 bg-white py-2 pl-3 pr-3 text-left text-base text-stone-900 transition-colors md:h-10 md:text-sm focus-visible:border-rose-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/25 disabled:cursor-not-allowed disabled:opacity-50 dark:border-border-strong-dark dark:bg-input-dark dark:text-rose-50 dark:focus-visible:border-rose-400',
          className
        )}
      >
        <span className="truncate">{selected?.label ?? ''}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && pos &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            style={{
              position: 'fixed',
              ...(pos.anchorRight ? { right: pos.right } : { left: pos.left }),
              // At least as wide as the box, wider when the options need it.
              minWidth: pos.width,
              width: 'max-content',
              maxWidth: 'min(22rem, calc(100vw - 1rem))',
              maxHeight: pos.maxH,
              ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }),
            }}
            className="z-[1000] overflow-y-auto rounded-xl border border-rose-200 bg-white p-1 text-sm shadow-xl dark:border-border-strong-dark dark:bg-[#161b2a] dark:text-rose-50"
          >
            {options.map((o, i) => (
              <li
                key={o.value + i}
                role="option"
                aria-selected={o.value === current}
                aria-disabled={o.disabled}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o)}
                className={cn(
                  'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-stone-800 dark:text-rose-50',
                  i === active && 'bg-rose-50 dark:bg-white/10',
                  o.value === current && 'font-semibold text-rose-600 dark:text-rose-300',
                  o.disabled && 'cursor-not-allowed opacity-40'
                )}
              >
                <span>{o.label}</span>
                {o.value === current && <Check className="h-4 w-4 shrink-0" />}
              </li>
            ))}
          </ul>,
          document.body
        )}
    </>
  );
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-rose-200/75 bg-white [box-shadow:var(--theme-card-shadow)] dark:border-border-dark dark:bg-card-dark dark:[box-shadow:none]',
        className
      )}
    >
      {children}
    </div>
  );
}

export function Avatar({
  src,
  name,
  size = 'md',
  className,
}: {
  src?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const sizeClass = {
    sm: 'h-9 w-9 text-xs',
    md: 'h-12 w-12 text-sm',
    lg: 'h-16 w-16 text-lg',
    xl: 'h-24 w-24 text-2xl',
  }[size];

  const validSrc = !failed && isSafeImageUrl(src) ? src! : null;

  if (validSrc) {
    return (
      <img
        src={validSrc}
        alt={`${name} profile portrait`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={cn(
          'rounded-full object-cover shrink-0 border border-rose-200/80 dark:border-border-strong-dark',
          sizeClass,
          className
        )}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={cn(
        'rounded-full shrink-0 flex items-center justify-center font-display font-semibold tracking-tight bg-rose-100 text-rose-800 border border-rose-200/80 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-900/60',
        sizeClass,
        className
      )}
    >
      {getInitials(name)}
    </div>
  );
}

export function ScoreBar({
  score,
  className,
}: {
  score: number;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const fillClass =
    clamped >= 85
      ? 'bg-rose-600 dark:bg-rose-400'
      : clamped >= 70
      ? 'bg-pink-500 dark:bg-pink-400'
      : clamped >= 55
      ? 'bg-amber-500 dark:bg-amber-400'
      : 'bg-stone-400 dark:bg-stone-600';

  return (
    <div className={cn('h-1.5 w-full rounded-full bg-rose-100/80 dark:bg-hover-dark overflow-hidden', className)}>
      <div
        className={cn('h-full rounded-full transition-all duration-300', fillClass)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  /** Wider dialog for tables. */
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className={`w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} rounded-2xl border border-rose-200/80 bg-white p-6 shadow-xl dark:border-border-strong-dark dark:bg-card-dark`}>
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-rose-100 dark:border-border-dark">
          <div>
            <h2 id="modal-title" className="text-lg font-semibold text-stone-900 dark:text-rose-50">
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-sm text-stone-500 dark:text-rose-200/65">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-stone-500 hover:bg-rose-50 hover:text-rose-900 dark:text-rose-200/70 dark:hover:bg-hover-dark dark:hover:text-rose-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="pt-4">{children}</div>
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-rose-100/70 dark:bg-hover-dark', className)} />;
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-rose-200 dark:border-border-strong-dark bg-white/60 dark:bg-card-dark/60 p-10 text-center">
      <h3 className="text-base font-semibold text-stone-900 dark:text-rose-50">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-stone-500 dark:text-rose-200/65">{description}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

/**
 * Horizontally scrollable tab strip. Keeps the active tab (aria-selected or
 * aria-checked = "true") in view by scrolling the strip only, never the page.
 */
export function ScrollTabs({
  activeKey,
  className,
  children,
  ...props
}: {
  activeKey: string;
  className?: string;
  children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'className' | 'children'>) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const strip = ref.current;
    const active = strip?.querySelector<HTMLElement>(
      '[aria-selected="true"], [aria-checked="true"]'
    );
    if (!strip || !active) return;
    const target = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.scrollTo({ left: Math.max(0, target), behavior: reduce ? 'auto' : 'smooth' });
  }, [activeKey]);

  return (
    <div ref={ref} className={cn('scroll-tabs relative', className)} {...props}>
      {children}
    </div>
  );
}
