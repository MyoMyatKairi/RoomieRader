import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Check, CreditCard, QrCode } from 'lucide-react';
import { Button, Card, Input, Modal } from '../components/ui/primitives.tsx';
import { PremiumBadge } from '../components/premium/Premium.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { usePremium } from '../context/PremiumContext.tsx';
import {
  fetchMyPaymentRequests,
  fetchUsage,
  openCardPortal,
  prepareSlipImage,
  requestsUsedThisMonth,
  startCardCheckout,
  submitPaymentRequest,
  type PaymentRequest,
} from '../services/premiumService.ts';
import {
  CARD_PAYMENTS_ENABLED,
  limitsFor,
  PLAN_LIMITS,
  PREMIUM_PLANS,
  PROMPTPAY,
  type PlanId,
} from '@shared/plans.ts';
import { formatCurrency, formatFullDate } from '../lib/utils.ts';

const COMPARISON = [
  ['Matches in Discover', `${PLAN_LIMITS.free.discover}`, 'All of them'],
  ['Connection requests per month', `${PLAN_LIMITS.free.requestsPerMonth}`, `${PLAN_LIMITS.premium.requestsPerMonth}`],
  ['Saved favorites', `${PLAN_LIMITS.free.favorites}`, 'Unlimited'],
  ['Shown first to others', 'No', 'Yes'],
  ['Premium badge', 'No', 'Yes'],
  ['Chat, block and report', 'Yes', 'Yes'],
];

