# The test rig: the examples on real boards

`scripts/rig.mjs` builds the examples, programs them on the boards of a rig and checks what the boards do against Try it's
run of the same inputs (#1830). It is a tool of Silinx's developers, not a feature of the application.

**It has been tried on simulated boards only, never on a real one.** Its first run on real boards is still to be done.

```bash
node scripts/rig.mjs --dry-run                 # simulated boards: no real board is touched
node scripts/rig.mjs --list                    # the cases of this computer's rig, nothing run
node scripts/rig.mjs [--board uno-1,…] [--example uart-arduino,…] [--json out.json]
```

The exit status is 0 when every case passed or was skipped, 2 when one failed, 1 when the command or the rig's
description is wrong.

## A case

A case is an example on a board: a processor board's own examples, and every FPGA example on an FPGA board. Its steps, each
the application's own function:

1. **Build:** the example's project, made in a temporary workspace, built as Build All builds it (an FPGA's: implemented to
   its bitstream by the Silinx toolchain).
2. **Try it:** the text of the example's stimulus file (`uart.stim.json`) typed into its serial terminal in Try it's run. What
   the program answers is the expected output: none is written by hand.
3. **Program:** the device programmed as Program All does (an FPGA's as Program Device), on the board the rig names by its
   serial number. Another board of its kind is never taken in its place: a programmer that cannot pick a board by its serial
   number is refused.
4. **Serial output:** the board's serial port opened, the same text typed once its program runs, its answer compared byte
   by byte. What the board sends before the text (a boot loader's lines, MicroPython's banner) is said, not compared.

A step that fails ends the case, and the next case goes on. A build or a run of Try it that fails never reaches the board. A
step that does not end is stopped: a build after 15 minutes, a programming after 5, an answer after 10 seconds.

The report has a line a case, and says what was not checked:

```
PASS uart-arduino on uno-1: built, programmed, serial output (not pressed: bench.BTN0)
PASS blinky-arduino on uno-1: built, programmed (its outputs not checked)
FAIL uart-esp32 on esp32-1: serial output: it answered nothing, Try it "Hi\n"
```

**Not checked yet:** the buttons and the switches (they need a helper board), the LEDs and the displays (a camera), the
signals inside an FPGA (the logic analyzer), and the benches of several devices. The `uart-*` examples of the processor
boards are the ones with a serial output to compare; the others are built and programmed only. A Pico's C program is
skipped: the user copies its `.uf2`.

## The rig's description

The boards are described in `~/.silinx/rig.json` (or `--rig <file>`), on the rig's computer only. **It is never committed**: a
serial number, a port or an address stays out of the repository and of GitHub, and the report has none of them (a board is
said by its name on the rig).

```json
{
  "version": 1,
  "boards": [
    { "id": "uno-1", "board": "arduino-uno", "serial": "<its USB serial number>" },
    { "id": "nucleo-1", "board": "nucleo-f401re", "serial": "<its ST-Link's>", "bootMs": 500 }
  ],
  "wires": [{ "a": "uno-1.D1", "b": "nucleo-1.PA10" }]
}
```

| Setting | What it is |
|---|---|
| `id` | the board's name on the rig, in its reports |
| `board` | Silinx's id of the board (the MCP's `list_devices`) |
| `serial` | its USB serial number, as Connected Boards says it |
| `port` | its serial port, for a board with no serial number of its own |
| `serialPort` | its serial port when another USB device has it (a USB-UART adapter's, the Explorer 16/32's) |
| `bootMs` | from its port's opening to its program running (2500 when not given: an Uno's boot loader) |
| `wires` | the wires between the boards, a pin of each; checked and kept for the benches of several devices |

The programmers are this computer's, as the application finds them (Toolchain Settings). Nothing is downloaded: a case whose
compiler or firmware is not kept on this computer yet fails and says so, and `--download` lets it be downloaded.

## The simulated boards

`--dry-run` runs the whole cycle with no hardware. The USB listing, arduino-cli, djtgcfg and adepttool's Python are stand-ins
(`scripts/rig/sim-tool.mjs`), and all the rest is what a real rig runs. A simulated board keeps what it was programmed with and
runs it on Silinx's emulator, so it checks the rig, not the emulator. An FPGA board keeps its bitstream and runs nothing.

`--simulate` gives the boards, each with a fault if wanted:

```bash
node scripts/rig.mjs --dry-run --simulate a=arduino-uno,b=esp32-devkitc:wrong --example uart-arduino,uart-esp32
```

The faults are `wrong` (it answers other bytes), `silent` (it answers nothing), `absent` (not connected) and `hang` (its
programming never ends). Only the boards programmed through arduino-cli (the Arduinos, and the Pico's and
the ESP32's in MicroPython) and through djtgcfg (the Basys2 and the Nexys2) can be simulated: another board's programmer would be the computer's own, and could reach a real board. The simulated
boards are not for Windows.

## No MCP tool

The rule that the MCP server does what the interface does (#2674) is about the interface's actions. The rig is none of them:
it is a script of the repository, as `check:open-flow` is, and each of its steps has its tool already (`run_process`
`build`, `try_it`, `program_board`, `serial_terminal`). It is therefore not in `core/mcp-parity.js`'s exceptions, which
list the interface's actions with no tool.
