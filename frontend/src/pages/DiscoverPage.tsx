import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui/primitives.tsx';
import { MatchCard } from '../components/match/MatchCard.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { usePremium } from '../context/PremiumContext.tsx';
import { LockedMatches, PremiumBadge, showActionError } from '../components/premium/Premium.tsx';
import { splitMatchesByPlan } from '@shared/plans.ts';
import {
  fetchComputedMatches,
  sendConnectionRequest,
  toggleFavoriteTarget,
} from '../services/firestoreService.ts';
import { BANGKOK_AREAS, type MatchSummary } from '@shared/types.ts';

const PAGE_SIZE = 8;

export function DiscoverPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user, profile, roomPreferences } = useAuth();
  const { isPremium, isAdmin, premiumReady } = usePremium();
  const [allMatches, setAllMatches] = useState<MatchSummary[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const filterHide = showFilters ? '' : 'max-sm:hidden';
  const [city, setCity] = useState('all');
  const [maxBudget, setMaxBudget] = useState('');
  const [roomArrangement, setRoomArrangement] = useState('all');
  const [lifestyle, setLifestyle] = useState('all');
  const [minScore, setMinScore] = useState('0');
  const [sort, setSort] = useState('compatibility');

  const isHasRoom = roomPreferences?.userType === 'has_room';

  const [connectTarget, setConnectTarget] = useState<MatchSummary | null>(null);
  const [introMessage, setIntroMessage] = useState('');
  const [sending, setSending] = useState(false);

  const isEligible = Boolean(profile?.profileCompleted && profile?.questionnaireCompleted);

  const fetchMatches = useCallback(() => {
    if (!isEligible || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchComputedMatches(user.id)
      .then(setAllMatches)
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Unable to load matches'))
      .finally(() => setLoading(false));
  }, [isEligible, user, roomPreferences?.userType]);

  useEffect(() => {
    fetchMatches();
  }, [fetchMatches]);

  const availableBangkokAreas = useMemo(() => {
    const set = new Set<string>(BANGKOK_AREAS);
    for (const m of allMatches) {
      const parts = m.preferredLocation.split('—');
      const area = parts[1]?.trim();
      if (area) set.add(area);
    }
    return Array.from(set);
  }, [allMatches]);

  // Filters only search the matches this plan includes.
  const { visible: planMatches, lockedCount } = useMemo(
    () => splitMatchesByPlan(allMatches, isPremium),
    [allMatches, isPremium]
  );

  const filteredMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    const budgetCeiling = maxBudget.trim() ? Number(maxBudget) : null;
    const minScoreNum = Number(minScore) || 0;

    let list = planMatches.filter((m) => {
      if (q) {
        const hay = [
          m.displayName,
          m.preferredLocation,
          m.occupation || '',
          m.bio || '',
          m.lifestyleIntro,
          m.roomDescription || '',
          ...m.sharedInterests,
          ...m.lifestyleHighlights,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (city !== 'all' && !m.preferredLocation.toLowerCase().includes(city.toLowerCase())) {
        return false;
      }
      if (budgetCeiling !== null && !Number.isNaN(budgetCeiling)) {
        const effectiveMin = m.userType === 'has_room' && m.roomRentShare > 0 ? m.roomRentShare : m.minBudget;
        if (effectiveMin > budgetCeiling) return false;
      }
      if (roomArrangement !== 'all' && m.roomArrangement !== roomArrangement) {
        return false;
      }
      if (lifestyle !== 'all') {
        const hl = [...m.lifestyleHighlights, m.lifestyleIntro].join(' ').toLowerCase();
        if (!hl.includes(lifestyle.toLowerCase())) return false;
      }
      if (m.overallScore < minScoreNum) return false;
      return true;
    });

    list = [...list];
    if (sort === 'budget_asc') {
      list.sort((a, b) => a.minBudget - b.minBudget);
    } else if (sort === 'budget_desc') {
      list.sort((a, b) => b.maxBudget - a.maxBudget);
    } else if (sort === 'move_in') {
      list.sort((a, b) => (a.moveInDate || '9999').localeCompare(b.moveInDate || '9999'));
    }
    return list;
  }, [planMatches, search, city, maxBudget, roomArrangement, lifestyle, minScore, sort]);

  const total = filteredMatches.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const matches = filteredMatches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleToggleFavorite = async (candidateUserId: string) => {
    if (!user) return;
    try {
      const isFavorited = await toggleFavoriteTarget(user.id, candidateUserId);
      setAllMatches((prev) =>
        prev.map((m) =>
          m.candidateUserId === candidateUserId ? { ...m, isFavorited } : m
        )
      );
      toast.success(isFavorited ? 'Saved to favorites.' : 'Removed from favorites.');
    } catch (err) {
      showActionError(err, 'Unable to update favorite', onNavigate);
    }
  };

  const handleSendRequest = async () => {
    if (!connectTarget || !user) return;
    setSending(true);
    try {
      await sendConnectionRequest(
        user.id,
        profile?.displayName || 'A RoomieRader member',
        connectTarget.candidateUserId,
        introMessage.trim()
      );
      toast.success(`Connection request sent to ${connectTarget.displayName}.`);
      setConnectTarget(null);
      setIntroMessage('');
      fetchMatches();
    } catch (err) {
      showActionError(err, 'Unable to send request', onNavigate);
    } finally {
      setSending(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setCity('all');
    setMaxBudget('');
    setRoomArrangement('all');
    setLifestyle('all');
    setMinScore('0');
    setSort('compatibility');
    setPage(1);
  };

  if (!isEligible) {
    return (
      <EmptyState
        title="Complete onboarding to view roommate recommendations"
        description="RoomieRader calculates personalized compatibility from your profile, accommodation requirements, and lifestyle questionnaire. Finish onboarding to unlock discovery."
        action={<Button onClick={() => onNavigate('/onboarding')}>Complete Onboarding</Button>}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-stone-950 dark:text-rose-50">
            {isHasRoom
              ? 'Discover Roommates Looking for a Room in Bangkok'
              : 'Discover Available Rooms & Hosts in Bangkok'}
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-rose-200/70">
            {isHasRoom
              ? 'Bangkok, Thailand · Showing compatible people looking for a new room to move into and share your rent, electricity, and water costs.'
              : 'Bangkok, Thailand · Showing compatible members who already have a room ready to share rent, electricity, and water bills.'}
          </p>
        </div>
        <p className="font-mono text-xs tabular-nums text-stone-500 dark:text-rose-200/60 shrink-0">
          {loading || !premiumReady ? (
            'Loading matches...'
          ) : isAdmin ? (
            `All ${allMatches.length} matches`
          ) : isPremium ? (
            <span className="inline-flex items-center gap-2">
              <PremiumBadge /> all {allMatches.length} matches unlocked
            </span>
          ) : (
            `Free plan: ${planMatches.length} of ${allMatches.length} matches`
          )}
        </p>
      </div>

      {/* Filter Bar */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="flex gap-2 sm:col-span-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-rose-400/80 md:top-3" />
            <Input
              placeholder="Search name, neighborhood, interest..."
              className="pl-9"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            className="sm:hidden"
            aria-expanded={showFilters}
            onClick={() => setShowFilters((v) => !v)}
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters
          </Button>
          </div>

          <Select
            className={filterHide}
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by Bangkok area"
          >
            <option value="all">All Bangkok Areas</option>
            {availableBangkokAreas.map((area) => (
              <option key={area} value={area.toLowerCase()}>
                {area}
              </option>
            ))}
          </Select>

          <Input
            type="number"
            min={500}
            max={300000}
            placeholder="Max budget (THB)"
            className={`font-mono tabular-nums ${filterHide}`}
            value={maxBudget}
            onChange={(e) => {
              setMaxBudget(e.target.value);
              setPage(1);
            }}
          />

          <Select
            className={filterHide}
            value={lifestyle}
            onChange={(e) => {
              setLifestyle(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by lifestyle"
          >
            <option value="all">Any Lifestyle</option>
            <option value="early riser">Early Riser</option>
            <option value="night owl">Night Owl</option>
            <option value="quiet">Quiet Home</option>
            <option value="tidy">Very Tidy / Neat</option>
            <option value="pet-friendly">Pet-Friendly</option>
          </Select>

          <Select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            aria-label="Sort results"
          >
            <option value="compatibility">Sort: Best Compatibility</option>
            <option value="budget_asc">Sort: Lowest Budget (THB)</option>
            <option value="budget_desc">Sort: Highest Budget (THB)</option>
            <option value="move_in">Sort: Earliest Move-in</option>
          </Select>
        </div>

        <div className={`mt-3 flex-wrap items-center justify-between gap-3 border-t ${showFilters ? 'flex' : 'hidden sm:flex'} border-rose-100 pt-3 dark:border-border-dark`}>
          <div className="flex flex-wrap items-center gap-3">
            <Select
              className="w-full sm:w-auto md:h-9 md:text-xs"
              value={roomArrangement}
              onChange={(e) => {
                setRoomArrangement(e.target.value);
                setPage(1);
              }}
              aria-label="Room arrangement"
            >
              <option value="all">Any Room Type</option>
              <option value="private">Private Bedroom</option>
              <option value="shared">Shared Bedroom</option>
              <option value="flexible">Flexible</option>
            </Select>

            <Select
              className="w-full sm:w-auto md:h-9 md:text-xs"
              value={minScore}
              onChange={(e) => {
                setMinScore(e.target.value);
                setPage(1);
              }}
              aria-label="Minimum compatibility"
            >
              <option value="0">Any Compatibility Score</option>
              <option value="70">70%+ (Good Match)</option>
              <option value="80">80%+ (Great Match)</option>
              <option value="90">90%+ (Excellent Match)</option>
            </Select>
          </div>

          <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </Button>
        </div>
      </Card>

      {/* Results Grid */}
      {loading || !premiumReady ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      ) : matches.length === 0 ? (
        <EmptyState
          title="No roommates match these filters"
          description="Try broadening your city, budget ceiling, or minimum compatibility score to explore more compatible profiles."
          action={
            <Button variant="outline" onClick={resetFilters}>
              Clear All Filters
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {matches.map((match) => (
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

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                Page {page} of {totalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {!loading && premiumReady && lockedCount > 0 && (
        <LockedMatches lockedCount={lockedCount} onNavigate={onNavigate} />
      )}

      <Modal
        open={Boolean(connectTarget)}
        onClose={() => setConnectTarget(null)}
        title={`Send connection request to ${connectTarget?.displayName || ''}`}
        description="Share a short note about your move-in timing or apartment search."
      >
        <div className="space-y-4">
          <Textarea
            value={introMessage}
            onChange={(e) => setIntroMessage(e.target.value)}
            placeholder="Hi! Our routines and cleanliness preferences line up really well. Would you like to connect?"
            maxLength={400}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConnectTarget(null)}>
              Cancel
            </Button>
            <Button disabled={sending} onClick={handleSendRequest}>
              {sending ? 'Sending...' : 'Send Request'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
