// silinx-cortexm - an STM32 part as a node of a System (#6647, phase 3): its time in ps from HCLK, the scheduler's
// run(t1, inputEvents) (Silinx's docs/SPECIFICATION.md, "The device contract"), as silinx-pic24's Pic24Node does: each input
// event { pin, t, value } (0, 1, null: nothing drives it) applied at its time, the pins' changes the part drives coming
// back in time order. With no debugger attached, a BKPT is a HardFault, as on the board. A lockup stops the core: the
// node's time goes on, its pins as they were, said once. An input event that is the echo of the part's own drive (its
// pin's net's level as a circuit around it sends it back, a few microseconds later: a value the part drove in the last
// ECHO_PS) is no short circuit when the part has changed the pin since (an LCD's E pulsed in a few microseconds); a real
// one the circuit says too (its short on the net).
//
//   const node = new Stm32Node({ part: 'stm32f401re', hse: { hz: 8e6, bypassOnly: true }, image: readElf(bytes) });
//   const { outputs } = node.run(1e9, [{ t: 5e8, pin: 'PC13', value: 0 }]);
import { Stm32 } from './stm32.js';
import { SocNode } from './soc-node.js';
import { PART_PINS } from './stm32-maps.js';

export class Stm32Node extends SocNode {
  /** part: 'stm32f103c8', 'stm32f401re', 'stm32f411ce' or 'stm32f446re'; hse: the board's external clock; image: a program's (image.js); circuit: its
   *  pins on a circuit that says its own shorts. */
  constructor({ part, hse = null, image, circuit = [] }) {
    super(new Stm32(part, { hse }), { image, pins: PART_PINS[part], circuit });
  }
}
