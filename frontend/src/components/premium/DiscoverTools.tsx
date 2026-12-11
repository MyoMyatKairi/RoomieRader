import React from 'react';
import { Bell, Bookmark, GitCompare, Lock, Trash2, Undo2, X } from 'lucide-react';
import { Avatar, Button, ScoreBar } from '../ui/primitives.tsx';
import { formatCurrency, formatShortDate } from '../../lib/utils.ts';
import type { MatchSummary } from '@shared/types.ts';

// Layout and styling drafted with Gemini; accessibility and data wiring done by hand.

export function CompareBar({
  selected,
  max,
  onOpen,
  onClear,
}: {
  selected: MatchSummary[];
  max: number;
  onOpen: () => void;
  onClear: () => void;
}) {
  if (selected.length === 0) return null;
  return (
    <div className="pointer-events-none fixed bottom-4 left-4 right-4 z-40 flex justify-center">
      <div className="pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-2 pl-4 shadow-xl dark:border-border-dark dark:bg-card-dark">
        <div className="flex -space-x-2">
          {selected.map((m) => (
            <div key={m.candidateUserId} className="rounded-full ring-2 ring-rose-50 dark:ring-card-dark">
              <Avatar src={m.avatarUrl} name={m.displayName} size="sm" />
            </div>
          ))}
        </div>
        <p className="flex-1 text-sm font-medium text-stone-900 dark:text-rose-50">
          {selected.length}{' '}
          <span className="text-stone-500 dark:text-rose-200/70">of {max} selected</span>
        </p>
        <Button variant="ghost" size="sm" onClick={onClear}>
          Clear
        </Button>
        <Button disabled={selected.length < 2} onClick={onOpen}>
          <GitCompare className="h-4 w-4" />
          Compare
        </Button>
      </div>
    </div>
  );
}

const labelCell =
  'sticky left-0 z-10 border-b border-rose-100 bg-stone-50 p-4 font-medium text-stone-700 dark:border-border-dark dark:bg-hover-dark dark:text-rose-200/70';

