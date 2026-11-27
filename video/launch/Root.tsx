import React from 'react';
import { Composition } from 'remotion';
import { Film, Loop, FPS, FILM_FRAMES, LOOP_FRAMES } from './Film';

// GrisLaunch: the film, 16:9. GrisLoop: 6 s for replies, 16:9.
// The poster (1600x900) is a still of GrisLaunch at --scale=0.8333 (see video/launch/README.md).
export const LaunchRoot: React.FC = () => (
  <>
    <Composition id="GrisLaunch" component={Film} durationInFrames={FILM_FRAMES} fps={FPS} width={1920} height={1080} defaultProps={{ music: false, voice: false }} />
    <Composition id="GrisLoop" component={Loop} durationInFrames={LOOP_FRAMES} fps={FPS} width={1920} height={1080} />
  </>
);
