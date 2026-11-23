#!/usr/bin/env node
// Runs the TypeScript watcher through tsx, so there is no build step.
import { register } from 'tsx/esm/api';
process.env.GRIS_WATCHER_BIN = '1';
register();
await import('../src/watcher/main.ts');
