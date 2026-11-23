import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discoveryJson, serverEntryOf } from '@taperelay/client';
import { summarise, nodesFromDiscovery, titleFromHtml } from '../src/engine/network.ts';

test('summarise counts circuits per node and finds circuits that depend on one node', () => {
  const s = summarise([
    { circuit: '1.2.0', container: '0x1', servers: [], nodes: ['relay1', 'relay2', 'relay5'], title: null },
    { circuit: '2.2.0', container: '0x2', servers: [], nodes: ['relay1'], title: 'Chat' },
    { circuit: '3.2.0', container: '0x3', servers: [], nodes: [], title: null },
  ]);
  assert.deepEqual(s.nodeUse, { relay1: 2, relay2: 1, relay5: 1 });
  assert.deepEqual(s.soleNode, { relay1: ['2.2.0'] });
});

test('nodesFromDiscovery reads a real discovery file and tolerates junk', () => {
  // Built with the client library's own writer, which validates the file.
  const text: string = discoveryJson({ account: '1.2.0.tape', servers: [serverEntryOf('relay1.taperelay.com:4246'), serverEntryOf('relay2.taperelay.com:443')] });
  const r = nodesFromDiscovery(new TextEncoder().encode(text), '1.2.0.tape');
  assert.deepEqual(r.nodes, ['relay1.taperelay.com', 'relay2.taperelay.com']);
  assert.deepEqual(nodesFromDiscovery(new TextEncoder().encode('not json'), '1.2.0.tape'), { servers: [], nodes: [] });
});

test('titleFromHtml reads and cleans a site title', () => {
  assert.equal(titleFromHtml('<html><head><title>\n  Chat &amp; files  </title></head>'), 'Chat & files');
  assert.equal(titleFromHtml('<title></title>'), null);
  assert.equal(titleFromHtml('no title here'), null);
  assert.equal(titleFromHtml('<title>' + 'x'.repeat(100) + '</title>')!.length, 60);
});
