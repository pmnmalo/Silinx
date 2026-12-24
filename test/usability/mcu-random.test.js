// Usability (#9253, area B): a processor board run by a random sequence of what a person does on its shield, checked
// against its program's model. The blinky-arduino example (examples/blinky-arduino/uno/blinky.ino: a knight rider on
// LD0..LD7, the steps and the speed on the LCD; SW0 reset, SW1 the binary counter, SW2 pause, SW3 inverted; BTN0 slower,
// BTN1 faster) built and tried, paused by SW2 once it has counted a few steps; then, from a fixed seed (lib/random.js:
// SILINX_USABILITY_SEED runs one, SILINX_USABILITY_STEPS sets the steps, 16), SW0, SW1 or SW3 switched, BTN0 or BTN1
// pressed, or the program let run a while (SW2 off, then on again: its count read on the LCD, never less than before, 0
// while SW0 resets it). After every step the shield's LCD and LEDs are the model's exactly (lib/mcu-actions.js:
// blinkyLcd, blinkyLeds), and the project's state, the Errors and Warnings tabs and the console's lines are checked as
// in every scenario (the emulation slowed down to keep up left out: this computer's speed). In Portuguese too
// (SILINX_USABILITY_LANG=pt). The Arduino's compiler the UI tests download, from the same pinned package.
import { before, after } from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from '../ui/harness.js';
import { BenchSession } from './lib/bench-project.js';
import { NOT_SIMULATED } from './lib/not-simulated.js';
import { mcuActions, SLOW, blinkyLeds, blinkyLcd } from './lib/mcu-actions.js';
import { same } from './lib/project-session.js';
import { prng, seeds, stepsOf } from './lib/random.js';
import { AVR_GCC } from '../../core/avr-gcc-pin.js';

process.env.SILINX_AVR_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);

const FILE = 'test/usability/mcu-random.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BUILD = ['Started : "Build (uno)".',
  "uno: its sketch uno/blinky.ino (1 file(s) of uno/) for arduino-uno, by Silinx's avr-gcc 7.3.0 (Arduino's toolchain in WebAssembly, @silinx/avr-gcc 0.3.0).",
  'uno: its firmware uno/build/blinky.hex, 4412 bytes of the flash.', 'Memory of uno (ATmega328P, Arduino Uno):', '  Flash: 4412 of 32256 bytes (14%)',
  '  RAM: 147 of 2048 bytes (7%), its static data (its global variables)', 'Process "Build (uno)" completed successfully'];

/** The program's model: its count, its speed and the switches (SW2 on: paused). */
const model = () => ({ n: 0, speed: 5, sw: [false, false, true, false] });
const shows = (st) => ({ lcd: blinkyLcd(st.n, { binary: st.sw[1], speed: st.speed }), leds: blinkyLeds(st.n, { binary: st.sw[1], inverted: st.sw[3] }) });
const count = (got) => Number(/^Steps (\d{4})/.exec(got.lcd[1] ?? '')?.[1] ?? NaN);

// what a person does, each its weight, its arguments drawn (`rng`), and what it does to the model once done (`got`: the
// shield as it is then)
const VOCAB = [
  { name: 'switch', weight: 3, gen: (rng) => ({ k: rng.pick([0, 1, 3]) }),
    run: async (m, st, { k }) => { st.sw[k] = !st.sw[k]; await m.switch(k, st.sw[k]); if (st.sw[0]) st.n = 0; } },
  { name: 'press', weight: 2, gen: (rng) => ({ b: rng.pick([0, 1]) }),
    run: async (m, st, { b }) => {
      await m.hold(`BTN${b}`, true); await sleep(400); await m.hold(`BTN${b}`, false);
      st.speed = b === 0 ? Math.min(7, st.speed + 1) : Math.max(0, st.speed - 1);
    } },
  { name: 'run a while', weight: 2, gen: (rng) => ({ ms: rng.int(400, 2000) }),
    run: async (m, st, { ms }) => { await m.switch(2, false); await sleep(ms); await m.switch(2, true); },
    // (its count the LCD's: never less than before, 0 while SW0 resets it)
    after: (st, got) => {
      const n = count(got);
      if (!(st.sw[0] ? n === 0 : n >= st.n)) throw new Error(`the count ${n} after a run, from ${st.n}${st.sw[0] ? ', SW0 on' : ''}`);
      st.n = n;
    } },
];

for (const seed of seeds([9253])) {
  uiTest(`usability: processor boards: blinky-arduino, a random sequence on its shield, seed ${seed}`, E, async (page) => {
    await page.setViewport(1440, 900);
    const name = `UsabArduinoRandom${seed}`;
    await makeProject(env, { name, template: 'blinky-arduino' });
    const s = new BenchSession(page, env, { file: FILE, title: `processor boards: blinky-arduino random, seed ${seed}` });
    s.quiet = [SLOW];
    await s.start();
    const m = mcuActions(page, s.a);
    await s.act('Open Project…', { name }, () => s.a.open(name), { lines: [`Project "${name}" opened (the Arduino Uno board).`] });
    let said;
    await s.act('Build (uno)', {}, async () => { said = await m.build('uno'); }, {
      lines: null, expect: async () => same(said, await s.trs(BUILD), 'its Build\'s lines'),
    });
    await s.act('Try it', {}, () => m.tryIt('uno'), {
      want: { active: 'circ:bench.circ.json' }, ignore: [SLOW],
      lines: ['Try it: uno on its board', 'Try it: bench: compiling…', NOT_SIMULATED.avr('uno'), NOT_SIMULATED.circuit('bench'), 'Try it: bench: uno, bench ready, 2 board(s).'],
    });
    const st = model();
    let got;
    await m.untilSteps(3);
    await s.act('SW2 on (pause)', { sw: 2 }, async () => { await m.switch(2, true); got = await m.still(); }, {
      changes: false, lines: [], ignore: [SLOW], expect: async () => { st.n = count(got); same(got, shows(st), 'the shield'); },
    });
    const rng = prng(seed), done = [];
    for (let i = 0; i < stepsOf(16); i++) {
      const v = rng.weighted(VOCAB), args = v.gen(rng);
      done.push(`${v.name} ${JSON.stringify(args)}`);
      await s.act(`${v.name}`, args, async () => { await v.run(m, st, args); got = await m.still(); }, {
        changes: false, lines: [], ignore: [SLOW],
        expect: async () => { v.after?.(st, got); same(got, shows(st), `the shield after ${done.join(', ')}`); },
      });
    }
    await s.act('Try it ✕', {}, () => m.stopTry(), { changes: false, lines: [], ignore: [SLOW] });
  }, { timeout: 420000 });
}