export function CompareTable({
  matches,
  onViewProfile,
  onRemove,
}: {
  matches: MatchSummary[];
  onViewProfile: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const scoreOf = (m: MatchSummary, categoryId: string | null) =>
    categoryId === null
      ? m.overallScore
      : (m.categoryScores.find((c) => c.categoryId === categoryId)?.score ?? -1);
  const bestScore = (categoryId: string | null) => Math.max(...matches.map((m) => scoreOf(m, categoryId)));
  const lowestMin = Math.min(...matches.map((m) => m.minBudget));

  const cell = (m: MatchSummary, best: boolean, content: React.ReactNode) => (
    <td
      key={m.candidateUserId}
      className={`min-w-[180px] border-b border-rose-100 p-4 align-top dark:border-border-dark ${
        best ? 'bg-rose-50/60 dark:bg-rose-900/10' : ''
      }`}
    >
      {best && (
        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
          Best
        </span>
      )}
      <div className={best ? 'font-semibold text-rose-700 dark:text-rose-300' : 'text-stone-700 dark:text-rose-50'}>
        {content}
      </div>
    </td>
  );

  return (
    <div className="max-h-[70vh] w-full overflow-auto rounded-xl border border-rose-200 bg-white dark:border-border-dark dark:bg-card-dark">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr>
            <th className={`${labelCell} min-w-[130px] font-display`}>Compare</th>
            {matches.map((m) => (
              <th key={m.candidateUserId} className="border-b border-rose-200 p-4 dark:border-border-dark">
                <div className="flex flex-col items-center gap-3 text-center">
                  <div className="relative">
                    <Avatar src={m.avatarUrl} name={m.displayName} size="lg" />
                    <button
                      type="button"
                      onClick={() => onRemove(m.candidateUserId)}
                      aria-label={`Remove ${m.displayName} from comparison`}
                      className="absolute -right-2 -top-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-rose-200 bg-white text-stone-500 hover:text-rose-600 dark:border-border-dark dark:bg-hover-dark"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div>
                    <p className="font-display text-base font-semibold leading-tight text-stone-900 dark:text-rose-50">
                      {m.displayName}
                      {m.age !== null ? `, ${m.age}` : ''}
                    </p>
                    <p className="max-w-[160px] truncate text-xs font-normal text-stone-500 dark:text-rose-200/70">
                      {m.occupation || 'RoomieRader Member'}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" className="w-full" onClick={() => onViewProfile(m.candidateUserId)}>
                    Full profile
                  </Button>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={labelCell}>Overall match</td>
            {matches.map((m) =>
              cell(
                m,
                m.overallScore === bestScore(null),
                <div className="space-y-2">
                  <span className="font-mono text-xl tabular-nums">{m.overallScore}%</span>
                  <ScoreBar score={m.overallScore} />
                </div>
              )
            )}
          </tr>
          <tr>
            <td className={labelCell}>Budget / rent</td>
            {matches.map((m) =>
              cell(
                m,
                m.minBudget === lowestMin,
                <span className="font-mono tabular-nums">
                  {m.userType === 'has_room' && m.roomRentShare > 0
                    ? `Rent share ${formatCurrency(m.roomRentShare)}/mo`
                    : `${formatCurrency(m.minBudget)}–${formatCurrency(m.maxBudget)}/mo`}
                </span>
              )
            )}
          </tr>
          <tr>
            <td className={labelCell}>Location</td>
            {matches.map((m) => cell(m, false, m.preferredLocation))}
          </tr>
          <tr>
            <td className={labelCell}>Room type</td>
            {matches.map((m) => cell(m, false, <span className="capitalize">{m.roomArrangement}</span>))}
          </tr>
          <tr>
            <td className={labelCell}>Move-in</td>
            {matches.map((m) => cell(m, false, formatShortDate(m.moveInDate)))}
          </tr>
          <tr>
            <td className={labelCell}>Languages</td>
            {matches.map((m) => cell(m, false, m.languages.join(', ') || '—'))}
          </tr>
          {matches[0]?.categoryScores.map((cat) => (
            <tr key={cat.categoryId}>
              <td className={labelCell}>{cat.categoryName}</td>
              {matches.map((m) => {
                const score = scoreOf(m, cat.categoryId);
                return cell(
                  m,
                  score >= 0 && score === bestScore(cat.categoryId),
                  score >= 0 ? <span className="font-mono tabular-nums">{score}%</span> : '—'
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SavedSearchesBar({
  searches,
  canSave,
  saveHint,
  isPremium,
  activeId,
  onApply,
  onDelete,
  onSaveClick,
  onUpgrade,
  onClearApplied,
}: {
  searches: { id: string; name: string; alertMinScore: number }[];
  canSave: boolean;
  /** Explains why saving is unavailable. */
  saveHint: string;
  isPremium: boolean;
  activeId: string | null;
  onApply: (id: string) => void;
  onDelete: (id: string) => void;
  onSaveClick: () => void;
  onUpgrade: () => void;
  onClearApplied: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-rose-200/70">
        <Bell className="h-4 w-4" />
        Saved searches
      </span>

      {!isPremium ? (
        <Button
          variant="outline"
          size="sm"
          onClick={onUpgrade}
          className="rounded-full border-dashed border-amber-300 bg-amber-50/60 text-amber-800 hover:bg-amber-100 dark:border-amber-700/50 dark:bg-amber-500/10 dark:text-amber-300"
        >
          <Lock className="h-3.5 w-3.5" />
          Saved searches &amp; alerts (Premium)
        </Button>
      ) : (
        <>
          {searches.length === 0 && (
            <span className="text-sm text-stone-500 dark:text-rose-200/60">
              Save your filters and get a bell alert when a new match fits.
            </span>
          )}
          {searches.map((s) => (
            <span
              key={s.id}
              className={`inline-flex items-center rounded-full border text-sm transition-colors ${
                activeId === s.id
                  ? 'border-rose-300 bg-rose-100 text-rose-900 dark:border-rose-700 dark:bg-rose-900/30 dark:text-rose-100'
                  : 'border-rose-200 bg-white text-stone-700 hover:border-rose-300 dark:border-border-dark dark:bg-card-dark dark:text-rose-50'
              }`}
            >
              <button
                type="button"
                onClick={() => onApply(s.id)}
                aria-pressed={activeId === s.id}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-l-full pl-3 pr-1 font-medium md:min-h-[32px]"
              >
                {s.name}
                <span className="rounded-full bg-black/5 px-1.5 py-0.5 font-mono text-[10px] tabular-nums dark:bg-white/10">
                  {s.alertMinScore}%+
                </span>
              </button>
              <button
                type="button"
                onClick={() => onDelete(s.id)}
                aria-label={`Delete saved search ${s.name}`}
                className="mr-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full hover:bg-rose-200/70 dark:hover:bg-rose-800/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
          {activeId && (
            <Button variant="ghost" size="sm" onClick={onClearApplied}>
              <Undo2 className="h-3.5 w-3.5" />
              Reset
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onSaveClick} disabled={!canSave} title={canSave ? 'Save the current filters' : saveHint}>
            <Bookmark className="h-3.5 w-3.5" />
            Save this search
          </Button>
        </>
      )}
    </div>
  );
}
