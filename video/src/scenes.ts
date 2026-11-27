// The final cut (video/NOTES.md): one story, every shot moving, no still longer than about 4 seconds, under 2:30.
// Times are seconds. Clip scenes are built from shots; each shot moves the camera toward one element whose position
// capture.cjs recorded on screen (public/capture/markers.json, "boxes"), so the punch-ins land on the real thing.
// The alert and repair scenes are built from my screenshots of the mainnet run on Nov 27 (public/capture/nov27/,
// from gris-capture.zip; not committed, like the other captures). alertCapture / repairCapture still swap in a
// screen recording (public/capture/alert.mp4, repair.mp4) if I make one.
export type Box = { x: number; y: number; w: number; h: number };
/** at: where in the clip the shot starts, as a marker name with an optional offset ("whatif+4"); default: right after the previous shot. */
export type Shot = { dur: number; at?: string; box?: string | Box; zoom: [number, number] };
export type Scene = {
  id: string;
  dur: number;
  kind: 'rules' | 'clip' | 'placeholder' | 'stills' | 'agent' | 'model' | 'end';
  clip?: 'check' | 'network' | 'nodes';
  from?: number | string;           // seconds into the clip, or a marker name
  shots?: Shot[];
  caption?: string;
  data?: 'live' | 'placeholder';
  beats?: string[];                 // placeholder scenes: what the capture must show, in order
  timer?: { start: string; stop: string };
  stills?: Still[];                 // stills scenes: screenshots from a mainnet run, one camera move each
};
/** box: where the one element sits, as fractions of the image; zoom: multiplies the zoom that fits the box. card: show the whole image on a card with this label. */
export type Still = { file: string; dur: number; box?: Box; zoom?: [number, number]; card?: string };

const WIDE: Box = { x: 0, y: 0, w: 1, h: 1 };

export const SCENES: Scene[] = [
  { id: '01-rules', kind: 'rules', dur: 15 },
  // Built from the mainnet run on Nov 27 (public/capture/nov27/, the owner's own screenshots, metadata stripped):
  // gris-test.txt on relay2, relay5 and relay1; relay2's records released, then repaired with one signature.
  {
    id: '02-alert', kind: 'stills', dur: 28, data: 'live', caption: 'A node stops recording a block. The owner hears about it.',
    stills: [
      { file: '01-checking.jpg', dur: 3.5, box: { x: 0.12, y: 0.38, w: 0.76, h: 0.14 }, zoom: [0.85, 1] },
      { file: '02-healthy-records.jpg', dur: 4.5, box: { x: 0.12, y: 0.57, w: 0.42, h: 0.28 }, zoom: [0.9, 1.02] },
      { file: '01-checking.jpg', dur: 5, box: { x: 0.12, y: 0.56, w: 0.42, h: 0.3 }, zoom: [0.92, 1.04] },
      { file: '04-gap-records.jpg', dur: 4.5, box: { x: 0.12, y: 0.67, w: 0.53, h: 0.1 }, zoom: [1, 1.12] },
      { file: '03-thin-amber-map.jpg', dur: 3.5, box: { x: 0.12, y: 0.42, w: 0.46, h: 0.5 }, zoom: [0.9, 1] },
      { file: '07-telegram-alert.jpg', dur: 7, card: 'The same alert on Telegram, from the Gris bot, Nov 27' },
    ],
  },
  {
    id: '03-repair', kind: 'stills', dur: 16, data: 'live', caption: 'One signature. The nodes answer, and the copy is back.',
    stills: [
      { file: '04-gap-records.jpg', dur: 4, box: { x: 0.12, y: 0.26, w: 0.42, h: 0.12 }, zoom: [0.95, 1.08] },
      { file: '05-repaired.jpg', dur: 4, box: { x: 0.12, y: 0.62, w: 0.3, h: 0.14 }, zoom: [0.9, 1.04] },
      { file: '05-repaired.jpg', dur: 3, box: { x: 0.12, y: 0.77, w: 0.3, h: 0.08 }, zoom: [0.95, 1.05] },
      { file: '06-alive-green.jpg', dur: 2.5, box: { x: 0.12, y: 0.43, w: 0.46, h: 0.14 }, zoom: [0.95, 1.05] },
      { file: '06-alive-green.jpg', dur: 2.5, box: { x: 0.12, y: 0.78, w: 0.3, h: 0.22 }, zoom: [0.95, 1.05] },
    ],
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
  { id: '07-end', kind: 'end', dur: 4 },
];

export const DATA_LABEL = {
  live: 'Live on X Layer mainnet: real TapeRelay nodes, real records',
  placeholder: 'PLACEHOLDER: the mainnet capture from step 2 goes here',
} as const;
