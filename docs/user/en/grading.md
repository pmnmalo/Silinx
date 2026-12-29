# Automatic grading

[User's guide](README.md) · [Teaching with Silinx](teaching.md) · English

Silinx grades digital-systems exercises the way Mooshak grades programming ones. A student submits a circuit, the
exercise's tests simulate it, and each test gives a verdict and its points (#3191). There is no judge server:
`silinx grade` does the grading, and adapters fit it into the tools a course already has: GitHub Classroom
([classroom.md](classroom.md), #3193).

## The exercise

An exercise is a JSON file, `<name>.exercise.json`. It holds:

- the statement, in English and Portuguese;
- the module the submission makes and its ports;
- what a submission may use;
- the limits;
- the tests.

A file's text can be written inside the exercise (`{ "path", "text" }`) or kept in a file beside it
(`{ "path", "file" }`, read relative to the exercise's folder and never outside it).

```json
{
  "silinxExercise": 1,
  "id": "counter4",
  "title": { "en": "4-bit counter", "pt": "Contador de 4 bits" },
  "statement": { "en": "A 4-bit counter with a synchronous reset and an enable.", "pt": "…" },
  "top": "counter4",
  "ports": [
    { "name": "clk", "dir": "in", "width": 1 }, { "name": "rst", "dir": "in", "width": 1 },
    { "name": "en", "dir": "in", "width": 1 }, { "name": "q", "dir": "out", "width": 4 }
  ],
  "allow": { "languages": ["vhdl", "verilog"], "drawings": ["fsm", "asm", "sch", "tt", "pn", "circ"], "primitives": true },
  "limits": { "simNs": 1000000, "steps": 5000000, "seconds": 10, "memoryMb": 256 },
  "reference": { "files": [{ "path": "ref/counter4.vhd", "file": "ref/counter4.vhd" }] },
  "tests": [
    { "id": "count", "visible": true, "points": 30, "kind": "vectors", "clock": "clk", "periodNs": 20,
      "vectors": "rst en | q\n1 0 | 0\n0 1 | 1\n0 1 | 2\n0 0 | 2\n" },
    { "id": "random", "points": 40, "kind": "reference", "clock": "clk", "cycles": 200, "seed": 7,
      "hold": { "rst": ["1", "1"] } },
    { "id": "bench", "points": 20, "kind": "testbench", "top": "tb_counter4", "done": "TB DONE",
      "files": [{ "path": "tb/tb_counter4.v", "file": "tb/tb_counter4.v" }] },
    { "id": "impl", "visible": true, "points": 10, "kind": "synthesis", "latches": false, "luts": 8, "ffs": 4, "slices": 4 }
  ]
}
```

A `synthesis` or an `equivalence` test has at least 120 s and 1024 MB, whatever the exercise's `limits` say, unless the test
has `limits` of its own. In `allow.languages`, `verilog` takes SystemVerilog (`.sv`) too.

A test is hidden unless it has `"visible": true`. Each test is worth `points` (1 when not given).

### Kinds of test

- **vectors**: one row per cycle, as in Mooshak's input and output files. The first line names the inputs, then a `|`,
  then the outputs. Each row after it gives the inputs' values, a `|`, then the outputs' expected values.
  - A value is written in binary (as many digits as the port is wide, X and Z allowed), as `0x…` or `0b…`, or as a
    decimal number. `-` means don't care: an output that is not compared, or an input that keeps its value. `#`
    starts a comment.
  - With a `clock` (period `periodNs`, 20 ns by default): row k's inputs are applied at k·T while the clock is low,
    the clock rises at k·T + T/2, and the outputs are compared at k·T + 3T/4.
  - Without a clock: the outputs are compared at k·T + T/2.
  - The grader drives the submission's ports itself, so no test bench is involved, and a test works the same whether
    the design is VHDL, Verilog or a drawing.
- **reference**: the exercise's reference design runs on `cycles` cycles of seeded random inputs.
  - `hold` sets inputs for the first cycles, and `fixed` sets them after those.
  - The reference's outputs become the expected rows, and the test runs as a vectors test.
  - Where the reference's output is X or Z, it is not compared.
  - The reference runs on its own: it is never compiled with a submission.
- **testbench**: the teacher's test bench, simulated with the submission. It passes when all of these hold:
  - it reports no error or failure, and prints no line of its own that says so (`ERROR: …`, `TEST FAILED`);
  - it prints its `done` message (when it has one) from its own files;
  - the submission does not stop the simulation itself.
- **synthesis**: the open synthesis (Yosys, then Place & Route for the slices) on the exercise's `device` (the
  Basys2's XC3S250E by default), with these requirements:
  - `latches: false`: no latch;
  - `luts`, `ffs` and `slices`: at most that many. The slices need nextpnr's chip database of the device, which the
    release zip leaves out. The grader downloads it once, checks it and keeps it, before a submission runs. Offline, the
    slices are not checked: the report says so, and the other requirements give the verdict;
  - `warnings: false`: no warning from Check Syntax or the synthesis.

- **equivalence**: the submission's top is proved equivalent to the reference design by Verify Equivalence (#3177,
  #3262: a structural proof by Yosys's equivalence passes, else ABC). The check covers every input sequence, cycle by
  cycle from the initial state, up to `depth` clock cycles (20 by default, at most 1000), then tries a proof for every
  input sequence.
  - Proved, or no difference within the depth: Accepted, and the report says which.
  - A difference: a Wrong Answer, with the first cycle that differs, its outputs, and the inputs that lead to it.
  - A design the check cannot translate: Not Synthesizable.
  - The test reads the reference, so it is never in the student's copy: the teacher's run grades it.

  ```json
  { "id": "same", "points": 20, "kind": "equivalence", "depth": 30 }
  ```

- **check**: the guided labs' step checks (`core/labs-check.js`, #3179: `project`, `file`, `module`, `syntax`,
  `simulate`), as a lab file writes them, in `checks`. The submission passes when every check passes. Otherwise it is a
  Wrong Answer, with the checks' reasons. A lab is an exercise without the grade, so a lab's step can be a graded test.

  ```json
  { "id": "clean", "points": 5, "kind": "check", "checks": [{ "check": "syntax" }, { "check": "file", "path": "src/counter4.vhd", "contains": ["rising_edge"] }] }
  ```

## A microcontroller's program

An exercise can grade a processor board's program in place of a module (#7894). It has a `program` where a module's has `top` and
`ports`, and its tests run the program on its board:

```json
{
  "silinxExercise": 1,
  "id": "lamp",
  "title": { "en": "A lamp and its button", "pt": "…" },
  "statement": { "en": "Each press of the button on D2 switches the lamp on D13, and sends ON or OFF.", "pt": "…" },
  "program": { "board": "arduino-uno", "baud": 9600 },
  "allow": { "languages": ["cpp", "c"], "drawings": ["fsm"] },
  "tests": [
    { "id": "press", "visible": true, "points": 40, "kind": "run", "ms": 400,
      "controls": [{ "control": "D2", "value": 0 }, { "control": "D2", "value": 1, "at_ms": 100 }],
      "type": [{ "text": "?", "at_ms": 300 }],
      "expect": [{ "pin": "D13", "value": 1, "at_ms": 150 }, { "text": "ON", "at_ms": 200 }] }
  ]
}
```

- `program.board`: the board, one of the table's. `program.baud`: its serial port's baud (9600 when not given), for a board
  whose serial port has one.
- `allow.languages`: the board's languages that are allowed (every one when not given). A sketch's `.ino` is C or C++,
  whichever is allowed.

| Boards | `program.board` | Languages | Serial port |
|--------|-----------------|-----------|-------------|
| Arduino Uno, Nano, Pro Mini (5 V or 3.3 V), Mega 2560 | `arduino-uno`, `arduino-nano`, `arduino-pro-mini`, `arduino-pro-mini-3v3`, `arduino-mega` | `cpp`, `c`, `asm` | `Serial`, with a baud |
| Arduino Leonardo, SparkFun Pro Micro (5 V or 3.3 V) | `arduino-leonardo`, `pro-micro`, `pro-micro-3v3` | `cpp`, `c`, `asm` | `Serial`, its chip's own USB: no baud |
| Arduino Uno R4 Minima | `uno-r4-minima` | `c` | SCI2 (D1, D0), with a baud |
| Arduino Uno R4 WiFi | `uno-r4-wifi` | `c` | SCI9 (its USB), with a baud |
| Explorer 16/32 (PIC24) | `explorer-1632` | `c`, `asm` | its USB-UART (RF5, RF4), with a baud |
| Explorer 16/32 (PIC32MX360F512L) | `explorer-1632-pic32` | `c` | its USB-UART (RF5, RF4), with a baud |
| PICDEM 2 Plus, PICDEM 4 (PIC16; the PICDEM 4 with its PIC16F628A alone) | `picdem2plus`, `picdem4` | `c` | none: only its pins are graded |
| Nucleo-F401RE, Nucleo-F446RE, Blue Pill, Black Pill (STM32) | `nucleo-f401re`, `nucleo-f446re`, `bluepill`, `blackpill` | `c` | USART2, USART2, USART1, USART1, with a baud |
| MSP-EXP430G2ET, MSP-EXP430FR2433 | `msp-exp430g2et`, `msp-exp430fr2433` | `c` | UCA0, with a baud |
| Raspberry Pi Pico, Pico W | `pico`, `pico-w` | `micropython`, `c` | MicroPython's or CircuitPython's console; none in C |
| Raspberry Pi Pico 2, Pico 2 W | `pico2`, `pico2-w` | `micropython` | MicroPython's or CircuitPython's console |
| ESP32 DevKitC, S3 | `esp32-devkitc`, `esp32-s3-devkitc` | `micropython` | MicroPython's console |
| ESP32-C3 | `esp32-c3-devkitm` | `micropython`, `c` | MicroPython's console; UART0 in C, at 115200 baud |
| ESP32 DevKit V1, XIAO ESP32S3, LOLIN D1 mini, NodeMCU | `esp32-devkit-v1`, `xiao-esp32s3`, `d1-mini`, `nodemcu-v1` | `micropython` | MicroPython's console |
| XIAO ESP32C3 | `xiao-esp32c3` | `micropython`, `c` | MicroPython's console; none in C (its UART0 is on its pads D6 and D7) |
| ESP32-C3 SuperMini | `esp32c3-supermini` | `micropython`, `c` | MicroPython's console; none in C (its UART0 is on GPIO21 and GPIO20) |
| Arduino Nano ESP32 | `nano-esp32` | `micropython` | MicroPython's console |
| Arduino Nano 33 BLE Rev2 | `nano-33-ble` | `micropython` | MicroPython's console |
| BBC micro:bit v2 | `microbit-v2` | `micropython` | MicroPython's console |

- `allow.drawings`: `asm`, `fsm`, `tt`, `pn`, the drawings whose code a processor takes. The grader makes a drawing's code
  again from the drawing, so a change made by hand in that code does not count.
- It has no `top`, `ports`, `reference` or `device`. Its kinds of test are `run` and `check` (the `project` and `file`
  checks).

A **run** test runs the program for `ms` (at most 10000) of the board's time. Its three lists are written as in a bench's
stimulus file:

- `controls`: a header pin (`control`) held at a `value`, 0 or 1, or left floating, `"z"`. The pins of the serial port
  (an Arduino's D0 and D1) are not driven: a text is sent instead.
- `type`: a `text` sent to the serial port.
- `expect`: a `pin`'s level (`value`: 0, 1 or `"z"`), or a `text` that the serial port must have sent by then, its case
  kept. A `"/regex/flags"` is a regular expression, matched on all it has sent.
  - A plain text is met by anything that contains it, so a program that sends every likely answer meets it too. To ask for
    all that was sent and nothing else, anchor the pattern at both ends: `^` is the start of all it has sent, `$` its end.
    `Serial.println` ends a line with `\r\n`. For a program that must have sent `ON`, then `OFF`:

    ```json
    { "text": "/^ON\\r\\nOFF\\r\\n$/", "at_ms": 700 }
    ```

  - MicroPython's lines end with `\r\n` on a Pico and with `\n` on an ESP32 or a micro:bit: `\\r?\\n` takes both. When its
    program ends, a Pico's console also sends its prompt, `>>> `.

- A time is `at_ms` (or `at_ns`). A control or a text with none is at the start, an expectation with none at the run's end.
- `"warnings": false`: no warning of the compiler. Otherwise the warnings are in the report and cost no points.

The submission is a project with one device on that board. Its program is built from its sources, as its Build does: a
`.hex` in the submission is never run. The grader runs it on the board alone, driving and reading the pins itself, so what
the student wired around the board does not count. The run is the simulation's, so the same program always gives the same
verdict. The first expectation that is not met is the Wrong Answer: `at 150 ms: D13 is 0, expected 1`.

A program's test has 60 s and 1024 MB when the exercise gives no limits. A program in C or C++ needs its board's
compiler, and a Pico its firmware, which Silinx downloads once, checks and keeps; the grader gets them before a submission
runs, and gives a Grading Error when it cannot. A Pico's program in C runs slower than the others here, about 5 s for a second of it.

Those 60 s are the clock's, not the program's: a program that computes without a rest, or a slow or busy computer, uses up
more of them for the same run. The build is not in them. Keep the run (`ms`) no longer than the test needs, or raise the
limit (`limits`, `seconds`).

In MicroPython the program is `main.py` in the device's folder. A syntax error is a Compile Error at its line, and an
exception that stops the program is a Runtime Error with its traceback.

### CircuitPython

A Pico, a Pico W, a Pico 2 or a Pico 2 W can be graded in CircuitPython. The exercise says so with `runtime`:

```json
"program": { "board": "pico", "runtime": "circuitpython" }
```

**New Exercise** writes it in a project whose Pico has that firmware, and the **Python firmware** field of the exercise's
properties changes it. Without it the exercise is in MicroPython. A submission on the other firmware, or in C, is an
Interface Error.

- The program is `code.py` in the device's folder. The folder's other files are on its CIRCUITPY drive, so
  `lib/words.py` is imported as `words`.
- **`code.py` starts about 280 ms into the run**, after the firmware has started. Leave room for it: a control, a text or
  an expectation before that time finds no program running. In a [bench of several devices](#a-bench-of-several-devices), a
  program with variables of its own starts later, at about 320 ms.
- What the serial port sends begins with CircuitPython's own line, `code.py output:`. A pattern for all that was sent
  starts with it: `/^code\\.py output:\\r\\nready\\r\\n$/`. When the program ends, `Code done running.` follows.
- A text sent for `input()` ends with `\r`.
- A syntax error is found by MicroPython's compiler, as when the project is built, and is a Compile Error at its line. What
  CircuitPython alone refuses is a Runtime Error with its traceback.
- Silinx makes no CircuitPython from a drawing: a drawing that the device lists from outside its folder is a Compile Error.

## A bench of several devices

An exercise can grade a whole bench: an FPGA and an Arduino joined by a cable, two processor boards, an FPGA and a
terminal (#7894). It has a `bench` where a module's has `top` and `ports`, and its tests run every device together:

```json
{
  "silinxExercise": 1,
  "id": "echo",
  "title": { "en": "An echo", "pt": "…" },
  "bench": { "circuit": { "format": "silinx-circuit", "…": "the bench, as the project's bench.circ.json has it" } },
  "allow": { "languages": ["vhdl", "verilog", "asm"] },
  "tests": [
    { "id": "echo", "visible": true, "points": 40, "kind": "run", "ms": 40,
      "controls": [{ "node": "fpga", "control": "btn0", "value": 1, "at_ms": 5 }],
      "expect": [{ "node": "uno", "pin": "D13", "value": 0 }, { "node": "fpga", "pin": "LED1", "value": 1, "at_ms": 30 }] }
  ]
}
```

- `bench.circuit` is written by **New Exercise** in a project whose bench has two devices or more, and taken again by **Ports
  from the Top** when that bench changes. Nobody needs to write it by hand.
- **Whose wiring is run**: the exercise's, so what the student changed in the cables does not count. With
  `"wiring": "graded"` in `bench`, the submission's own is run, and a wrong cable is a wrong answer. The student's copy then
  holds the devices alone, none of the teacher's wiring. The statement must say how the devices are to be wired.
- The submission's bench has the exercise's devices, with the same names and on the same boards, and no other. Otherwise it is
  an Interface Error.
- `allow.languages` takes the languages of the bench's devices: `vhdl` and `verilog` for its FPGAs, and those of the table
  above for its processors.
- It has no `program`, `top`, `ports`, `reference` or `device`, and its kinds of test are `run` and `check`, as a program's.

A **run** test is a program's, and each entry also says where it is:

- `controls`: a `node` and its `control`: an FPGA board's button or switch (`btn0`, `sw3`), a processor board's pin, or a
  part of the bench.
- `type`: a `text` sent from a `terminal` of the bench, or from a processor board's own serial port, `uno.usb`.
- `expect`: a `node`, its `pin` and its `value`, or a `terminal` and the `text` it must have received by then. An
  FPGA's pin has its board's name, `LED0`, `SW3` or `JA2`: the student's ports may have any name, and their constraints file
  puts them on the pins. A pin with no port on it is `z`.
- An Interface Error also says when the student's design has no port on a pin that a cable, a button or a switch of the test
  uses, so the statement should name those pins.

A processor's program is built and an FPGA's design compiled as in the other exercises, each from the files of its device
and of the Library. The first expectation that is not met is the Wrong Answer: `at 30 ms: fpga.LED1 is 0, expected 1`.
The run's limits are a program's.

### A Zynq whose processors run

A Zynq board can be graded with its program and its programmable logic running together (the Zybo Z7, the Arty Z7, the
PYNQ-Z1, the PYNQ-Z2, the Cora Z7). It is a bench's exercise, even when the Zynq is its only device: **New Exercise** makes one in a project
whose Zynq has a PS program.

- The submission's own files are run: its program (`zybo/ps/main.c`), its module, its constraints file, its PS register map,
  its EMIO lines, and its function in the PL when it has one (**Move Function to the PL**).
- An expectation names the board's pins, whichever side drives them: `LED0` of the module or of an EMIO line, and the
  processors' own LED (`LD4` on the Zybo Z7). The text the program prints is read on a terminal of the bench, wired to the
  board's PS UART as in the example `uart-zynq`. `gpio-zynq` shows a switch and an LED on EMIO lines.
- `allow.languages` needs `c` beside the HDL.
- A program with an error is a Compile Error at its line. The program is one C file, with none of your own headers. A register
  map that does not fit the module is an Interface Error. A map with an interrupt is not graded: the program's C is interpreted
  here, which takes no interrupt.
- A submission may have no module of its own and do everything in its C program, on EMIO lines, even when the exercise's device
  has a module. It is graded by what its pins do. If the exercise is about the module, ask for it in the statement, and look at
  the project. Without a module, a submission that lacks its program or its EMIO lines is a Compile Error that says which.
- A function in the PL runs as the hardware Silinx HLS makes of its source (`zybo/gcd.c`), for the clocks it takes. A source that
  is not there, or that Silinx HLS refuses, is a Compile Error. The tests see only what the program does, so they do not say
  whether a function is in the PL or still in the program: ask for it in the statement, and look at the project. When a text or a
  level is not the expected one and the program was still waiting for its function, the report says so.

What to know before writing its tests:

- **Keep the runs short**: each millisecond of the board's time takes about 0.05 s on a recent computer, so 20 ms take 1 s and
  200 ms about 10 s, and two or three times as long on a slow or busy one. A program that reads a switch or a register over and over,
  as the example `gpio-zynq` does, is much slower, a second or more for each millisecond: a run of a few milliseconds is enough
  for it, and a wait in its loop helps. A test past its time limit (60 s) says
  how many milliseconds were simulated by then: shorten its run (`ms`), or raise the limit (`limits`, `seconds`).
  Give a blinking LED a short period for the exercise.
- The program's time is approximate: each step of the simulation is one clock of the processor, not an instruction's. Leave room
  in the times.
- The simulated UART receives nothing, so a test cannot send a text to the program: use the board's switches and buttons, which
  the program reads on EMIO lines or through the register map.
- The processors' own buttons (`BTN4` and `BTN5` on the Zybo Z7) are not simulated, so a test cannot press them.
- The program can use the UART, the GPIO and the registers in the PL. An address of anything else is a Runtime Error that
  says the address. Interrupts are not simulated: the program must read what it waits for in a loop.
- The starter project has an empty program, with no register map, no EMIO lines and no function in the PL, even when the
  exercise's bench has them. The student makes them, so the statement must say which registers and which pins to use. Only a
  Zynq with no module in the exercise keeps its EMIO lines there: they are what lets it do without one.

A device on no board is not graded. Grade its top module instead: an exercise with `top` and `ports` needs no board, and has
more kinds of test.

## The verdicts

| Code | Verdict | When |
|------|---------|------|
| AC | Accepted | the test passes |
| WA | Wrong Answer | an output differs: the test, the cycle, the signal, expected and obtained, and the cycles around it (a visible test's report only); a test bench's assertion; a difference from the reference that the equivalence check finds; a program's pin or serial port: the time, expected and obtained |
| CE | Compile Error | the submission does not compile, a drawing has errors, a listed file is missing; a program with no source, or with a warning where none is allowed |
| IE | Interface Error | the top's ports are not the statement's, no module of that name, a language, a drawing or the primitives the exercise does not allow, a module named like the exercise's test bench; a program on another board, or on several |
| NS | Not Synthesizable | the open synthesis rejects the design; a warning where none is allowed |
| LI | Latch Inferred | a latch where none is allowed |
| TLE | Time Limit Exceeded | the test's time, its simulation steps, the delta cycle limit (a combinational loop), the loop iteration limit |
| MLE | Memory Limit Exceeded | the heap of the submission's process |
| RE | Runtime Error | the design's own error stops the simulation ($fatal, an index out of range) |
| RL | Resource / Timing Limit | more LUTs, flip-flops or slices than allowed |
| GE | Grading Error | the grader could not run the test (its setup's fault, not the submission's): the message says why |

A Compile Error or an Interface Error applies to every test. The total is the sum of the Accepted tests' points.

## Running it

```bash
silinx grade counter4.exercise.json submissions/ --csv grades.csv --json grades.json
silinx grade counter4.exercise.json my-project --visible      # a student's run: the visible tests only
silinx grade counter4.exercise.json --student-copy student/counter4.exercise.json
```

- A submission is a project folder (with its `silinx.json`) or a zip. A folder holding several submissions is read as
  one submission per sub-folder or zip.
- A text report goes to stdout. `--csv` writes one row per submission, with each test's verdict and points. `--json`
  writes the full results.
- The exit status is 0 when every submission is Accepted, 2 when one is not, and 1 when the exercise or the command is
  wrong.
- `--similarity` compares the submissions with each other, for the teacher ([below](#similar-submissions)).
- `--student-copy` writes the exercise without its hidden tests and its reference. This copy goes to the students.
- Through MCP, the `grade` tool does the same (run, check, ports, student_copy).

## In the interface

**Project ▸ Exercise…** opens the project's exercise, or makes one with **New Exercise**: its top's ports, and a first
visible test to fill in. On a processor board's project, the new exercise grades its
program, and on a project whose bench has several devices, the bench. A `.exercise.json` opened from the Files opens the same way. The document shows the statement in
the interface's language, the ports, and the tests with their verdicts and points once run.

- **For a student**:
  - **Run Visible Tests** runs the visible tests on the project as it is saved, and the console gives the report.
  - The synthesis tests run in the page too, with the open synthesis that Synthesize uses, and give the same verdicts
    as `silinx grade`.
- **For a teacher**:
  - **Run All Tests** (in the ⋮ menu) runs the hidden tests too.
  - **Ports from the Top** takes the top and its ports from the project's top module, so the teacher's reference
    project states them. In a bench's exercise it takes the project's bench.
  - **Reference from the Project** (in the ⋮ menu) makes the project's design the exercise's reference.
    - A file inside the exercise's folder is listed by its path (`{ "path", "file" }`), so the reference follows the
      design as the teacher edits it.
    - A drawing's HDL, or a file outside the folder, is written into the exercise.
  - **Expected from the Reference** (in the ⋮ menu) fills the selected vectors test's outputs from the reference. The
    teacher writes only the rows' inputs, such as `rst en | q` then `1 0`, `0 1`, ….
    - The reference runs each row, and its outputs replace whatever the row had after its `|`.
    - The inputs, the comments and the header stay as written.
    - Each output is written in its column's style: decimal when the column has no value yet, binary, or `0x…`.
    - An X or Z of the reference is `-`, not compared.
    - In a program's exercise it fills the selected run test's levels: the teacher writes each check's pin and time, with
      any value, and the value becomes the level the project's own program gives. A text stays as written, and a warning
      says when the program does not send it. In a bench's exercise the levels are those of the project's own bench.
  - **Add Test** and **Delete Test**, and the **Properties** panel, edit the title, the statement, the top and the
    selected test's settings. A program's exercise has its board and baud there, and a run test's lists are written a line
    each: the time in ms (`-` for none), then a pin and its value, or a text in quotes (`150 D13 1`, `200 "ON"`). In a bench's
    exercise each has its device or terminal (`150 uno.D13 1`, `200 pc "ON"`), and **Wiring graded** says whose wiring runs.

  - **Export Student Copy** (in the ⋮ menu) saves the student's copy of the exercise: no hidden test, no reference,
    and the visible tests' files written in.
  - **Classroom Template…** (in the ⋮ menu) saves the GitHub Classroom assignment's template repository as a zip
    ([classroom.md](classroom.md)). Its starter project is made from the statement, in VHDL or Verilog: the top module
    with the statement's ports and an empty body, on the project's board and device. A program's
    exercise starts from its board's project with an empty sketch, and a bench's from its devices: an empty program for each
    processor, a top module without ports for each FPGA, and the exercise's wiring unless the wiring is graded.

  - **Class Results…** (in the ⋮ menu) opens the class's results of a teacher's run: the JSON that `silinx grade --json`
    or `silinx classroom grade --json` writes, picked from the computer. A `grades.json` or `<name>.grades.json` of the
    project opens the same way from the Files. The Results document shows:
    - the tests, the class's weakest first: how many students each Accepted, and its most frequent other verdict;
    - the students, each with each test's verdict and points. A click on a student puts their report in the console;
    - in the status line: the students, how many are Accepted, and the mean points;
    - **Export CSV** saves the CSV that `--csv` writes.

    - the similar submissions, when the run compared them: the pairs with the files to look at side by side, and those too
      small to tell. **Export Similarity CSV** saves them.

    The file is checked as results before it is shown, and its names and messages are shown as text.

The MCP server's `grade` tool does each of these (run, ports, reference, expected, student_copy, template, results, new).

## Similar submissions

A teacher's run can compare the submissions with each other (#9244):

```bash
silinx grade counter4.exercise.json submissions/ --similarity --starter starter/ --json grades.json --csv grades.csv
```

It lists the pairs that are 60% similar or more, with the files to look at side by side. **It is a hint to look at, never a
verdict**: a common source, or work done together, gives the same. Read the two designs before you conclude anything.

- **What is compared**: the design without its names, comments, spacing, numbers and order, so a copy that was renamed or
  reordered is still found.
  - Code (VHDL, Verilog, C, C++, Python, assembly) is compared by its runs of 12 tokens.
  - A schematic, a circuit, a state diagram, an ASM chart or a Petri net is compared by its parts and how they are joined, so
    one that was drawn again is still found.
  - The percentage is what two designs share, of the smaller one.
- **What does not count**:
  - the starter project given with `--starter` (a folder or a zip), and the one Silinx makes from the statement;
  - in a class of 10 submissions or more, what more than half of them have. If most of the class handed in the same design,
    it is therefore not found;
  - test benches, the project's bench, and the file made from a drawing (the drawing is compared).
- **What cannot be told**:
  - A design with too little of its own is listed as "too small to tell" and is in no pair: with few right answers, two
    students often write the same one. The least is 100 runs of code, 20 paths of a diagram and 150 of a schematic or a
    circuit. A 4-bit counter is too small.
  - A truth table is not compared: its contents are the answer.
  - Each language and kind of drawing is compared only with itself, so a design translated from VHDL to Verilog is not found.
- **How sure it is**: on the designs written to test it, the independent solutions of an exercise share at most 27%, and the
  disguised copies at least 80%. A real class, taught the same way of writing, can share more than those.
- **Who sees it**: the teacher only. It is in the console, in `--json` beside the results, and in a CSV of its own
  (`grades.similarity.csv` beside `grades.csv`). It is never in a student's report, copy, issue or GitHub check, and `--visible`,
  a student's run, refuses it. Give the students neither the JSON nor that CSV. The comparison runs on your computer, and
  nothing is sent.

`silinx classroom grade` takes `--similarity` and `--starter` too, and so does the MCP's `grade` (`similarity`, `starter`).

## The examples

`exercises/counter4/` is a 4-bit counter with a synchronous reset and an enable. It has:

- its statement;
- visible vectors (`tests/count.vec`);
- a hidden reference (`ref/`) and test bench (`tb/`);
- a synthesis test;
- `starter/`, the project a student starts from.

Its students' copy is `silinx grade exercises/counter4/counter4.exercise.json --student-copy …`.

`exercises/lamp-arduino/` is an Arduino Uno's program: a lamp that a button switches and that answers on the serial port. It
has visible and hidden run tests, and `ref/`, the solution's sketch. Its starter project is made from its board (`silinx
classroom template`).

## Security

A submission is untrusted.

- Only its files are read: inside its folder, no symbolic link, at most 2 MB a file, 20 MB and 2000 files in all (a zip too).
- Each submission is graded in a Node process of its own:
  - Node's permission model limits it to reading Silinx's own files, and it writes none;
  - its heap is limited by `memoryMb`;
  - it is killed when a test runs past `seconds`, and the next test continues in a new process with its whole time;
  - compiling the submission counts against no test: it has the exercise's own `seconds`, and twice that in a new process.
- Silinx's simulator interprets the HDL, so nothing native runs. A program runs in the board's emulator, and its compiler is WebAssembly.
- `$readmem` and textio see only the submission's own files.
- The reference's expected rows are computed apart, and a run with `--visible` never gets the hidden tests.
- Hidden tests must not be given to the students: give them the `--student-copy`.
