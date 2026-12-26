#!/usr/bin/env node
// Silinx - MPLAB X's simulator as the mid-range PICs' oracle, the PIC16F877A's (#5506) and the PIC16F628A's (#10878): the
// reference traces made, as scripts/pic24-mplab-traces.mjs makes the PIC24's (#5483), with its options. Each program of
// test/fixtures/pic16-mplab/src or test/fixtures/pic16f628a-mplab/src (Silinx's own, assembled by
// test/pic24-pic16-trace-lib.mjs) run in MPLAB X's simulator, one instruction a step, and written as traces/<name>.trace,
// which test/pic24-pic16-mplab-oracle.test.js compares silinx-pic24/pic16 with. Run by the user on a computer with MPLAB X,
// never in CI; it installs nothing and sends nothing anywhere. Each folder's README.md says how.
//
//   node scripts/pic16-mplab-traces.mjs [--chip PIC16F628A] [--mdb <mdb.sh or mdb.bat>] [--only alu,flow] [--work <folder>]
//   node scripts/pic16-mplab-traces.mjs --commands [--work <folder>]   (MDB's command files written, MDB not run)
//   node scripts/pic16-mplab-traces.mjs --parse <folder>               (the traces made again from a folder's MDB logs)
//   node scripts/pic16-mplab-traces.mjs [--chip PIC16F628A] --known   (the differences as known.txt's lines, their reasons to write)
import { makeTraces } from './pic24-mplab-traces.mjs';
import { ORACLES } from '../test/pic24-pic16-trace-lib.mjs';

const i = process.argv.indexOf('--chip'), chip = i > 0 ? process.argv[i + 1] : 'PIC16F877A';
if (!Object.hasOwn(ORACLES, chip)) { console.error(`--chip ${chip}: ${Object.keys(ORACLES).join(' or ')}`); process.exit(2); }
const { DIR, programNames, program, ...lib } = ORACLES[chip];
makeTraces({ dir: DIR, list: programNames().map(program), lib });
