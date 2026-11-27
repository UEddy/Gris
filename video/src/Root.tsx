import React from 'react';
import { Composition } from 'remotion';
import { Demo, FPS, TOTAL } from './Demo';

export const Root: React.FC = () => (
  <Composition id="GrisDemo" component={Demo} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} defaultProps={{ voice: false, alertCapture: false, repairCapture: false }} />
);
