import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Check, CreditCard, Eye, Landmark, QrCode, Receipt } from 'lucide-react';
import { Button, Card, Input, Modal } from '../components/ui/primitives.tsx';
import { PremiumBadge } from '../components/premium/Premium.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { usePremium } from '../context/PremiumContext.tsx';
import {
  fetchMyPaymentRequests,
  fetchPaymentSlip,
  fetchUsage,
  openCardPortal,
  prepareSlipImage,
  requestsUsedThisMonth,
  startCardCheckout,
  submitPaymentRequest,
  type PaymentRequest,
} from '../services/premiumService.ts';
import {
  BANK_TRANSFER,
  CARD_PAYMENTS_ENABLED,
  limitsFor,
  PAYMENT_METHOD_LABEL,
  type PaymentMethod,
  BOOST,
  SUPER_REQUEST,
  PLAN_LIMITS,
  PREMIUM_PLANS,
  PROMPTPAY,
  type PlanId,
} from '@shared/plans.ts';
import { formatCurrency, formatFullDate } from '../lib/utils.ts';

const formatDateTime = (date: Date) =>
  `${formatFullDate(date)}, ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;

const STATUS_STYLE: Record<PaymentRequest['status'], string> = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  rejected: 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300',
};

const COMPARISON = [
  ['Matches in Discover', `${PLAN_LIMITS.free.discover}`, 'All of them'],
  ['Connection requests per month', `${PLAN_LIMITS.free.requestsPerMonth}`, `${PLAN_LIMITS.premium.requestsPerMonth}`],
  ['Saved favorites', `${PLAN_LIMITS.free.favorites}`, 'Unlimited'],
  ['Shown first to others', 'No', 'Yes'],
  ['See who viewed your profile', 'No', 'Yes'],
  ['Advanced filters (move-in, age, language, category scores, verified only)', 'No', 'Yes'],
  ['Full compatibility breakdown by category', 'Top 2 reasons only', 'Yes'],
  [`Profile boost (${BOOST.hours}h at the top, every ${BOOST.cooldownDays} days)`, 'No', 'Yes'],
  ['Premium badge', 'No', 'Yes'],
  ['Compare up to 3 matches side by side', 'No', 'Yes'],
  [`Super requests (${SUPER_REQUEST.perWeek} per week, ${SUPER_REQUEST.maxChars}-character note)`, 'No', 'Yes'],
  ['Hide a match ("not interested")', 'Yes', 'Yes'],
  ['Rewind a hidden match', 'No', 'Yes'],
  ['Saved searches with bell alerts (up to 5)', 'No', 'Yes'],
  ['Shared space with a connected roommate: move-in checklist and expense split', 'No', 'Yes'],
  ['Chat, block and report', 'Yes', 'Yes'],
];

export function PremiumPage() {
  const { user, profile } = useAuth();
  const { subscription, isPremium, isAdmin } = usePremium();
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [usage, setUsage] = useState<{ requests: number; favorites: number } | null>(null);
  const [payPlan, setPayPlan] = useState<PlanId | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('qr');
  const [reference, setReference] = useState('');
  const [slipImage, setSlipImage] = useState('');
  const [qrMissing, setQrMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slipView, setSlipView] = useState<{ request: PaymentRequest; image: string | null; loading: boolean } | null>(null);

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
  const lastApproved = requests.find((r) => r.status === 'approved');
  const purchasedAt = lastApproved?.updatedAt ?? subscription?.updatedAt;

  const handleSubmit = async () => {
    if (!user || !payPlan) return;
    setBusy(true);
    try {
      await submitPaymentRequest({
        userId: user.id,
        displayName: profile?.displayName || 'Member',
        plan: payPlan,
        method,
        reference,
        slipImage,
      });
      toast.success('Payment sent for review. Premium starts after an admin approves it.');
      setPayPlan(null);
      setReference('');
      setSlipImage('');
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to send payment details');
    } finally {
      setBusy(false);
    }
  };

  const openSlip = async (request: PaymentRequest) => {
    setSlipView({ request, image: null, loading: true });
    try {
      const image = await fetchPaymentSlip(request.id);
      setSlipView({ request, image, loading: false });
    } catch (err) {
      setSlipView(null);
      toast.error(err instanceof Error ? err.message : 'Unable to load the slip');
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
    setPayPlan(null);
    setSlipImage('');
  };

  const openPayment = (id: PlanId) => {
    setMethod('qr');
    setPayPlan(id);
  };

  const bankReady = Boolean(BANK_TRANSFER.accountNumber);
  const methodMissing = method === 'qr' ? qrMissing : !bankReady;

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

      {subscription && (
        <Card className="p-5">
          <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
            Plan details
          </h3>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 text-sm md:grid-cols-4">
            {[
              ['Plan', PREMIUM_PLANS[subscription.plan].name],
              ['Purchased on', purchasedAt ? formatFullDate(purchasedAt) : '—'],
              [isPremium ? 'Valid until' : 'Expired on', formatFullDate(subscription.expiresAt)],
              ['Paid by', subscription.source === 'card' ? 'Card' : 'Transfer (admin approved)'],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-stone-500 dark:text-rose-200/60">{label}</dt>
                <dd className="mt-0.5 font-medium text-stone-900 dark:text-rose-50">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}

      {pending && (
        <Card className="border-amber-300 p-4 text-sm text-stone-700 dark:border-amber-700/50 dark:text-rose-100">
          Your {PREMIUM_PLANS[pending.plan].name} payment ({PAYMENT_METHOD_LABEL[pending.method]}, reference {pending.reference}) is waiting
          for admin approval. Premium starts once an admin confirms it.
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
                <Button disabled={Boolean(pending) || busy} onClick={() => openPayment(id)}>
                  <QrCode className="h-4 w-4" />
                  Pay by QR or bank transfer
                </Button>
                {CARD_PAYMENTS_ENABLED && (
                  <Button
                    variant="outline"
                    disabled={busy || Boolean(subscription?.cardRenews)}
                    onClick={() => redirect(() => startCardCheckout(id))}
                  >
                    <CreditCard className="h-4 w-4" />
                    Pay by card (renews every {plan.days} days)
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="overflow-x-auto">
        <table className="table-cards w-full text-left text-sm">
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
                <td data-label="" className="px-4 py-3 font-medium">{feature}</td>
                <td data-label="Free" className="px-4 py-3">{free}</td>
                <td data-label="Premium" className="px-4 py-3 font-semibold">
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

      <section className="space-y-3">
        <h3 className="flex items-center gap-2 font-display text-base font-semibold text-stone-950 dark:text-rose-50">
          <Receipt className="h-4 w-4" /> Billing history
        </h3>
        {requests.length === 0 ? (
          <Card className="p-5 text-sm text-stone-600 dark:text-rose-200/70">
            No payments yet. Your receipts and transfer slips will appear here after you pay.
          </Card>
        ) : (
          <Card className="overflow-x-auto">
            <table className="table-cards w-full text-left text-sm">
              <thead className="border-b border-rose-200/80 text-xs text-stone-500 dark:border-border-dark dark:text-rose-200/65">
                <tr>
                  <th className="px-4 py-3 font-medium">Date paid</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium">Method</th>
                  <th className="px-4 py-3 font-medium">Amount</th>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rose-100 dark:divide-border-dark">
                {requests.map((r) => (
                  <tr key={r.id} className="align-top text-stone-700 dark:text-rose-100/85">
                    <td data-label="Date paid" className="whitespace-nowrap px-4 py-3">{formatDateTime(r.createdAt)}</td>
                    <td data-label="Plan" className="px-4 py-3">{PREMIUM_PLANS[r.plan].name}</td>
                    <td data-label="Method" className="px-4 py-3">{PAYMENT_METHOD_LABEL[r.method]}</td>
                    <td data-label="Amount" className="px-4 py-3 font-mono tabular-nums">{formatCurrency(r.amount)}</td>
                    <td data-label="Reference" className="px-4 py-3 font-mono text-xs">{r.reference}</td>
                    <td data-label="Status" className="px-4 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLE[r.status]}`}>
                        {r.status}
                      </span>
                      {r.status !== 'pending' && (
                        <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">
                          {formatFullDate(r.updatedAt)}
                        </p>
                      )}
                      {r.adminNote && (
                        <p className="mt-1 text-xs text-stone-500 dark:text-rose-200/60">{r.adminNote}</p>
                      )}
                    </td>
                    <td data-label="Evidence" className="px-4 py-3">
                      <Button variant="outline" size="sm" onClick={() => openSlip(r)}>
                        <Eye className="h-3.5 w-3.5" />
                        View slip
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>

      <Modal
        open={Boolean(slipView)}
        onClose={() => setSlipView(null)}
        title="Transfer slip"
        description={
          slipView
            ? `${PREMIUM_PLANS[slipView.request.plan].name} · ${formatCurrency(slipView.request.amount)} · Ref ${slipView.request.reference} · ${formatDateTime(slipView.request.createdAt)}`
            : ''
        }
      >
        <div className="max-h-[70vh] overflow-y-auto text-center">
          {slipView?.loading ? (
            <p className="py-8 text-sm text-stone-500 dark:text-rose-200/60">Loading...</p>
          ) : slipView?.image ? (
            <img src={slipView.image} alt="Your transfer slip" className="mx-auto max-w-full rounded-xl" />
          ) : (
            <p className="py-8 text-sm text-stone-500 dark:text-rose-200/60">No slip image on file.</p>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(payPlan)}
        onClose={closePayment}
        title="Pay for Premium"
        description={payPlan ? `Step 1: pay exactly ${formatCurrency(PREMIUM_PLANS[payPlan].priceThb)}. Step 2: upload your payment slip. An admin will review it.` : ''}
      >
        <div className="max-h-[65vh] space-y-4 overflow-y-auto">
          <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Payment method">
            {([['qr', QrCode], ['bank', Landmark]] as const).map(([key, Icon]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={method === key}
                onClick={() => setMethod(key)}
                className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
                  method === key
                    ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-hover-dark dark:text-rose-100'
                    : 'border-rose-200/80 text-stone-600 hover:bg-rose-50/60 dark:border-border-dark dark:text-rose-200/70'
                }`}
              >
                <Icon className="h-4 w-4" />
                {key === 'qr' ? 'QR payment' : 'Bank transfer'}
              </button>
            ))}
          </div>

          {method === 'qr' ? (
            qrMissing ? (
              <p className="rounded-xl border border-dashed border-amber-400 p-4 text-sm text-stone-700 dark:text-rose-100">
                QR payment is not set up yet. Please don’t transfer money.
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
            )
          ) : bankReady ? (
            <dl className="space-y-2 rounded-xl border border-rose-200/80 p-4 text-sm dark:border-border-dark">
              {[
                ['Bank', BANK_TRANSFER.bankName],
                ['Account name', BANK_TRANSFER.accountName],
                ['Account number', BANK_TRANSFER.accountNumber],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4">
                  <dt className="text-stone-500 dark:text-rose-200/60">{label}</dt>
                  <dd className="font-mono font-medium text-stone-900 dark:text-rose-50">{value || '—'}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="rounded-xl border border-dashed border-amber-400 p-4 text-sm text-stone-700 dark:text-rose-100">
              Bank transfer is not set up yet. Please don’t transfer money.
            </p>
          )}

          <Input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Transaction reference from your slip"
            aria-label="Transaction reference"
            maxLength={60}
          />
          <label className="block text-sm text-stone-700 dark:text-rose-100">
            Payment slip (JPG or PNG)
            <input
              type="file"
              accept="image/jpeg,image/png"
              onChange={handleSlipChange}
              disabled={methodMissing}
              className="mt-1.5 block w-full text-xs file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-rose-100 file:px-3 file:py-2 file:font-medium file:text-rose-700 dark:file:bg-hover-dark dark:file:text-rose-100"
            />
          </label>
          {slipImage && (
            <img src={slipImage} alt="Your payment slip" className="mx-auto max-h-40 rounded-xl" />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={closePayment}>
              Cancel
            </Button>
            <Button disabled={busy || methodMissing || !slipImage || reference.trim().length < 4} onClick={handleSubmit}>
              {busy ? 'Sending...' : 'Submit for review'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
