import React from 'react';
import { Bookmark, Check, GitCompare, Home, MessageSquare, Search, UserPlus, X } from 'lucide-react';
import { Avatar, Button, Card, ScoreBar } from '../ui/primitives.tsx';
import { PremiumBadge } from '../premium/Premium.tsx';
import { BoostedBadge } from '../premium/PremiumTools.tsx';
import { VerifiedBadge } from '../premium/PhoneVerification.tsx';
import { formatCurrency, formatShortDate, isSafeImageUrl } from '../../lib/utils.ts';
import type { MatchSummary } from '@shared/types.ts';

interface MatchCardProps {
  match: MatchSummary;
  onViewProfile: (candidateUserId: string) => void;
  onToggleFavorite: (candidateUserId: string) => void;
  onRequestConnect: (match: MatchSummary) => void;
  onOpenChat: (conversationId: string) => void;
  /** Hide this match ("not interested"). Left out where skipping makes no sense. */
  onSkip?: (match: MatchSummary) => void;
  /** Compare tray: whether this card is picked, and how to toggle it. */
  compareSelected?: boolean;
  onToggleCompare?: (match: MatchSummary) => void;
}

export function MatchCard({
  match,
  onViewProfile,
  onToggleFavorite,
  onRequestConnect,
  onOpenChat,
  onSkip,
  compareSelected = false,
  onToggleCompare,
}: MatchCardProps) {
  const scoreColor =
    match.overallScore >= 85
      ? 'text-rose-600 dark:text-rose-400'
      : match.overallScore >= 70
      ? 'text-pink-600 dark:text-pink-400'
      : 'text-stone-700 dark:text-rose-200/80';

  const hasRoom = match.userType === 'has_room';
  const coverPhoto = hasRoom && match.roomPhotos?.length > 0 && isSafeImageUrl(match.roomPhotos[0])
    ? match.roomPhotos[0]
    : null;

  return (
    <Card className="flex flex-col justify-between p-5 transition-colors hover:border-rose-300 dark:hover:border-rose-800/70">
      <div>
        {/* Header: Avatar + Identity + Compatibility Score */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <Avatar src={match.avatarUrl} name={match.displayName} size="md" />
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => onViewProfile(match.candidateUserId)}
                className="block truncate text-left font-display text-base font-semibold text-stone-950 hover:text-rose-600 dark:text-rose-50 dark:hover:text-rose-300 cursor-pointer"
              >
                {match.displayName}
                {match.age !== null ? `, ${match.age}` : ''}
              </button>
              <span className="flex flex-wrap gap-1">
                {match.isVerified && <VerifiedBadge />}
                {match.isBoosted && <BoostedBadge />}
                {match.isPremium && <PremiumBadge />}
              </span>
              <p className="truncate text-xs text-stone-500 dark:text-rose-200/60">
                {match.occupation || 'RoomieRader Member'}
              </p>
              <p
                className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold ${
                  hasRoom
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-stone-600 dark:text-rose-200/70'
                }`}
              >
                {hasRoom ? (
                  <>
                    <Home className="h-3 w-3 shrink-0" />
                    Has a Room · Seeking Roommate to Share Costs
                  </>
                ) : (
                  <>
                    <Search className="h-3 w-3 shrink-0" />
                    Looking for a Room
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className={`font-mono text-xl font-bold tabular-nums leading-none ${scoreColor}`}>
              {match.overallScore}%
            </p>
            <p className={`mt-1 text-[11px] font-medium ${scoreColor}`}>{match.matchLabel}</p>
            {(onToggleCompare || onSkip) && (
              <div className="mt-2.5 flex items-center justify-end gap-1.5">
                {onToggleCompare && (
                  <button
                    type="button"
                    onClick={() => onToggleCompare(match)}
                    aria-pressed={compareSelected}
                    className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                      compareSelected
                        ? 'border-rose-500/40 bg-rose-500/12 text-rose-600 dark:border-rose-400/40 dark:bg-rose-500/15 dark:text-rose-300'
                        : 'border-rose-200/80 text-stone-600 hover:bg-rose-50 hover:text-rose-900 dark:border-border-strong-dark dark:text-rose-200/80 dark:hover:bg-hover-dark dark:hover:text-rose-50'
                    }`}
                  >
                    <GitCompare className="h-3.5 w-3.5" />
                    {compareSelected ? 'Added' : 'Compare'}
                  </button>
                )}
                {onSkip && match.connectionStatus === 'none' && !match.isFavorited && (
                  <button
                    type="button"
                    onClick={() => onSkip(match)}
                    aria-label={`Not interested in ${match.displayName}`}
                    title="Not interested"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-rose-200/80 text-stone-500 transition-colors hover:bg-rose-50 hover:text-rose-900 dark:border-border-strong-dark dark:text-rose-200/70 dark:hover:bg-hover-dark dark:hover:text-rose-50"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <ScoreBar score={match.overallScore} className="mt-3.5" />

        {/* Room Photo Preview when candidate has a room */}
        {coverPhoto && (
          <button
            type="button"
            onClick={() => onViewProfile(match.candidateUserId)}
            className="group relative mt-3.5 block w-full aspect-[16/9] overflow-hidden rounded-xl border border-rose-200/70 bg-rose-50 dark:border-border-dark dark:bg-subtle-dark cursor-pointer"
          >
            <img
              src={coverPhoto}
              alt={`${match.displayName}'s shared room`}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
            {match.roomPhotos.length > 1 && (
              <span className="absolute bottom-2 right-2 rounded-md bg-stone-950/75 px-2 py-0.5 font-mono text-[11px] font-medium text-white">
                +{match.roomPhotos.length - 1} more
              </span>
            )}
          </button>
        )}

        {/* Unboxed metadata row with typographic separators */}
        <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-600 dark:text-rose-200/70">
          <span className="font-medium text-stone-900 dark:text-rose-50">{match.preferredLocation}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {hasRoom && match.roomRentShare > 0
              ? `Rent share ${formatCurrency(match.roomRentShare)}/mo`
              : `${formatCurrency(match.minBudget)}–${formatCurrency(match.maxBudget)}/mo`}
          </span>
          <span aria-hidden="true">·</span>
          <span className="capitalize">{match.roomArrangement} room</span>
          <span aria-hidden="true">·</span>
          <span>{formatShortDate(match.moveInDate)}</span>
        </div>

        {/* Shared utility cost preview for room hosts */}
        {hasRoom && (match.electricityRate || match.waterFee) && (
          <p className="mt-1.5 text-xs text-stone-500 dark:text-rose-200/60">
            {[
              match.electricityRate ? `Electricity: ${match.electricityRate}` : null,
              match.waterFee ? `Water: ${match.waterFee}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}

        {/* Bio */}
        {match.bio && (
          <p className="mt-3 text-sm leading-relaxed text-stone-600 dark:text-rose-200/70 line-clamp-2">
            {match.bio}
          </p>
        )}

        {/* Lifestyle highlights (clean unboxed text) */}
        {match.lifestyleHighlights.length > 0 && (
          <p className="mt-3 text-xs font-medium text-stone-500 dark:text-rose-200/60">
            {match.lifestyleHighlights.join(' · ')}
          </p>
        )}

        {/* Top matching reasons */}
        <div className="mt-4 space-y-1.5 border-t border-rose-100 pt-3.5 dark:border-border-dark">
          <p className="text-xs font-semibold text-stone-900 dark:text-rose-50">Why you match</p>
          {match.strengths.slice(0, 2).map((s) => (
            <p key={s} className="flex items-start gap-1.5 text-xs text-stone-600 dark:text-rose-200/70">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500 dark:text-rose-400" />
              <span>{s}</span>
            </p>
          ))}
          {match.differences[0] && (
            <p className="pt-1 text-xs text-stone-500 dark:text-rose-200/55">
              <span className="font-medium text-stone-700 dark:text-rose-200/80">Note:</span>{' '}
              {match.differences[0]}
            </p>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="mt-5 flex items-center justify-between gap-2 border-t border-rose-100 pt-4 dark:border-border-dark">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onViewProfile(match.candidateUserId)}
          >
            Full Profile
          </Button>
          <button
            type="button"
            onClick={() => onToggleFavorite(match.candidateUserId)}
            aria-label={match.isFavorited ? 'Remove from favorites' : 'Save to favorites'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
              match.isFavorited
                ? 'border-rose-500/40 bg-rose-500/12 text-rose-600 dark:border-rose-400/40 dark:bg-rose-500/15 dark:text-rose-300'
                : 'border-rose-200/80 text-stone-500 hover:bg-rose-50 hover:text-rose-900 dark:border-border-strong-dark dark:text-rose-200/70 dark:hover:bg-hover-dark dark:hover:text-rose-50'
            }`}
          >
            <Bookmark className={`h-4 w-4 ${match.isFavorited ? 'fill-current' : ''}`} />
          </button>
        </div>

        {match.connectionStatus === 'accepted' && match.conversationId ? (
          <Button size="sm" onClick={() => onOpenChat(match.conversationId!)}>
            <MessageSquare className="h-3.5 w-3.5" />
            Message
          </Button>
        ) : match.connectionStatus === 'pending' ? (
          <span className="text-xs font-medium text-stone-500 dark:text-rose-200/60">
            {match.connectionDirection === 'sent' ? 'Request Sent' : 'Pending Reply'}
          </span>
        ) : (
          <Button size="sm" onClick={() => onRequestConnect(match)}>
            <UserPlus className="h-3.5 w-3.5" />
            Connect
          </Button>
        )}
      </div>
    </Card>
  );
}
