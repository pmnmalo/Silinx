// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Build All on the local server compiles for real (#7899): startSystemBuild (server/bench-build-all.js) of an Arduino's
// sketch by Silinx's avr-gcc, a PIC24's C by its XC16, an MSP430's by msp430-elf-gcc, a Raspberry Pi Pico's and an STM32's
// by clang-arm, an ESP32-C3's by clang-riscv (#9232), and a micro:bit's .hex, each project not trusted: in WebAssembly, no compiler of this computer run. The
// compiler is the plan's build's (FIRMWARE_BUILDS): its own line in the job, its .hex and its record, no warning; built
// again, up to date. (arduino-cli's stand-in and the assemblers: test/system-build-all.test.js, test/system-pic24-asm.
// test.js.) The toolchains are kept in folders the tests share.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv, waitJob } from './server-helpers.js';
import { AVR_GCC, AVR_GCC_NAME } from '../core/avr-gcc-pin.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';
import { XC16_OPEN, XC16_OPEN_NAME } from '../core/xc16-pin.js';
import { planLine } from '../core/bench-plan.js';

process.env.SILINX_AVR_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);
process.env.SILINX_XC16_DIR ??= path.join(os.tmpdir(), 'silinx-xc16-tests', XC16_OPEN.version);
process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
process.env.SILINX_MICROBIT_CACHE ??= path.join(os.tmpdir(), 'silinx-microbit');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-build-firmware-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { handle } = await import('../server/mcp.js');
const { readBuildPlan } = await import('../server/bench-plan.js');
const { startSystemBuild } = await import('../server/bench-build-all.js');

const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r; };
const run = async (name) => waitJob(jobs, (await startSystemBuild(name, { node: '*' })).id, { timeoutMs: 240000 });

const WASM = 'by clang and lld in WebAssembly on this computer.';
// (by: what the job says of its compiler)
const KINDS = [
  { board: 'arduino-uno', build: 'avr-gcc', sketch: true, by: `uno: its sketch uno/blink.ino (1 file(s) of uno/) for arduino-uno, by ${AVR_GCC_NAME}.` },
  { board: 'explorer-1632', build: 'xc16', by: `pic: its program (1 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by ${XC16_OPEN_NAME}, -O1 (XC16's free licence: -O0 to -O2), in build/nodes/pic/firmware/.` },
  { board: 'msp-exp430g2et', build: 'msp430', by: `g2et: its program (1 C and assembly file(s) of g2et/) for the MSP430G2553 (MSP-EXP430G2ET), by Silinx's msp430-elf-gcc 9.3.1 (TI's MSP430 toolchain in WebAssembly, @silinx/msp430-gcc ${MSP430_GCC.version}).` },
  { board: 'pico', lang: 'c', build: 'rp2040', by: `pico: its program (1 C and assembly file(s) of pico/) for the RP2040 (Raspberry Pi Pico), ${WASM}` },
  { board: 'esp32-c3-devkitm', lang: 'c', build: 'esp32c3', by: `esp32c3: its program (1 C and assembly file(s) of esp32c3/) for the ESP32-C3 (ESP32-C3-DevKitM-1), ${WASM}` },
  { board: 'nucleo-f401re', build: 'stm32', by: `nucleo: its program (1 C and assembly file(s) of nucleo/) for the STM32F401RE (Nucleo-F401RE), ${WASM}` },
  { board: 'microbit-v2', build: 'microbit-hex', by: 'microbit: its MicroPython program (1 file(s) of microbit/) for the BBC micro:bit v2, checked by MicroPython\'s compiler (a Python program is not compiled: the board runs it as it is).' },
];
for (const { board, lang, sketch, build, by } of KINDS) {
  test(`#7899 Build All makes a ${board}'s firmware (${build}), its project not trusted; then up to date`, { timeout: 300000 }, async () => {
    const name = `b-${board}`;
    await call('set_device_languages', { languages: { python: lang ?? 'micropython' } });
    await call('new_project', { name, board });
    if (sketch) await P.writeFile(name, 'uno/blink.ino', 'void setup() {\n  pinMode(13, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(13, !digitalRead(13));\n  delay(500);\n}\n');
    const [e] = (await readBuildPlan(name)).nodes;
    assert.deepEqual([e.build, e.state], [build, 'not built']);
    const j = await run(name);
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual(j.result, { built: [e.id], failed: [], skipped: [] });
    assert.deepEqual(j.lines.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
    assert.ok(j.lines.includes(by), j.lines.join('\n'));
    assert.equal(j.lines.at(-1), `Build: 1 device(s) built (${e.id}), 0 failed, 0 left as they were.`);
    assert.match(await P.readFile(name, e.image), /^:[0-9A-F]{10,}/);
    const [now] = (await readBuildPlan(name)).nodes;
    assert.match(planLine(now), /: up to date; /);
    assert.deepEqual((await run(name)).result, { built: [], failed: [], skipped: [e.id] });
  });
}
