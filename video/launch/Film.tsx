// The Gris launch film for X. Built to work muted: all meaning is in the type on screen.
// Real data only:
//  - the Nov 27 mainnet run of gris-test.txt (relay2's records released, the alert, the one-signature repair);
//  - the nodes' own deletion rule from /v1/info (public/capture/rules.json);
//  - the 25-app network map (data/network-map.json);
//  - the scorecard read from X Layer right before rendering (scripts/launch-data.mjs -> public/launch/data.json).
// Two layouts from one timeline: 16:9 (1920x1080) and 4:5 (1080x1350).
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, Sequence, cancelRender, continueRender, delayRender, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import data from '../public/launch/data.json';
import rulesFile from '../public/capture/rules.json';

// Fonts ship with the repo (public/launch/fonts, OFL, subset to Latin; Noto Sans SC holds only the glyphs of the app
// name it shows), so the film renders the same on any machine and needs no network. See public/launch/fonts/LICENSE.md.
const FONT_FILES: Array<[family: string, file: string, weight: string]> = [
  ['GrisText', 'Inter-Regular', '300 449'], ['GrisText', 'Inter-Medium', '450 549'], ['GrisText', 'Inter-SemiBold', '550 900'],
  ['GrisDisplay', 'InterDisplay-SemiBold', '300 690'], ['GrisDisplay', 'InterDisplay-Bold', '691 900'],
  ['GrisMono', 'JetBrainsMono-Regular', '300 449'], ['GrisMono', 'JetBrainsMono-Medium', '450 900'],
  ['GrisSC', 'NotoSansSC-Medium-subset', '300 900'],
];
if (typeof document !== 'undefined') {
  const wait = delayRender('Loading the bundled fonts');
  Promise.all(FONT_FILES.map(async ([family, file, weight]) => {
    const face = new FontFace(family, `url(${staticFile(`launch/fonts/${file}.woff2`)}) format('woff2')`, { weight });
    document.fonts.add(await face.load());
  })).then(() => continueRender(wait)).catch((e) => cancelRender(e));
}
const SANS = 'GrisText, GrisSC, sans-serif';
const DISPLAY = 'GrisDisplay, GrisSC, sans-serif';
const MONO = 'GrisMono, ui-monospace, monospace';

export const FPS = 30;
const s = (sec: number) => Math.round(sec * FPS);

// One accent: the amber of a dropped record. Green only for the repair.
const BG = '#0b0c0d', INK = '#f2f1ed', INK2 = '#a4a5a2', INK3 = '#86888d', LINE = '#26282c';
const CELL = '#a3a5aa', CELL_LO = '#55575d', CELL_OFF = '#1b1c1f', AMBER = '#e5a13a', GREEN = '#58c47e';

// Scene starts and lengths, in seconds. Total 46 s.
export const SCENES = [
  { id: 'hook', at: 0, dur: 3.6 },
  { id: 'clock', at: 3.6, dur: 7.4 },
  { id: 'sees', at: 11, dur: 10 },
  { id: 'repair', at: 21, dur: 7 },
  { id: 'scale', at: 28, dur: 7 },
  { id: 'proof', at: 35, dur: 8 },
  { id: 'end', at: 43, dur: 3 },
] as const;
export const FILM_FRAMES = s(46);
export const LOOP_FRAMES = s(6);

type D = typeof data;
const D = data as D;
const RULE_DAYS = Object.values((rulesFile as { rules: Record<string, { afterLastReferenceDays: number }> }).rules).map((r) => r.afterLastReferenceDays);
const DAYS = RULE_DAYS.every((d) => d === RULE_DAYS[0]) ? RULE_DAYS[0] : Math.min(...RULE_DAYS);

// The Nov 27 run, as the dashboard and the watcher reported it (gris-capture.zip, shots 2 to 7).
const RUN = {
  file: 'gris-test.txt',
  nodes: ['relay2', 'relay5', 'relay1'],
  dropped: 'relay2',
  lines: [
    { node: 'relay2', text: 'relay2: 3 of 3 blocks no longer recorded. That copy will be deleted about 30 days after the release unless it is repaired.', warn: true },
    { node: 'relay5', text: 'relay5: all 3 blocks recorded.' },
    { node: 'relay1', text: 'relay1: all 3 blocks recorded.' },
  ],
  repaired: ['relay2: 3 claimed back.', 'Checked again: every node now has every block recorded.'],
};

