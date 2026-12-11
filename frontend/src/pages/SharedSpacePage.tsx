import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, Crown, Home } from 'lucide-react';
import { Avatar, Button, Card, EmptyState, Skeleton } from '../components/ui/primitives.tsx';
import { ChecklistPanel, ExpensesPanel } from '../components/premium/SpacePanels.tsx';
import { PremiumBadge, showActionError } from '../components/premium/Premium.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { usePremium } from '../context/PremiumContext.tsx';
import { isPublicPremiumMember } from '../services/premiumService.ts';
import {
  addChecklistItem,
  addExpense,
  createSpace,
  deleteChecklistItem,
  deleteExpense,
  fetchSpaceContext,
  setChecklistDone,
  settleExpenses,
  spaceExists,
  subscribeChecklist,
  subscribeExpenses,
  type ChecklistItem,
  type SpaceContext,
} from '../services/spaceService.ts';
import type { SharedExpense } from '@shared/spaces.ts';

/** Shared move-in checklist and expense list for two connected roommates. */
export function SharedSpacePage({
  connectionId,
  onNavigate,
}: {
  connectionId: string;
  onNavigate: (path: string) => void;
}) {
  const { user } = useAuth();
  const { isPremium, premiumReady } = usePremium();
  const [ctx, setCtx] = useState<SpaceContext | null>(null);
  const [exists, setExists] = useState(false);
  const [otherPremium, setOtherPremium] = useState(false);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [expenses, setExpenses] = useState<SharedExpense[]>([]);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const context = await fetchSpaceContext(connectionId, user.id);
      setCtx(context);
      if (context && context.status === 'accepted') {
        const [has, premium] = await Promise.all([
          spaceExists(connectionId),
          isPublicPremiumMember(context.otherUserId),
        ]);
        setExists(has);
        setOtherPremium(premium);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to open the shared space');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [connectionId, user?.id]);

  useEffect(() => {
    if (!exists) return;
    const fail = (e: Error) => console.error('Shared space read failed:', e.message);
    const stopChecklist = subscribeChecklist(connectionId, setChecklist, fail);
    const stopExpenses = subscribeExpenses(connectionId, setExpenses, fail);
    return () => {
      stopChecklist();
      stopExpenses();
    };
  }, [connectionId, exists]);

  /** Wraps an action so errors reach the screen and the panel keeps what was typed. */
  const run = async (action: () => Promise<void>, fallback: string) => {
    try {
      await action();
    } catch (err) {
      showActionError(err, fallback, onNavigate);
      throw err;
    }
  };

  if (loading || !premiumReady || !user) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!ctx || ctx.status !== 'accepted') {
    return (
      <EmptyState
        title="This shared space is not available"
        description="A shared space opens once both of you have accepted the connection."
        action={<Button onClick={() => onNavigate('/connections')}>Back to connections</Button>}
      />
    );
  }

  const canWrite = isPremium || otherPremium;
  const firstName = ctx.otherName.split(' ')[0];

  const header = (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3.5">
        <Avatar src={ctx.otherAvatarUrl} name={ctx.otherName} size="md" />
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-stone-950 dark:text-rose-50">
            Shared space with {firstName}
          </h2>
          <p className="mt-0.5 text-sm text-stone-600 dark:text-rose-200/70">
            Plan the move-in together and keep track of shared costs.
          </p>
        </div>
      </div>
      <Button variant="outline" onClick={() => onNavigate('/connections')}>
        <ArrowLeft className="h-4 w-4" />
        Connections
      </Button>
    </div>
  );

  if (!exists) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        {header}
        <Card className="space-y-4 p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-500 dark:bg-hover-dark">
            <Home className="h-6 w-6" />
          </div>
          <h3 className="font-display text-lg font-semibold text-stone-950 dark:text-rose-50">
            Start your shared space
          </h3>
          <p className="mx-auto max-w-md text-sm text-stone-600 dark:text-rose-200/70">
            A move-in checklist with common steps, plus an expense list that shows who owes whom. Both of you
            can use it once it is created.
          </p>
          {isPremium ? (
            <Button
              disabled={creating}
              onClick={async () => {
                setCreating(true);
                try {
                  await createSpace(connectionId, user.id, ctx.otherUserId);
                  setExists(true);
                } catch (err) {
                  showActionError(err, 'Unable to create the shared space', onNavigate);
                } finally {
                  setCreating(false);
                }
              }}
            >
              <Home className="h-4 w-4" />
              {creating ? 'Creating...' : 'Create shared space'}
            </Button>
          ) : (
            <div className="space-y-3">
              <p className="inline-flex items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-300">
                <PremiumBadge /> Creating a shared space is a Premium feature.
              </p>
              {otherPremium && (
                <p className="text-xs text-stone-500 dark:text-rose-200/60">
                  {firstName} has Premium, so they can create it for both of you.
                </p>
              )}
              <div>
                <Button onClick={() => onNavigate('/premium')}>
                  <Crown className="h-4 w-4" />
                  See Premium
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {header}
      {!canWrite && (
        <Card className="border-amber-300/80 p-4 text-sm text-amber-900 dark:border-amber-700/50 dark:text-amber-200">
          Premium has ended for both of you, so this space is read-only. Renew Premium to edit it again.
        </Card>
      )}
      <ChecklistPanel
        items={checklist}
        canEdit={canWrite}
        onToggle={(id, done) => void run(() => setChecklistDone(connectionId, id, done), 'Unable to update the checklist').catch(() => {})}
        onAdd={(title) => run(() => addChecklistItem(connectionId, user.id, title), 'Unable to add the step')}
        onDelete={(id) => void run(() => deleteChecklistItem(connectionId, id), 'Unable to remove the step').catch(() => {})}
      />
      <ExpensesPanel
        expenses={expenses}
        meId={user.id}
        otherId={ctx.otherUserId}
        otherName={ctx.otherName}
        canEdit={canWrite}
        onAdd={(input) => run(() => addExpense(connectionId, user.id, input), 'Unable to add the expense')}
        onSettleUp={() =>
          run(
            () => settleExpenses(connectionId, expenses.filter((e) => !e.settled).map((e) => e.id)),
            'Unable to settle up'
          )
        }
        onDelete={(id) => void run(() => deleteExpense(connectionId, id), 'Unable to delete the expense').catch(() => {})}
      />
    </div>
  );
}
