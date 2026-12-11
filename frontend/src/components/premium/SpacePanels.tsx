import React, { useState } from 'react';
import { Check, HandCoins, ListChecks, Plus, Trash2, Wallet } from 'lucide-react';
import { Button, Card, Input, Select } from '../ui/primitives.tsx';
import { computeBalance, formatSatang, toSatang, type SharedExpense } from '@shared/spaces.ts';
import type { ChecklistItem } from '../../services/spaceService.ts';

// Layout and styling drafted with Gemini; logic and data handling corrected by hand.

export function ChecklistPanel({
  items,
  canEdit,
  onToggle,
  onAdd,
  onDelete,
}: {
  items: ChecklistItem[];
  canEdit: boolean;
  onToggle: (id: string, done: boolean) => void;
  onAdd: (title: string) => Promise<void>;
  onDelete: (id: string) => void;
}) {
  const [newTitle, setNewTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const doneCount = items.filter((i) => i.done).length;
  const progress = items.length > 0 ? (doneCount / items.length) * 100 : 0;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || adding) return;
    setAdding(true);
    try {
      await onAdd(newTitle.trim());
      setNewTitle('');
    } catch {
      // The page shows the error; keep the text so nothing is lost.
    } finally {
      setAdding(false);
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-5">
      <header className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ListChecks className="h-5 w-5 text-rose-500" />
            <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
              Move-in checklist
            </h3>
          </div>
          <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-rose-200/70">
            {doneCount} of {items.length} done
          </span>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-rose-100 dark:bg-hover-dark"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={items.length}
          aria-valuenow={doneCount}
          aria-label="Checklist progress"
        >
          <div className="h-full bg-rose-500 transition-all duration-500" style={{ width: `${progress}%` }} />
        </div>
      </header>

      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-stone-500 dark:text-rose-200/60">
          No steps yet. Add the first one below.
        </p>
      ) : (
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.id} className="flex min-h-[44px] items-center gap-1">
              <button
                type="button"
                role="checkbox"
                aria-checked={item.done}
                disabled={!canEdit}
                onClick={() => onToggle(item.id, !item.done)}
                className={`flex min-h-[44px] flex-1 cursor-pointer items-center gap-3 rounded-lg p-2 text-left transition-colors disabled:cursor-default ${
                  item.done ? 'opacity-60' : 'hover:bg-rose-50/70 dark:hover:bg-hover-dark'
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 transition-colors ${
                    item.done
                      ? 'border-rose-500 bg-rose-500 text-white'
                      : 'border-stone-300 dark:border-border-strong-dark'
                  }`}
                >
                  {item.done && <Check className="h-4 w-4" />}
                </span>
                <span
                  className={`text-sm text-stone-800 dark:text-rose-50 ${
                    item.done ? 'line-through decoration-stone-400' : ''
                  }`}
                >
                  {item.title}
                </span>
              </button>
              {canEdit && (
                <button
                  type="button"
                  aria-label={`Remove ${item.title}`}
                  onClick={() => onDelete(item.id)}
                  className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-stone-400 hover:bg-rose-50 hover:text-red-600 dark:hover:bg-hover-dark dark:hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <form onSubmit={handleAdd} className="flex gap-2">
          <Input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Add your own step..."
            maxLength={120}
            disabled={adding}
            aria-label="New checklist step"
          />
          <Button type="submit" disabled={!newTitle.trim() || adding} aria-label="Add step">
            <Plus className="h-4 w-4" />
            Add
          </Button>
        </form>
      )}
    </Card>
  );
}

