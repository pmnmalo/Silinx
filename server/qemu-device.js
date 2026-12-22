// Silinx - a bench device whose engine is QEMU (#5501, docs/SPECIFICATION.md "OS-based devices"): a run of the user's QEMU
// (server/qemu-run.js) behind the device contract, on the bench's real-time boundary (core/bench-realtime.js), joined by its
// serial port. On the local server only, never in the browser.
//
//   const node = await qemuDevice({ project, machine: 'esp32', files: { flash: 'esp/flash.bin' }, clock });
//   sim.addNode('esp', node); …; node.dispose();   // (its QEMU ended with the bench)
import { externalContract } from '../core/bench-realtime.js';
import { QEMU_MACHINES } from './qemu-machines.js';
import { startQemu } from './qemu-run.js';

const fidelity = name => [
  { kind: 'models', text: `${name}: its processor and its program, in QEMU; its console's UART, its bytes both ways` },
  { kind: 'approximates', text: 'time: QEMU runs at the computer\'s speed, not the chip\'s, and the bench in real time beside it; a run is not repeated the same' },
  { kind: 'omits', text: 'its pins (GPIO, ADC, PWM), its other UARTs, its network, what QEMU does not model of the chip' },
];

/**
 * The device started: a node of the contract, its pins rx and tx at 3.3 V. project, machine, files and the rest:
 * startQemu's; clock: the bench's RealTimeClock; baud, frame: its UART's, as its program sets it (QEMU's has no rate).
 * Its QEMU stops with the bench at a breakpoint or a pause; what its serial port holds is bounded both ways.
 */
export async function qemuDevice({ project, machine, files, clock, baud = 115200, frame = '8N1', ...o }) {
  let run = null;
  const quiet = p => p.catch(() => { /* (gone: said by its end) */ });
  const node = externalContract({ baud, frame, clock, volts: 3.3, fidelity: fidelity(QEMU_MACHINES[machine]?.name), channel: {
    write: bytes => run.write(bytes),
    flow: on => run?.flow(on),
    hold: on => { quiet(on ? run.pause() : run.resume()); },
    close: () => run?.stop(),
  } });
  // (its first bytes wait in the node until the bench runs)
  run = await startQemu({ ...o, project, machine, files, onBytes: bytes => node.engine.receive(bytes) });
  if (node.engine.stopped) run.flow(false);   // (too much already: asked before there was a run to ask)
  run.ended.then(({ why, asked }) => { if (!asked) node.engine.end(why); });
  return node;
}
