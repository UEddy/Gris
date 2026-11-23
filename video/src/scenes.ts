// The demo, scene by scene. Times are seconds. `from` is where the scene starts inside its captured clip
// (public/capture/<clip>.webm, see capture.cjs and markers.json). The voiceover for each scene is in
// ../voiceover.md under the same id, sized to fit `dur`.
export type Zoom = { at: number; to: number; x: number; y: number; over?: number };
export type Scene = {
  id: string;
  dur: number;
  clip?: 'home' | 'check' | 'alerts' | 'network' | 'nodes';
  from?: number;
  caption?: string;
  data?: 'live' | 'example' | 'fork';
  zoom?: Zoom;
  timer?: { start: number; stop: number };   // seconds into the scene: a real elapsed-time counter
};

export const SCENES: Scene[] = [
  { id: '01-hook', dur: 6 },
  { id: '02-rules', clip: 'check', from: 24.2, dur: 16, data: 'live', caption: 'TapeRelay deletes on a timer. Its own rules, read live for one file.' },
  { id: '03-warned', clip: 'alerts', from: 6.0, dur: 16.4, data: 'example', caption: 'Warned 30 days ahead, in the owner\'s own TapeRelay inbox.', zoom: { at: 7.5, to: 1.45, x: 0.86, y: 0.34, over: 2.2 } },
  { id: '04-repair', clip: 'alerts', from: 25.6, dur: 15.5, data: 'example', caption: 'One signature. The proof is the nodes\' own answers.', zoom: { at: 1.5, to: 1.3, x: 0.18, y: 0.42, over: 2 } },
  { id: '05-stranger', clip: 'check', from: 4.6, dur: 15.6, data: 'live', caption: 'Anyone can check a share link. No wallet. No key leaves the page.', timer: { start: 2.1, stop: 10.6 } },
  { id: '06-network', clip: 'network', from: 5.9, dur: 25, data: 'live', caption: '2 of 25 TapeRelay apps keep every copy on relay1.' },
  { id: '07-scorecard', clip: 'nodes', from: 9.0, dur: 24, data: 'fork', caption: 'Graded on chain by a TapeOut circuit. Anyone can rerun it.' },
  { id: '08-end', dur: 3.5 },
];

export const DATA_LABEL = {
  live: 'Live: real TapeRelay nodes, real X Layer reads',
  example: 'Example data: signed checks are not switched on yet',
  fork: 'Local fork of X Layer mainnet: the scorecard is not deployed yet',
} as const;
