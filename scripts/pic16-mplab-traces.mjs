#!/usr/bin/env node
// Silinx - MPLAB X's simulator as the PIC16F877A's oracle (#5506): the reference traces made, as
// scripts/pic24-mplab-traces.mjs makes the PIC24's (#5483), with its options. Each program of
// test/fixtures/pic16-mplab/src (Silinx's own, assembled by test/pic24-pic16-trace-lib.mjs) run in MPLAB X's simulator, one
// instruction a step, and written as traces/<name>.trace, which test/pic24-pic16-mplab-oracle.test.js compares
// silinx-pic24/pic16 with. Run by the user on a computer with MPLAB X, never in CI; it installs nothing and sends nothing
// anywhere. test/fixtures/pic16-mplab/README.md says how.
//
//   node scripts/pic16-mplab-traces.mjs [--mdb <mdb.sh or mdb.bat>] [--only alu,flow] [--work <folder>]
//   node scripts/pic16-mplab-traces.mjs --commands [--work <folder>]   (MDB's command files written, MDB not run)
//   node scripts/pic16-mplab-traces.mjs --parse <folder>               (the traces made again from a folder's MDB logs)
import { makeTraces } from './pic24-mplab-traces.mjs';
import { DIR, program, programNames, mdbCommands, parseMdbLog, formatTrace } from '../test/pic24-pic16-trace-lib.mjs';

makeTraces({ dir: DIR, list: programNames().map(program), lib: { mdbCommands, parseMdbLog, formatTrace } });
