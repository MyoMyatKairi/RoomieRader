import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Check, Home, MessageSquare, X } from 'lucide-react';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  Modal,
  Skeleton,
  Textarea,
  ScrollTabs,
} from '../components/ui/primitives.tsx';
import { MatchCard } from '../components/match/MatchCard.tsx';
import { SuperBadge, SuperRequestOption, useSuperRequest } from '../components/premium/SuperRequest.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { showActionError } from '../components/premium/Premium.tsx';
import {
  fetchComputedMatches,
  fetchConnectionsList,
  respondToConnectionRequest,
  sendConnectionRequest,
  toggleFavoriteTarget,
} from '../services/firestoreService.ts';
import { formatTimestamp } from '../lib/utils.ts';
import type { ConnectionRequestView, MatchSummary } from '@shared/types.ts';

export function FavoritesPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user, profile } = useAuth();
  const [favorites, setFavorites] = useState<MatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [connectTarget, setConnectTarget] = useState<MatchSummary | null>(null);
  const [introMessage, setIntroMessage] = useState('');
  const superReq = useSuperRequest(Boolean(connectTarget));
  const [sending, setSending] = useState(false);

  const loadFavorites = useCallback(() => {
    if (!user) return;
    setLoading(true);
    fetchComputedMatches(user.id)
      .then((list) => setFavorites(list.filter((m) => m.isFavorited)))
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Unable to load favorites'))
      .finally(() => setLoading(false));
  }, [user]);

  useEffect(() => {
    loadFavorites();
  }, [loadFavorites]);

  const handleToggleFavorite = async (candidateUserId: string) => {
    if (!user) return;
    try {
      await toggleFavoriteTarget(user.id, candidateUserId);
      setFavorites((prev) => prev.filter((f) => f.candidateUserId !== candidateUserId));
      toast.success('Removed from favorites.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update favorites');
    }
  };

  const handleConnect = async () => {
    if (!connectTarget || !user) return;
    setSending(true);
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
      loadFavorites();
    } catch (err) {
      showActionError(err, 'Unable to send request', onNavigate);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-stone-950 dark:text-rose-50">
          Saved Favorites
        </h2>
        <p className="mt-1 text-sm text-stone-600 dark:text-rose-200/70">
          Shortlist promising roommates to compare details before sending a connection request.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      ) : favorites.length === 0 ? (
        <EmptyState
          title="No saved profiles yet"
          description="Bookmark roommates from Discover to keep track of your favorite matches here."
          action={<Button onClick={() => onNavigate('/discover')}>Explore Matches</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {favorites.map((match) => (
            <MatchCard
              key={match.candidateUserId}
              match={match}
              onViewProfile={(id) => onNavigate(`/matches/${id}`)}
              onToggleFavorite={handleToggleFavorite}
              onRequestConnect={setConnectTarget}
              onOpenChat={(convId) => onNavigate(`/messages?conversation=${convId}`)}
            />
          ))}
        </div>
      )}

      <Modal
        open={Boolean(connectTarget)}
        onClose={() => setConnectTarget(null)}
        title={`Connect with ${connectTarget?.displayName || ''}`}
      >
        <div className="space-y-4">
          <Textarea
            value={introMessage}
            onChange={(e) => setIntroMessage(e.target.value)}
            placeholder="Say hello and mention your ideal move-in date..."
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
            <Button disabled={sending} onClick={handleConnect}>
              {sending ? 'Sending...' : 'Send Request'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function ConnectionsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user, profile } = useAuth();
  const [connections, setConnections] = useState<ConnectionRequestView[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'received' | 'sent' | 'accepted' | 'rejected'>('received');

  const loadConnections = useCallback(() => {
    if (!user) return;
    fetchConnectionsList(user.id)
      .then(setConnections)
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Unable to load connections'))
      .finally(() => setLoading(false));
  }, [user]);

  useEffect(() => {
    loadConnections();
  }, [loadConnections]);

  const handleAction = async (id: string, action: 'accept' | 'reject' | 'cancel') => {
    if (!user) return;
    try {
      await respondToConnectionRequest(
        id,
        user.id,
        profile?.displayName || 'Your match',
        action
      );
      toast.success(
        action === 'accept'
          ? 'Connection accepted! Private messaging is now open.'
          : action === 'reject'
          ? 'Request declined.'
          : 'Pending request cancelled.'
      );
      loadConnections();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update connection');
    }
  };

  const received = connections.filter((c) => c.status === 'pending' && c.direction === 'received');
  const sent = connections.filter((c) => c.status === 'pending' && c.direction === 'sent');
  const accepted = connections.filter((c) => c.status === 'accepted');
  const rejected = connections.filter((c) => c.status === 'rejected');

  const currentList =
    tab === 'received'
      ? received
      : tab === 'sent'
      ? sent
      : tab === 'accepted'
      ? accepted
      : rejected;

  const tabs: { key: typeof tab; label: string; count: number }[] = [
    { key: 'received', label: 'Received', count: received.length },
    { key: 'sent', label: 'Sent', count: sent.length },
    { key: 'accepted', label: 'Accepted', count: accepted.length },
    { key: 'rejected', label: 'Declined', count: rejected.length },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-stone-950 dark:text-rose-50">
            Roommate Connections
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-rose-200/70">
            Manage incoming and outgoing requests. Private chat unlocks only for accepted connections.
          </p>
        </div>

        <ScrollTabs activeKey={tab} role="tablist" className="inline-flex items-center gap-1 rounded-xl bg-rose-50/90 p-1 dark:bg-subtle-dark border border-rose-200/80 dark:border-border-strong-dark">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`rounded-lg px-3.5 py-2 text-sm font-medium whitespace-nowrap md:py-1.5 md:text-xs transition-colors cursor-pointer ${
                tab === t.key
                  ? 'bg-white text-rose-700 shadow-xs dark:bg-rose-500/20 dark:text-rose-200'
                  : 'text-stone-600 hover:text-rose-800 dark:text-rose-200/65 dark:hover:text-rose-50'
              }`}
            >
              {t.label}{' '}
              <span className="ml-1 font-mono tabular-nums opacity-70">{t.count}</span>
            </button>
          ))}
        </ScrollTabs>
      </div>

      {loading ? (
        <Skeleton className="h-56 w-full" />
      ) : currentList.length === 0 ? (
        <EmptyState
          title={`No ${tab} requests`}
          description={
            tab === 'received'
              ? 'Incoming roommate connection requests will appear here.'
              : tab === 'sent'
              ? 'Requests you send from Discover will stay here until accepted.'
              : tab === 'accepted'
              ? 'Accepted roommate connections unlock private real-time chat.'
              : 'Declined requests appear here for your reference.'
          }
          action={
            tab !== 'rejected' ? (
              <Button variant="outline" onClick={() => onNavigate('/discover')}>
                Browse Matches
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="divide-y divide-rose-100 dark:divide-border-dark">
          {currentList.map((conn) => (
            <div
              key={conn.id}
              className={`flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center ${
                conn.isSuper && conn.status === 'pending'
                  ? 'border-l-4 border-amber-400 bg-amber-50/60 dark:border-amber-500 dark:bg-amber-500/5'
                  : ''
              }`}
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <Avatar
                  src={conn.otherUser.avatarUrl}
                  name={conn.otherUser.displayName}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/matches/${conn.otherUser.userId}`)}
                      className="font-display text-sm font-semibold text-stone-950 hover:text-rose-600 dark:text-rose-50 dark:hover:text-rose-300 cursor-pointer"
                    >
                      {conn.otherUser.displayName}
                    </button>
                    {conn.isSuper && <SuperBadge />}
                    {conn.otherUser.overallScore !== null && (
                      <span className="font-mono text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                        {conn.otherUser.overallScore}% · {conn.otherUser.matchLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-rose-200/60">
                    {[conn.otherUser.occupation, conn.otherUser.preferredLocation]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {conn.introMessage && (
                    <p className="mt-2 text-sm text-stone-700 dark:text-rose-100/90">
                      “{conn.introMessage}”
                    </p>
                  )}
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-stone-400 dark:text-rose-200/50">
                    Updated {formatTimestamp(conn.updatedAt)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {conn.status === 'pending' && conn.direction === 'received' && (
                  <>
                    <Button size="sm" onClick={() => handleAction(conn.id, 'accept')}>
                      <Check className="h-3.5 w-3.5" />
                      Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleAction(conn.id, 'reject')}
                    >
                      <X className="h-3.5 w-3.5" />
                      Decline
                    </Button>
                  </>
                )}

                {conn.status === 'pending' && conn.direction === 'sent' && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleAction(conn.id, 'cancel')}
                  >
                    Cancel Request
                  </Button>
                )}

                {conn.status === 'accepted' && (
                  <Button size="sm" variant="outline" onClick={() => onNavigate(`/spaces/${conn.id}`)}>
                    <Home className="h-3.5 w-3.5" />
                    Shared space
                  </Button>
                )}
                {conn.status === 'accepted' && conn.conversationId && (
                  <Button
                    size="sm"
                    onClick={() => onNavigate(`/messages?conversation=${conn.conversationId}`)}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Message
                  </Button>
                )}
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
