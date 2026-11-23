// scripts/after-mainnet.mjs: the file changes it plans, without the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-ignore: plain JavaScript module
import { readDeployment, plan } from '../scripts/after-mainnet.mjs';

const D = { chainId: 196, deployer: '0x' + '1'.repeat(40), watcher: '0x' + '2'.repeat(40), verdictCircuits: '0x' + '3'.repeat(40), verdictCircuitId: 1, scorecard: '0x' + '4'.repeat(40) };
const files = () => Object.fromEntries(['web/config.json', 'README.md', 'docs/submission.md'].map((f) => [f, readFileSync(f, 'utf8')]));

test('the deployment file must be X Layer mainnet with real addresses', () => {
  assert.deepEqual(readDeployment(JSON.stringify(D)), D);
  assert.throws(() => readDeployment(JSON.stringify({ ...D, chainId: 31337 })), /not 196/);
  assert.throws(() => readDeployment(JSON.stringify({ ...D, scorecard: '0x123' })), /scorecard is not an address/);
  assert.throws(() => readDeployment(JSON.stringify({ ...D, verdictCircuitId: 0 })), /verdictCircuitId/);
});

test('one run fills the dashboard config, the README section and the submission rows, and a second run changes nothing', () => {
  const f = files();
  const changes = plan(f, D);
  assert.deepEqual(changes.map((c: any) => c.file), ['web/config.json', 'README.md', 'docs/submission.md']);
  const after = Object.fromEntries(changes.map((c: any) => [c.file, c.after]));
  assert.equal(JSON.parse(after['web/config.json']).scorecard, D.scorecard);
  assert.match(after['README.md'], new RegExp(`\\| Scorecard \\| \\[\`${D.scorecard}\`\\]`));
  assert.match(after['docs/submission.md'], new RegExp(`\\| Verdict circuit id \\| \`1\` \\|`));
  assert.ok(!after['docs/submission.md'].includes('<scorecard'));
  assert.deepEqual(plan({ ...f, ...after }, D), []);
});
