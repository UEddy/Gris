// The small slice of the TapeRelay client that the signed features use. The real one is createClient() from
// @taperelay/client; the tests use an in-memory mock with the same methods. Every call goes straight from the owner's
// browser (or the watcher) to a TapeRelay node. There is no Gris server in between.
import type { Server } from '../engine/types.ts';

/** What a signed request carries. Built by the TapeRelay library (sessionAuth / developerKeyAuth); opaque here. */
export type Auth = { account: string; sessionKey?: string; scopes?: string[]; sign: (...a: unknown[]) => Promise<string>; delegationHeader?: string | null; delegation?: unknown };

export type ListedPage = { items: Array<{ sha256: string }>; next?: string | null };
export type InboxPage = { items: unknown[]; next?: string | null };

export interface RelayClient {
  list(server: Server, auth: Auth, opts: { cursor?: string; limit: number }): Promise<ListedPage>;
  claim(server: Server, auth: Auth, objects: string[]): Promise<{ claimed?: string[]; missing: string[] }>;
  getObject(server: Server, sha: string): Promise<Uint8Array>;
  upload(server: Server, auth: Auth, bytes: Uint8Array): Promise<unknown>;
  submitNotice(server: Server, auth: Auth, body: Uint8Array): Promise<{ id: string }>;
  inbox(server: Server, auth: Auth, opts: { cursor?: string; limit: number }): Promise<InboxPage>;
}

/** An EIP-1193 wallet as the TapeRelay library wraps it: it only ever signs typed data. */
export type Wallet = { address: string; signTypedData(td: unknown): Promise<string> };

/** An X25519 key pair for sealed message bodies. The secret half never leaves the device that made it. */
export type BoxKeyPair = { publicKey: Uint8Array; secretKey: Uint8Array };
