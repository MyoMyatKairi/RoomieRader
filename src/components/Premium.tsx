import { Crown, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Card } from './ui/primitives.tsx';
import { PlanLimitError, PLAN_LIMITS, PREMIUM_PLANS } from '../shared/plans.ts';

export function PremiumBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
      <Crown className="h-3 w-3" />
      Premium
    </span>
  );
}

/** Shows an error; plan-limit errors also get an Upgrade button. */
export function showActionError(
  err: unknown,
  fallback: string,
  onNavigate: (path: string) => void
) {
  const message = err instanceof Error ? err.message : fallback;
  if (err instanceof PlanLimitError) {
    toast.error(message, {
      action: { label: 'Upgrade', onClick: () => onNavigate('/premium') },
    });
  } else {
    toast.error(message);
  }
}

export function LockedMatches({
  lockedCount,
  onNavigate,
}: {
  lockedCount: number;
  onNavigate: (path: string) => void;
}) {
  return (
    <Card className="border-amber-300/80 p-6 dark:border-amber-700/50">
      <div className="grid grid-cols-3 gap-3" aria-hidden="true">
        {Array.from({ length: Math.min(3, lockedCount) }, (_, i) => (
          <div key={i} className="space-y-2 rounded-xl border border-rose-200/70 p-3 blur-[3px] dark:border-border-dark">
            <div className="h-10 w-10 rounded-full bg-rose-200 dark:bg-hover-dark" />
            <div className="h-3 w-3/4 rounded bg-rose-100 dark:bg-hover-dark" />
            <div className="h-3 w-1/2 rounded bg-rose-100 dark:bg-hover-dark" />
          </div>
        ))}
      </div>
      <div className="mt-5 text-center">
        <h3 className="inline-flex items-center gap-2 font-display text-base font-semibold text-stone-950 dark:text-rose-50">
          <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          {lockedCount} more {lockedCount === 1 ? 'match is' : 'matches are'} locked
        </h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-stone-600 dark:text-rose-200/70">
          Free accounts see {PLAN_LIMITS.free.discover} matches. Premium accounts see every match,
          from ฿{PREMIUM_PLANS.week.priceThb} for {PREMIUM_PLANS.week.days} days.
        </p>
        <Button className="mt-4" onClick={() => onNavigate('/premium')}>
          <Crown className="h-4 w-4" />
          Unlock all matches
        </Button>
      </div>
    </Card>
  );
}