// ---------- small building blocks ----------

function useLayout() {
  const { width, height } = useVideoConfig();
  const portrait = height > width;
  return {
    portrait, width, height,
    pad: portrait ? 84 : 150,
    h1: portrait ? 92 : 118,
    h2: portrait ? 60 : 72,
    body: portrait ? 34 : 34,
    mono: portrait ? 25 : 26,
    cell: portrait ? 74 : 78,
  };
}

/** Fades in with a short focus pull (blur to sharp) and a small rise. */
const In: React.FC<{ at: number; children: React.ReactNode; style?: React.CSSProperties; out?: number; rise?: number }> = ({ at, children, style, out, rise = 18 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [s(at), s(at) + 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const o = out === undefined ? 1 : interpolate(f, [s(out), s(out) + 10], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ opacity: p * o, transform: `translateY(${(1 - p) * rise}px)`, filter: `blur(${(1 - p) * 10}px)`, ...style }}>{children}</div>;
};

const Mono: React.FC<{ children: React.ReactNode; color?: string; size?: number; style?: React.CSSProperties }> = ({ children, color = INK3, size, style }) => {
  const L = useLayout();
  return <div style={{ fontFamily: MONO, fontSize: size ?? L.mono, letterSpacing: '0.02em', color, ...style }}>{children}</div>;
};

const Headline: React.FC<{ children: React.ReactNode; size?: number; color?: string; style?: React.CSSProperties }> = ({ children, size, color = INK, style }) => {
  const L = useLayout();
  return <div style={{ fontFamily: DISPLAY, fontWeight: 650, fontSize: size ?? L.h1, lineHeight: 1.02, letterSpacing: '-0.045em', color, ...style }}>{children}</div>;
};

/** Slow camera: a push-in across the scene, plus a slight drift. */
const Camera: React.FC<{ dur: number; from?: number; to?: number; drift?: number; children: React.ReactNode }> = ({ dur, from = 1, to = 1.05, drift = 0, children }) => {
  const f = useCurrentFrame();
  const z = interpolate(f, [0, s(dur)], [from, to], { easing: Easing.inOut(Easing.sin) });
  const x = interpolate(f, [0, s(dur)], [0, drift]);
  return <AbsoluteFill style={{ transform: `translateX(${x}px) scale(${z})` }}>{children}</AbsoluteFill>;
};

/** A real UI plate behind the type: out of focus, dim, drifting. */
const Plate: React.FC<{ src: string; dur: number; blur?: number; opacity?: number; fromX?: number; toX?: number; scale?: number }> = ({ src, dur, blur = 14, opacity = 0.22, fromX = 0, toX = -60, scale = 1.15 }) => {
  const f = useCurrentFrame();
  const x = interpolate(f, [0, s(dur)], [fromX, toX]);
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Img src={staticFile(src)} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover', transform: `translateX(${x}px) scale(${scale})`, filter: `blur(${blur}px)`, opacity }} />
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${BG}cc 0%, ${BG}66 40%, ${BG}cc 100%)` }} />
    </AbsoluteFill>
  );
};

const Grain: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'overlay', opacity: 0.16 }}>
      <svg width="100%" height="100%">
        <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={f % 8} stitchTiles="stitch" /><feColorMatrix type="saturate" values="0" /></filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
    </AbsoluteFill>
  );
};
const Vignette: React.FC = () => <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,.55) 100%)' }} />;

const Logo: React.FC<{ size: number; color?: string }> = ({ size, color = INK }) => {
  const on = [[1, 0], [2, 0], [3, 0], [0, 1], [0, 2], [3, 2], [0, 3], [4, 3], [1, 4], [2, 4], [3, 4]];
  const cells: React.ReactNode[] = [];
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
    const hi = on.some(([a, b]) => a === x && b === y);
    if (x === 4 && y === 2) cells.push(<rect key={`${x}${y}`} x={x * 5 + 0.6} y={y * 5 + 0.6} width={2.8} height={2.8} rx={0.6} fill="none" stroke={color} strokeWidth={1.2} />);
    else cells.push(<rect key={`${x}${y}`} x={x * 5} y={y * 5} width={4} height={4} rx={0.8} fill={hi ? color : '#2a2b2f'} />);
  }
  return <svg viewBox="0 0 24 24" width={size} height={size}>{cells}</svg>;
};

/** The coverage map of gris-test.txt: one row per node, one cell per object (index, block, end). */
const Coverage: React.FC<{ amberAt?: number[]; greenAt?: number[]; labelWarn?: number; labelOk?: number; cell?: number; resetAt?: number }> = ({ amberAt = [], greenAt = [], labelWarn, labelOk, cell, resetAt }) => {
  const f = useCurrentFrame();
  const L = useLayout();
  const c = cell ?? L.cell;
  const gap = Math.round(c * 0.16);
  const reset = resetAt === undefined ? 0 : interpolate(f, [s(resetAt), s(resetAt) + 20], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: Math.round(c * 0.36) }}>
      <div style={{ display: 'flex', gap, marginLeft: c * 2.3 }}>{['I', 'B', 'E'].map((k) => <Mono key={k} style={{ width: c, textAlign: 'center' }}>{k}</Mono>)}</div>
      {RUN.nodes.map((node) => {
        const dropped = node === RUN.dropped;
        const warnLabel = dropped && labelWarn !== undefined ? interpolate(f, [s(labelWarn), s(labelWarn) + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
        const okLabel = dropped && labelOk !== undefined ? interpolate(f, [s(labelOk), s(labelOk) + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
        return (
          <div key={node} style={{ display: 'flex', alignItems: 'center', gap }}>
            <div style={{ width: c * 2.3 - gap, fontFamily: SANS, fontWeight: 600, fontSize: Math.round(c * 0.4), color: INK, letterSpacing: '-0.01em' }}>{node}</div>
            {[0, 1, 2].map((i) => {
              const a = dropped && amberAt[i] !== undefined ? interpolate(f, [s(amberAt[i]), s(amberAt[i]) + 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
              const g = dropped && greenAt[i] !== undefined ? interpolate(f, [s(greenAt[i]), s(greenAt[i]) + 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
              const pop = dropped && amberAt[i] !== undefined ? interpolate(f, [s(amberAt[i]), s(amberAt[i]) + 4, s(amberAt[i]) + 12], [1, 1.12, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1;
              const bg = mix(g > 0 ? mix(AMBER, GREEN, g) : a > 0 ? mix(CELL, AMBER, a) : CELL, CELL, reset);
              return <div key={i} style={{ width: c, height: c, borderRadius: c * 0.14, background: bg, transform: `scale(${pop})`, boxShadow: reset > 0 ? 'none' : a > 0 && g < 1 ? `0 0 ${c * 0.5}px ${AMBER}${Math.round(a * (1 - g) * 70).toString(16).padStart(2, '0')}` : g > 0 ? `0 0 ${c * 0.5}px ${GREEN}${Math.round(g * 60).toString(16).padStart(2, '0')}` : 'none' }} />;
            })}
            <div style={{ position: 'relative', marginLeft: gap * 2, fontFamily: SANS, fontSize: Math.round(c * 0.3), whiteSpace: 'nowrap', opacity: dropped ? 1 - reset : 1 }}>
              {dropped ? (
                <>
                  <span style={{ opacity: warnLabel * (1 - okLabel), color: AMBER }}>present but not recorded</span>
                  <span style={{ position: 'absolute', left: 0, opacity: okLabel, color: GREEN }}>recorded again</span>
                </>
              ) : <span style={{ color: INK2 }}>healthy</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
};

function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// ---------- scenes ----------

const Hook: React.FC = () => {
  const L = useLayout();
  return (
    <Camera dur={3.6} from={1.02} to={1.08}>
      <AbsoluteFill style={{ padding: L.pad, paddingBottom: L.pad + (L.portrait ? 60 : 110), flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start', gap: L.portrait ? 110 : 60 }}>
        <div>
          <In at={0.1}><Headline>Your file is still online.</Headline></In>
          <In at={1.5} style={{ marginTop: 18 }}><Headline color={AMBER}>It's already being deleted.</Headline></In>
        </div>
        <In at={0.2} rise={0}><Coverage amberAt={[0.85, 1.05, 1.25]} labelWarn={1.6} /></In>
      </AbsoluteFill>
      <AbsoluteFill style={{ padding: L.pad, justifyContent: 'flex-end' }}>
        <In at={0.4}><Mono>{RUN.file} · X Layer mainnet · Nov 27</Mono></In>
      </AbsoluteFill>
    </Camera>
  );
};

const Clock: React.FC = () => {
  const f = useCurrentFrame();
  const L = useLayout();
  const ticks = 30;
  const drained = interpolate(f, [s(1.6), s(4.4)], [0, ticks], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const back = interpolate(f, [s(4.5), s(5.0)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <Camera dur={7.4} from={1} to={1.04}>
      <AbsoluteFill style={{ padding: L.pad, justifyContent: 'center' }}>
        <div style={{ filter: `blur(${back * 12}px)`, opacity: 1 - back * 0.93 }}>
          <In at={0.1}><Headline size={L.h2} color={INK2}>Storage nodes delete on a clock.</Headline></In>
          <In at={1.0} style={{ marginTop: L.portrait ? 40 : 30, display: 'flex', alignItems: 'baseline', gap: 28 }}>
            <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: L.portrait ? 300 : 340, letterSpacing: '-0.07em', lineHeight: 0.9, color: INK }}>{DAYS}</div>
            <div style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: L.portrait ? 84 : 96, letterSpacing: '-0.04em', color: INK }}>days</div>
          </In>
          <In at={1.4} style={{ marginTop: 34, display: 'flex', gap: L.portrait ? 8 : 12 }}>
            {Array.from({ length: ticks }, (_, i) => (
              <div key={i} style={{ width: L.portrait ? 22 : 34, height: L.portrait ? 10 : 12, borderRadius: 3, background: i < ticks - drained ? CELL_LO : AMBER, opacity: i < ticks - drained ? 1 : 0.9 }} />
            ))}
          </In>
          <In at={2.0} style={{ marginTop: 26, maxWidth: 1200 }}>
            <Mono>A dropped record, then the bytes are deleted. Rule from relay1 to relay5, /v1/info: afterLastReferenceDays = {DAYS}</Mono>
          </In>
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ padding: L.pad, justifyContent: 'center', alignItems: 'flex-start' }}>
        <In at={4.6}><Headline size={L.portrait ? 120 : 150}>Nobody is told.</Headline></In>
      </AbsoluteFill>
    </Camera>
  );
};

const Sees: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const L = useLayout();
  const alertIn = spring({ frame: f - s(5.6), fps, config: { damping: 18, stiffness: 90, mass: 0.9 } });
  const pull = interpolate(f, [s(5.4), s(6.0)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const tw = L.portrait ? 920 : 1150;
  return (
    <AbsoluteFill>
      <Plate src="capture/nov27/04-gap-records.jpg" dur={10} blur={10} opacity={0.18} toX={-90} />
      <Camera dur={10} from={1} to={1.05} drift={-20}>
        <AbsoluteFill style={{ padding: L.pad, justifyContent: 'center', filter: `blur(${pull * 12}px)`, opacity: 1 - pull * 0.8 }}>
          <In at={0.1}><Headline size={L.h2}>Gris sees it.</Headline></In>
          <In at={0.9} style={{ marginTop: 30, display: 'inline-flex', alignSelf: 'flex-start', alignItems: 'center', gap: 14, border: `1px solid ${LINE}`, borderRadius: 12, padding: '14px 22px', background: '#141517' }}>
            <svg width={26} height={26} viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={24} strokeDashoffset={interpolate(f, [s(1.3), s(1.8)], [24, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} /></svg>
            <span style={{ fontFamily: SANS, fontWeight: 600, fontSize: L.body, color: INK }}>Check records with my signature</span>
          </In>
          <In at={1.5} style={{ marginTop: 14 }}><Mono>The owner signs once. Gris reads what each node still records.</Mono></In>
          <div style={{ marginTop: 40, display: 'flex', flexDirection: 'column', gap: 18, maxWidth: L.portrait ? 900 : 1500 }}>
            {RUN.lines.map((l, i) => (
              <In key={l.node} at={2.3 + i * 0.5}>
                <div style={{ fontFamily: SANS, fontSize: l.warn ? (L.portrait ? 38 : 42) : L.body, fontWeight: l.warn ? 600 : 450, lineHeight: 1.3, color: l.warn ? AMBER : INK2, letterSpacing: '-0.01em' }}>{l.text}</div>
              </In>
            ))}
          </div>
        </AbsoluteFill>
      </Camera>
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ opacity: Math.min(1, alertIn * 1.4), transform: `translateY(${(1 - alertIn) * 260}px) scale(${0.94 + alertIn * 0.06})`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24 }}>
          <Mono color={INK2}>The alert, as it landed · Nov 27</Mono>
          <Img src={staticFile('capture/nov27/07-telegram-alert.jpg')} style={{ width: tw, height: tw * 292 / 863, borderRadius: 30, boxShadow: '0 40px 120px rgba(0,0,0,.7)' }} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Repair: React.FC = () => {
  const f = useCurrentFrame();
  const L = useLayout();
  const fade = interpolate(f, [s(4.0), s(4.5)], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <Camera dur={7} from={1.03} to={1.08}>
      <AbsoluteFill style={{ padding: L.pad, flexDirection: L.portrait ? 'column' : 'row', justifyContent: L.portrait ? 'center' : 'space-between', alignItems: L.portrait ? 'flex-start' : 'center', gap: L.portrait ? 90 : 60 }}>
        <div style={{ opacity: fade, maxWidth: L.portrait ? undefined : 820 }}>
          <In at={0.1}><Headline>One signature.</Headline></In>
          {RUN.repaired.map((t, i) => <In key={t} at={2.0 + i * 0.7} style={{ marginTop: i ? 10 : 34 }}><div style={{ fontFamily: SANS, fontSize: L.body, color: i ? INK2 : GREEN, fontWeight: i ? 450 : 600 }}>{t}</div></In>)}
        </div>
        <div style={{ opacity: fade }}><Coverage amberAt={[-1, -1, -1]} greenAt={[1.2, 1.4, 1.6]} labelWarn={-1} labelOk={1.9} /></div>
      </AbsoluteFill>
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
        <In at={4.3}><div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: L.portrait ? 260 : 300, letterSpacing: '-0.07em', color: INK }}>Alive.</div></In>
      </AbsoluteFill>
    </Camera>
  );
};

const Scale: React.FC = () => {
  const f = useCurrentFrame();
  const L = useLayout();
  const apps = D.network.list;
  const nodes = ['relay1', 'relay2', 'relay3', 'relay4', 'relay5'];
  const single = new Set(D.network.single.map((a) => a.circuit));
  const hi = interpolate(f, [s(2.6), s(3.0)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const c = L.portrait ? 26 : 44, g = L.portrait ? 6 : 12;
  const names = D.network.single.map((a) => a.title ? `${a.title}  ${a.circuit}` : a.circuit);
  return (
    <AbsoluteFill>
      <Plate src="launch/ui-network.png" dur={7} opacity={0.16} toX={-120} />
      <Camera dur={7} from={1} to={1.05} drift={L.portrait ? 0 : -30}>
        <AbsoluteFill style={{ padding: L.pad, justifyContent: 'center' }}>
          <In at={0.1}><Headline size={L.h2}><span>{D.network.apps} apps</span> <span style={{ color: INK2 }}>keep their files on TapeRelay.</span></Headline></In>
          <div style={{ marginTop: L.portrait ? 50 : 56, display: 'flex', gap: L.portrait ? 18 : 22 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: g }}>{nodes.map((n) => <Mono key={n} style={{ height: c, lineHeight: `${c}px` }}>{n}</Mono>)}</div>
            <div style={{ display: 'flex', gap: g }}>
              {apps.map((a, i) => {
                const show = interpolate(f, [s(0.5 + i * 0.05), s(0.5 + i * 0.05) + 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
                const isSingle = single.has(a.circuit);
                return (
                  <div key={a.circuit} style={{ display: 'flex', flexDirection: 'column', gap: g, opacity: show * (isSingle ? 1 : 1 - hi * 0.55) }}>
                    {nodes.map((n) => {
                      const has = a.nodes.includes(n);
                      return <div key={n} style={{ width: c, height: c, borderRadius: c * 0.18, background: has ? (isSingle ? mix(CELL, AMBER, hi) : CELL) : CELL_OFF, boxShadow: has && isSingle && hi > 0 ? `0 0 ${c}px ${AMBER}55` : 'none' }} />;
                    })}
                  </div>
                );
              })}
            </div>
          </div>
          <In at={2.7} style={{ marginTop: L.portrait ? 50 : 54 }}><Headline size={L.h2} color={AMBER}>{D.network.single.length} of them live on one node.</Headline></In>
          <In at={3.5} style={{ marginTop: 18 }}><Mono color={INK2}>{names.join('  ·  ')}  ·  {D.network.single[0]?.nodes[0]} only</Mono></In>
        </AbsoluteFill>
      </Camera>
    </AbsoluteFill>
  );
};

const Proof: React.FC = () => {
  const f = useCurrentFrame();
  const L = useLayout();
  const rows = ['relay1', 'relay2', 'relay3', 'relay4', 'relay5'] as const;
  const span = D.span;
  const avail = (L.portrait ? 1080 : 1920) - L.pad * 2 - (L.portrait ? 110 : 140);
  const gap = L.portrait ? 3 : 4;
  const cw = Math.max(4, Math.floor((avail - gap * (span - 1)) / span));
  const ch = L.portrait ? 26 : 30;
  const written = interpolate(f, [s(0.6), s(2.6)], [0, span], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const back = interpolate(f, [s(3.4), s(3.9)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const color = (v: number) => (v === 0 ? CELL : v === 1 ? AMBER : v === 2 ? '#ec5b56' : CELL_OFF);
  return (
    <AbsoluteFill>
      <Plate src="launch/ui-nodes.png" dur={8} opacity={0.14} toX={-80} />
      <Camera dur={8} from={1} to={1.04}>
        <AbsoluteFill style={{ padding: L.pad, justifyContent: 'center' }}>
          <div style={{ filter: `blur(${back * 12}px)`, opacity: 1 - back * 0.92 }}>
            <In at={0.1}><Headline size={L.h2}>Graded on chain.</Headline></In>
            <In at={0.7} style={{ marginTop: 10 }}><Headline size={L.h2} color={INK2}>By a circuit taped out on TapeOut, on X Layer.</Headline></In>
            <div style={{ marginTop: 44, display: 'flex', flexDirection: 'column', gap: L.portrait ? 10 : 12 }}>
              {rows.map((r) => (
                <div key={r} style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                  <Mono style={{ width: L.portrait ? 92 : 122 }}>{r}</Mono>
                  <div style={{ display: 'flex', gap }}>
                    {D.verdicts[r].map((v, i) => <div key={i} style={{ width: cw, height: ch, borderRadius: 2, background: i < written ? color(v) : CELL_OFF }} />)}
                  </div>
                </div>
              ))}
            </div>
            <In at={1.4} style={{ marginTop: 26 }}><Mono>circuit 1.2.449 · verdict circuit #{D.verdictCircuitId} · scorecard {D.scorecard}</Mono></In>
          </div>
        </AbsoluteFill>
        <AbsoluteFill style={{ padding: L.pad, justifyContent: 'center' }}>
          <In at={3.6}><Headline size={L.portrait ? 116 : 140}>{D.records} hourly records.</Headline></In>
          <In at={4.6} style={{ marginTop: 14 }}><Headline size={L.portrait ? 116 : 140} color={D.missed ? AMBER : INK2}>{D.missed ? `${D.missed} missed.` : 'None missed.'}</Headline></In>
          <In at={5.4} style={{ marginTop: 34 }}><Mono>Read from X Layer at {D.readAt.slice(0, 16).replace('T', ' ')} UTC · {D.healthy} of 5 nodes healthy now</Mono></In>
        </AbsoluteFill>
      </Camera>
    </AbsoluteFill>
  );
};

const End: React.FC = () => {
  const f = useCurrentFrame();
  const L = useLayout();
  const black = f >= s(2.7);   // the cut to black: no fade
  if (black) return <AbsoluteFill style={{ background: '#000' }} />;
  return (
    <AbsoluteFill style={{ padding: L.pad, justifyContent: 'center', alignItems: L.portrait ? 'flex-start' : 'flex-start' }}>
      <In at={0} rise={0}><div style={{ display: 'flex', alignItems: 'center', gap: 30 }}><Logo size={L.portrait ? 120 : 140} /><Headline size={L.portrait ? 150 : 170}>Gris.</Headline></div></In>
      <In at={0.45} style={{ marginTop: 26 }}><Headline size={L.h2} color={INK2}>The availability layer for decentralized storage.</Headline></In>
      <In at={1.3} style={{ marginTop: 44 }}><div style={{ fontFamily: MONO, fontSize: L.portrait ? 40 : 44, color: INK, letterSpacing: '0.01em' }}>1-2-449.tapekit.org</div></In>
    </AbsoluteFill>
  );
};

const SCENE_VIEW: Record<(typeof SCENES)[number]['id'], React.FC> = { hook: Hook, clock: Clock, sees: Sees, repair: Repair, scale: Scale, proof: Proof, end: End };

export type FilmProps = { music: boolean; voice: boolean };

export const Film: React.FC<FilmProps> = ({ music, voice }) => (
  <AbsoluteFill style={{ background: BG }}>
    {SCENES.map((sc) => {
      const View = SCENE_VIEW[sc.id];
      return <Sequence key={sc.id} from={s(sc.at)} durationInFrames={s(sc.dur)} name={sc.id}><View /></Sequence>;
    })}
    <Sequence from={0} durationInFrames={s(42.95)}><Grain /><Vignette /></Sequence>
    {/* Audio slots: a music bed and a voice track I supply. Nothing ships with the repo. */}
    {music ? <Audio src={staticFile('launch/music.mp3')} endAt={s(45.7)} /> : null}
    {voice ? <Audio src={staticFile('launch/voice.mp3')} /> : null}
  </AbsoluteFill>
);

/** A 6-second loop for replies: the map goes amber, one signature turns it green, and it settles back to the first frame. */
export const Loop: React.FC = () => {
  const f = useCurrentFrame();
  const L = useLayout();
  const settle = interpolate(f, [s(5.2), s(6)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const words = f < s(2.9) ? 0 : 1;
  return (
    <AbsoluteFill style={{ background: BG }}>
      <AbsoluteFill style={{ padding: L.pad, flexDirection: L.portrait ? 'column' : 'row', justifyContent: L.portrait ? 'center' : 'space-between', alignItems: L.portrait ? 'flex-start' : 'center', gap: 60 }}>
        <div style={{ width: L.portrait ? '100%' : 820, minHeight: L.portrait ? 2 * L.h1 + 20 : undefined, opacity: 1 - settle }}>
          {words === 0
            ? <In at={0.3}><Headline color={AMBER}>Still online. Already being deleted.</Headline></In>
            : <In at={2.9}><Headline>One signature.</Headline></In>}
        </div>
        <div>
          <Coverage amberAt={[0.6, 0.8, 1.0]} greenAt={[3.2, 3.4, 3.6]} labelWarn={1.2} labelOk={3.8} resetAt={5.2} />
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ padding: L.pad, justifyContent: 'flex-end' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}><Logo size={36} /><Mono color={INK2}>Gris · 1-2-449.tapekit.org</Mono></div>
      </AbsoluteFill>
      <Grain /><Vignette />
    </AbsoluteFill>
  );
};
