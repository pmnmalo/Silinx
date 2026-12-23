// Silinx - a bench device whose engine is QEMU (#5501, #9773, docs/SPECIFICATION.md "OS-based devices"): a run of the user's
// QEMU (server/qemu-run.js) as the channel of the bench's real-time boundary (core/bench-realtime.js), as a real board's
// serial port is (core/bench-real.js). On the local server only, never in the browser.
//
//   const channel = await qemuChannel({ project, machine: 'esp32', files: { flash: 'esp/flash.bin' } });
//   const node = externalContract({ baud, frame, volts: 3.3, clock, channel, fidelity: channel.fidelity });
//   channel.join(node.engine); …; node.dispose();   // (its QEMU ended with the bench)
import { QEMU_MACHINES } from './qemu-machines.js';
import { startQemu } from './qemu-run.js';

const fidelity = name => [
  { kind: 'models', text: `${name}: its processor and its program, in QEMU; its console's UART, its bytes both ways` },
  { kind: 'approximates', text: 'time: QEMU runs at the computer\'s speed, not the chip\'s, and the bench in real time beside it; a run is not repeated the same' },
  { kind: 'omits', text: 'its pins (GPIO, ADC, PWM), its other UARTs, its network, what QEMU does not model of the chip' },
];

/**
 * A QEMU started (project, machine, files and the rest: startQemu's), its serial port a channel of the boundary:
 * { write, flow, hold, close, join(engine), version, fidelity }. What it sends before join waits for it, and so does its
 * end (what it sent just before that end is then lost). It stops with the bench at a breakpoint or a pause; what its
 * serial port holds is bounded both ways.
 */
export async function qemuChannel({ project, machine, files, ...o }) {
  let engine = null, over = null;
  const run = await startQemu({ ...o, project, machine, files, onBytes: b => engine.receive(b) });
  // (what it sends left in it until the bench is built. onBytes is never called before join, `engine` still null: startQemu
  // reads no byte before the turn of the event loop after its handle is given (its setImmediate), and this line, run in the
  // turn it is given in, holds it from then on)
  run.flow(false);
  run.ended.then(({ why, asked }) => { if (asked) return; over = why; engine?.end(why); });
  return {
    version: run.version, fidelity: fidelity(QEMU_MACHINES[machine].name),
    write: b => run.write(b),
    flow: on => run.flow(on),
    hold: on => { (on ? run.pause() : run.resume()).catch(() => { /* (gone: said by its end) */ }); },
    close: () => run.stop(),
    join(e) {
      engine = e;
      run.flow(true);
      if (over !== null) e.end(over);
    },
  };
}
