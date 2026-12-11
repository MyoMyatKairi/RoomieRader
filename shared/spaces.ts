// Shared move-in space for two connected roommates: checklist and expenses.

/** Items added to every new space. Either member can add, tick or remove items afterwards. */
export const DEFAULT_CHECKLIST = [
  'Agree on the move-in date',
  'Visit the room together (or do a video call)',
  'Agree on the rent split and due date',
  'Agree on how to split electricity and water',
  'Sign the rental contract',
  'Pay the deposit',
  'Take photos of the room condition',
  'Agree on house rules (guests, quiet hours, cleaning)',
  'Exchange emergency contacts',
  'Set up internet and utilities',
] as const;

/** Largest single expense, in satang (1 baht = 100 satang): 10,000,000 baht. */
export const MAX_EXPENSE_SATANG = 1_000_000_000;

export interface SharedExpense {
  id: string;
  title: string;
  /** Amount in satang, so money is never a fraction. */
  amountSatang: number;
  paidBy: string;
  settled: boolean;
  createdAt: string;
  /** Who added it. Only they can delete it. */
  createdBy?: string;
}

/** "1,250.50" or 1250.5 to satang, or null when it is not a usable amount. */
export function toSatang(input: string | number): number | null {
  const raw = typeof input === 'number' ? String(input) : input.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const satang = Math.round(Number(raw) * 100);
  return satang >= 1 && satang <= MAX_EXPENSE_SATANG ? satang : null;
}

/** What the person who did NOT pay owes for one expense: half, rounded down. */
export function shareOwed(amountSatang: number): number {
  return Math.floor(amountSatang / 2);
}

/**
 * Where `me` stands on the unsettled expenses, split equally between two people.
 * Positive: the other person owes me. Negative: I owe them. Zero: even.
 */
export function computeBalance(expenses: SharedExpense[], me: string): { net: number; unsettledCount: number } {
  let net = 0;
  let unsettledCount = 0;
  for (const e of expenses) {
    if (e.settled) continue;
    unsettledCount += 1;
    net += e.paidBy === me ? shareOwed(e.amountSatang) : -shareOwed(e.amountSatang);
  }
  return { net, unsettledCount };
}

export function formatSatang(satang: number): string {
  const baht = Math.abs(satang) / 100;
  return `฿${baht.toLocaleString('en-US', { minimumFractionDigits: baht % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}
