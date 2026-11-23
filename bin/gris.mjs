#!/usr/bin/env node
// Runs the TypeScript CLI through tsx, so there is no build step.
import { register } from 'tsx/esm/api';
process.env.GRIS_BIN = '1';
register();
await import('../src/cli/main.ts');
