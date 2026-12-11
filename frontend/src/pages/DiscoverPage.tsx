import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChevronDown, RotateCcw, Search, SlidersHorizontal, Undo2 } from 'lucide-react';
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
import { SuperRequestOption, useSuperRequest } from '../components/premium/SuperRequest.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { usePremium } from '../context/PremiumContext.tsx';
import { LockedMatches, PremiumBadge, showActionError } from '../components/premium/Premium.tsx';
import { PremiumLock } from '../components/premium/PremiumTools.tsx';
import { CompareBar, CompareTable, SavedSearchesBar } from '../components/premium/DiscoverTools.tsx';
import {
  DEFAULT_FILTERS,
  applyMatchFilters,
  hasActiveFilters,
  type MatchFilters,
} from '@shared/matchFilters.ts';
import {
  MAX_SAVED_SEARCHES,
  fetchSavedSearches,
  fetchSkips,
  newSavedSearch,
  rewindSkip,
  skipMatch,
  writeSavedSearches,
  type SavedSearch,
  type SkipRecord,
} from '../services/discoverService.ts';
import { splitMatchesByPlan } from '@shared/plans.ts';
import {
  fetchComputedMatches,
  sendConnectionRequest,
  toggleFavoriteTarget,
} from '../services/firestoreService.ts';
import { BANGKOK_AREAS, type MatchSummary } from '@shared/types.ts';

