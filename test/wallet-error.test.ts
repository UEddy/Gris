import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walletMessage, friendlyProvider, CANCELLED, REJECTED } from '../src/web/wallet-error.ts';

test('only a real 4001 is called a rejection', () => {
  assert.equal(walletMessage({ code: 4001, message: 'User rejected the request.' }), REJECTED);
  assert.equal(walletMessage({ cause: { code: 4001 } }), REJECTED);
  assert.equal(walletMessage({ message: 'User denied request signature' }), CANCELLED);     // no code: not a rejection
  assert.equal(walletMessage({ code: -32603, message: 'User denied request signature' }), CANCELLED);
  assert.equal(walletMessage(new Error('Request timeout')), CANCELLED);
  assert.equal(walletMessage({ code: 4100 }), CANCELLED);
  assert.equal(CANCELLED, 'The wallet request was cancelled or timed out. Click again.');
});

test('the wrapped provider rewrites failures and passes results through', async () => {
  const eth = friendlyProvider({ request: async (a: { method: string }) => { if (a.method === 'ok') return 7; if (a.method === 'no') throw { code: 4001 }; throw { code: -32603, message: 'User denied request signature' }; } });
  assert.equal(await eth.request({ method: 'ok' }), 7);
  await assert.rejects(eth.request({ method: 'no' }), (e: any) => e.message === REJECTED && e.code === 'wallet-rejected');
  await assert.rejects(eth.request({ method: 'x' }), (e: any) => e.message === CANCELLED && e.code === 'wallet-cancelled');
});
