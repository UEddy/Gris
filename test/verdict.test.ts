import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verdictStep, bitsFor, VERDICT_NETLIST_HEX, buildVerdictCircuit } from '../src/engine/verdict.ts';
import type { FileReport } from '../src/engine/types.ts';

const all = { reachable: true, recorded: true, sizeMatch: true, hashMatch: true, latencyInBand: true };

test('the engine netlist is byte for byte the one researched in Phase 1 (item 10)', () => {
  const saved = JSON.parse(readFileSync(new URL('../spikes/results/10-verdict-circuit.json', import.meta.url), 'utf8'));
  assert.equal(VERDICT_NETLIST_HEX, saved.netlistHex);
  assert.equal(buildVerdictCircuit().netlist.length, 183);
});

test('all 128 rows follow the rule: pass resets, a fail adds 1 up to 3; 0 healthy, 1-2 degraded, 3 down', () => {
  for (let st = 0; st < 4; st++) for (let x = 0; x < 32; x++) {
    const b = { reachable: !!(x & 1), recorded: !!(x & 2), sizeMatch: !!(x & 4), hashMatch: !!(x & 8), latencyInBand: !!(x & 16) };
    const r = verdictStep(b, st);
    const want = x === 31 ? 0 : Math.min(st + 1, 3);
    assert.equal(r.state, want, `state ${st} inputs ${x}`);
    assert.equal(r.verdict, want === 0 ? 'healthy' : want === 3 ? 'down' : 'degraded');
  }
});

test('one blip reads degraded, three in a row read down, one pass resets', () => {
  let st = 0;
  const seq = [all, { ...all, recorded: false }, { ...all, hashMatch: false }, { ...all, reachable: false }, all].map((b) => { const r = verdictStep(b, st); st = r.state; return r.verdict; });
  assert.deepEqual(seq, ['healthy', 'degraded', 'degraded', 'down', 'healthy']);
});

test('the on-chain call arguments match the truth table file', () => {
  const r = verdictStep({ ...all, reachable: false }, 2);
  assert.equal(r.inputsHex, '0x1e');
  assert.equal(r.stateHex, '0x02');
  assert.equal(r.verdict, 'down');
});

test('bitsFor reads the cells of a node and only the files it should hold', () => {
  const cell = (host: string, state: any, ms = 100, recorded: boolean | null = null) => ({ host, state, recorded, head: { status: 200, length: 1, ms, error: null } });
  const rep = (cells: any[], expectedHosts: string[]) => ({ cells, perNode: [...new Set(cells.map((c) => c.host))].map((h) => ({ host: h, expected: expectedHosts.includes(h) })) } as unknown as FileReport);
  const r1 = rep([cell('a', 'ok'), cell('a', 'ok'), cell('b', 'hash-mismatch')], ['a', 'b']);
  assert.deepEqual(bitsFor('a', [r1], true), all);
  assert.equal(bitsFor('b', [r1], true).hashMatch, false);
  assert.equal(bitsFor('a', [r1], false).reachable, false);
  assert.equal(bitsFor('a', [rep([cell('a', 'ok', 5000)], ['a'])], true).latencyInBand, false);
  assert.equal(bitsFor('a', [rep([cell('a', 'unrecorded', 100, false)], ['a'])], true).recorded, false);
  assert.equal(bitsFor('a', [rep([cell('a', 'missing')], ['a'])], true).sizeMatch, false);
  // A node that is not one of the file's nodes is not graded on that file.
  assert.deepEqual(bitsFor('c', [rep([cell('c', 'missing')], ['a'])], true), all);
});
