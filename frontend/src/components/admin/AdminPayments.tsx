import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button, Card, EmptyState, Input, Modal, Skeleton } from '../ui/primitives.tsx';
import {
  approvePaymentRequest,
  fetchAllPaymentRequests,
  fetchPaymentSlip,
  rejectPaymentRequest,
  type PaymentRequest,
} from '../../services/premiumService.ts';
import { PAYMENT_METHOD_LABEL, PREMIUM_PLANS } from '@shared/plans.ts';
import { formatCurrency, formatFullDate, formatTimestamp } from '../../lib/utils.ts';

type Filter = 'pending' | 'approved' | 'rejected' | 'all';

const STATUS_STYLE: Record<PaymentRequest['status'], string> = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  rejected: 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300',
};

export function AdminPayments({ pendingCount }: { pendingCount: number }) {
  const [requests, setRequests] = useState<PaymentRequest[] | null>(null);
  const [filter, setFilter] = useState<Filter>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [review, setReview] = useState<{ request: PaymentRequest; image: string | null } | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectNote, setRejectNote] = useState('');

  const load = useCallback(() => {
    fetchAllPaymentRequests()
      .then(setRequests)
      .catch((err) => {
        toast.error(err.message);
        setRequests([]);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load, pendingCount]);

  const openReview = async (request: PaymentRequest) => {
    setRejecting(false);
    setRejectNote('');
    setReview({ request, image: null });
    try {
      const image = await fetchPaymentSlip(request.id);
      setReview({ request, image });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load the slip');
    }
  };

  const closeReview = () => {
    setReview(null);
    setRejecting(false);
  };

  const act = async (id: string, action: () => Promise<string>) => {
    setBusyId(id);
    try {
      toast.success(await action());
      closeReview();
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update payment');
    } finally {
      setBusyId(null);
    }
  };

  if (!requests) return <Skeleton className="h-56 w-full" />;

  const counts = {
    pending: requests.filter((r) => r.status === 'pending').length,
    approved: requests.filter((r) => r.status === 'approved').length,
    rejected: requests.filter((r) => r.status === 'rejected').length,
    all: requests.length,
  };
  const revenue = requests.filter((r) => r.status === 'approved').reduce((sum, r) => sum + r.amount, 0);
  const shown = filter === 'all' ? requests : requests.filter((r) => r.status === filter);
  const current = review?.request;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Waiting for review', value: String(counts.pending) },
          { label: 'Approved', value: String(counts.approved) },
          { label: 'Rejected', value: String(counts.rejected) },
          { label: 'Approved total', value: formatCurrency(revenue) },
        ].map((stat) => (
          <Card key={stat.label} className="p-4">
            <p className="text-xs text-stone-500 dark:text-rose-200/65">{stat.label}</p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-rose-50">
              {stat.value}
            </p>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-600 dark:text-rose-200/70">
          Open the payment slip, check the money arrived in your account, then confirm. Approving
          upgrades the member from Free to Premium.
        </p>
        <div className="inline-flex gap-1 rounded-xl border border-rose-200/80 bg-rose-100/70 p-1 dark:border-border-dark dark:bg-card-dark">
          {(['pending', 'approved', 'rejected', 'all'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                filter === f
                  ? 'bg-white text-rose-700 shadow-xs dark:bg-hover-dark dark:text-rose-100'
                  : 'text-stone-600 hover:text-stone-950 dark:text-rose-200/70 dark:hover:text-rose-50'
              }`}
            >
              {f} ({counts[f]})
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState
          title={filter === 'pending' ? 'Nothing waiting for review' : 'No payments here'}
          description="Payments that members submit with a slip will appear here."
        />
      ) : (
        <Card className="divide-y divide-rose-100 dark:divide-border-dark">
          {shown.map((r) => {
            const reused = requests.some((o) => o.id !== r.id && o.reference === r.reference);
            return (
              <div key={r.id} className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-semibold text-stone-950 dark:text-rose-50">
                    {r.displayName} · {PREMIUM_PLANS[r.plan].name} · {formatCurrency(r.amount)}
                  </p>
                  <p className="mt-1 text-xs text-stone-600 dark:text-rose-200/70">
                    {PAYMENT_METHOD_LABEL[r.method]} · Ref <span className="font-mono">{r.reference}</span> ·{' '}
                    {formatTimestamp(r.createdAt.toISOString())}
                  </p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className={`rounded-full px-2 py-0.5 font-medium capitalize ${STATUS_STYLE[r.status]}`}>
                      {r.status}
                    </span>
                    {r.status !== 'pending' && (
                      <span className="text-stone-500 dark:text-rose-200/60">{formatFullDate(r.updatedAt)}</span>
                    )}
                    {r.adminNote && <span className="text-stone-500 dark:text-rose-200/60">“{r.adminNote}”</span>}
                  </p>
                  {reused && (
                    <p className="mt-1 text-xs font-semibold text-red-600 dark:text-red-400">
                      This reference appears on more than one request.
                    </p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant={r.status === 'pending' ? 'primary' : 'outline'}
                  onClick={() => openReview(r)}
                >
                  {r.status === 'pending' ? 'Review slip' : 'View slip'}
                </Button>
              </div>
            );
          })}
        </Card>
      )}

      <Modal
        open={Boolean(review)}
        onClose={closeReview}
        title="Review payment"
        description={
          current
            ? `${current.displayName} · ${PREMIUM_PLANS[current.plan].name} · ${formatCurrency(current.amount)} · ${PAYMENT_METHOD_LABEL[current.method]} · Ref ${current.reference}`
            : ''
        }
      >
        {current && (
          <div className="space-y-4">
            <div className="max-h-[50vh] overflow-y-auto text-center">
              {review?.image === null ? (
                <Skeleton className="h-48 w-full" />
              ) : review?.image ? (
                <img src={review.image} alt="Payment slip" className="mx-auto max-w-full rounded-xl object-contain" />
              ) : (
                <p className="py-8 text-sm text-stone-500 dark:text-rose-200/60">No slip image on file.</p>
              )}
            </div>

            {current.status === 'pending' &&
              (rejecting ? (
                <div className="space-y-3">
                  <Input
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    placeholder="Reason shown to the member (optional)"
                    aria-label="Rejection reason"
                    maxLength={200}
                  />
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={() => setRejecting(false)}>
                      Back
                    </Button>
                    <Button
                      variant="danger"
                      disabled={busyId !== null}
                      onClick={() =>
                        act(current.id, async () => {
                          await rejectPaymentRequest(current.id, rejectNote.trim() || 'Transfer not found.');
                          return 'Payment rejected.';
                        })
                      }
                    >
                      Confirm reject
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end gap-2">
                  <Button variant="outline" disabled={busyId !== null} onClick={() => setRejecting(true)}>
                    Reject
                  </Button>
                  <Button
                    disabled={busyId !== null || !review?.image}
                    onClick={() =>
                      act(current.id, async () => {
                        const until = await approvePaymentRequest(current);
                        return `${current.displayName} is now Premium until ${formatFullDate(until)}.`;
                      })
                    }
                  >
                    Confirm payment &amp; upgrade to Premium
                  </Button>
                </div>
              ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