export function ExpensesPanel({
  expenses,
  meId,
  otherId,
  otherName,
  canEdit,
  onAdd,
  onSettleUp,
  onDelete,
}: {
  expenses: SharedExpense[];
  meId: string;
  otherId: string;
  otherName: string;
  canEdit: boolean;
  onAdd: (input: { title: string; amountSatang: number; paidBy: string }) => Promise<void>;
  onSettleUp: () => Promise<void>;
  onDelete: (id: string) => void;
}) {
  const [form, setForm] = useState({ title: '', amount: '', paidBy: 'me' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmingSettle, setConfirmingSettle] = useState(false);
  const [settling, setSettling] = useState(false);

  const { net, unsettledCount } = computeBalance(expenses, meId);
  const firstName = otherName.split(' ')[0];

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.title.trim()) {
      setError('Add a short description');
      return;
    }
    const amountSatang = toSatang(form.amount);
    if (amountSatang === null) {
      setError('Enter an amount like 1,250 or 99.50');
      return;
    }
    setSubmitting(true);
    try {
      await onAdd({
        title: form.title.trim(),
        amountSatang,
        paidBy: form.paidBy === 'me' ? meId : otherId,
      });
      setForm({ title: '', amount: '', paidBy: form.paidBy });
    } catch {
      // The page shows the error; keep what was typed.
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettle = async () => {
    setSettling(true);
    try {
      await onSettleUp();
      setConfirmingSettle(false);
    } catch {
      // The page shows the error.
    } finally {
      setSettling(false);
    }
  };

  const tone =
    unsettledCount === 0
      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300'
      : net < 0
      ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300'
      : 'bg-rose-50 text-stone-800 dark:bg-hover-dark dark:text-rose-50';

  return (
    <Card className="flex flex-col gap-4 p-5">
      <header className="flex items-center gap-2">
        <Wallet className="h-5 w-5 text-rose-500" />
        <h3 className="font-display text-base font-semibold text-stone-950 dark:text-rose-50">
          Shared expenses
        </h3>
      </header>

      <div className={`flex flex-col gap-3 rounded-xl p-4 ${tone}`}>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold">
              {unsettledCount === 0
                ? 'All settled up'
                : net > 0
                ? `${firstName} owes you ${formatSatang(net)}`
                : net < 0
                ? `You owe ${firstName} ${formatSatang(-net)}`
                : "You're even"}
            </p>
            <p className="mt-0.5 text-[11px] opacity-75">Expenses are split equally between the two of you.</p>
          </div>
          {unsettledCount > 0 && canEdit && !confirmingSettle && (
            <Button variant="outline" size="sm" onClick={() => setConfirmingSettle(true)}>
              <HandCoins className="h-4 w-4" />
              Settle up
            </Button>
          )}
        </div>
        {confirmingSettle && (
          <div className="flex flex-wrap items-center gap-2 border-t border-current/15 pt-3">
            <p className="text-xs font-semibold">Mark all as paid back?</p>
            <Button size="sm" disabled={settling} onClick={handleSettle}>
              {settling ? 'Saving...' : 'Yes'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmingSettle(false)}>
              Cancel
            </Button>
          </div>
        )}
      </div>

      {canEdit && (
        <form onSubmit={handleAdd} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Input
            className="sm:col-span-2"
            placeholder="What was it for?"
            maxLength={80}
            aria-label="What the expense was for"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          />
          <Input
            inputMode="decimal"
            placeholder="Amount in baht"
            aria-label="Amount in baht"
            value={form.amount}
            onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
          />
          <Select
            value={form.paidBy}
            aria-label="Who paid"
            onChange={(e) => setForm((f) => ({ ...f, paidBy: e.target.value }))}
          >
            <option value="me">I paid</option>
            <option value="other">{firstName} paid</option>
          </Select>
          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400 sm:col-span-2">
              {error}
            </p>
          )}
          <Button type="submit" className="sm:col-span-2" disabled={submitting}>
            {submitting ? 'Adding...' : 'Add expense'}
          </Button>
        </form>
      )}

      {expenses.length === 0 ? (
        <p className="py-4 text-center text-sm text-stone-500 dark:text-rose-200/60">No expenses yet.</p>
      ) : (
        <ul className="space-y-2">
          {expenses.map((exp) => (
            <li
              key={exp.id}
              className={`flex items-center justify-between gap-3 rounded-xl border border-rose-100 p-3 dark:border-border-dark ${
                exp.settled ? 'opacity-60' : ''
              }`}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-stone-900 dark:text-rose-50">{exp.title}</p>
                <p className="text-[11px] uppercase tracking-wide text-stone-500 dark:text-rose-200/60">
                  Paid by {exp.paidBy === meId ? 'you' : firstName}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <div className="flex flex-col items-end gap-1">
                  <span className="font-mono text-sm font-semibold tabular-nums text-stone-950 dark:text-rose-50">
                    {formatSatang(exp.amountSatang)}
                  </span>
                  {exp.settled && (
                    <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      Settled
                    </span>
                  )}
                </div>
                {canEdit && exp.createdBy === meId && (
                  <button
                    type="button"
                    onClick={() => onDelete(exp.id)}
                    aria-label={`Delete ${exp.title}`}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-stone-400 hover:bg-rose-50 hover:text-red-600 dark:hover:bg-hover-dark dark:hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
