#!/usr/bin/env node
// Silinx - MPLAB X's simulator as the PIC18F452's oracle (#10878): the reference traces made, as the PIC24's
// (scripts/pic24-mplab-traces.mjs, whose options it takes: --mdb, --only, --work, --commands, --parse,
// --known). Each program of
// test/fixtures/pic18-mplab/src (Silinx's own, assembled by test/pic24-pic18-trace-lib.mjs) run in MPLAB X's simulator, one
// instruction a step, and written as traces/<name>.trace, which test/pic24-pic18-mplab-oracle.test.js compares the
// emulator with. Run by the user on a computer with MPLAB X, never in CI; test/fixtures/pic18-mplab/README.md says how.
//
//   node scripts/pic18-mplab-traces.mjs [--mdb <mdb.sh or mdb.bat>] [--only alu,flow] [--work <folder>]
import { makeTraces } from './pic24-mplab-traces.mjs';
import { DIR, program, programNames, mdbCommands, parseMdbLog, formatTrace, parseTrace, differences } from '../test/pic24-pic18-trace-lib.mjs';

makeTraces({ dir: DIR, list: programNames().map(program), lib: { mdbCommands, parseMdbLog, formatTrace, parseTrace, differences } });
