In short:

- The Nucleo-F401RE and the Blue Pill are Silinx's processor boards (New Project's Board Type STM32). Their programs
  are C, built in the browser or by the local server, and emulated with the board drawn.

In detail:

- **The STM32 boards (#6647, phase 5):** the Nucleo-F401RE and the Blue Pill in `core/system-doc.js` MCU_BOARDS, with
  their port pins, LED, button, UARTs, SPI and I²C buses, external clock and memories. Their node kind is `mcu:stm32`
  (the phase 3 node), and their Board Type is STM32.
- **Their build:** a node's folder's C becomes `<id>/<id>.hex`, built by this computer's arm-none-eabi-gcc on the
  local server (`server/stm32-node-build.js`) or by clang-arm in the browser edition (`core/stm32-node-build.js`). The
  ELF is kept for the debugger. The memory report and the build plan's lines come with it, and Check Bench warns while
  the .hex is not built yet. New Source makes C and Thumb assembly for an STM32.
- **Their single device project** starts with a `main.c` that blinks the board's LED every half second, timed by SysTick.
- **Their drawings** (`web/js/emulator-stm32.js`) are faithful to the boards. The Nucleo-64 has its white PCB, its
  ST-Link part, its morpho connectors and Arduino headers, B1, B2, LD2 and LD3. The Blue Pill has its blue PCB, its
  rows with their silkscreen names, its BOOT jumpers and its SWD header. The System Emulator draws them, LD2 and the
  Blue Pill's LED lit by their pins, and B1 held while pressed. The Circuit editor's parts are `nucleo-f401re` and
  `bluepill`.
- **MCP:** `list_devices` lists the boards, `new_project` takes them, `simulate` runs them (B1 by
  `{ control: 'B1', on: true }`) and `run_process firmware` builds them.
- **Not yet:** Program says that Silinx does not program an STM32 board yet; the next phase wires the ST-Link and the
  serial bootloader to it.
- The local server serves silinx-cortexm's code to the page (`/packages/silinx-cortexm/src`).
- **Their tests (#6647):**
  - stm32-boards: the plan's lines, the clang build's lines and .hex, a compiler error and warning, the System Emulator
    (LD2 blinking, B1 read, the Blue Pill's LED on at 0), the server's build on a stand-in gcc, and `writeHex`;
  - circuit-stm32-boards: the parts against the Blue Pill's silkscreen and UM1724's morpho table;
  - mcp-stm32: the MCP's tools above;
  - UI stm32-board: New Project in English and Portuguese, Emulate Bench, the Circuit editor's parts.