const PAGE_SIZE = 8;
const COMPARE_MAX = 3;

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

  // Advanced filters (Premium)
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [moveInBy, setMoveInBy] = useState('');
  const [minAge, setMinAge] = useState('');
  const [maxAge, setMaxAge] = useState('');
  const [language, setLanguage] = useState('all');
  const [categoryId, setCategoryId] = useState('all');
  const [categoryMin, setCategoryMin] = useState('70');
  const [premiumOnly, setPremiumOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [hideContacted, setHideContacted] = useState(false);

  const isHasRoom = roomPreferences?.userType === 'has_room';

  // Skip / rewind, compare, saved searches
  const [skips, setSkips] = useState<SkipRecord[]>([]);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [activeSearchId, setActiveSearchId] = useState<string | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveAlertScore, setSaveAlertScore] = useState('80');
  const [saving, setSaving] = useState(false);

  const [connectTarget, setConnectTarget] = useState<MatchSummary | null>(null);
  const [introMessage, setIntroMessage] = useState('');
  const superReq = useSuperRequest(Boolean(connectTarget));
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

  useEffect(() => {
    if (!user) return;
    fetchSkips(user.id).then(setSkips).catch((err) => console.error('Unable to load skips:', err));
  }, [user?.id]);

  useEffect(() => {
    if (!user || !premiumReady || !isPremium) {
      setSavedSearches([]);
      return;
    }
    fetchSavedSearches(user.id)
      .then(setSavedSearches)
      .catch((err) => console.error('Unable to load saved searches:', err));
  }, [user?.id, isPremium, premiumReady]);

  const availableBangkokAreas = useMemo(() => {
    const set = new Set<string>(BANGKOK_AREAS);
    for (const m of allMatches) {
      const parts = m.preferredLocation.split('—');
      const area = parts[1]?.trim();
      if (area) set.add(area);
    }
    return Array.from(set);
  }, [allMatches]);

  const availableLanguages = useMemo(
    () => Array.from(new Set(allMatches.flatMap((m) => m.languages))).sort(),
    [allMatches]
  );
  const availableCategories = useMemo(() => {
    const seen = new Map<string, string>();
    for (const m of allMatches) {
      for (const c of m.categoryScores) seen.set(c.categoryId, c.categoryName);
    }
    return Array.from(seen, ([id, name]) => ({ id, name }));
  }, [allMatches]);
  const advancedActive =
    Boolean(moveInBy || minAge || maxAge) ||
    language !== 'all' ||
    categoryId !== 'all' ||
    premiumOnly ||
    verifiedOnly ||
    hideContacted;

  // Filters only search the matches this plan includes.
  const { visible: planMatches, lockedCount } = useMemo(
    () => splitMatchesByPlan(allMatches, isPremium),
    [allMatches, isPremium]
  );

  const filters: MatchFilters = useMemo(
    () => ({
      search, city, maxBudget, roomArrangement, lifestyle, minScore,
      moveInBy, minAge, maxAge, language, categoryId, categoryMin, premiumOnly, verifiedOnly, hideContacted,
    }),
    [
      search, city, maxBudget, roomArrangement, lifestyle, minScore,
      moveInBy, minAge, maxAge, language, categoryId, categoryMin, premiumOnly, verifiedOnly, hideContacted,
    ]
  );

  const skippedIds = useMemo(() => new Set(skips.map((x) => x.targetUserId)), [skips]);

  const filteredMatches = useMemo(() => {
    // Skipped people are hidden after the plan limit is applied, so skipping can't unlock more matches.
    const list = applyMatchFilters(
      planMatches.filter((m) => !skippedIds.has(m.candidateUserId)),
      filters,
      isPremium
    );
    if (sort === 'budget_asc') {
      list.sort((a, b) => a.minBudget - b.minBudget);
    } else if (sort === 'budget_desc') {
      list.sort((a, b) => b.maxBudget - a.maxBudget);
    } else if (sort === 'move_in') {
      list.sort((a, b) => (a.moveInDate || '9999').localeCompare(b.moveInDate || '9999'));
    }
    return list;
  }, [planMatches, skippedIds, filters, isPremium, sort]);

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
        introMessage.trim(),
        { isSuper: superReq.isSuper }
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

  const upgradeToast = (message: string) =>
    toast.error(message, { action: { label: 'Upgrade', onClick: () => onNavigate('/premium') } });

  const handleRewind = async (targetUserId: string) => {
    if (!user) return;
    try {
      await rewindSkip(user.id, targetUserId);
      setSkips((prev) => prev.filter((x) => x.targetUserId !== targetUserId));
      toast.success('Brought back.');
    } catch (err) {
      showActionError(err, 'Unable to undo that skip', onNavigate);
    }
  };

  const handleSkip = async (match: MatchSummary) => {
    if (!user) return;
    try {
      await skipMatch(user.id, match.candidateUserId);
      setSkips((prev) => [{ targetUserId: match.candidateUserId, createdAt: Date.now() }, ...prev]);
      setCompareIds((prev) => prev.filter((id) => id !== match.candidateUserId));
      toast(`Hidden ${match.displayName}.`, {
        action: isPremium
          ? { label: 'Undo', onClick: () => void handleRewind(match.candidateUserId) }
          : { label: 'Premium can undo', onClick: () => onNavigate('/premium') },
      });
    } catch (err) {
      showActionError(err, 'Unable to hide this match', onNavigate);
    }
  };

  const lastSkipped = skips.find((x) => allMatches.some((m) => m.candidateUserId === x.targetUserId));
  const lastSkippedName = allMatches.find((m) => m.candidateUserId === lastSkipped?.targetUserId)?.displayName;

  const handleToggleCompare = (match: MatchSummary) => {
    if (!isPremium) {
      upgradeToast('Comparing matches is a Premium feature.');
      return;
    }
    setCompareIds((prev) => {
      if (prev.includes(match.candidateUserId)) return prev.filter((id) => id !== match.candidateUserId);
      if (prev.length >= COMPARE_MAX) {
        toast.error(`You can compare up to ${COMPARE_MAX} people.`);
        return prev;
      }
      return [...prev, match.candidateUserId];
    });
  };

  const compareMatches = compareIds
    .map((id) => allMatches.find((m) => m.candidateUserId === id))
    .filter((m): m is MatchSummary => Boolean(m));

  const applyFilters = (f: MatchFilters) => {
    setSearch(f.search);
    setCity(f.city);
    setMaxBudget(f.maxBudget);
    setRoomArrangement(f.roomArrangement);
    setLifestyle(f.lifestyle);
    setMinScore(f.minScore);
    setMoveInBy(f.moveInBy);
    setMinAge(f.minAge);
    setMaxAge(f.maxAge);
    setLanguage(f.language);
    setCategoryId(f.categoryId);
    setCategoryMin(f.categoryMin);
    setPremiumOnly(f.premiumOnly);
    setVerifiedOnly(f.verifiedOnly);
    setHideContacted(f.hideContacted);
    setPage(1);
  };

  const persistSearches = async (next: SavedSearch[]) => {
    if (!user) return;
    await writeSavedSearches(user.id, next);
    setSavedSearches(next);
  };

  const handleSaveSearch = async () => {
    setSaving(true);
    try {
      const created = newSavedSearch(saveName, filters, Number(saveAlertScore) || 80, allMatches);
      await persistSearches([...savedSearches, created]);
      setActiveSearchId(created.id);
      setSaveOpen(false);
      setSaveName('');
      toast.success('Search saved. You will get a bell alert when a new match fits.');
    } catch (err) {
      showActionError(err, 'Unable to save this search', onNavigate);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSearch = async (id: string) => {
    try {
      await persistSearches(savedSearches.filter((s) => s.id !== id));
      if (activeSearchId === id) setActiveSearchId(null);
    } catch (err) {
      showActionError(err, 'Unable to delete this search', onNavigate);
    }
  };

  const handleApplySearch = (id: string) => {
    const found = savedSearches.find((s) => s.id === id);
    if (!found) return;
    applyFilters(found.filters);
    setActiveSearchId(id);
    const f = found.filters;
    if (f.moveInBy || f.minAge || f.maxAge || f.language !== 'all' || f.categoryId !== 'all' || f.premiumOnly || f.verifiedOnly || f.hideContacted) {
      setShowAdvanced(true);
    }
  };

  const resetFilters = () => {
    applyFilters(DEFAULT_FILTERS);
    setActiveSearchId(null);
    setSort('compatibility');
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
        <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
        {lastSkipped && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            title={lastSkippedName ? `Bring back ${lastSkippedName}` : 'Bring back the last hidden match'}
            onClick={() =>
              isPremium
                ? void handleRewind(lastSkipped.targetUserId)
                : upgradeToast('Rewind is a Premium feature.')
            }
          >
            <Undo2 className="h-3.5 w-3.5" />
            Rewind{lastSkippedName ? `: ${lastSkippedName.split(' ')[0]}` : ''}
            {!isPremium && <PremiumBadge />}
          </Button>
        )}
        <p className="font-mono text-xs tabular-nums text-stone-500 dark:text-rose-200/60">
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
      </div>

      {/* Filter Bar */}
      <Card className="p-4">
        <div className="mb-3 border-b border-rose-100 pb-3 dark:border-border-dark">
          <SavedSearchesBar
            searches={savedSearches}
            isPremium={isPremium}
            activeId={activeSearchId}
            canSave={hasActiveFilters(filters) && savedSearches.length < MAX_SAVED_SEARCHES}
            saveHint={
              savedSearches.length >= MAX_SAVED_SEARCHES
                ? `You can save up to ${MAX_SAVED_SEARCHES} searches. Delete one first.`
                : 'Set at least one filter first.'
            }
            onApply={handleApplySearch}
            onDelete={handleDeleteSearch}
            onSaveClick={() => setSaveOpen(true)}
            onUpgrade={() => onNavigate('/premium')}
            onClearApplied={resetFilters}
          />
        </div>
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

        {/* Advanced filters: Premium */}
        <div className="mt-3 border-t border-rose-100 pt-3 dark:border-border-dark">
          <button
            type="button"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between gap-2 text-left text-sm font-medium text-stone-800 dark:text-rose-100"
          >
            <span className="inline-flex items-center gap-2">
              Advanced filters <PremiumBadge />
              {isPremium && advancedActive && (
                <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white">On</span>
              )}
            </span>
            <ChevronDown className={`h-4 w-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
          </button>

          {showAdvanced && (
            <div className="mt-3">
              {!premiumReady ? null : isPremium ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="space-y-1 text-xs text-stone-600 dark:text-rose-200/70">
                    Move in by
                    <Input
                      type="date"
                      value={moveInBy}
                      onChange={(e) => { setMoveInBy(e.target.value); setPage(1); }}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-xs text-stone-600 dark:text-rose-200/70">
                      Min age
                      <Input
                        type="number" min={18} max={99} placeholder="18"
                        value={minAge}
                        onChange={(e) => { setMinAge(e.target.value); setPage(1); }}
                      />
                    </label>
                    <label className="space-y-1 text-xs text-stone-600 dark:text-rose-200/70">
                      Max age
                      <Input
                        type="number" min={18} max={99} placeholder="99"
                        value={maxAge}
                        onChange={(e) => { setMaxAge(e.target.value); setPage(1); }}
                      />
                    </label>
                  </div>
                  <label className="space-y-1 text-xs text-stone-600 dark:text-rose-200/70">
                    Language
                    <Select value={language} onChange={(e) => { setLanguage(e.target.value); setPage(1); }}>
                      <option value="all">Any language</option>
                      {availableLanguages.map((l) => (
                        <option key={l} value={l}>{l}</option>
                      ))}
                    </Select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-xs text-stone-600 dark:text-rose-200/70">
                      Category
                      <Select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }}>
                        <option value="all">Any</option>
                        {availableCategories.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </Select>
                    </label>
                    <label className="space-y-1 text-xs text-stone-600 dark:text-rose-200/70">
                      At least
                      <Select
                        value={categoryMin}
                        disabled={categoryId === 'all'}
                        onChange={(e) => { setCategoryMin(e.target.value); setPage(1); }}
                      >
                        <option value="60">60%</option>
                        <option value="70">70%</option>
                        <option value="80">80%</option>
                        <option value="90">90%</option>
                      </Select>
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:col-span-2 lg:col-span-4">
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-stone-700 md:min-h-0 dark:text-rose-100/90">
                      <input
                        type="checkbox" className="h-4 w-4 accent-rose-600"
                        checked={premiumOnly}
                        onChange={(e) => { setPremiumOnly(e.target.checked); setPage(1); }}
                      />
                      Premium members only
                    </label>
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-stone-700 md:min-h-0 dark:text-rose-100/90">
                      <input
                        type="checkbox" className="h-4 w-4 accent-rose-600"
                        checked={verifiedOnly}
                        onChange={(e) => { setVerifiedOnly(e.target.checked); setPage(1); }}
                      />
                      Verified members only
                    </label>
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-stone-700 md:min-h-0 dark:text-rose-100/90">
                      <input
                        type="checkbox" className="h-4 w-4 accent-rose-600"
                        checked={hideContacted}
                        onChange={(e) => { setHideContacted(e.target.checked); setPage(1); }}
                      />
                      Hide people I already contacted
                    </label>
                  </div>
                </div>
              ) : (
                <PremiumLock
                  title="Advanced filters are a Premium feature"
                  description="Filter by move-in date, age range, language, per-category compatibility (cleanliness, sleep, noise...) and more."
                  onUpgrade={() => onNavigate('/premium')}
                />
              )}
            </div>
          )}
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
                onSkip={handleSkip}
                compareSelected={compareIds.includes(match.candidateUserId)}
                onToggleCompare={handleToggleCompare}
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

      <CompareBar
        selected={compareMatches}
        max={COMPARE_MAX}
        onOpen={() => setCompareOpen(true)}
        onClear={() => setCompareIds([])}
      />

      <Modal
        wide
        open={compareOpen && compareMatches.length >= 2}
        onClose={() => setCompareOpen(false)}
        title="Compare matches"
        description="The best value in each row is highlighted."
      >
        <CompareTable
          matches={compareMatches}
          onViewProfile={(id) => onNavigate(`/matches/${id}`)}
          onRemove={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
        />
      </Modal>

      <Modal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save this search"
        description="We check for new matches each time you open RoomieRader and alert you in the bell."
      >
        <div className="space-y-4">
          <Input
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder="e.g. Ari under 12k"
            maxLength={40}
            aria-label="Search name"
          />
          <label className="block space-y-1 text-xs text-stone-600 dark:text-rose-200/70">
            Alert me for matches scoring at least
            <Select value={saveAlertScore} onChange={(e) => setSaveAlertScore(e.target.value)}>
              <option value="60">60%</option>
              <option value="70">70%</option>
              <option value="80">80%</option>
              <option value="90">90%</option>
            </Select>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSaveOpen(false)}>
              Cancel
            </Button>
            <Button disabled={saving || !saveName.trim()} onClick={handleSaveSearch}>
              {saving ? 'Saving...' : 'Save search'}
            </Button>
          </div>
        </div>
      </Modal>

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
            <Button disabled={sending} onClick={handleSendRequest}>
              {sending ? 'Sending...' : 'Send Request'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
