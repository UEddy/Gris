// Shared types for the Gris checks engine.

/** A node address as the discovery file writes it: host:port. */
export type Server = string;

export type ObjectRole = 'envelope' | 'manifest' | 'index' | 'chunk';
export type ObjectRef = { hash: string; role: ObjectRole };

/** Where a file came from: the three coverage inputs. */
export type FileSource = 'share-link' | 'manifest' | 'listing';

export type FileRef = {
  id: string;                 // envelope hash (encrypted) or manifest hash (public)
  kind: 'encrypted' | 'public';
  source: FileSource;
  name: string | null;
  size: number | null;        // plain file size from the manifest
  circuit: string | null;
  servers: Server[];          // the circuit's nodes from its discovery file
  objects: ObjectRef[];       // every object the file needs, envelope or manifest last
};

/**
 * One object on one node.
 * ok                   present, right size, and (if sampled) the bytes hash to the name
 * missing              404
 * taken-down           451: the operator took it down for legal reasons
 * unreachable          the node did not answer, or answered 429 or 5xx
 * size-mismatch        present, but its length differs from the known size
 * hash-mismatch        sampled bytes do not hash to the object's name
 * unreadable           HEAD says present, but the bytes could not be read
 * recorded-unreadable  the owner's listing says it is recorded there, but it cannot be read
 * unrecorded           bytes are there, but the owner's listing says it is not recorded
 *                      (it will be deleted about 30 days after its last reference)
 */
export type CellState = 'ok' | 'missing' | 'taken-down' | 'unreachable' | 'size-mismatch' | 'hash-mismatch' | 'unreadable' | 'recorded-unreadable' | 'unrecorded';

export type HeadResult = { status: number; length: number | null; ms: number; error: string | null };
export type SampleResult = { status: number; sha256: string | null; bytes: number; ms: number; error: string | null };

export type Cell = {
  object: string;
  host: string;
  head: HeadResult;
  sample: SampleResult | null;
  recorded: boolean | null;   // null: no owner listing for this node
  expectedSize: number | null;
  state: CellState;
};

export type NodeFileStatus = { host: string; expected: boolean; state: CellState; objectsOk: number; objects: number };

export type FileReport = {
  file: FileRef;
  cells: Cell[];
  perNode: NodeFileStatus[];
  healthyCopies: number;
  expectedCopies: number;
  sampled: string[];
  summary: string;
};

/** Retention settings from a node's /v1/info, in days. */
export type Retention = { afterLastReferenceDays: number; afterNotOkDays: number; afterOverQuotaDays: number; inboxDays: number; uploadDays: number };
