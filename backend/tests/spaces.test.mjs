// Pure logic for the shared move-in space. Runs on Node's built-in TypeScript support.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CHECKLIST, computeBalance, formatSatang, shareOwed, toSatang } from '../../shared/spaces.ts';

const exp = (paidBy, amountSatang, settled = false) => ({ id: `${paidBy}${amountSatang}`, title: 't', amountSatang, paidBy, settled, createdAt: '' });

describe('toSatang', () => {
  it('parses baht with up to 2 decimals and thousands commas', () => {
    assert.equal(toSatang('1250'), 125000);
    assert.equal(toSatang('1,250.50'), 125050);
    assert.equal(toSatang(99.9), 9990);
    assert.equal(toSatang(' 0.01 '), 1);
  });
  it('rejects empty, negative, zero, too precise, too big or non-numeric', () => {
    for (const bad of ['', '0', '-5', '12.345', 'abc', '1e3', '10,000,000.01', '5 baht']) {
      assert.equal(toSatang(bad), null, bad);
    }
    assert.equal(toSatang('10000000'), 1_000_000_000);
  });
});

describe('computeBalance', () => {
  it('the other person owes half of what I paid', () => {
    assert.deepEqual(computeBalance([exp('me', 10000)], 'me'), { net: 5000, unsettledCount: 1 });
  });
  it('I owe half of what they paid', () => {
    assert.equal(computeBalance([exp('them', 10000)], 'me').net, -5000);
  });
  it('payments in both directions net out', () => {
    assert.equal(computeBalance([exp('me', 30000), exp('them', 10000)], 'me').net, 10000);
    assert.equal(computeBalance([exp('me', 10000), exp('them', 10000)], 'me').net, 0);
  });
  it('settled expenses are ignored', () => {
    assert.deepEqual(computeBalance([exp('me', 10000, true)], 'me'), { net: 0, unsettledCount: 0 });
  });
  it('both people always see exactly opposite numbers', () => {
    const list = [exp('me', 12345), exp('them', 6001), exp('me', 101)];
    assert.equal(computeBalance(list, 'me').net, -computeBalance(list, 'them').net);
    assert.equal(computeBalance(list, 'me').net, 6172 - 3000 + 50);
  });
  it('odd satang round down for the person who owes', () => {
    assert.equal(shareOwed(101), 50);
  });
});

describe('misc', () => {
  it('formats money and has a default checklist', () => {
    assert.equal(formatSatang(125000), '฿1,250');
    assert.equal(formatSatang(125050), '฿1,250.50');
    assert.ok(DEFAULT_CHECKLIST.length >= 8);
  });
});
