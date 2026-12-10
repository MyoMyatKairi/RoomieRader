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
 * Orders matches with Premium members first, then by score, and splits off
 * the ones the viewer's plan does not include.
 */
export function splitMatchesByPlan<T extends { isPremium: boolean; overallScore: number }>(
  matches: T[],
  viewerIsPremium: boolean
): { visible: T[]; lockedCount: number } {
  const ranked = [...matches].sort(
    (a, b) => Number(b.isPremium) - Number(a.isPremium) || b.overallScore - a.overallScore
  );
  const visible = ranked.slice(0, limitsFor(viewerIsPremium).discover);
  return { visible, lockedCount: ranked.length - visible.length };
}

/** A plan limit was reached; screens offer an upgrade when they see this. */
export class PlanLimitError extends Error {}
