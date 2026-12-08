import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button, Card, EmptyState, Skeleton } from './ui/primitives.tsx';
import {
  approvePaymentRequest,
  fetchAllPaymentRequests,
  rejectPaymentRequest,
  type PaymentRequest,
} from '../lib/premiumService.ts';
import { PREMIUM_PLANS } from '../shared/plans.ts';
import { formatCurrency, formatFullDate, formatTimestamp } from '../lib/utils.ts';

export function AdminPayments() {
  const [requests, setRequests] = useState<PaymentRequest[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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
  }, [load]);

  const act = async (id: string, action: () => Promise<string>) => {
    setBusyId(id);
    try {
      toast.success(await action());
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update payment');
    } finally {
      setBusyId(null);
    }
  };

  if (!requests) return <Skeleton className="h-56 w-full" />;
  if (requests.length === 0) {
    return (
      <EmptyState
        title="No PromptPay payments yet"
        description="Transfers that members report will appear here for approval."
      />
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-600 dark:text-rose-200/70">
        Check that the money arrived in your bank app before approving.
      </p>
      <Card className="divide-y divide-rose-100 dark:divide-border-dark">
        {requests.map((r) => {
          const reused = requests.some((o) => o.id !== r.id && o.reference === r.reference);
          return (
            <div key={r.id} className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-semibold text-stone-950 dark:text-rose-50">
                  {r.displayName} · {PREMIUM_PLANS[r.plan].name} · {formatCurrency(r.amount)}
                </p>
                <p className="mt-1 text-xs text-stone-600 dark:text-rose-200/70">
                  Reference <span className="font-mono">{r.reference}</span> ·{' '}
                  {formatTimestamp(r.createdAt.toISOString())} · <span className="capitalize">{r.status}</span>
                </p>
                {reused && (
                  <p className="mt-1 text-xs font-semibold text-red-600 dark:text-red-400">
                    This reference appears on more than one request.
                  </p>
                )}
              </div>
              {r.status === 'pending' && (
                <div className="flex gap-2 shrink-0">
                  <Button
                    size="sm"
                    disabled={busyId !== null}
                    onClick={() =>
                      act(r.id, async () => {
                        const until = await approvePaymentRequest(r);
                        return `Premium active until ${formatFullDate(until)}.`;
                      })
                    }
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId !== null}
                    onClick={() =>
                      act(r.id, async () => {
                        await rejectPaymentRequest(r.id, 'Transfer not found.');
                        return 'Payment rejected.';
                      })
                    }
                  >
                    Reject
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </Card>
    </div>
  );
}
