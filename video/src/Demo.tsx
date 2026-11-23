import React from 'react';
import { AbsoluteFill, Audio, Easing, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { DATA_LABEL, SCENES, type Scene } from './scenes';

export const FPS = 30;
const f = (s: number) => Math.round(s * FPS);
export const TOTAL = SCENES.reduce((n, s) => n + f(s.dur), 0);

const INK = '#ecebe8', INK2 = '#a4a5a2', INK3 = '#6e7075', BG = '#0f1011';
const SANS = 'Inter, system-ui, sans-serif';
const MONO = 'ui-monospace, "DejaVu Sans Mono", monospace';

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

const Clip: React.FC<{ s: Scene }> = ({ s }) => {
  const frame = useCurrentFrame();
  let scale = 1, ox = 0.5, oy = 0.5;
  if (s.zoom) {
    const z = s.zoom;
    scale = interpolate(frame, [f(z.at), f(z.at + (z.over ?? 2))], [1, z.to], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
    ox = z.x; oy = z.y;
  }
  return (
    <AbsoluteFill style={{ transform: `scale(${scale})`, transformOrigin: `${ox * 100}% ${oy * 100}%` }}>
      <OffthreadVideo src={staticFile(`capture/${s.clip}.webm`)} startFrom={f(s.from ?? 0)} muted />
    </AbsoluteFill>
  );
};

const Caption: React.FC<{ text: string }> = ({ text }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [4, 12], [0, 1], { extrapolateRight: 'clamp' });
  const y = interpolate(frame, [4, 12], [10, 0], { extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 96, bottom: 84, opacity: o, transform: `translateY(${y}px)`, maxWidth: 1100,
      background: 'rgba(15,16,17,.92)', border: '1px solid #34363b', borderRadius: 14, padding: '20px 28px',
      fontFamily: SANS, fontSize: 40, fontWeight: 620, letterSpacing: '-0.02em', color: INK, lineHeight: 1.2, boxShadow: '0 20px 60px rgba(0,0,0,.5)' }}>
      {text}
    </div>
  );
};

const DataChip: React.FC<{ kind: keyof typeof DATA_LABEL }> = ({ kind }) => (
  <div style={{ position: 'absolute', right: 40, top: 104, fontFamily: MONO, fontSize: 19, letterSpacing: '0.04em', color: kind === 'live' ? INK2 : '#e5a13a',
    background: 'rgba(15,16,17,.92)', border: `1px ${kind === 'live' ? 'solid #34363b' : 'dashed #e5a13a'}`, borderRadius: 999, padding: '8px 18px' }}>
    {DATA_LABEL[kind]}
  </div>
);

const Timer: React.FC<{ start: number; stop: number }> = ({ start, stop }) => {
  const frame = useCurrentFrame();
  if (frame < f(start)) return null;
  const t = Math.min(frame, f(stop)) - f(start);
  const done = frame >= f(stop);
  return (
    <div style={{ position: 'absolute', right: 96, bottom: 96, fontFamily: MONO, fontSize: 64, fontWeight: 600, color: done ? INK : INK2, background: 'rgba(15,16,17,.92)', border: '1px solid #34363b', borderRadius: 14, padding: '12px 26px' }}>
      {(t / FPS).toFixed(1)} s{done ? <span style={{ fontSize: 26, color: INK3, marginLeft: 14 }}>real time</span> : null}
    </div>
  );
};

const Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const a = interpolate(frame, [6, 18], [0, 1], { extrapolateRight: 'clamp' });
  const b = interpolate(frame, [52, 64], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: BG }}>
      <AbsoluteFill style={{ opacity: 0.16, filter: 'blur(3px)' }}><OffthreadVideo src={staticFile('capture/check.webm')} startFrom={f(5.2)} muted /></AbsoluteFill>
      <AbsoluteFill style={{ justifyContent: 'center', padding: '0 180px', fontFamily: SANS, color: INK, letterSpacing: '-0.035em', fontWeight: 680 }}>
        <div style={{ fontSize: 80, lineHeight: 1.1, opacity: a, whiteSpace: 'nowrap' }}>This file could be gone in 30 days,</div>
        <div style={{ fontSize: 80, lineHeight: 1.1, opacity: b, color: INK2, whiteSpace: 'nowrap' }}>and nothing would tell you.</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const End: React.FC = () => (
  <AbsoluteFill style={{ background: BG, justifyContent: 'center', padding: '0 180px', fontFamily: SANS, color: INK }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 34 }}>
      <Logo size={150} />
      <div style={{ fontSize: 150, fontWeight: 720, letterSpacing: '-0.055em' }}>Gris.</div>
    </div>
    <div style={{ fontSize: 64, fontWeight: 620, letterSpacing: '-0.03em', color: INK2, marginTop: 26 }}>The availability layer for decentralized storage.</div>
  </AbsoluteFill>
);

export const Demo: React.FC<{ voice: boolean }> = ({ voice }) => {
  let at = 0;
  return (
    <AbsoluteFill style={{ background: BG }}>
      {SCENES.map((s) => {
        const start = at;
        at += f(s.dur);
        return (
          <Sequence key={s.id} from={start} durationInFrames={f(s.dur)} name={s.id}>
            {s.id === '01-hook' ? <Hook /> : s.id === '08-end' ? <End /> : (
              <AbsoluteFill>
                <Clip s={s} />
                {s.data ? <DataChip kind={s.data} /> : null}
                {s.caption ? <Caption text={s.caption} /> : null}
                {s.timer ? <Timer {...s.timer} /> : null}
              </AbsoluteFill>
            )}
            {voice ? <Audio src={staticFile(`vo/${s.id}.mp3`)} /> : null}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
