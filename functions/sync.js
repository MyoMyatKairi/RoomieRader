// Pure logic: turns a Stripe subscription into the fields stored in Firestore.

/**
 * @param current  Existing subscription record ({ manualExpiresAt, cardExpiresAt } in ms), may be empty.
 * @param stripeSub  Subscription object from Stripe.
 * @returns Times are in milliseconds.
 */
export function cardState(current, stripeSub, now = Date.now()) {
  const item = stripeSub.items.data[0];
  const periodEnd = (item.current_period_end ?? stripeSub.current_period_end) * 1000;
  let cardExpiresAt = current.cardExpiresAt ?? 0;

  if (stripeSub.status === 'active') {
    cardExpiresAt = periodEnd;
  } else if (stripeSub.status === 'canceled') {
    const endedAt = stripeSub.ended_at ? stripeSub.ended_at * 1000 : now;
    cardExpiresAt = Math.min(cardExpiresAt, endedAt);
  }
  // Other states (incomplete, past_due, unpaid) have not been paid, so nothing is added.

  return {
    cardExpiresAt,
    // PromptPay time that was already paid for is never taken away.
    expiresAt: Math.max(cardExpiresAt, current.manualExpiresAt ?? 0),
    cardRenews: ['active', 'past_due'].includes(stripeSub.status) && !stripeSub.cancel_at_period_end,
  };
}
