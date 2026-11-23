// The CLI, the watcher and the Action read through the official client library and TapeKit kernel.
import { createClient, createKernel, serversOf, readObject } from '@taperelay/client';
import { shareLinkFile, manifestFile, type Readers } from './inputs.ts';
import type { Fetch } from './http.ts';
import type { FileRef, Server } from './types.ts';

export type Deps = { fetch?: Fetch; kernel?: any; client?: any };

export function nodeReaders(d: Deps = {}): Readers {
  const client = d.client ?? createClient(d.fetch ? { fetch: d.fetch } : {});
  let kernel = d.kernel;
  return {
    readObject: (servers, hash, opts) => readObject(client, servers, hash, opts),
    nodesOf: (circuit) => serversOf((kernel ??= createKernel()), circuit),
  };
}

export const nodesOf = (circuit: string, d: Deps = {}) => nodeReaders(d).nodesOf(circuit);
export const fromShareLink = (link: string, d: Deps = {}, servers?: Server[]): Promise<FileRef> => shareLinkFile(link, nodeReaders(d), servers);
export const fromManifest = (hash: string, servers: Server[], circuit: string | null, d: Deps = {}): Promise<FileRef> => manifestFile(hash, servers, circuit, nodeReaders(d));
