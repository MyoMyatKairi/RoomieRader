import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bookmark,
  Check,
  Droplets,
  Flag,
  Home,
  MessageSquare,
  Search,
  UserPlus,
  Wifi,
  Zap,
} from 'lucide-react';
import {
  Avatar,
  Button,
  Card,
  Modal,
  ScoreBar,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui/primitives.tsx';
import { SuperRequestOption, useSuperRequest } from '../components/premium/SuperRequest.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { usePremium } from '../context/PremiumContext.tsx';
import { LockedMatches, PremiumBadge, showActionError } from '../components/premium/Premium.tsx';
import { BoostedBadge, PremiumLock } from '../components/premium/PremiumTools.tsx';
import { logProfileView } from '../services/premiumService.ts';
import { VerifiedBadge } from '../components/premium/PhoneVerification.tsx';
import { splitMatchesByPlan } from '@shared/plans.ts';
import {
  blockTargetUser,
  fetchComputedMatches,
  sendConnectionRequest,
  submitUserReport,
  toggleFavoriteTarget,
} from '../services/firestoreService.ts';
import { formatCurrency, formatShortDate, isSafeImageUrl } from '../lib/utils.ts';
import type { MatchSummary } from '@shared/types.ts';

export function MatchDetailPage({
  candidateUserId,
  onNavigate,
}: {
  candidateUserId: string;
  onNavigate: (path: string) => void;
}) {
  const { user, profile, roomPreferences } = useAuth();
  const { isPremium, premiumReady } = usePremium();
  const [lockedCount, setLockedCount] = useState(0);
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [connectOpen, setConnectOpen] = useState(false);
  const [introMessage, setIntroMessage] = useState('');
  const superReq = useSuperRequest(connectOpen);
  const [submitting, setSubmitting] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Misleading profile information');
  const [reportDetails, setReportDetails] = useState('');

  const [blockOpen, setBlockOpen] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);

  const loadDetail = () => {
    if (!user || !premiumReady) return;
    setLoading(true);
    fetchComputedMatches(user.id, { includeSameUserType: true })
      .then((list) => {
        const found = list.find((m) => m.candidateUserId === candidateUserId) || null;
        // Free accounts can open their included matches, plus anyone already saved or connected.
        const plan = splitMatchesByPlan(
          list.filter((m) => m.userType !== roomPreferences?.userType),
          isPremium
        );
        const allowed =
          found &&
          (isPremium ||
            found.isFavorited ||
            found.connectionStatus !== 'none' ||
            plan.visible.some((m) => m.candidateUserId === found.candidateUserId));
        setLockedCount(found && !allowed ? plan.lockedCount : 0);
        setMatch(allowed ? found : null);
        if (allowed && found) {
          void logProfileView(user.id, profile?.displayName || '', found.candidateUserId);
        }
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Unable to load match'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDetail();
  }, [candidateUserId, user, isPremium, premiumReady]);

  const handleToggleFavorite = async () => {
    if (!match || !user) return;
    try {
      const isFavorited = await toggleFavoriteTarget(user.id, match.candidateUserId);
      setMatch({ ...match, isFavorited });
      toast.success(isFavorited ? 'Saved to favorites.' : 'Removed from favorites.');
    } catch (err) {
      showActionError(err, 'Unable to update favorites', onNavigate);
    }
  };

  const handleConnect = async () => {
    if (!match || !user) return;
    setSubmitting(true);
    try {
      await sendConnectionRequest(
        user.id,
        profile?.displayName || 'A RoomieRader member',
        match.candidateUserId,
        introMessage.trim(),
        { isSuper: superReq.isSuper }
      );
      toast.success(`Connection request sent to ${match.displayName}.`);
      setConnectOpen(false);
      setIntroMessage('');
      loadDetail();
    } catch (err) {
      showActionError(err, 'Unable to send connection request', onNavigate);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReport = async () => {
    if (!match || !user) return;
    setSubmitting(true);
    try {
      await submitUserReport({
        reporterId: user.id,
        reporterName: profile?.displayName || 'Member',
        reportedUserId: match.candidateUserId,
        reportedName: match.displayName,
        reason: reportReason,
        details: reportDetails.trim(),
      });
      toast.success('Thank you. Your report has been submitted for moderation review.');
      setReportOpen(false);
      setReportDetails('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to submit report');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBlock = async () => {
    if (!match || !user) return;
    setSubmitting(true);
    try {
      await blockTargetUser(user.id, match.candidateUserId, match.displayName);
      toast.success(`${match.displayName} has been blocked and removed from your matches.`);
      setBlockOpen(false);
      onNavigate('/discover');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to block user');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (lockedCount > 0) {
    return <LockedMatches lockedCount={lockedCount} onNavigate={onNavigate} />;
  }

  if (!match) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-stone-500 dark:text-rose-200/60">This roommate profile is no longer available.</p>
        <Button variant="outline" onClick={() => onNavigate('/discover')}>
          Back to Discover
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Button variant="ghost" size="sm" onClick={() => onNavigate('/discover')}>
          <ArrowLeft className="h-4 w-4" />
          Back to Discover
        </Button>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setReportOpen(true)}>
            <Flag className="h-3.5 w-3.5" />
            Report
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setBlockOpen(true)}>
            <Ban className="h-3.5 w-3.5" />
            Block
          </Button>
        </div>
      </div>

      {/* Hero Profile Summary */}
      <Card className="p-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <Avatar src={match.avatarUrl} name={match.displayName} size="xl" />
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-stone-950 dark:text-rose-50">
                {match.displayName}
                {match.age !== null ? `, ${match.age}` : ''}
              </h2>
              <span className="flex flex-wrap gap-1">
                {match.isVerified && <VerifiedBadge />}
                {match.isBoosted && <BoostedBadge />}
                {match.isPremium && <PremiumBadge />}
              </span>
              <p className="mt-1 text-sm text-stone-600 dark:text-rose-200/70">
                {[match.occupation, match.currentCity ? `Currently in ${match.currentCity}` : null]
                  .filter(Boolean)
                  .join(' · ') || 'RoomieRader Member'}
              </p>
              <p
                className={`mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold ${
                  match.userType === 'has_room'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-stone-600 dark:text-rose-200/70'
                }`}
              >
                {match.userType === 'has_room' ? (
                  <>
                    <Home className="h-3.5 w-3.5" />
                    Has a Room — Looking for a Roommate to Share Costs
                  </>
                ) : (
                  <>
                    <Search className="h-3.5 w-3.5" />
                    Looking for a New Room
                  </>
                )}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-500 dark:text-rose-200/60">
                <span className="font-medium text-stone-800 dark:text-rose-100">
                  {match.preferredLocation}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(match.minBudget)}–{formatCurrency(match.maxBudget)}/mo
                </span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{match.roomArrangement} bedroom</span>
                <span aria-hidden="true">·</span>
                <span>Target move-in {formatShortDate(match.moveInDate)}</span>
              </div>
              {match.languages.length > 0 && (
                <p className="mt-1.5 text-xs text-stone-500 dark:text-rose-200/60">
                  Languages: {match.languages.join(', ')}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col items-start gap-3 border-t border-rose-100 pt-5 dark:border-border-dark lg:items-end lg:border-t-0 lg:pt-0">
            <div className="lg:text-right">
              <p className="font-mono text-4xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                {match.overallScore}%
              </p>
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {match.matchLabel}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleToggleFavorite}>
                <Bookmark className={`h-3.5 w-3.5 ${match.isFavorited ? 'fill-current' : ''}`} />
                {match.isFavorited ? 'Saved' : 'Save'}
              </Button>
              {match.connectionStatus === 'accepted' && match.conversationId ? (
                <Button
                  size="sm"
                  onClick={() => onNavigate(`/messages?conversation=${match.conversationId}`)}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Open Messages
                </Button>
              ) : match.connectionStatus === 'pending' ? (
                <Button size="sm" variant="outline" onClick={() => onNavigate('/connections')}>
                  {match.connectionDirection === 'sent' ? 'Request Sent' : 'Respond to Request'}
                </Button>
              ) : (
                <Button size="sm" onClick={() => setConnectOpen(true)}>
                  <UserPlus className="h-3.5 w-3.5" />
                  Send Connection Request
                </Button>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* Available Room Photos & Shared Bills (when candidate has a room) */}
      {match.userType === 'has_room' && (
        <Card className="p-6">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
                Available Room & Shared Cost Breakdown
              </h3>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-rose-200/60">
                {match.displayName.split(' ')[0]} already has this room and is looking for a roommate to share rent and utility bills.
              </p>
            </div>
            {match.roomRentShare > 0 && (
              <p className="font-mono text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400 shrink-0">
                {formatCurrency(match.roomRentShare)}/mo <span className="text-xs font-normal text-stone-500 dark:text-rose-200/60">rent share</span>
              </p>
            )}
          </div>

          {match.roomPhotos && match.roomPhotos.filter(isSafeImageUrl).length > 0 && (
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {match.roomPhotos.filter(isSafeImageUrl).map((photo, idx) => (
                <button
                  key={`${idx}-${photo.slice(0, 20)}`}
                  type="button"
                  onClick={() => setLightboxPhoto(photo)}
                  className="group aspect-[4/3] overflow-hidden rounded-xl border border-rose-200/75 bg-rose-50 dark:border-border-dark dark:bg-subtle-dark cursor-pointer"
                >
                  <img
                    src={photo}
                    alt={`${match.displayName}'s room photo ${idx + 1}`}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </button>
              ))}
            </div>
          )}

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-rose-200/75 bg-rose-50/35 p-3.5 dark:border-border-dark dark:bg-subtle-dark">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-rose-200/60">
                <Home className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" />
                Room Rent Share
              </p>
              <p className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-stone-900 dark:text-rose-50">
                {match.roomRentShare > 0
                  ? `${formatCurrency(match.roomRentShare)} / month`
                  : `${formatCurrency(match.minBudget)}–${formatCurrency(match.maxBudget)} / mo`}
              </p>
            </div>

            <div className="rounded-xl border border-rose-200/75 bg-rose-50/35 p-3.5 dark:border-border-dark dark:bg-subtle-dark">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-rose-200/60">
                <Zap className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                Electricity Bill
              </p>
              <p className="mt-1.5 text-sm text-stone-800 dark:text-rose-100">
                {match.electricityRate || 'Split equally (confirm on chat)'}
              </p>
            </div>

            <div className="rounded-xl border border-rose-200/75 bg-rose-50/35 p-3.5 dark:border-border-dark dark:bg-subtle-dark">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-rose-200/60">
                <Droplets className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                Water Bill
              </p>
              <p className="mt-1.5 text-sm text-stone-800 dark:text-rose-100">
                {match.waterFee || 'Split equally (confirm on chat)'}
              </p>
            </div>

            <div className="rounded-xl border border-rose-200/75 bg-rose-50/35 p-3.5 dark:border-border-dark dark:bg-subtle-dark">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-rose-200/60">
                <Wifi className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" />
                Wi-Fi & Other Bills
              </p>
              <p className="mt-1.5 text-sm text-stone-800 dark:text-rose-100">
                {match.otherSharedCosts || 'Discuss Wi-Fi & common expenses'}
              </p>
            </div>
          </div>

          {match.roomDescription && (
            <p className="mt-4 border-t border-rose-100 pt-4 text-sm leading-relaxed text-stone-600 dark:border-border-dark dark:text-rose-200/70">
              {match.roomDescription}
            </p>
          )}
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Explanations + About */}
        <div className="space-y-6 lg:col-span-7">
          <Card className="p-6">
            <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
              Why you match
            </h3>
            <ul className="mt-4 space-y-2.5">
              {(isPremium ? match.strengths : match.strengths.slice(0, 2)).map((reason) => (
                <li
                  key={reason}
                  className="flex items-start gap-2.5 text-sm text-stone-700 dark:text-rose-100/90"
                >
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>

            {isPremium ? (
              <div className="mt-6 border-t border-rose-100 pt-5 dark:border-border-dark">
                <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
                  Things to discuss
                </h3>
                {match.differences.length === 0 ? (
                  <p className="mt-2 text-sm text-stone-500 dark:text-rose-200/60">
                    No major lifestyle friction points flagged across your answers. Still worth doing
                    a quick video call to confirm house expectations!
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {match.differences.map((diff) => (
                      <li
                        key={diff}
                        className="flex items-start gap-2.5 text-sm text-stone-600 dark:text-rose-200/70"
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-500" />
                        <span>{diff}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div className="mt-6">
                <PremiumLock
                  title="See the full compatibility analysis"
                  description={`Premium shows every reason you match and what to talk about before moving in${match.strengths.length > 2 ? `, including ${match.strengths.length - 2} more strengths` : ''}.`}
                  onUpgrade={() => onNavigate('/premium')}
                />
              </div>
            )}
          </Card>

          <Card className="p-6 space-y-5">
            {match.bio && (
              <div>
                <h3 className="font-display text-sm font-semibold text-stone-950 dark:text-rose-50">
                  About {match.displayName.split(' ')[0]}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-600 dark:text-rose-200/70">
                  {match.bio}
                </p>
              </div>
            )}
            {match.lifestyleIntro && (
              <div className="border-t border-rose-100 pt-5 dark:border-border-dark">
                <h3 className="font-display text-sm font-semibold text-stone-950 dark:text-rose-50">
                  Day-to-Day Lifestyle
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-600 dark:text-rose-200/70">
                  {match.lifestyleIntro}
                </p>
              </div>
            )}
            {match.specificRequirements && (
              <div className="border-t border-rose-100 pt-5 dark:border-border-dark">
                <h3 className="font-display text-sm font-semibold text-stone-950 dark:text-rose-50">
                  Accommodation Requirements
                </h3>
                <p className="mt-2 text-sm text-stone-600 dark:text-rose-200/70">
                  {match.specificRequirements}
                </p>
              </div>
            )}
            {match.sharedInterests.length > 0 && (
              <div className="border-t border-rose-100 pt-5 dark:border-border-dark">
                <h3 className="font-display text-sm font-semibold text-stone-950 dark:text-rose-50">
                  Shared Interests
                </h3>
                <p className="mt-2 text-sm text-stone-700 dark:text-rose-100/90">
                  {match.sharedInterests.join(' · ')}
                </p>
              </div>
            )}
          </Card>
        </div>

        {/* Right Column: Category Score Breakdown */}
        <div className="lg:col-span-5">
          <Card className="p-6">
            <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
              Category Compatibility Breakdown
            </h3>
            <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
              Weighted across all active questionnaire dimensions. Unanswered optional questions are
              excluded from the denominator.
            </p>

            {!isPremium ? (
              <div className="mt-6">
                <PremiumLock
                  title="Category scores are a Premium feature"
                  description={`See how you score with ${match.displayName.split(' ')[0]} on ${match.categoryScores.length} lifestyle categories, such as cleanliness, sleep and noise.`}
                  onUpgrade={() => onNavigate('/premium')}
                />
              </div>
            ) : (
            <div className="mt-6 space-y-5">
              {match.categoryScores.map((cat) => (
                <div key={cat.categoryId}>
                  <div className="flex items-baseline justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-stone-900 dark:text-rose-50">
                        {cat.categoryName}
                      </p>
                      <p className="text-[11px] text-stone-500 dark:text-rose-200/60 tabular-nums">
                        Weight {cat.weightPercent}% · {cat.answeredCount}/{cat.totalComparableCount}{' '}
                        factors compared
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-stone-950 dark:text-rose-50">
                      {cat.score}%
                    </span>
                  </div>
                  <ScoreBar score={cat.score} className="mt-2" />
                </div>
              ))}
            </div>
            )}

            <p className="mt-6 border-t border-rose-100 pt-4 text-xs leading-relaxed text-stone-500 dark:border-border-dark dark:text-rose-200/60">
              Disclaimer: Compatibility scores are preference-based estimates derived from
              self-reported questionnaire answers and are not scientifically validated guarantees.
            </p>
          </Card>
        </div>
      </div>

      {/* Connect Modal */}
      <Modal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        title={`Connect with ${match.displayName}`}
        description="Send an introductory message with your connection request."
      >
        <div className="space-y-4">
          <Textarea
            value={introMessage}
            onChange={(e) => setIntroMessage(e.target.value)}
            placeholder="Hi! I saw we matched strongly on cleanliness and quiet weeknights. Are you still searching for a roommate?"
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
            <Button variant="outline" onClick={() => setConnectOpen(false)}>
              Cancel
            </Button>
            <Button disabled={submitting} onClick={handleConnect}>
              {submitting ? 'Sending...' : 'Send Request'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Report Modal */}
      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title={`Report ${match.displayName}`}
        description="Reports are reviewed confidentially by RoomieRader moderators."
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Reason
            </label>
            <Select value={reportReason} onChange={(e) => setReportReason(e.target.value)}>
              <option value="Misleading profile information">Misleading profile information</option>
              <option value="Spam or commercial solicitation">Spam or commercial solicitation</option>
              <option value="Harassment or disrespectful conduct">Harassment or disrespectful conduct</option>
              <option value="Safety concern">Safety concern</option>
            </Select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-rose-100">
              Additional details
            </label>
            <Textarea
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Provide helpful context for our moderation team..."
              maxLength={1000}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReportOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={submitting} onClick={handleReport}>
              {submitting ? 'Submitting...' : 'Submit Report'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Block Modal */}
      <Modal
        open={blockOpen}
        onClose={() => setBlockOpen(false)}
        title={`Block ${match.displayName}?`}
        description="Blocking hides this user from your matches and prevents connection requests or messages between you."
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setBlockOpen(false)}>
            Cancel
          </Button>
          <Button variant="danger" disabled={submitting} onClick={handleBlock}>
            {submitting ? 'Blocking...' : 'Confirm Block'}
          </Button>
        </div>
      </Modal>
      {/* Room Photo Lightbox */}
      <Modal
        open={Boolean(lightboxPhoto)}
        onClose={() => setLightboxPhoto(null)}
        title={`${match.displayName}'s Room Photo`}
      >
        {lightboxPhoto && (
          <img
            src={lightboxPhoto}
            alt={`${match.displayName}'s room full view`}
            className="max-h-[70vh] w-full rounded-lg object-contain"
          />
        )}
      </Modal>
    </div>
  );
}
