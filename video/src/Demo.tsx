import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { DATA_LABEL, SCENES, type Box, type Scene, type Shot, type Still } from './scenes';
import markers from '../public/capture/markers.json';
import rulesFile from '../public/capture/rules.json';
import mcpRun from '../public/capture/mcp-run.json';

export const FPS = 30;
const f = (s: number) => Math.round(s * FPS);
export const TOTAL = SCENES.reduce((n, s) => n + f(s.dur), 0);
const W = 1920, H = 1080;

const INK = '#ecebe8', INK2 = '#a4a5a2', INK3 = '#6e7075', BG = '#0f1011', WARN = '#e5a13a', BAD = '#ec5b56';
const SANS = 'Inter, system-ui, sans-serif';
const MONO = 'ui-monospace, "DejaVu Sans Mono", monospace';
const M = markers as Record<string, Record<string, any>>;

export type DemoProps = { voice: boolean; alertCapture: boolean; repairCapture: boolean };

const Logo: React.FC<{ size: number }> = ({ size }) => {
  const on = [[1, 0], [2, 0], [3, 0], [0, 1], [0, 2], [3, 2], [0, 3], [4, 3], [1, 4], [2, 4], [3, 4]];
  const cells = [];
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
    const hi = on.some(([a, b]) => a === x && b === y);
    if (x === 4 && y === 2) cells.push(<rect key={`${x}${y}`} x={x * 5 + 0.6} y={y * 5 + 0.6} width={2.8} height={2.8} rx={0.6} fill="none" stroke={INK} strokeWidth={1.2} />);
    else cells.push(<rect key={`${x}${y}`} x={x * 5} y={y * 5} width={4} height={4} rx={0.8} fill={hi ? INK : '#2a2b2f'} />);
  }
  return <svg viewBox="0 0 24 24" width={size} height={size}>{cells}</svg>;
};

/** "whatif+4" -> seconds into the clip. */
function at(clip: string, spec: string): number {
  const [name, off] = spec.split('+');
  const base = M[clip]?.[name];
  if (typeof base !== 'number') throw new Error(`no marker ${clip}.${name}: run capture.cjs first`);
  return base + Number(off ?? 0);
}

/** A camera that keeps `box` centred at zoom `z`, never showing past the frame's edge. */
function camera(box: Box, zWanted: number) {
  // Never zoom past the point where the whole element still fits (with a margin); wide shots keep their drift.
  const fit = Math.max(1.04, Math.min(0.92 / box.w, 0.86 / box.h));
  const z = box.w >= 0.95 ? zWanted : Math.min(zWanted, fit);
  const cx = (box.x + box.w / 2) * W, cy = (box.y + box.h / 2) * H;
  let tx = W / 2 - cx * z, ty = 0.42 * H - cy * z;   // a little above the middle, clear of the caption
  tx = Math.min(0, Math.max(W - W * z, tx)); ty = Math.min(0, Math.max(H - H * z, ty));
  return `translate(${tx}px, ${ty}px) scale(${z})`;
}

const ShotView: React.FC<{ clip: string; start: number; shot: Shot }> = ({ clip, start, shot }) => {
  const frame = useCurrentFrame();
  const box: Box = typeof shot.box === 'string' ? (M[clip]?.boxes?.[shot.box] ?? { x: 0, y: 0, w: 1, h: 1 }) : (shot.box ?? { x: 0, y: 0, w: 1, h: 1 });
  const z = interpolate(frame, [0, f(shot.dur)], shot.zoom, { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.sin) });
  return (
    <AbsoluteFill style={{ overflow: 'hidden', background: BG }}>
      <AbsoluteFill style={{ transformOrigin: '0 0', transform: camera(box, z) }}>
        <OffthreadVideo src={staticFile(`capture/${clip}.webm`)} startFrom={f(start)} muted />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const ClipScene: React.FC<{ s: Scene }> = ({ s }) => {
  let t = typeof s.from === 'string' ? at(s.clip!, s.from) : (s.from ?? 0);
  let frameAt = 0;
  const parts = (s.shots ?? []).map((shot, i) => {
    const start = shot.at ? at(s.clip!, shot.at) : t;
    t = start + shot.dur;
    const el = <Sequence key={i} from={frameAt} durationInFrames={f(shot.dur)}><ShotView clip={s.clip!} start={start} shot={shot} /></Sequence>;
    frameAt += f(shot.dur);
    return el;
  });
  return <AbsoluteFill>{parts}</AbsoluteFill>;
};

const Caption: React.FC<{ text: string }> = ({ text }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [6, 14], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 96, bottom: 84, opacity: o, maxWidth: 1180, background: 'rgba(15,16,17,.92)', border: '1px solid #34363b', borderRadius: 14, padding: '20px 28px',
      fontFamily: SANS, fontSize: 40, fontWeight: 620, letterSpacing: '-0.02em', color: INK, lineHeight: 1.2, boxShadow: '0 20px 60px rgba(0,0,0,.5)' }}>{text}</div>
  );
};

