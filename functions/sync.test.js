import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardState } from './sync.js';

const DAY = 86_400_000;
const now = 1_800_000_000_000;
const sub = (status, extra = {}) => ({
  status,
  items: { data: [{ current_period_end: (now + 30 * DAY) / 1000 }] },
  ...extra,
});

test('a paid subscription gives Premium until the period ends', () => {
  const s = cardState({}, sub('active'), now);
  assert.equal(s.expiresAt, now + 30 * DAY);
  assert.equal(s.cardRenews, true);
});

test('an unpaid subscription gives nothing', () => {
  assert.equal(cardState({}, sub('incomplete'), now).expiresAt, 0);
});

test('a failed renewal does not add time', () => {
  const s = cardState({ cardExpiresAt: now }, sub('past_due'), now);
  assert.equal(s.expiresAt, now);
});

test('cancelling at period end keeps the paid time', () => {
  const s = cardState({}, sub('active', { cancel_at_period_end: true }), now);
  assert.equal(s.expiresAt, now + 30 * DAY);
  assert.equal(s.cardRenews, false);
});

test('an ended subscription never removes PromptPay time', () => {
  const s = cardState(
    { cardExpiresAt: now + 30 * DAY, manualExpiresAt: now + 7 * DAY },
    sub('canceled', { ended_at: now / 1000 }),
    now
  );
  assert.equal(s.cardExpiresAt, now);
  assert.equal(s.expiresAt, now + 7 * DAY);
});
