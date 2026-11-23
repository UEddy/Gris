#!/usr/bin/env node
import { register } from 'tsx/esm/api';
process.env.GRIS_ACTION_BIN = '1';
register();
await import('../src/action/main.ts');
