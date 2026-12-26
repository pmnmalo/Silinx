// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Check for a Chip in a worker thread of its own (#11127, server/chip-thread.js).
import { parentPort, workerData } from 'node:worker_threads';
import { chipResult } from '../core/chip-checks.js';

const { sources, top, options } = workerData;
try { parentPort.postMessage({ result: chipResult(sources, top, options) }); } catch (e) { parentPort.postMessage({ error: e.message }); }
