import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builtInNetlist, ruleTable, netlistSvg } from '../src/web/circuit.ts';

test('the built-in netlist is the taped-out shape: 183 bytes, 25 NAND, 2 LATCH', () => {
  const n = builtInNetlist();
  assert.equal(n.bytes, 183); assert.equal(n.nand, 25); assert.equal(n.latch, 2);
});

test('the rule over all 128 rows: one fail degraded, three in a row down, one pass resets', () => {
  const { rows, consistent } = ruleTable(builtInNetlist().els);
  assert.ok(consistent);
  const at = (state: number, pass: boolean) => rows.find((r) => r.state === state && r.pass === pass)!;
  for (let s = 0; s < 4; s++) assert.deepEqual([at(s, true).next, at(s, true).out], [0, 0]);
  assert.deepEqual([at(0, false).next, at(0, false).out], [1, 1]);
  assert.deepEqual([at(1, false).next, at(1, false).out], [2, 1]);
  assert.deepEqual([at(2, false).next, at(2, false).out], [3, 2]);
  assert.deepEqual([at(3, false).next, at(3, false).out], [3, 2]);
  assert.equal(rows.reduce((n, r) => n + r.count, 0), 128);
});

test('the diagram draws every gate', () => {
  const svg = netlistSvg(builtInNetlist().els);
  assert.equal((svg.match(/>NAND</g) ?? []).length, 25);
  assert.equal((svg.match(/>LATCH q/g) ?? []).length, 2);
  for (const w of ['healthy', 'degraded', 'down', 'reachable', 'fast enough']) assert.ok(svg.includes(`>${w}<`), w);
});