export function PremiumPage() {
  const { user, profile } = useAuth();
  const { subscription, isPremium, isAdmin } = usePremium();
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [usage, setUsage] = useState<{ requests: number; favorites: number } | null>(null);
  const [qrPlan, setQrPlan] = useState<PlanId | null>(null);
  const [reference, setReference] = useState('');
  const [slipImage, setSlipImage] = useState('');
  const [qrMissing, setQrMissing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!user) return;
    fetchMyPaymentRequests(user.id)
      .then(setRequests)
      .catch((err) => toast.error(err.message));
    fetchUsage(user.id)
      .then((u) => setUsage({ requests: requestsUsedThisMonth(u), favorites: u.favoriteIds.length }))
      .catch(() => setUsage(null));
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const pending = requests.find((r) => r.status === 'pending');
  const limits = limitsFor(isPremium);

  const handleSubmit = async () => {
    if (!user || !qrPlan) return;
    setBusy(true);
    try {
      await submitPaymentRequest({
        userId: user.id,
        displayName: profile?.displayName || 'Member',
        plan: qrPlan,
        reference,
        slipImage,
      });
      toast.success('Payment sent for review. Premium starts after an admin approves it.');
      setQrPlan(null);
      setReference('');
      setSlipImage('');
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to send payment details');
    } finally {
      setBusy(false);
    }
  };

  const handleSlipChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSlipImage('');
    try {
      setSlipImage(await prepareSlipImage(file));
    } catch (err) {
      e.target.value = '';
      toast.error(err instanceof Error ? err.message : 'Unable to read that image');
    }
  };

  const closePayment = () => {
    setQrPlan(null);
    setSlipImage('');
  };

  const redirect = async (getUrl: () => Promise<string>) => {
    setBusy(true);
    try {
      window.location.assign(await getUrl());
    } catch (err) {
      console.error('Card payment failed:', err);
      toast.error('Card payment is unavailable right now. Please try again.');
      setBusy(false);
    }
  };

  if (isAdmin) {
    return (
      <Card className="p-6 text-sm text-stone-700 dark:text-rose-100">
        Administrator accounts have full access with no plan limits.
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="flex items-center gap-2 font-display text-2xl font-semibold tracking-tight text-stone-950 dark:text-rose-50">
          Your Plan {isPremium && <PremiumBadge />}
        </h2>
        <p className="mt-1 text-sm text-stone-600 dark:text-rose-200/70">
          {isPremium && subscription
            ? `Premium is active until ${formatFullDate(subscription.expiresAt)}${subscription.cardRenews ? ' and renews automatically' : ''}.`
            : 'You are on the Free plan.'}
          {usage &&
            ` Used this month: ${usage.requests} of ${limits.requestsPerMonth} connection requests.`}
          {usage && !isPremium && ` Favorites: ${usage.favorites} of ${limits.favorites}.`}
        </p>
        {subscription?.cardRenews && (
          <Button variant="outline" size="sm" className="mt-3" disabled={busy} onClick={() => redirect(openCardPortal)}>
            Manage or cancel card subscription
          </Button>
        )}
      </div>

      {pending && (
        <Card className="border-amber-300 p-4 text-sm text-stone-700 dark:border-amber-700/50 dark:text-rose-100">
          Your {PREMIUM_PLANS[pending.plan].name} payment (reference {pending.reference}) is waiting
          for admin approval.
        </Card>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {(Object.keys(PREMIUM_PLANS) as PlanId[]).map((id) => {
          const plan = PREMIUM_PLANS[id];
          return (
            <Card key={id} className="p-6">
              <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
                {plan.name}
              </h3>
              <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                {formatCurrency(plan.priceThb)}
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">for {plan.days} days</p>
              <div className="mt-4 flex flex-col gap-2">
                <Button disabled={Boolean(pending) || busy} onClick={() => setQrPlan(id)}>
                  <QrCode className="h-4 w-4" />
                  Pay with PromptPay
                </Button>
                <Button
                  variant="outline"
                  disabled={!CARD_PAYMENTS_ENABLED || busy || Boolean(subscription?.cardRenews)}
                  onClick={() => redirect(() => startCardCheckout(id))}
                >
                  <CreditCard className="h-4 w-4" />
                  {CARD_PAYMENTS_ENABLED ? `Pay by card (renews every ${plan.days} days)` : 'Card payment coming soon'}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-rose-200/80 text-xs text-stone-500 dark:border-border-dark dark:text-rose-200/65">
            <tr>
              <th className="px-4 py-3 font-medium">Feature</th>
              <th className="px-4 py-3 font-medium">Free</th>
              <th className="px-4 py-3 font-medium">Premium</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rose-100 dark:divide-border-dark">
            {COMPARISON.map(([feature, free, premium]) => (
              <tr key={feature} className="text-stone-700 dark:text-rose-100/85">
                <td className="px-4 py-3">{feature}</td>
                <td className="px-4 py-3">{free}</td>
                <td className="px-4 py-3 font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="h-3.5 w-3.5 text-rose-500" />
                    {premium}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {requests.length > 0 && (
        <Card className="divide-y divide-rose-100 dark:divide-border-dark">
          {requests.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm text-stone-700 dark:text-rose-100/85">
              <span>
                {PREMIUM_PLANS[r.plan].name} · {formatCurrency(r.amount)} · Ref {r.reference}
              </span>
              <span className="text-xs capitalize">
                {r.status}
                {r.adminNote ? ` — ${r.adminNote}` : ''}
              </span>
            </div>
          ))}
        </Card>
      )}

      <Modal
        open={Boolean(qrPlan)}
        onClose={closePayment}
        title="Pay with PromptPay"
        description={qrPlan ? `Transfer exactly ${formatCurrency(PREMIUM_PLANS[qrPlan].priceThb)}, then enter the reference and upload your slip.` : ''}
      >
        <div className="max-h-[65vh] space-y-4 overflow-y-auto">
          {qrMissing ? (
            <p className="rounded-xl border border-dashed border-amber-400 p-4 text-sm text-stone-700 dark:text-rose-100">
              PromptPay is not set up yet. Please don’t transfer money.
            </p>
          ) : (
            <div className="text-center">
              <img
                src={PROMPTPAY.qrImagePath}
                alt="PromptPay QR code"
                onError={() => setQrMissing(true)}
                className="mx-auto max-h-64 rounded-xl"
              />
              {PROMPTPAY.accountName && (
                <p className="mt-2 text-sm text-stone-700 dark:text-rose-100">
                  Account name: {PROMPTPAY.accountName}
                </p>
              )}
            </div>
          )}
          <Input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Transaction reference from your slip"
            aria-label="Transaction reference"
            maxLength={60}
          />
          <label className="block text-sm text-stone-700 dark:text-rose-100">
            Transfer slip image
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleSlipChange}
              disabled={qrMissing}
              className="mt-1.5 block w-full text-xs file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-rose-100 file:px-3 file:py-2 file:font-medium file:text-rose-700 dark:file:bg-hover-dark dark:file:text-rose-100"
            />
          </label>
          {slipImage && (
            <img src={slipImage} alt="Your transfer slip" className="mx-auto max-h-40 rounded-xl" />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={closePayment}>
              Cancel
            </Button>
            <Button disabled={busy || qrMissing || !slipImage || reference.trim().length < 4} onClick={handleSubmit}>
              {busy ? 'Sending...' : 'I have paid'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
