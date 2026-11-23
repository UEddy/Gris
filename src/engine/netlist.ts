// A tiny TapeOut netlist builder and simulator, following the wire format published in
// github.com/NetLayerLabs/Cerebr TAPEOUT.md section 4.1 (NAND = 00 a:u24 b:u24, LATCH = 01 d:u24,
// REF = 02 ...). Signal 0 is const 0, 1 is const 1, inputs are 2..1+nIn, then each element adds one signal.
// LATCH outputs its current state; after the outputs are computed, every latch takes the value of d.
// Outputs are the last nOut element signals. Bits are packed LSB first in each byte.

export type El = { op: 'nand'; a: number; b: number } | { op: 'latch'; d: number };

export class Builder {
  els: El[] = [];
  constructor(public nIn: number) {}
  get next() { return 2 + this.nIn + this.els.length; }
  input(i: number) { return 2 + i; }
  nand(a: number, b: number) { this.els.push({ op: 'nand', a, b }); return this.next - 1; }
  not(a: number) { return this.nand(a, a); }
  and(a: number, b: number) { return this.not(this.nand(a, b)); }
  or(a: number, b: number) { return this.nand(this.not(a), this.not(b)); }
  /** Adds a latch whose d is set later with setD (feedback needs a forward pointer). */
  latch() { this.els.push({ op: 'latch', d: -1 }); return this.next - 1; }
  setD(latchSignal: number, d: number) {
    const el = this.els[latchSignal - 2 - this.nIn];
    if (el.op !== 'latch') throw new Error('not a latch');
    el.d = d;
  }
  bytes(): Uint8Array {
    const out: number[] = [];
    const u24 = (v: number) => { out.push((v >> 16) & 255, (v >> 8) & 255, v & 255); };
    for (const e of this.els) {
      if (e.op === 'nand') { out.push(0); u24(e.a); u24(e.b); } else { if (e.d < 0) throw new Error('latch d not set'); out.push(1); u24(e.d); }
    }
    return Uint8Array.from(out);
  }
}

export function decode(nl: Uint8Array, nIn: number): El[] {
  const els: El[] = [];
  const u24 = (i: number) => (nl[i] << 16) | (nl[i + 1] << 8) | nl[i + 2];
  for (let p = 0; p < nl.length;) {
    if (nl[p] === 0) { els.push({ op: 'nand', a: u24(p + 1), b: u24(p + 4) }); p += 7; }
    else if (nl[p] === 1) { els.push({ op: 'latch', d: u24(p + 1) }); p += 4; }
    else throw new Error(`opcode ${nl[p]} not supported by this simulator (REF)`);
  }
  void nIn;
  return els;
}

/** One step: returns [newState bits, output bits]. state has one bit per latch, in element order. */
export function step(els: El[], nIn: number, nOut: number, inputs: number[], state: number[]): [number[], number[]] {
  const sig: number[] = [0, 1, ...inputs];
  let li = 0;
  const latchIdx: number[] = [];
  for (const e of els) {
    if (e.op === 'latch') { latchIdx.push(sig.length); sig.push(state[li++] ?? 0); }
    else sig.push(1 - ((sig[e.a] ?? NaN) & (sig[e.b] ?? NaN)));
  }
  if (sig.some((v) => Number.isNaN(v))) throw new Error('a NAND read a future signal');
  const latches = els.filter((e) => e.op === 'latch') as Array<{ op: 'latch'; d: number }>;
  const newState = latches.map((l) => sig[l.d]);
  return [newState, sig.slice(sig.length - nOut)];
}

export const pack = (bits: number[]) => {
  const out = new Uint8Array(Math.max(1, Math.ceil(bits.length / 8)));
  bits.forEach((b, i) => { if (b) out[i >> 3] |= 1 << (i & 7); });
  return out;
};
export const unpack = (bytes: Uint8Array, n: number) => Array.from({ length: n }, (_, i) => (bytes[i >> 3] >> (i & 7)) & 1);
export const hex = (b: Uint8Array) => '0x' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
