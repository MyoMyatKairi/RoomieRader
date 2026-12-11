import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ArrowRight, Check, X } from 'lucide-react';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  Modal,
  ScoreBar,
  Skeleton,
  Textarea,
} from '../components/ui/primitives.tsx';
import { MatchCard } from '../components/match/MatchCard.tsx';
import { SuperBadge, SuperRequestOption, useSuperRequest } from '../components/premium/SuperRequest.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { usePremium } from '../context/PremiumContext.tsx';
import { showActionError } from '../components/premium/Premium.tsx';
import { BoostCard, ProfileViewersCard } from '../components/premium/PremiumTools.tsx';
import {
  fetchBoostState,
  subscribeProfileViewers,
  startBoost,
  type BoostState,
} from '../services/premiumService.ts';
import {
  fetchDashboardSummary,
  respondToConnectionRequest,
  sendConnectionRequest,
  toggleFavoriteTarget,
} from '../services/firestoreService.ts';
import type { DashboardSummary, MatchSummary, ProfileViewer } from '@shared/types.ts';

export function DashboardPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user, profile } = useAuth();
  const { isPremium, premiumReady } = usePremium();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [connectTarget, setConnectTarget] = useState<MatchSummary | null>(null);
  const [introMessage, setIntroMessage] = useState('');
  const superReq = useSuperRequest(Boolean(connectTarget));
  const [sendingReq, setSendingReq] = useState(false);

  const loadDashboard = useCallback(() => {
    if (!user || !premiumReady) return;
    fetchDashboardSummary(user.id, isPremium)
      .then(setData)
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Unable to load dashboard'))
      .finally(() => setLoading(false));
  }, [user, isPremium, premiumReady]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const [viewers, setViewers] = useState<ProfileViewer[]>([]);
  const [boost, setBoost] = useState<BoostState | null>(null);
  const [viewersLoading, setViewersLoading] = useState(true);
  const [boostLoading, setBoostLoading] = useState(true);
  const [boosting, setBoosting] = useState(false);

  // Viewers update live while the dashboard is open.
  useEffect(() => {
    if (!user || !premiumReady) return;
    if (!isPremium) {
      setViewers([]);
      setViewersLoading(false);
      return;
    }
    setViewersLoading(true);
    return subscribeProfileViewers(
      user.id,
      (v) => {
        setViewers(v);
        setViewersLoading(false);
      },
      (err) => {
        console.error('Unable to read profile views:', err.message);
        setViewersLoading(false);
      }
    );
  }, [user, isPremium, premiumReady]);

  // Boost status loads on its own so one failure never blanks both cards.
  useEffect(() => {
    if (!user || !premiumReady) return;
    if (!isPremium) {
      setBoostLoading(false);
      return;
    }
    setBoostLoading(true);
    fetchBoostState(user.id)
      .then(setBoost)
      .catch((err) => console.error('Unable to read boost status:', err))
      .finally(() => setBoostLoading(false));
  }, [user, isPremium, premiumReady]);

  const handleBoost = async () => {
    if (!user) return;
    setBoosting(true);
    try {
      await startBoost(user.id);
      setBoost(await fetchBoostState(user.id));
      toast.success('Boost started. You will appear first in Discover for 24 hours.');
    } catch (err) {
      showActionError(err, 'Unable to start boost', onNavigate);
    } finally {
      setBoosting(false);
    }
  };

  const handleToggleFavorite = async (candidateUserId: string) => {
    if (!user) return;
    try {
      const isFavorited = await toggleFavoriteTarget(user.id, candidateUserId);
      toast.success(isFavorited ? 'Saved to favorites.' : 'Removed from favorites.');
      loadDashboard();
    } catch (err) {
      showActionError(err, 'Unable to update favorites', onNavigate);
    }
  };

  const handleSendConnection = async () => {
    if (!connectTarget || !user) return;
    setSendingReq(true);
    try {
      await sendConnectionRequest(
        user.id,
        profile?.displayName || 'A RoomieRader member',
        connectTarget.candidateUserId,
        introMessage.trim(),
        { isSuper: superReq.isSuper }
      );
      toast.success(`Connection request sent to ${connectTarget.displayName}.`);
      setConnectTarget(null);
      setIntroMessage('');
      loadDashboard();
    } catch (err) {
      showActionError(err, 'Unable to send connection request', onNavigate);
    } finally {
      setSendingReq(false);
    }
  };

  const handleRespondRequest = async (id: string, action: 'accept' | 'reject') => {
    if (!user) return;
    try {
      await respondToConnectionRequest(
        id,
        user.id,
        profile?.displayName || 'Your match',
        action
      );
      toast.success(action === 'accept' ? 'Connection accepted! Chat unlocked.' : 'Request declined.');
      loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to respond to request');
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const onboardingIncomplete = !profile?.profileCompleted || !profile?.questionnaireCompleted;

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-stone-950 dark:text-rose-50 sm:text-3xl">
            Welcome back, {profile?.displayName?.split(' ')[0] || 'there'}
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-rose-200/70">
            Here is your roommate matching overview, profile progress, and active connections.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {onboardingIncomplete ? (
            <Button onClick={() => onNavigate('/onboarding')}>
              Complete Onboarding
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button onClick={() => onNavigate('/discover')}>
              Discover Roommates
              <ArrowRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Onboarding Gate Notice if incomplete */}
      {onboardingIncomplete && (
        <Card className="p-6 bg-rose-50/70 dark:bg-rose-950/25 border-rose-200 dark:border-rose-900/50">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
                Finish your profile and questionnaire to unlock personalized matches
              </h3>
              <p className="mt-1 text-sm text-stone-600 dark:text-rose-200/70">
                Profile is {data.profileCompletionPercent}% complete · Questionnaire is{' '}
                {data.questionnaireCompletionPercent}% complete ({data.answeredRequiredCount}/
                {data.totalRequiredCount} required questions).
              </p>
            </div>
            <Button onClick={() => onNavigate('/onboarding')}>Continue Setup</Button>
          </div>
        </Card>
      )}

      {/* 4-Column Metrics Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs font-medium text-stone-500 dark:text-rose-200/60">Profile Completion</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-rose-50">
            {data.profileCompletionPercent}%
          </p>
          <ScoreBar score={data.profileCompletionPercent} className="mt-3" />
          <button
            type="button"
            onClick={() => onNavigate('/profile')}
            className="mt-3 text-xs font-medium text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
          >
            Edit profile
          </button>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-medium text-stone-500 dark:text-rose-200/60">Questionnaire Progress</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-rose-50">
            {data.questionnaireCompletionPercent}%
          </p>
          <ScoreBar score={data.questionnaireCompletionPercent} className="mt-3" />
          <button
            type="button"
            onClick={() => onNavigate('/questionnaire')}
            className="mt-3 text-xs font-medium text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
          >
            Update answers
          </button>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-medium text-stone-500 dark:text-rose-200/60">Compatible Candidates</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-rose-50">
            {data.totalMatches}
          </p>
          <p className="mt-2 text-xs text-stone-500 dark:text-rose-200/60 tabular-nums">
            Avg score: <span className="font-mono font-semibold">{data.averageCompatibility}%</span>
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/discover')}
            className="mt-2 text-xs font-medium text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
          >
            Browse all matches
          </button>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-medium text-stone-500 dark:text-rose-200/60">Activity & Inbox</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-rose-50">
            {data.pendingReceivedRequests} / {data.unreadMessagesCount}
          </p>
          <p className="mt-2 text-xs text-stone-500 dark:text-rose-200/60">
            Pending requests · Unread messages
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/connections')}
            className="mt-2 text-xs font-medium text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
          >
            Review connections
          </button>
        </Card>
      </div>

      {/* Premium tools */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <ProfileViewersCard
          viewers={viewers}
          loading={viewersLoading}
          isPremium={isPremium}
          onOpenProfile={(id) => onNavigate(`/matches/${id}`)}
          onUpgrade={() => onNavigate('/premium')}
        />
        <BoostCard
          state={boost}
          loading={boostLoading}
          isPremium={isPremium}
          busy={boosting}
          onBoost={handleBoost}
          onUpgrade={() => onNavigate('/premium')}
        />
      </div>

      {/* Pending Received Connection Requests */}
      {data.recentRequests.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold text-stone-950 dark:text-rose-50">
              Incoming Connection Requests
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('/connections')}
              className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
            >
              View all
            </button>
          </div>
          <Card className="divide-y divide-rose-100 dark:divide-border-dark">
            {data.recentRequests.map((req) => (
              <div
                key={req.id}
                className={`flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center ${
                  req.isSuper ? 'border-l-4 border-amber-400 bg-amber-50/60 dark:border-amber-500 dark:bg-amber-500/5' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    src={req.otherUser.avatarUrl}
                    name={req.otherUser.displayName}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-stone-900 dark:text-rose-50">
                      {req.otherUser.displayName}
                      {req.otherUser.overallScore !== null && (
                        <span className="ml-2 font-mono text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                          {req.otherUser.overallScore}%
                        </span>
                      )}
                      {req.isSuper && (
                        <span className="ml-2 align-middle">
                          <SuperBadge />
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-stone-500 dark:text-rose-200/60">
                      {req.introMessage || req.otherUser.preferredLocation}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button size="sm" onClick={() => handleRespondRequest(req.id, 'accept')}>
                    <Check className="h-3.5 w-3.5" />
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleRespondRequest(req.id, 'reject')}
                  >
                    <X className="h-3.5 w-3.5" />
                    Decline
                  </Button>
                </div>
              </div>
            ))}
          </Card>
        </section>
      )}

      {/* Top Recommended Roommates */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-stone-950 dark:text-rose-50">
              Recommended Roommates
            </h3>
            <p className="text-xs text-stone-500 dark:text-rose-200/60">
              Compatibility scores are estimates based on your stated lifestyle and accommodation preferences.
            </p>
          </div>
          {data.topMatches.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('/discover')}
              className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400 whitespace-nowrap cursor-pointer"
            >
              {data.visibleMatches < data.totalMatches
                ? `Showing ${data.visibleMatches} of ${data.totalMatches} matches`
                : `See all ${data.totalMatches} matches`}
            </button>
          )}
        </div>

        {data.topMatches.length === 0 ? (
          <EmptyState
            title="No matches calculated yet"
            description="Complete your profile and compatibility questionnaire to receive ranked roommate recommendations with detailed explanations."
            action={
              <Button onClick={() => onNavigate('/onboarding')}>Complete Questionnaire</Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {data.topMatches.map((m) => (
              <MatchCard
                key={m.candidateUserId}
                match={m}
                onViewProfile={(id) => onNavigate(`/matches/${id}`)}
                onToggleFavorite={handleToggleFavorite}
                onRequestConnect={setConnectTarget}
                onOpenChat={(convId) => onNavigate(`/messages?conversation=${convId}`)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Saved Profiles Preview */}
      {data.savedProfiles.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold text-stone-950 dark:text-rose-50">
              Saved Profiles ({data.favoritesCount})
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('/favorites')}
              className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400 cursor-pointer"
            >
              Manage favorites
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.savedProfiles.map((m) => (
              <Card key={m.candidateUserId} className="p-4">
                <div className="flex items-center gap-3">
                  <Avatar src={m.avatarUrl} name={m.displayName} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-stone-900 dark:text-rose-50">
                      {m.displayName}
                    </p>
                    <p className="font-mono text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                      {m.overallScore}% · {m.matchLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(`/matches/${m.candidateUserId}`)}
                  className="mt-3 text-xs font-medium text-stone-600 hover:text-rose-700 dark:text-rose-200/70 dark:hover:text-rose-200 cursor-pointer"
                >
                  Inspect compatibility →
                </button>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Connection Request Modal */}
      <Modal
        open={Boolean(connectTarget)}
        onClose={() => setConnectTarget(null)}
        title={`Connect with ${connectTarget?.displayName || ''}`}
        description="Introduce yourself briefly. Private messaging opens once they accept your request."
      >
        <div className="space-y-4">
          <Textarea
            placeholder="Hi! We matched strongly on quiet weeknights and move-in timing. Would love to chat about apartments."
            value={introMessage}
            onChange={(e) => setIntroMessage(e.target.value)}
            maxLength={superReq.maxChars}
          />
          <SuperRequestOption
            isPremium={superReq.isPremium}
            remaining={superReq.remaining}
            checked={superReq.isSuper}
            onChange={superReq.setIsSuper}
            onUpgrade={() => onNavigate('/premium')}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConnectTarget(null)}>
              Cancel
            </Button>
            <Button disabled={sendingReq} onClick={handleSendConnection}>
              {sendingReq ? 'Sending...' : 'Send Connection Request'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