const DataChip: React.FC<{ kind: keyof typeof DATA_LABEL }> = ({ kind }) => (
  <div style={{ position: 'absolute', right: 40, top: 40, fontFamily: MONO, fontSize: 19, letterSpacing: '0.04em', color: kind === 'live' ? INK2 : WARN,
    background: 'rgba(15,16,17,.92)', border: `1px ${kind === 'live' ? 'solid #34363b' : 'dashed ' + WARN}`, borderRadius: 999, padding: '8px 18px' }}>{DATA_LABEL[kind]}</div>
);

const Timer: React.FC<{ clip: string; from: number; start: string; stop: string; shots: Shot[] }> = ({ clip, from, start, stop, shots }) => {
  const frame = useCurrentFrame();
  // Map the scene's frame back to clip time (the shots may cut); the counter only shows real elapsed clip time.
  let acc = 0, t = from, clipT = from;
  for (const s of shots) {
    const st = s.at ? at(clip, s.at) : t;
    if (frame < acc + f(s.dur)) { clipT = st + (frame - acc) / FPS; break; }
    acc += f(s.dur); t = st + s.dur; clipT = t;
  }
  const a = at(clip, start), b = at(clip, stop);
  if (clipT < a) return null;
  const done = clipT >= b;
  return (
    <div style={{ position: 'absolute', right: 96, bottom: 96, fontFamily: MONO, fontSize: 64, fontWeight: 600, color: done ? INK : INK2, background: 'rgba(15,16,17,.92)', border: '1px solid #34363b', borderRadius: 14, padding: '12px 26px' }}>
      {(Math.min(clipT, b) - a).toFixed(1)} s{done ? <span style={{ fontSize: 26, color: INK3, marginLeft: 14 }}>real time</span> : null}
    </div>
  );
};

