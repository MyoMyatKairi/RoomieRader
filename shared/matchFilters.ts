import type { MatchSummary } from './types.ts';

/** Everything the Discover filter bar can set. Strings are raw form values. */
export interface MatchFilters {
  search: string;
  /** Lowercase area name, or 'all'. */
  city: string;
  maxBudget: string;
  roomArrangement: string;
  lifestyle: string;
  /** Minimum overall score as a string, '0' for any. */
  minScore: string;
  // Advanced (Premium)
  moveInBy: string;
  minAge: string;
  maxAge: string;
  language: string;
  categoryId: string;
  categoryMin: string;
  premiumOnly: boolean;
  verifiedOnly: boolean;
  hideContacted: boolean;
}

export const DEFAULT_FILTERS: MatchFilters = {
  search: '',
  city: 'all',
  maxBudget: '',
  roomArrangement: 'all',
  lifestyle: 'all',
  minScore: '0',
  moveInBy: '',
  minAge: '',
  maxAge: '',
  language: 'all',
  categoryId: 'all',
  categoryMin: '70',
  premiumOnly: false,
  verifiedOnly: false,
  hideContacted: false,
};

/** Filters stored in a saved search: defaults fill anything missing or malformed. */
export function normalizeFilters(raw: unknown): MatchFilters {
  const out: MatchFilters = { ...DEFAULT_FILTERS };
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_FILTERS) as (keyof MatchFilters)[]) {
    const want = typeof DEFAULT_FILTERS[key];
    if (typeof r[key] === want) (out as unknown as Record<string, unknown>)[key] = r[key];
  }
  return out;
}

export function hasActiveFilters(f: MatchFilters): boolean {
  return (Object.keys(DEFAULT_FILTERS) as (keyof MatchFilters)[]).some(
    (key) => f[key] !== DEFAULT_FILTERS[key]
  );
}

/**
 * Applies the filters. Advanced filters only count when `advanced` is true,
 * so a free account never gets Premium filtering.
 */
export function applyMatchFilters<T extends MatchSummary>(
  matches: T[],
  f: MatchFilters,
  advanced: boolean
): T[] {
  const q = f.search.trim().toLowerCase();
  const budgetCeiling = f.maxBudget.trim() ? Number(f.maxBudget) : null;
  const minScoreNum = Number(f.minScore) || 0;

  return matches.filter((m) => {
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
    if (f.city !== 'all' && !m.preferredLocation.toLowerCase().includes(f.city.toLowerCase())) {
      return false;
    }
    if (budgetCeiling !== null && !Number.isNaN(budgetCeiling)) {
      const effectiveMin = m.userType === 'has_room' && m.roomRentShare > 0 ? m.roomRentShare : m.minBudget;
      if (effectiveMin > budgetCeiling) return false;
    }
    if (f.roomArrangement !== 'all' && m.roomArrangement !== f.roomArrangement) return false;
    if (f.lifestyle !== 'all') {
      const hl = [...m.lifestyleHighlights, m.lifestyleIntro].join(' ').toLowerCase();
      if (!hl.includes(f.lifestyle.toLowerCase())) return false;
    }
    if (m.overallScore < minScoreNum) return false;

    if (advanced) {
      if (f.moveInBy && m.moveInDate) {
        const theirs = Date.parse(m.moveInDate);
        if (!Number.isNaN(theirs) && theirs > Date.parse(f.moveInBy)) return false;
      }
      if (f.minAge || f.maxAge) {
        if (m.age === null) return false;
        if (f.minAge && m.age < Number(f.minAge)) return false;
        if (f.maxAge && m.age > Number(f.maxAge)) return false;
      }
      if (f.language !== 'all' && !m.languages.includes(f.language)) return false;
      if (f.categoryId !== 'all') {
        const cat = m.categoryScores.find((c) => c.categoryId === f.categoryId);
        if (!cat || cat.score < Number(f.categoryMin)) return false;
      }
      if (f.premiumOnly && !m.isPremium) return false;
      if (f.verifiedOnly && !m.isVerified) return false;
      if (f.hideContacted && m.connectionStatus !== 'none') return false;
    }
    return true;
  });
}
