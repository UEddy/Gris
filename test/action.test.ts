import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readInputs, recordSourceFor, summaryMarkdown, runAction } from '../src/action/main.ts';

test('inputs: files split on lines and commas; defaults', () => {
  const i = readInputs({ INPUT_FILES: 'a\n b ,c\n\n', INPUT_DEVELOPER_KEY: ' trk1_x ' });
  assert.deepEqual(i.files, ['a', 'b', 'c']);
  assert.equal(i.developerKey, 'trk1_x');
  assert.equal(i.minCopies, 2);
  assert.equal(i.circuit, null);
});

test('the keyed record source: off answers not checked, a bad key is caught, on uses the signed listing', async () => {
  const off = recordSourceFor({ files: [], circuit: null, developerKey: 'trk1_x', minCopies: 2, mockRecords: null }, false);
  assert.match(off.note, /switched off/);
  const bad = recordSourceFor({ files: [], circuit: null, developerKey: 'trk1_x', minCopies: 2, mockRecords: null }, true);
  assert.match(bad.note, /could not be read/);
  const ans = await off.source!.recordedOn(['relay1.taperelay.com:443'], ['a'.repeat(64)]);
  assert.deepEqual(ans['relay1.taperelay.com:443'], { ok: false, code: 'not-listed' });
  assert.equal(recordSourceFor({ files: [], circuit: null, developerKey: null, minCopies: 2, mockRecords: null }).source, undefined);
});

test('the key is masked before anything else is printed, and a missing input fails plainly', async () => {
  let out = '';
  const code = await runAction({ INPUT_FILES: '', INPUT_DEVELOPER_KEY: 'trk1_secret' }, (s) => { out += s; });
  assert.equal(code, 2);
  assert.ok(out.startsWith('::add-mask::trk1_secret\n'));
  assert.match(out, /::error::Give at least one file/);
  assert.equal(out.split('trk1_secret').length, 2, 'the key appears only in the mask command');
});

test('summary markdown', () => {
  const md = summaryMarkdown([], ['n'], ['x: bad']);
  assert.match(md, /^## Gris record check/);
  assert.match(md, /- Could not check: x: bad/);
});
