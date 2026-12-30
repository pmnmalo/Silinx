# Performance audit (December 2026)

Whether Silinx is fast enough in use, measured on `main` of 2026-12-25 (`15810217f` to `5c93a352a`, #10586): Try it of the examples, their
test benches, large projects, the page's start-up and the repository's own tests. Each cause given was found by profiling;
where none was looked for, it says so. The clear faults have a pull request or an issue; a change of design is a proposal for the
maintainer.

Contents:

- [Summary](#summary)
- [How it was measured](#how-it-was-measured)
- [1. Try it](#1-try-it)
- [2. The test benches](#2-the-test-benches)
- [3. Large projects](#3-large-projects)
- [4. The page's start-up](#4-the-pages-start-up)
- [5. The repository's tests](#5-the-repositorys-tests)
- [6. Not measured](#6-not-measured)
- [7. Proposals](#7-proposals)

## Summary

Nothing measured stops Silinx from being used, and large projects are handled well. The weak side was **Try it's speed**, and the fixes of the same
day change it. The page is what the user sees, and it runs a bench at the real board's speed at most. In the page of a quiet computer, with the fixes
below, these are at real time: every FPGA example measured but micro80, the PIC24, micro:bit, Nano 33 BLE, ESP32, ESP32-C3 and ESP8266 boards, and
two Zynq examples, uart-zynq and regs-zynq. The Arduino Uno and the MSP430 (0.92) and the STM32 (0.83) are near. The Raspberry Pi Pico in MicroPython
(0.47) and micro80 (0.43) are not, and adc-xadc (0.13) and adc-pmod (0.010) are far from it.

**On 16.1**, measured in the page on 2026-12-30 (#11554): 23 of the 26 benches are at real time, the Uno, the STM32, the MSP430, the Pico and gpio-zynq
now among them. Three are not: micro80 (0.41), adc-xadc (0.18) and adc-pmod (0.020). [The figures](#the-page-on-161).

**What the audit teaches:** a figure of Node alone does not hold for the page when a generated function is large. #10520 made pong-fpga faster in Node and, in
Chrome, two times slower (#10655): Chrome refused to optimize its code, and Node did not. A change of the compiled engine has to be measured in the page.

Try it's figures in this table are the quiet computer's. In Node they are of `main` at `770f359fb` (#10560 and #10520 in it), the Zynq's of `72f6cf610`; the
page's are of the commits said in [Try it](#1-try-it), and those of 16.1 where it says so.

| What | Measured | Adequate | Cause | Issue |
|---|---|---|---|---|
| Try it, PIC24, micro:bit, Nano 33 BLE, ESP32, ESP32-C3, ESP8266 | 20.6, 3.4, 1.8, 1.7, 1.6, 1.2 × real time; in the page 1.0 | yes | | #10560, #10520 (fixed) |
| Try it, FPGA: gates, blinky, stopwatch, vga | over 20, 2.4, 1.8, 1.26 ×; in the page 1.0 (gates not measured there) | yes | | #10520 (fixed) |
| Try it, FPGA: pong | 1.58 ×; in the page 1.0, 0.4 before its fix | yes | Chrome refused to optimize its code | #10655 (fixed), #10683 |
| Try it, FPGA: isqrt | 0.91 ×; in the page 1.0 | yes | | #10520 (fixed) |
| Try it, FPGA: micro80 | 0.41 ×; in the page 0.43, 0.41 on 16.1 | no | the design's size: all the time in its own compiled code | see [proposals](#7-proposals) |
| Try it, Arduino Uno, STM32 | 1.04, 0.94 ×; in the page 0.92, 0.83; 1.0 on 16.1 | yes, on 16.1 | 1000 windows of the bench for each simulated ms | #10395 (done) |
| Try it, MSP430 | 0.59 ×; in the page 0.51, 0.92 with the fix; 1.0 on 16.1 | yes, on 16.1 | at each window every pin asked whether it is pulled, 48 % of the time | #10653 (fixed), #10395 (done) |
| Try it, Pico in MicroPython | 0.28 ×; in the page 0.24, 0.47 with the fix; 1.0 on 16.1 | yes, on 16.1 | the same, 65 % of the time | #10653 (fixed), #10395 (done) |
| Try it, adc-pmod (an SPI converter) | 0.006 ×; in the page 0.010 with the fixes, 0.020 on 16.1 | no | 49,000 windows for each ms, and every node of the circuit worked out at each change | #10571 (fixed), #10395 (done) |
| Try it, adc-xadc | 0.10 ×; in the page 0.13 with the fixes, 0.18 on 16.1 | no | the FPGA's code, and every node of the circuit worked out at each change | #10571 (fixed) in part |
| Try it, a Zynq's PS program | 0.003 to 0.03 ×; in the page uart-zynq and regs-zynq 0.03, 1.0 with the fix; gpio-zynq 1.0 too on 16.1 | yes, on 16.1 (crc-zynq not measured in the page) | the program's delay and polling loops, run turn by turn | #10589 (fixed) |
| Try it, memory over a run | +0.2 to +0.9 MB in 22 to 150 s; blinky-arduino +5.5 MB in 12 s, adc-pmod +51 MB in 0.13 s | in part | every node's inputs and every link's changes kept | #10577 (fixed) |
| Test benches | 6 ms to 0.7 s; micro80 11.7 s, vga over 12 s | in part | garbage 35 to 41 % of the time | #10578 |
| Large source, schematic, circuit | about linear; under 0.4 s but for one | yes | | |
| Project commands, 1000 files | under 2.1 s | in part | each file opened up to 3 times | #10596 (fixed) |
| The page with a large project | no long task over 135 ms | yes | | |
| Long waveform | 112 bytes and 0.9 µs for each change | yes | | |
| Page's start-up | 630 modules (limit 636), 1,188 KiB compressed | yes | | |
| Slowest test file | 807 s (limit 900) | yes | | |

## How it was measured

The computer is an Apple silicon Mac with 18 cores. Two sets of figures, each said where it is given:

- **quiet**: 2026-12-25, 05:00 to 05:56 UTC, the load average 0.83 at the start and 1.99 at the end, the measurements' own; another session ran some tests
  in the second half. One bench at a time. In Node 22, 4 s of the clock for each figure, the start and its first 40 % left out. The clock was compared
  with the CPU time run by run: never more than 1.6 % behind, but for one run of pong-fpga, repeated (gpio-zynq's CPU time was too coarse to compare).
  Rounds of one bench differ by up to 17 % (blinky-esp32c3), most by under 5 %. In the page, 8 s of its own "emulation at …× real time", read each second;
  the later set there, B, is the median of the last 6 of the 8 readings;
- **loaded**: other sessions at work, the load average between 45 and 70. CPU time of the process, one or two runs: about half the quiet
  speed, and a difference under about 10 % means nothing. The order between the rows holds.

A fix is measured in pairs, before and after in turn, with a hash of every change on every link, its time, the log, the terminals and the
lamps: the same hash is the same run. Counts (windows, nodes, commands) do not depend on the load, and are what the tests of the fixes assert.

In Node a bench runs as the page runs it, by `core/bench-host.js`'s frames, with no limit to its speed; the page holds it at real time.

To run a case again: `node --cpu-prof` on a script that makes the example's bench with `test/examples-lib.mjs`, runs it in steps
of 16 ms and reads `process.cpuUsage()`.

## 1. Try it

**Loaded**, on `main` before the fixes, 176 benches: each processor board's examples on that board, each FPGA example on one board, alone and on the bench, and the examples
of several devices. The FPGA examples on their other boards were not run.

| Board or bench | Benches | × real time | Windows for each simulated ms |
|---|---|---|---|
| PIC24 | 5 | 5.3 to 7.0 | 154 |
| micro:bit | 6 | 0.69 to 0.83 | 1000 |
| Nano 33 BLE | 6 | 0.45 to 0.63 | 1000 |
| ESP32-C3 boards | 27 | 0.40 to 0.67 | 1000 |
| ESP32-S3 boards, Nano ESP32 | 27 | 0.37 to 0.67 | 1000 |
| ESP32 DevKitC | 7 | 0.36 to 0.80 | 1000 |
| ESP8266 boards | 12 | 0.32 to 0.56 | 1000 |
| Arduino Uno | 6 | 0.30 to 0.32 | 1000 |
| STM32 boards | 24 | 0.27 to 0.33 | 1000 |
| MSP430 boards | 12 | 0.26 to 0.28 | 1016 |
| Raspberry Pi Pico, MicroPython | 6 | 0.061 to 0.067 | 1002 |
| uart-avr, uart-fpga-pic24, uart-two-fpga, uart-fpga-microbit | 4 | 0.75 to 0.90 | 154 |
| spi-avr, i2c-avr, regs-avr | 3 | 0.54 to 0.64 | 1600 to 2000 |
| uart-fpga-pico | 1 | 0.25 | 154 |
| adc-xadc | 1 | 0.06 | 1000 |
| crc-zynq, uart-zynq, regs-zynq | 3 | 0.042, 0.019, 0.019 | 1840 |
| adc-pmod | 1 | 0.003 | 49,000 |
| gpio-zynq | 1 | 0.001 | 10 |

The start of a bench costs 0.3 s (ESP32, Pico) to 5 s of CPU time (adc-xadc, the MSP430 boards, whose programs are compiled).

**Quiet**, on `72f6cf610`: gates-fpga 22, uart-zynq 0.03, gpio-zynq 0.003; the other FPGA examples are in the table below.

**The windows.** Every wire from a processor's pin to a part has a delay of 1 µs, and the bench stops every node at each of these
windows: a thousand for each millisecond, though an LED changes twice a second. PIC24's boards, with 154 windows, show what the
rest pays. The windows themselves are #10395's proposal; what was clearly wrong is the work done in a window where nothing changed:

- a circuit drove its pulled pins again, a Pico looked for its UART's TX pin, an Arduino worked out the level of its outputs (#10560).
  For 200 ms: Pico 3.3 to 2.0 s, Arduino 0.93 to 0.75, Nucleo 0.96 to 0.78, MSP430 1.29 to 1.17;
- a circuit worked out every node when one changed (#10571). adc-pmod: 6.0 to 3.5 s for 17 ms.

**The boards whose emulator runs in a Worker** (ESP32 family, micro:bit, Nano 33 BLE). On the quiet computer the bench waits for it 14 % of the time
in blinky-esp32 and 6 % in blinky-microbit, about 40 % in the Nano 33 BLE's and the ESP32-C3's, 52 % in the ESP8266's. On the loaded one it was
46 to 74 %: there the Worker is probably woken late, so these boards should lose the most on a busy computer.

**The Zynq.** Its program's delay is a loop of 20 million turns, run one by one by the C interpreter; the bench itself gives it only
about 10 commands for each ms. Those turns are now passed many at a time (#10589's first part): in the page uart-zynq and regs-zynq
went from 0.03 to 1.0, the same run by its hash. gpio-zynq, the slowest, copies a switch to an LED in a loop with no pause. The compiled engine
(`psEngine: 'arm'`), where a delay is still run turn by turn, was faster than the interpreter but not enough: uart-zynq 0.057
(interpreted 0.019), regs-zynq 0.051 (0.019), crc-zynq 0.095 (0.042), gpio-zynq 0.016 (0.001). The profiles are in #10589.

**Where Try it ends up. Quiet**, in Node, × real time, the versions in turn. Each column is a commit: **before**, `1e25aa9ad`; **#10560**, `main` at `72f6cf610`;
**#10520**, `main` at `770f359fb`, #10560 in it too; **#10571**, its fix on `main` at `91bce4417`; **#10653**, its fix over that. The first two are medians of three rounds,
the others means of two for the processor boards and medians of three for the FPGA benches.

| Bench | Before | #10560 | #10520 | **In the page**, #10520 | #10571 | #10653 | The processor's own share then | With #10395, at most about |
|---|---|---|---|---|---|---|---|---|
| PIC24 | 16.8 | 16.6 | 20.6 | 1.0 ² | 19.5 | 20.5 | 58 % | 35 |
| micro:bit | 1.35 | 2.1 | 3.4 | 1.0 ² | 3.3 | 3.4 | 9 % | far past real time |
| Nano 33 BLE | 1.00 | 1.4 | 1.80 | 1.0 ² | 1.86 | 1.87 | 52 % | 3.6 |
| ESP32 | 0.80 | 1.28 | 1.72 | 1.0 ² | 1.68 | 1.72 | 20 % | 8 |
| ESP32-C3 | 0.99 | 1.29 | 1.57 | 1.0 ² | 1.68 | 1.67 | 45 % | 3.7 |
| ESP8266 (D1 mini) | 0.94 | 1.04 | 1.20 | 0.99 to 1.0 ² | 1.31 | 1.32 | 62 % | 2.1 |
| Arduino Uno | 0.55 | 0.84 | 1.04 | 0.92 | 1.05 | 1.04 | 23 % | 4 |
| STM32 (Nucleo-F401RE) | 0.56 | 0.72 | 0.94 | 0.83 | 0.94 | 0.94 | 40 % | 2.4 |
| MSP430 (FR2433) | 0.44 | 0.52 | 0.59 | 0.51; 0.92 with #10653 | 0.60 | 1.08 | 26 % | 4 |
| Raspberry Pi Pico, MicroPython | 0.127 | 0.25 | 0.28 | 0.24; 0.47 with #10653 | 0.28 | 0.57 | 17 % | 3 |
| blinky-fpga | | 2.2 | 2.4 | 1.0 ² | 2.4 | | | |
| stopwatch-fpga | | 1.53 | 1.76 | 1.0 | 1.78 | | | |
| pong-fpga | | 1.16 | 1.58 | 0.39; 1.0 ² | 1.59 | | | |
| isqrt-fpga | | 0.69 | 0.91 | 1.0 | 0.91 | | 100 % | |
| vga-fpga | | 0.48 | 1.26 | 1.0 | 1.25 | | 100 % | |
| micro80-fpga | | 0.15 | 0.41 | 0.36; 0.43 ² | 0.41 | | 100 % | |
| adc-xadc | 0.095 | 0.098 | 0.099 | 0.11 (`72f6cf610`); 0.13 with #10571 and #10653 | 0.121 | | 67 % (its FPGA) | 0.18 |
| adc-pmod | 0.006 | 0.006 | 0.006 | 0.0054 (`72f6cf610`); 0.010 with #10571 and #10653 | 0.011 | | 3 % (its FPGA) | 0.4 |

² On `71ca22f8f`, with #10655's and #10683's corrections: the table of the page, below.

The last column is an estimate, not a measurement: the speed if only the processor's (or the FPGA's) own run were left, by the call stacks of one profile
of 4 s with all the fixes, and everything the windows cost were gone. It is the most #10395 could add without a faster processor engine; the real gain
will be less.

- #10560 is worth 1.1 to 2 times on every processor board but the PIC24, which has few windows.
- #10520 was made for the FPGAs with parts on the bench, but helps nearly every bench: the processor boards by 1.1 to 1.6 times, vga and micro80 by 2.6 to 2.8.
- #10571 changes little on blinky, whose circuit is small; it is worth 1.8 times on adc-pmod and 1.2 on adc-xadc.
- No processor board is held below real time by its own engine: with fewer windows, or cheaper ones, all of them could reach it.
- **The cost of a window** is not the same for each. Before its fix, in the Pico 65 % of the time, and in the MSP430 48 %, went to one question asked of every
  pin at each window, whether it is pulled (#10653); in the Uno 17 %, in the STM32 6 %. The fix makes the answer cheap and gives the same run, by its hash. It is
  still asked at every window: about half of the Pico's time after it.

**In the page, quiet**, the bench held at real time. Two sets: **A**, `770f359fb`, 05:00 to 05:56 UTC; **B**, the commit `71ca22f8f`, #10683's correction on `main` at
`5c93a352a`, before it was in `main`, 09:20 to 09:55 UTC, the load average 1.5 to 4.2 in the audit's own runs, two rounds of each.

| Bench | × real time | Set |
|---|---|---|
| stopwatch, traffic, clock, uart, lock, selftest; isqrt, vga | 1.0 | A; stopwatch, clock, lock and vga in B too |
| PIC24, micro:bit, Nano 33 BLE, ESP32, ESP32-C3, blinky-fpga | 1.0 | B |
| ESP8266 (D1 mini) | 0.99 to 1.0 | B |
| uart-zynq, regs-zynq | 0.027 to 0.028, 0.027 to 0.029; **1.0, 1.0** with #10589's first part | B |
| Arduino Uno | 0.92 (0.77 on `72f6cf610`) | A |
| STM32 | 0.83 (0.69) | A |
| MSP430 | 0.51 (0.45); 0.92 with #10653 | A |
| Raspberry Pi Pico | 0.24 (0.22); 0.47 with #10653 | A |
| pong | 0.39 (0.75 to 1.0 on `72f6cf610`); **1.0** | A; B |
| micro80 | 0.36 (0.15); 0.28 with #10655's first correction; **0.43** with #10683's | A; B |
| adc-xadc, adc-pmod | 0.11, 0.0054 (`72f6cf610`); 0.13, 0.010 with #10571 and #10653 | A |

Each bench starts in 0.9 to 2.2 s, and the page kept 60 frames a second in every one the audit ran. The Uno, the STM32, the MSP430 and the Pico run 10 to 20 %
slower in the page than in Node.

With Chrome's processor throttling at 4 times, pong is at 0.83 and micro80 at 0.29. The throttling does not slow the engine 4 times, so these figures stand
for no given laptop.

### The page on 16.1

Measured again on 2026-12-30, 00:52 to 01:19 UTC (#11554): `v16.1.0` (`813ab2c49`) and, in turn with it, **before**, `6b5f88c04`, the first commit of `main` with
every correction of the table above. Two rounds of each, 8 s of the page's own rate, the median of the 8 readings.

| Bench | The audit's last figure | Before, the same night | 16.1 |
|---|---|---|---|
| Arduino Uno; MSP430 | 0.92; 0.92 | 1.0; 1.0 | **1.0; 1.0** |
| STM32 | 0.83 | 1.0 | **1.0** |
| Raspberry Pi Pico, MicroPython | 0.47 | 1.0 | **1.0** |
| gpio-zynq | 0.003 (in Node, `72f6cf610`) | 0.002 | **1.0** |
| micro80 | 0.43 | 0.41 | 0.41 |
| adc-xadc | 0.13 | 0.18 | 0.18 |
| adc-pmod | 0.010 | 0.020 | 0.020 |
| PIC24, micro:bit, Nano 33 BLE, ESP32, ESP32-C3, ESP8266; blinky, stopwatch, traffic, clock, uart, lock, selftest, isqrt, vga, pong; uart-zynq, regs-zynq | 1.0 (ESP8266 0.99 to 1.0) | 1.0 | 1.0 |

- Between the two commits one bench changed, gpio-zynq, with the rest of #10589. None is slower.
- The processor boards and the two converters were already faster on the commit before than in the audit's table. #10395's part that lets a device with nothing to
  do sleep through the windows entered `main` between the two; what each change gave was not measured apart.
- The page holds a bench at real time, so 1.0 does not say how much is to spare.
- Every bench kept 60 frames a second and started in 0.9 to 2.3 s. The two rounds of a bench differ by 5 % at most.
- **The computer**, the same one, was not idle: up for 38 days, the load average 3.4 at the start and 4.1 at the end (6.0 the highest, the measurement's own part
  in it), a system process (`fseventsd`) taking a whole core all the time, another (`spotlightknowledged`) 75 % of one at the start and gone by the end, 19.1 of 20.5 GB of swap
  in use at the start, 19.0 at the end. Some runs were above a load of 4, and agree with those below it.
- Both used the `nextpnr` and `ws` packages installed for `main`, newer than theirs: Try it does not run `nextpnr`, and `ws` is the server's.

**pong-fpga in the page** (#10655, #10683). Since #10520 the compiled engine keeps all of a design's values in the registers of one function, 273 for pong. Chrome
refuses to optimize a function whose stack frame is too large, and for good; it met that limit when it replaced the function while it ran, as the
frame then holds the interpreter's registers too. Node's V8 does not refuse. The first correction held 160 values at most, which cost micro80 a quarter of its
speed; #10683's runs a design of many values in calls of 400 clock cycles, too short to be replaced midway, with all its values in registers.

**Memory.** The heap after a collection: clock-pic24 62.2 to 62.8 MB in 150 s simulated; spi-avr 67.8 to 68.7 in 22 s; uart-avr 68.8 to 69.0
in 30 s; blinky-fpga 67.8 to 68.0 in 40 s; blinky-arduino 67.7 to 73.2 in 12 s; adc-pmod 99 to 150 in 0.13 s. The last two grow because
every node keeps the inputs it was given, to save a state that Try it never saves, and every link its changes (#10577, fixed). With its fix, adc-pmod
stays at 74 to 78.

## 2. The test benches

Quiet, CPU time. Compiling and elaborating take at most 35 ms for each. Running: gates 6 ms, lock 78, selftest 80, pong 105, traffic 109, clock 208,
uart 256, stopwatch 292, isqrt 509, blinky 652, micro80 11,720 (1.65 ms simulated). vga was stopped at 12 s (20.6 ms simulated).

On the loaded computer micro80 does about 4,000 clock cycles for each second of CPU, against 20,000 to 48,000 for blinky, uart and vga. The simulator's
statements run as generators, which a prototype avoided: 17 % less for vga, 19 % for blinky, 8 % for uart, no gain that can be told for
micro80. There the memory goes to the values: a new object for each operation (#10578).

## 3. Large projects

#9842 had treated the case of a large project before. CPU time, on the loaded computer but for the last two rows, quiet:

| What | Size | Time | When the size doubles |
|---|---|---|---|
| VHDL source, compiled / elaborated | 20,000 processes | 355 / 344 ms | about 2 × |
| Verilog source, compiled / elaborated | 20,000 blocks | 327 / 179 ms | about 2 × |
| Schematic, its netlist / its HDL | 8,000 symbols | 7 / 34 ms | about 2 × |
| Schematic made from HDL, its wires tidied | 800 registers | 1.65 s | 3.1 × |
| Circuit, checked / its simulation made | 80 copies of an example's | 300 / 225 ms | about 2 × |
| Waveform, simulated and kept | 2 million changes | 1.7 s, 223 MB | 2 × |
| `project_info`, `rename_module` | 1000 files | 1.1 s each | about 2 × |
| `delete_file` | 1000 files | 2.1 s | about 2 × |

Tidying a schematic's wires is the one that grows faster than its input; at the size of a course's design it is not felt. A waveform stops
at 5 million changes, about 560 MB.

A project command reads the project again: with 400 files, a delete opens each file 3 times and asks about 12 times for its real
path: once for the version kept before the tool, and once for each of the project's two views, which share one reading with #10596's fix (1.47 to
1.30 s with 400 files, on the loaded computer). The first delete also keeps a version of the whole project.

**In the page** (Chrome with no window), quiet, two or three rounds that agree within 5 %:

| What | Time | Longest task of the main thread |
|---|---|---|
| The page opened | 0.35 s; 0.30 the second time | none over 50 ms |
| A project of 401 files opened | 0.37 s | 134 ms |
| A source of 24,009 lines opened | 0.09 s | 65 ms, then one of 129 ms |
| A key typed in it, to the next frame | 17 ms, 19 at most | one of 124 ms in the 3 s after |
| Undo, 10 times | 0.16 s | none over 50 ms |
| A schematic of 1,000 symbols, no wires, opened | 0.09 s | 53 ms |
| Try it started | 0.9 to 2.2 s | 122 ms |

On the loaded computer the page opened in 0.7 to 1.3 s and the project in 0.9 s, with no task over 200 ms.

## 4. The page's start-up

630 modules, under the limit of 636 (`scripts/boot-size.mjs`), 7,095 KiB of source. The published page loads 158 of its 908 parts at the
start: 3,571 KiB, 1,188 KiB compressed. Six modules are left before the limit, so the next features have to load what they add when it is used.

## 5. The repository's tests

From `test/timings.json`: 3071 files, 98,497 s in all. None is over the 15 minutes of the rule. The nearest:

| Test file | Seconds |
|---|---|
| examples-nextpnr-s6-pack-atlys-clock | 807 |
| examples-s6-sim-atlys-2 | 754 |
| examples-nextpnr-s6-pack-atlys | 734 |
| open-flow-features | 717 |
| xc7-netlist | 714 |
| schbeautify-sheet-micro80-columns | 702 |
| synth-goal | 700 |

One test depends on the computer's speed: "#8523 the host: a run with a budget of 1 ms" failed 3 times in 25 on an unchanged `main` (#10576, fixed).

## 6. Not measured

- In a browser: a schematic of many wires, a circuit of many parts and a waveform of millions of changes, drawn and moved.
- Try it for many minutes of the clock; the FPGA examples on every board.
- A real board beside its simulation.

## 7. Proposals

For the maintainer to decide:

1. **The simulator's statements without generators** (#10578): 8 to 19 % on three of the four benches measured, for a second way of running them.
2. **A faster engine for large FPGA designs** (micro80): there the time is the design's own compiled code, so nothing in the bench helps.
   What it would take: only the processes whose inputs changed evaluated at each clock edge, or the model compiled to WebAssembly. micro80 needs
   2.3 times in the page. Neither was tried.

Decided then, and done since (the figures of 16.1 are [above](#the-page-on-161)):

- **Longer windows while the bench is quiet** (#10395): a device with nothing to do sleeps through the scheduler's windows. In the page every processor
  board measured is at real time.
- **The rest of a Zynq's loops** (#10589): the delays in the compiled engine, and the loops that poll a register or a switch. gpio-zynq is at real time.