/** The opening: the nodes' own deletion rules (GET /v1/info, read live), line by line, then the 30-day line takes the frame. */
const Rules: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const r = (rulesFile as any).rules ?? {};
  const two = r['relay2.taperelay.com'] ?? {}, one = r['relay1.taperelay.com'] ?? {};
  const lines: Array<{ k: string; v: string; hot?: boolean }> = [
    { k: 'afterNotOkDays', v: `${two.afterNotOkDays}` },
    { k: 'afterOverQuotaDays', v: `${two.afterOverQuotaDays}` },
    { k: 'uploadDays', v: `${two.uploadDays}` },
    { k: 'inboxDays (relay1)', v: `${one.inboxDays}` },
    { k: 'afterLastReferenceDays', v: `${two.afterLastReferenceDays}`, hot: true },
  ];
  const punch = f(8.5);
  const z = interpolate(frame, [0, punch, punch + f(1.4), f(dur)], [1, 1.05, 1.55, 1.65], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const big = interpolate(frame, [punch + f(1.6), punch + f(2.3)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: BG, fontFamily: MONO, color: INK }}>
      <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: '22% 72%', padding: '150px 220px' }}>
        <div style={{ fontSize: 26, color: INK3, marginBottom: 34 }}>GET https://relay2.taperelay.com/v1/info · retention · read {String((rulesFile as any).readAt ?? '').slice(0, 10)}</div>
        {lines.map((l, i) => {
          const o = interpolate(frame, [f(0.6 + i * 1.5), f(1.0 + i * 1.5)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const dim = l.hot ? 1 : interpolate(frame, [punch, punch + f(0.8)], [1, 0.18], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          return <div key={l.k} style={{ fontSize: 50, lineHeight: 1.6, opacity: o * dim, color: l.hot ? INK : INK2 }}>"{l.k}": <span style={{ color: l.hot ? BAD : INK }}>{l.v}</span>,</div>;
        })}
      </AbsoluteFill>
      <AbsoluteFill style={{ justifyContent: 'flex-end', padding: '0 0 110px 140px', opacity: big }}>
        <div style={{ fontFamily: SANS, fontSize: 84, fontWeight: 700, letterSpacing: '-0.035em', color: INK, background: 'rgba(15,16,17,.9)', alignSelf: 'flex-start', padding: '10px 24px', borderRadius: 12 }}>30 days. Then the copy is gone.</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Until the mainnet capture is in: one labelled card per beat the capture must show, each moving, about 3.7 s. */
const Placeholder: React.FC<{ s: Scene }> = ({ s }) => {
  const frame = useCurrentFrame();
  const beats = s.beats ?? [];
  const per = f(s.dur) / beats.length;
  const i = Math.min(beats.length - 1, Math.floor(frame / per));
  const local = frame - i * per;
  const z = interpolate(local, [0, per], [1, 1.06]);
  return (
    <AbsoluteFill style={{ background: '#141517', justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ transform: `scale(${z})`, border: `3px dashed ${WARN}`, borderRadius: 24, padding: '60px 80px', width: 1400, fontFamily: SANS, color: INK }}>
        <div style={{ fontFamily: MONO, fontSize: 26, color: WARN, marginBottom: 24 }}>{s.id} · beat {i + 1} of {beats.length}</div>
        <div style={{ fontSize: 62, fontWeight: 650, letterSpacing: '-0.025em', lineHeight: 1.15 }}>{beats[i]}</div>
      </div>
    </AbsoluteFill>
  );
};

/** Image sizes of the Nov 27 captures, so the camera can aim at a box without measuring at render time. */
const STILL_SIZE: Record<string, [number, number]> = {
  '01-checking.jpg': [922, 404], '02-healthy-records.jpg': [1536, 674], '03-thin-amber-map.jpg': [1536, 674], '04-gap-records.jpg': [1536, 674],
  '05-repaired.jpg': [1536, 674], '06-alive-green.jpg': [1536, 674], '07-telegram-alert.jpg': [863, 292],
};
const StillShot: React.FC<{ s: Still }> = ({ s }) => {
  const frame = useCurrentFrame();
  const [iw, ih] = STILL_SIZE[s.file] ?? [1536, 674];
  const src = staticFile(`capture/nov27/${s.file}`);
  if (s.card) {
    const z = interpolate(frame, [0, f(s.dur)], [0.96, 1.04]);
    const o = interpolate(frame, [0, 8], [0, 1], { extrapolateRight: 'clamp' });
    return (
      <AbsoluteFill style={{ background: BG, justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ transform: `scale(${z})`, opacity: o, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28 }}>
          <div style={{ fontFamily: MONO, fontSize: 24, color: INK3, letterSpacing: '0.04em' }}>{s.card}</div>
          <Img src={src} style={{ width: 1300, height: 1300 * ih / iw, borderRadius: 28, boxShadow: '0 30px 90px rgba(0,0,0,.6)' }} />
        </div>
      </AbsoluteFill>
    );
  }
  // Fit the image to the frame's width, then move the camera so the box sits in the middle and fills most of it.
  const h = W * ih / iw, top = (H - h) / 2;
  const b = s.box ?? { x: 0, y: 0, w: 1, h: 1 };
  const fit = Math.min(0.82 * W / (b.w * W), 0.62 * H / (b.h * h));
  const [z0, z1] = (s.zoom ?? [0.95, 1]).map((m) => Math.max(1, m * fit));
  const z = interpolate(frame, [0, f(s.dur)], [z0, z1], { easing: Easing.inOut(Easing.cubic) });
  const cx = (b.x + b.w / 2) * W, cy = top + (b.y + b.h / 2) * h;
  let tx = W / 2 - cx * z, ty = H / 2 - cy * z;
  tx = Math.min(0, Math.max(W - W * z, tx));
  if (h * z >= H) ty = Math.min(-top * z, Math.max(H - (top + h) * z, ty));
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${z})` }}>
        <Img src={src} style={{ position: 'absolute', left: 0, top, width: W, height: h }} />
      </div>
    </AbsoluteFill>
  );
};
const Stills: React.FC<{ s: Scene }> = ({ s }) => {
  let at = 0;
  return <>{(s.stills ?? []).map((st, i) => { const from = at; at += f(st.dur); return <Sequence key={i} from={from} durationInFrames={f(st.dur)}><StillShot s={st} /></Sequence>; })}</>;
};

const Capture: React.FC<{ file: string }> = ({ file }) => {
  const frame = useCurrentFrame();
  const z = interpolate(frame, [0, f(4)], [1, 1.04], { extrapolateRight: 'extend' });
  return <AbsoluteFill style={{ transform: `scale(${1 + ((z - 1) % 0.08)})` }}><OffthreadVideo src={staticFile(`capture/${file}`)} muted /></AbsoluteFill>;
};

/** An agent asks Gris whether a link is alive: the real request and answer from a read-only MCP run on mainnet. */
const Agent: React.FC = () => {
  const frame = useCurrentFrame();
  const r = mcpRun as any;
  const z = interpolate(frame, [0, f(5)], [1, 1.07]);
  const show = (at: number) => interpolate(frame, [f(at), f(at + 0.35)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const shortLink = String(r.link).replace(/(\/f\/[^/]+\/)([0-9a-f]{8})[0-9a-f]+/, '$1$2…');
  return (
    <AbsoluteFill style={{ background: BG, justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ transform: `scale(${z})`, width: 1500, fontFamily: MONO, fontSize: 34, lineHeight: 1.55, color: INK2, background: '#141517', border: '1px solid #34363b', borderRadius: 20, padding: '44px 56px' }}>
        <div style={{ opacity: show(0.2) }}><span style={{ color: INK3 }}>agent →</span> <span style={{ color: INK }}>gris.check_link</span></div>
        <div style={{ opacity: show(0.6), fontSize: 28 }}>{`{ "link": "${shortLink}" }`}</div>
        <div style={{ opacity: show(1.6), marginTop: 26 }}><span style={{ color: INK3 }}>gris →</span> <span style={{ color: INK, fontFamily: SANS, fontWeight: 700, fontSize: 52 }}>{r.verdict}</span> <span style={{ color: INK }}>· {r.healthyCopies} of {r.expectedCopies} copies</span></div>
        <div style={{ opacity: show(2.2), fontSize: 30 }}>{(r.coverage ?? []).join(' · ')}</div>
        <div style={{ opacity: show(2.8), fontFamily: SANS, fontSize: 24, color: INK3, marginTop: 26 }}>A real MCP call to the Gris server on X Layer mainnet, {String(r.ranAt).slice(0, 10)}. Read-only: it never signs or holds a key.</div>
      </div>
    </AbsoluteFill>
  );
};

const MODEL = [
  { what: 'Checking a share link', price: 'Free, forever', status: 'Live' },
  { what: 'Watching a file: record checks, alerts, repair', price: 'Per file, per month, in USD₮0 on X Layer via x402', status: 'Features live and free today · payment planned' },
  { what: 'Node operators', price: 'A public badge from their on-chain scorecard', status: 'Planned' },
];
const Model: React.FC = () => {
  const frame = useCurrentFrame();
  const z = interpolate(frame, [0, f(11)], [1, 1.06]);
  const show = (at: number) => interpolate(frame, [f(at), f(at + 0.4)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: BG, justifyContent: 'center', padding: '0 170px', fontFamily: SANS, color: INK }}>
      <div style={{ transform: `scale(${z})`, transformOrigin: 'left center' }}>
        <div style={{ fontSize: 30, letterSpacing: '0.12em', textTransform: 'uppercase', color: INK3, marginBottom: 30 }}>Business model</div>
        {MODEL.map((m, i) => (
          <div key={m.what} style={{ opacity: show(0.3 + i * 3), borderTop: '1px solid #34363b', padding: '28px 0' }}>
            <div style={{ fontSize: 52, fontWeight: 650, letterSpacing: '-0.02em' }}>{m.what}</div>
            <div style={{ fontSize: 38, color: INK2, marginTop: 8 }}>{m.price}</div>
            <div style={{ fontFamily: MONO, fontSize: 26, color: m.status === 'Live' ? '#7fd49a' : INK3, marginTop: 8 }}>{m.status}</div>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

const End: React.FC = () => (
  <AbsoluteFill style={{ background: BG, justifyContent: 'center', padding: '0 180px', fontFamily: SANS, color: INK }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 34 }}><Logo size={150} /><div style={{ fontSize: 150, fontWeight: 720, letterSpacing: '-0.055em' }}>Gris.</div></div>
    <div style={{ fontSize: 64, fontWeight: 620, letterSpacing: '-0.03em', color: INK2, marginTop: 26 }}>The availability layer for decentralized storage.</div>
  </AbsoluteFill>
);

export const Demo: React.FC<DemoProps> = ({ voice, alertCapture, repairCapture }) => {
  let start = 0;
  return (
    <AbsoluteFill style={{ background: BG }}>
      {SCENES.map((s) => {
        const from = start; start += f(s.dur);
        const real = (s.id === '02-alert' && alertCapture) || (s.id === '03-repair' && repairCapture);
        return (
          <Sequence key={s.id} from={from} durationInFrames={f(s.dur)} name={s.id}>
            {s.kind === 'rules' ? <Rules dur={s.dur} /> : s.kind === 'end' ? <End /> : s.kind === 'agent' ? <Agent /> : s.kind === 'stills' ? <Stills s={s} /> : s.kind === 'model' ? <Model /> : s.kind === 'placeholder' ? (real ? <Capture file={s.id === '02-alert' ? 'alert.mp4' : 'repair.mp4'} /> : <Placeholder s={s} />) : <ClipScene s={s} />}
            {s.data ? <DataChip kind={real ? 'live' : s.data} /> : null}
            {s.caption ? <Caption text={s.caption} /> : null}
            {s.timer ? <Timer clip={s.clip!} from={typeof s.from === 'string' ? at(s.clip!, s.from) : (s.from ?? 0)} start={s.timer.start} stop={s.timer.stop} shots={s.shots ?? []} /> : null}
            {voice ? <Audio src={staticFile(`vo/${s.id}.mp3`)} /> : null}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
