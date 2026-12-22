In short:

- The RISC-V core: RV32IMC and RV32IMAC, the machine and user modes, the traps and the interrupts, and the ESP32-C3's
  core as its manual gives it.

In detail:

- **The core (#9232, phase 1):** `Cpu` (`src/cpu.js`): x0–x31, the PC, the modes, the traps, WFI's sleep and the lazy
  tickers. `src/exec.js`, `src/alu.js`, `src/atomic.js` and `src/compressed.js` hold the instructions, `src/csr.js` the
  control and status registers, `src/interrupts.js` the standard's interrupts, `src/profiles.js` what differs from one
  core to another (`rv32imac`, `esp32-c3`), `src/esp32c3-csrs.js` the ESP32-C3's own registers. `Bus` (`src/bus.js`) holds
  the memories, the aliases and the devices. No peripheral of the ESP32-C3 yet, and no program image read.
