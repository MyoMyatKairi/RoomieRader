import { Clock, Crown, Eye, Lock, Rocket, Zap } from 'lucide-react';
import { Avatar, Button, Card, Skeleton } from '../ui/primitives.tsx';
import type { ProfileViewer } from '@shared/types.ts';
import type { BoostState } from '../../services/premiumService.ts';

// Layout and styling drafted with Gemini; wired to real data in DashboardPage.

const formatRelativeTime = (isoString: string) => {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 60000));
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  if (days > 0) return `${days}d ago`;
  if (hrs > 0) return `${hrs}h ago`;
  return mins < 1 ? 'just now' : `${mins}m ago`;
};

const upgradeButtonClass =
  'w-full min-h-[44px] border border-amber-300/80 bg-amber-100 text-amber-800 hover:bg-amber-200 dark:border-amber-700/50 dark:bg-amber-500/20 dark:text-amber-300 dark:hover:bg-amber-500/30';

export function ProfileViewersCard({
  viewers,
  loading,
  isPremium,
  onOpenProfile,
  onUpgrade,
}: {
  viewers: ProfileViewer[];
  loading: boolean;
  isPremium: boolean;
  onOpenProfile: (userId: string) => void;
  onUpgrade: () => void;
}) {
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center gap-2">
        <div className="rounded-lg bg-rose-100 p-2 dark:bg-rose-900/30">
          <Eye className="h-5 w-5 text-rose-600 dark:text-rose-400" />
        </div>
        <h3 className="font-display text-lg font-semibold text-stone-950 dark:text-rose-50">
          Who viewed your profile
        </h3>
      </div>

      <div className="space-y-3">
        {loading ? (
          Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-14 w-full" />)
        ) : !isPremium ? (
          <div className="relative overflow-hidden rounded-lg">
            <div className="pointer-events-none select-none space-y-3 blur-[3px]" aria-hidden="true">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3 p-2">
                  <div className="h-10 w-10 rounded-full bg-rose-200 dark:bg-hover-dark" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-24 rounded bg-rose-100 dark:bg-hover-dark" />
                    <div className="h-2 w-32 rounded bg-rose-100/70 dark:bg-hover-dark" />
                  </div>
                </div>
              ))}
            </div>
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/50 px-4 text-center dark:bg-card-dark/50">
              <Lock className="mb-2 h-6 w-6 text-amber-600 dark:text-amber-400" />
              <p className="mb-3 text-sm font-medium text-stone-900 dark:text-rose-50">
                See who is interested in you
              </p>
              <Button size="sm" onClick={onUpgrade} className={`${upgradeButtonClass} w-auto px-6`}>
                <Crown className="h-4 w-4" />
                Upgrade to Premium
              </Button>
            </div>
          </div>
        ) : viewers.length === 0 ? (
          <p className="py-4 text-center text-sm text-stone-500 dark:text-rose-200/70">
            No views yet. A complete profile with a photo gets more visits.
          </p>
        ) : (
          viewers.slice(0, 5).map((v) => (
            <button
              key={v.viewerId}
              type="button"
              onClick={() => onOpenProfile(v.viewerId)}
              className="group flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-rose-50 dark:hover:bg-hover-dark"
            >
              <Avatar src={null} name={v.viewerName} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-stone-900 group-hover:text-rose-600 dark:text-rose-50 dark:group-hover:text-rose-400">
                  {v.viewerName}
                </p>
                <p className="text-xs text-stone-500 dark:text-rose-200/70">
                  viewed {v.viewCount === 1 ? 'once' : `${v.viewCount} times`} · {formatRelativeTime(v.lastViewedAt)}
                </p>
              </div>
            </button>
          ))
        )}
      </div>
    </Card>
  );
}

export function BoostCard({
  state,
  loading,
  isPremium,
  busy,
  onBoost,
  onUpgrade,
}: {
  state: BoostState | null;
  loading: boolean;
  isPremium: boolean;
  busy: boolean;
  onBoost: () => void;
  onUpgrade: () => void;
}) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-2">
        <div className="rounded-lg bg-amber-100 p-2 dark:bg-amber-500/20">
          <Zap className="h-5 w-5 text-amber-600 dark:text-amber-400" />
        </div>
        <h3 className="font-display text-lg font-semibold text-stone-950 dark:text-rose-50">
          Boost your profile
        </h3>
      </div>

      <p className="mb-5 text-sm leading-relaxed text-stone-500 dark:text-rose-200/70">
        Appear first in Discover for 24 hours. One boost every 7 days.
      </p>

      {loading ? (
        <Skeleton className="h-11 w-full" />
      ) : !isPremium ? (
        <Button onClick={onUpgrade} className={upgradeButtonClass}>
          <Crown className="h-4 w-4" />
          Upgrade to Boost
        </Button>
      ) : state?.active ? (
        <div className="flex items-center justify-center gap-2 rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm font-medium text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">
          <Rocket className="h-4 w-4" />
          Boost running, ends{' '}
          {state.boostedUntil?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </div>
      ) : state?.nextBoostAt ? (
        <Button variant="outline" disabled className="w-full min-h-[44px]">
          <Clock className="h-4 w-4" />
          Next boost on {state.nextBoostAt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
        </Button>
      ) : (
        <Button onClick={onBoost} disabled={busy} className="w-full min-h-[44px]">
          <Zap className="h-4 w-4" />
          {busy ? 'Boosting...' : 'Boost now'}
        </Button>
      )}
    </Card>
  );
}

export function BoostedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
      <Zap className="h-3 w-3 fill-current" />
      Boosted
    </span>
  );
}

/** Replaces a Premium-only section for free members. */
export function PremiumLock({
  title,
  description,
  onUpgrade,
}: {
  title: string;
  description: string;
  onUpgrade: () => void;
}) {
  return (
    <div className="rounded-xl border border-amber-300/80 bg-amber-50/60 p-4 text-center dark:border-amber-700/50 dark:bg-amber-500/5">
      <p className="inline-flex items-center gap-2 text-sm font-semibold text-stone-950 dark:text-rose-50">
        <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
        {title}
      </p>
      <p className="mx-auto mt-1 max-w-md text-xs text-stone-600 dark:text-rose-200/70">{description}</p>
      <Button size="sm" className="mt-3" onClick={onUpgrade}>
        <Crown className="h-4 w-4" />
        Upgrade to Premium
      </Button>
    </div>
  );
}
