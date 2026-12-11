// Plan prices and limits. If you change a price or limit here, also change it in
// firestore.rules (and functions/index.js for card plans).

export type PlanId = 'week' | 'month';

export const PREMIUM_PLANS: Record<PlanId, { name: string; days: number; priceThb: number }> = {
  week: { name: '7-day Premium', days: 7, priceThb: 59 },
  month: { name: '30-day Premium', days: 30, priceThb: 149 },
};

export const PLAN_LIMITS = {
  free: { requestsPerMonth: 5, favorites: 5, discover: 3 },
  premium: { requestsPerMonth: 30, favorites: Infinity, discover: Infinity },
};

/** A Premium member can boost their profile to the top of Discover once per cooldown. */
export const BOOST = { hours: 24, cooldownDays: 7 };

/** Super requests: Premium only, a few per week, with a longer personal note. */
export const SUPER_REQUEST = { perWeek: 2, maxChars: 800 };

/** Week number since 1970, in UTC. Matches the calculation in firestore.rules. */
export function currentWeekKey(now = Date.now()): number {
  return Math.floor(now / 604_800_000);
}

/** Same viewer is counted again on a profile only after this many minutes. */
export const PROFILE_VIEW_COOLDOWN_MINUTES = 60;

/** Manual PromptPay: put your QR image in public/ and fill in the account name. */
export const PROMPTPAY = {
  qrImagePath: '/promptpay-qr.png',
  accountName: '',
};

/** Manual bank transfer: fill these in before taking payments. Empty fields hide the option. */
export const BANK_TRANSFER = {
  bankName: '',
  accountName: '',
  accountNumber: '',
};

export type PaymentMethod = 'qr' | 'bank';

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  qr: 'QR payment (PromptPay)',
  bank: 'Bank transfer',
};

/** Turn on only after the Stripe Cloud Functions are deployed (see README). */
export const CARD_PAYMENTS_ENABLED = false;
export const FUNCTIONS_REGION = 'asia-southeast1';

/** Administrators are not on a plan and have no limits. */
const ADMIN_LIMITS = { requestsPerMonth: Infinity, favorites: Infinity, discover: Infinity };

export function limitsFor(isPremium: boolean, isAdmin = false) {
  if (isAdmin) return ADMIN_LIMITS;
  return isPremium ? PLAN_LIMITS.premium : PLAN_LIMITS.free;
}

/**
 * Orders matches with boosted profiles first, then Premium members, then by score, and splits off
 * the ones the viewer's plan does not include.
 */
export function splitMatchesByPlan<
  T extends { isPremium: boolean; isBoosted?: boolean; overallScore: number },
>(
  matches: T[],
  viewerIsPremium: boolean
): { visible: T[]; lockedCount: number } {
  const ranked = [...matches].sort(
    (a, b) =>
      Number(Boolean(b.isBoosted)) - Number(Boolean(a.isBoosted)) ||
      Number(b.isPremium) - Number(a.isPremium) ||
      b.overallScore - a.overallScore
  );
  const visible = ranked.slice(0, limitsFor(viewerIsPremium).discover);
  return { visible, lockedCount: ranked.length - visible.length };
}

/** A plan limit was reached; screens offer an upgrade when they see this. */
export class PlanLimitError extends Error {}
