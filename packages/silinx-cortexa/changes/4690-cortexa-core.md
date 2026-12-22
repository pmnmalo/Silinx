In short:

- The Cortex-A9 core: the A32 instructions but the floating-point and NEON ones, the modes, the exceptions and the
  interrupts.

In detail:

- **The core (#4690):** `Cpu` (`src/cpu.js`): the registers, the exceptions, the sleeps and the lazy tickers. `src/exec.js`,
  `src/media.js` and `src/mem.js` hold the instructions, `src/alu.js` their arithmetic, `src/psr.js` the status registers and
  the banked ones, `src/cp15.js` the system control registers, `src/stops.js` what stops the run: an instruction the engine
  does not have, or what the architecture calls UNPREDICTABLE, named with its address. `Bus` (`src/bus.js`) holds the
  memories and the devices. One clock per instruction, assumed; no cache, no MMU.
