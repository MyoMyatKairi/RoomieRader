import { useCallback, useEffect, useState } from 'react';
import { Crown, Lock, Sparkles } from 'lucide-react';
import { Button } from '../ui/primitives.tsx';
import { SUPER_REQUEST } from '@shared/plans.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { usePremium } from '../../context/PremiumContext.tsx';
import { fetchSuperRemaining } from '../../services/premiumService.ts';

// Layout and styling drafted with Gemini; behaviour wired by hand.

export function SuperBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
      <Sparkles className="h-3 w-3 fill-amber-600 dark:fill-amber-400" />
      Super request
    </span>
  );
}

/** Loads how many Super requests are left this week for the signed-in Premium member. */
export function useSuperRequest(modalOpen: boolean) {
  const { user } = useAuth();
  const { isPremium } = usePremium();
  const [remaining, setRemaining] = useState<number | null>(null);
  const [isSuper, setIsSuper] = useState(false);

  const refresh = useCallback(() => {
    if (!user || !isPremium) return;
    fetchSuperRemaining(user.id)
      .then(setRemaining)
      .catch(() => setRemaining(0));
  }, [user?.id, isPremium]);

  useEffect(() => {
    if (modalOpen) refresh();
    else setIsSuper(false);
  }, [modalOpen, refresh]);

  return {
    isPremium,
    remaining: isPremium ? remaining : null,
    isSuper: isPremium && isSuper,
    setIsSuper,
    maxChars: isPremium && isSuper ? SUPER_REQUEST.maxChars : 400,
  };
}

export function SuperRequestOption({
  isPremium,
  remaining,
  checked,
  onChange,
  onUpgrade,
}: {
  isPremium: boolean;
  remaining: number | null;
  checked: boolean;
  onChange: (v: boolean) => void;
  onUpgrade: () => void;
}) {
  const perWeek = SUPER_REQUEST.perWeek;

  if (!isPremium) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border-2 border-dashed border-amber-300/80 bg-amber-50/30 p-4 dark:border-amber-700/50 dark:bg-amber-900/10 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-3">
          <Lock className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="text-sm font-semibold text-stone-900 dark:text-rose-50">
              Super request <span className="text-amber-600 dark:text-amber-400">(Premium)</span>
            </p>
            <p className="text-xs text-stone-500 dark:text-rose-200/70">
              Stand out with a highlighted request and a longer note. {perWeek} per week.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onUpgrade}
          className="w-full border-amber-300 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-900/30 sm:w-auto"
        >
          <Crown className="h-4 w-4" />
          Upgrade
        </Button>
      </div>
    );
  }

  if (remaining === null) {
    return (
      <p className="rounded-xl border border-rose-100 p-4 text-xs text-stone-500 dark:border-border-dark dark:text-rose-200/70">
        Checking your Super requests...
      </p>
    );
  }

  if (remaining === 0) {
    return (
      <p className="rounded-xl border border-rose-100 bg-stone-50 p-4 text-xs text-stone-500 dark:border-border-dark dark:bg-card-dark dark:text-rose-200/70">
        No Super requests left this week. They reset every 7 days.
      </p>
    );
  }

  return (
    <label
      className={`flex cursor-pointer select-none gap-3 rounded-xl border-2 p-4 transition-colors ${
        checked
          ? 'border-amber-300 bg-amber-50/50 dark:border-amber-500/50 dark:bg-amber-900/10'
          : 'border-rose-100 hover:bg-rose-50/50 dark:border-border-dark dark:hover:bg-hover-dark'
      }`}
    >
      <div className="flex h-6 shrink-0 items-center">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="h-5 w-5 rounded accent-amber-500"
          aria-describedby="super-desc"
        />
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-rose-50">
          <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          Send as a Super request
        </span>
        <span id="super-desc" className="text-xs leading-relaxed text-stone-500 dark:text-rose-200/70">
          Stands out in their list and lets you write a longer note (up to {SUPER_REQUEST.maxChars} characters).
          <span className="mt-1 block font-medium text-amber-700 dark:text-amber-400">
            {remaining} of {perWeek} left this week.
          </span>
        </span>
      </div>
    </label>
  );
}
