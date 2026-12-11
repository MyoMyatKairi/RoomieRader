// Pure logic shared by Discover and saved-search alerts. Runs on Node's built-in TypeScript support.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FILTERS, applyMatchFilters, hasActiveFilters, normalizeFilters } from '../../shared/matchFilters.ts';

const match = (over = {}) => ({
  candidateUserId: 'u1', displayName: 'Ploy', bio: 'quiet', occupation: 'designer', preferredLocation: 'Bangkok — Ari',
  lifestyleIntro: 'tidy', lifestyleHighlights: ['Early riser'], sharedInterests: ['yoga'], roomDescription: '',
  languages: ['English', 'Thai'], age: 25, userType: 'seeking_room', minBudget: 6000, maxBudget: 12000, roomRentShare: 0,
  roomArrangement: 'private', moveInDate: '2027-01-15', overallScore: 80, isPremium: false, isVerified: false, connectionStatus: 'none',
  categoryScores: [{ categoryId: 'clean', score: 90 }], ...over,
});
const f = (over) => ({ ...DEFAULT_FILTERS, ...over });

describe('applyMatchFilters', () => {
  it('default filters keep everything', () => {
    assert.equal(applyMatchFilters([match(), match({ candidateUserId: 'u2' })], DEFAULT_FILTERS, true).length, 2);
  });
  it('basic filters: search, score, budget, room type', () => {
    const list = [match()];
    assert.equal(applyMatchFilters(list, f({ search: 'yoga' }), false).length, 1);
    assert.equal(applyMatchFilters(list, f({ search: 'zzz' }), false).length, 0);
    assert.equal(applyMatchFilters(list, f({ minScore: '90' }), false).length, 0);
    assert.equal(applyMatchFilters(list, f({ maxBudget: '5000' }), false).length, 0);
    assert.equal(applyMatchFilters(list, f({ roomArrangement: 'shared' }), false).length, 0);
  });
  it('advanced filters apply only when advanced is true', () => {
    const list = [match()];
    const strict = f({ minAge: '40', language: 'French', premiumOnly: true });
    assert.equal(applyMatchFilters(list, strict, false).length, 1);
    assert.equal(applyMatchFilters(list, strict, true).length, 0);
  });
  it('category score, move-in date and contacted filters', () => {
    const list = [match()];
    assert.equal(applyMatchFilters(list, f({ categoryId: 'clean', categoryMin: '80' }), true).length, 1);
    assert.equal(applyMatchFilters(list, f({ categoryId: 'clean', categoryMin: '95' }), true).length, 0);
    assert.equal(applyMatchFilters(list, f({ categoryId: 'sleep', categoryMin: '60' }), true).length, 0);
    assert.equal(applyMatchFilters(list, f({ moveInBy: '2026-12-01' }), true).length, 0);
    assert.equal(applyMatchFilters(list, f({ moveInBy: '2027-02-01' }), true).length, 1);
    assert.equal(applyMatchFilters([match({ connectionStatus: 'pending' })], f({ hideContacted: true }), true).length, 0);
  });
  it('verified-only keeps verified members', () => {
    assert.equal(applyMatchFilters([match()], f({ verifiedOnly: true }), true).length, 0);
    assert.equal(applyMatchFilters([match({ isVerified: true })], f({ verifiedOnly: true }), true).length, 1);
    assert.equal(applyMatchFilters([match()], f({ verifiedOnly: true }), false).length, 1);
  });
  it('unknown age is excluded by an age filter', () => {
    assert.equal(applyMatchFilters([match({ age: null })], f({ minAge: '18' }), true).length, 0);
  });
});

describe('normalizeFilters', () => {
  it('fills defaults and drops wrong types', () => {
    const n = normalizeFilters({ city: 'ari', minScore: 80, premiumOnly: true, evil: 1 });
    assert.equal(n.city, 'ari');
    assert.equal(n.minScore, '0');
    assert.equal(n.premiumOnly, true);
    assert.equal('evil' in n, false);
    assert.equal(hasActiveFilters(normalizeFilters(null)), false);
    assert.equal(hasActiveFilters(n), true);
  });
});
