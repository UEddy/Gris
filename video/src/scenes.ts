// The final cut (video/NOTES.md): one story, every shot moving, no still longer than about 4 seconds, under 2:30.
// Times are seconds. Clip scenes are built from shots; each shot moves the camera toward one element whose position
// capture.cjs recorded on screen (public/capture/markers.json, "boxes"), so the punch-ins land on the real thing.
// The alert and repair scenes are placeholders until I drop in the mainnet capture from docs/pc-day.md
// ("Video: dropped record and repair"): set alertCapture / repairCapture to true and save the recordings as
// public/capture/alert.mp4 and public/capture/repair.mp4.
export type Box = { x: number; y: number; w: number; h: number };
/** at: where in the clip the shot starts, as a marker name with an optional offset ("whatif+4"); default: right after the previous shot. */
export type Shot = { dur: number; at?: string; box?: string | Box; zoom: [number, number] };
export type Scene = {
  id: string;
  dur: number;
  kind: 'rules' | 'clip' | 'placeholder' | 'agent' | 'model' | 'end';
  clip?: 'check' | 'network' | 'nodes';
  from?: number | string;           // seconds into the clip, or a marker name
  shots?: Shot[];
  caption?: string;
  data?: 'live' | 'placeholder';
  beats?: string[];                 // placeholder scenes: what the capture must show, in order
  timer?: { start: string; stop: string };
};

const WIDE: Box = { x: 0, y: 0, w: 1, h: 1 };

export const SCENES: Scene[] = [
  { id: '01-rules', kind: 'rules', dur: 15 },
  {
    id: '02-alert', kind: 'placeholder', dur: 26, data: 'placeholder', caption: 'A node stops recording a block. The owner hears about it in their own app.',
    beats: [
      'gris-test.txt, checked with my signature: every node healthy',
      'relay2 stops recording its blocks (the release from step 2)',
      'the relay2 cells turn red',
      'the countdown: deleted about 30 days after the release',
      'the alert slides in on the phone (TapeRelay inbox)',
      'the alert text, close up',
      'Telegram shows the same alert',
    ],
  },
  {
    id: '03-repair', kind: 'placeholder', dur: 16, data: 'placeholder', caption: 'One signature. The nodes answer, and the copy is back.',
    beats: ['"Repair with my signature"', 'the repair rows appear one by one', 'checked again: every cell green', 'the watcher: "records all blocks again"'],
  },
  {
    id: '04-alive', kind: 'clip', clip: 'check', from: 'empty', dur: 16, data: 'live', caption: 'Anyone can check a share link. No wallet.',
    timer: { start: 'submitted', stop: 'verdict' },
    shots: [
      { dur: 3.5, box: WIDE, zoom: [1, 1.08] },
      { dur: 3.5, box: { x: 0.1, y: 0.3, w: 0.8, h: 0.15 }, zoom: [1.25, 1.35] },
      { dur: 3, box: { x: 0.1, y: 0.42, w: 0.8, h: 0.3 }, zoom: [1.1, 1.18] },
      { dur: 3, at: 'verdict', box: 'verdict', zoom: [1.5, 1.75] },
      { dur: 3, at: 'verdict+1.6', box: 'verdict', zoom: [1.75, 1.6] },   // ends before the page scrolls (verdict + 5)
    ],
  },
  // A real MCP call to the Gris server on mainnet (scripts/mcp-smoke.mjs --save public/capture/mcp-run.json).
  { id: '04b-agent', kind: 'agent', dur: 5, data: 'live' },
  {
    id: '05-network', kind: 'clip', clip: 'network', from: 'top', dur: 24, data: 'live', caption: '2 of 25 TapeRelay apps keep every copy on relay1.',
    shots: [
      { dur: 3.5, at: 'top', box: WIDE, zoom: [1, 1.06] },
      { dur: 4, at: 'top+0.5', box: 'insight', zoom: [1.45, 1.7] },
      { dur: 3.5, at: 'top+2', box: 'h1', zoom: [1.3, 1.4] },
      { dur: 4, at: 'whatif', box: 'bigsay', zoom: [1.35, 1.55] },
      { dur: 4, at: 'whatif+4', box: 'deps', zoom: [1.3, 1.45] },
      // Who Gris is for: the builders of these two apps, first.
      { dur: 5, at: 'top+0.5', box: 'insight', zoom: [1.7, 1.5] },
    ],
  },
  {
    id: '06-scorecard', kind: 'clip', clip: 'nodes', from: 'ready', dur: 19, data: 'live', caption: 'Graded on chain by a TapeOut circuit. Anyone can rerun it.',
    shots: [
      { dur: 3.5, box: WIDE, zoom: [1, 1.06] },
      { dur: 4, box: 'sum', zoom: [1.5, 1.75] },
      { dur: 4, box: 'graded', zoom: [1.55, 1.8] },
      { dur: 3.5, box: 'table', zoom: [1.2, 1.3] },
      { dur: 4, box: 'strip', zoom: [1.6, 1.9] },
    ],
  },
  // The business model. Live and planned are labelled on screen, as in the README.
  { id: '06b-model', kind: 'model', dur: 11 },
  { id: '07-end', kind: 'end', dur: 3 },
];

export const DATA_LABEL = {
  live: 'Live on X Layer mainnet: real TapeRelay nodes, real records',
  placeholder: 'PLACEHOLDER: the mainnet capture from step 2 goes here',
} as const;
