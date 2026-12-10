import React, { useEffect, useRef, useState } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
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

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "flex h-11 w-full appearance-none rounded-xl border border-rose-200/90 bg-white bg-[url('data:image/svg+xml;utf8,<svg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%2216%22%20height=%2216%22%20viewBox=%220%200%2024%2024%22%20fill=%22none%22%20stroke=%22%2394a3b8%22%20stroke-width=%222%22%20stroke-linecap=%22round%22%20stroke-linejoin=%22round%22><path%20d=%22m6%209%206%206%206-6%22/></svg>')] bg-[length:1rem_1rem] bg-[position:right_0.875rem_center] bg-no-repeat py-2 pl-3 pr-10 text-base md:h-10 md:text-sm text-stone-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/25 focus-visible:border-rose-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-border-strong-dark dark:bg-input-dark dark:text-rose-50 dark:focus-visible:border-rose-400",
      className
    )}
    {...props}
  />
));
Select.displayName = 'Select';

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
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-rose-200/80 bg-white p-6 shadow-xl dark:border-border-strong-dark dark:bg-card-dark">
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
