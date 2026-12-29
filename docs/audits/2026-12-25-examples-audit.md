# Audit of the examples on every board (25 December 2026)

Whether each example New Project offers works on each board it is offered for, as a student with that board sees it.
It was made by running the examples in Silinx's Board Emulator and bench, not by reading them, and no real board was
used.

The marks are of `main` at `caae2a9d2`, but for two boards run again on later code, with their corrections: the Arduino Nano
(#10449) and the Arduino Leonardo (#10917). The audit's first runs, on earlier commits, found what has been corrected since: the summary
says it.

Contents:

- [Sumário executivo](#sumário-executivo)
- [Executive summary](#executive-summary)
- [1. How it was checked](#1-how-it-was-checked)
- [2. The FPGA boards](#2-the-fpga-boards)
- [3. The processor boards](#3-the-processor-boards)
- [4. Parts proposed](#4-parts-proposed)
- [5. What was not checked](#5-what-was-not-checked)

---

## Sumário executivo

**Veredicto.** Nas placas FPGA, 478 dos 744 pares de exemplo e placa funcionam por completo e 246 funcionam com menos
(menos LEDs, sem mostrador ou com menos interruptores). Em 19 não se vê nada: são todos o `vga-fpga`, em placas sem
conector VGA ou, na Pano Logic G1, sem as cores dele. Um está errado: o `vga-fpga` na CrossLink-NX com VGA, cujo relógio
é lento demais para uma imagem, e o Novo Projeto di-lo. A auditoria encontrou três causas de erro, todas corrigidas:

1. **Botões do conector com o nível trocado** (9 pares: DE10-Lite, DE10-Nano e DE0-Nano): #10608.
2. **`vga-fpga` sem imagem com relógios de 10 e 12 MHz** (8 pares): o exemplo faz o relógio com o PLL ou o DCM da placa,
   em sete; na CrossLink-NX não (#10609).
3. **iCEBreaker com VGA: um interruptor lido como ligado em repouso** (5 pares): #10607.

Nas placas de processador, os 169 pares funcionam por completo. Doze só com uma correção encontrada nesta auditoria: os seis da
Arduino Nano, que ficavam às escuras (#10449), e os seis da Arduino Leonardo, com o mostrador apagado e um curto-circuito
ao premir BTN0 (#10917).

---

## Executive summary

**Verdict.** On the FPGA boards, 478 of the 744 pairs of an example and a board work in full and 246 work reduced (fewer
LEDs, no display, or fewer switches). 19 show nothing, all of them `vga-fpga`, on a board with no VGA connector or, on the
Pano Logic G1, none of its colours. One is wrong: `vga-fpga` on the CrossLink-NX + VGA, whose clock is too slow for a
picture; New Project says so. The audit found three causes of wrong pairs, all corrected:

| Cause | Pairs | State |
|---|---|---|
| Buttons on a header pressed at the wrong level (DE10-Lite, DE10-Nano, DE0-Nano: `clock`, `lock`, `selftest`) | 9 | corrected, #10608: all nine work |
| `vga-fpga` gives no picture from a 10 or 12 MHz clock | 8 | corrected on seven, #10609: the FPGA's PLL or DCM makes the pixels' clock; the CrossLink-NX + VGA is left as it is, and said |
| iCEBreaker + VGA: a switch on an active-low button reads on at rest | 5 | corrected, #10607 |

On the processor boards, all 169 pairs work in full, twelve of them only with a correction of what this audit met: the Arduino
Nano's six, which stayed dark (#10449), and the Arduino Leonardo's six, their display dark and a short circuit when BTN0 is
pressed (#10917).

---

## 1. How it was checked

Each pair was made as New Project makes it, on the board alone or with the parts New Project puts on its bench. Try it
then ran the design, pressed its buttons, moved its switches, and compared what the board showed with what the example
promises: the LEDs that move and their order, the digits read from the display, the serial text, the picture's lines and
frames, and the speed a person sees. The warnings were kept too.

A pair has one of four marks:

- **●** works in full;
- **◐** works reduced: the board has no part for some of the example's ports, and the rest does what it should;
- **○** shows nothing;
- **✕** wrong: it does something else than it promises.

The mark is about behaviour in the emulator, not about the build. The Spartan-3E Starter Kit showed the difference: its
examples ran reduced, but the Silinx toolchain refused to build 11 of the 12, because some of their ports had no pin. With
its headers in its description (#8997) all twelve build and work in full.

## 2. The FPGA boards

The 62 boards and the 12 examples. A board's last column says what the examples together ask for and it has not; one
example may need only part of it.

| Board | gates | traffic | blinky | pong | stopwatch | clock | vga | isqrt | uart | micro80 | lock | selftest | What it lacks |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|
| `s3e-starter` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing, with the display and switches 4–7 on its headers |
| `basys2` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `nexys2` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `panologic-g1` | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ○ | ◐ | ◐ | ◐ | ◐ | ◐ | LEDs 3–7; buttons 1–3; switches 0–7; the display; serial; the VGA colours |
| `nexys3` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `atlys` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `mimas-v2` | ● | ● | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ● | ◐ | ◐ | the fourth digit |
| `edge-spartan6` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `cmod-s6` | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ○ | ◐ | ◐ | ◐ | ◐ | ◐ | LEDs 4–7; buttons 2–3; switches 0–7; the display; serial; a VGA connector |
| `s3a-starter` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `s3-starter` | ● | ● | ● | ● | ● | ● | ◐ | ● | ● | ● | ● | ● | VGA colours past 1 bit each |
| `papilio-one` | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ○ | ◐ | ◐ | ◐ | ◐ | ◐ | LEDs 0–7; buttons 0–3; switches 0–7; the display; a VGA connector |
| `elbert-v2` | ● | ● | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ● | ◐ | ◐ | the fourth digit |
| `basys3` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `nexys-a7` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `arty-a7` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `cmod-a7` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `arty-s7` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `zybo-z7` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `arty-z7` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `pynq-z1` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `pynq-z2` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `cora-z7` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `boolean` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `urbana` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `icebreaker` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ○ | ◐ | ◐ | ◐ | ◐ | ◐ | LEDs 5–7; buttons 3; switches 4–7; a VGA connector |
| `icebreaker-vga` | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | LEDs 5–7; buttons 3; switches 1–7; the display |
| `icestick` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ○ | ● | ◐ | ◐ | ◐ | ◐ | LEDs 5–7; a VGA connector |
| `icestick-vga` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | LEDs 5–7; the display |
| `upduino` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ○ | ◐ | ◐ | ◐ | ◐ | ◐ | the display; a VGA connector |
| `ulx3s` | ● | ● | ● | ● | ● | ● | ○ | ◐ | ● | ◐ | ● | ◐ | switches 4–7; a VGA connector |
| `ulx3s-vga` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | switches 4–7; the display |
| `orangecrab` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ○ | ◐ | ◐ | ◐ | ◐ | ◐ | LEDs 3–7; buttons 2–3; switches 4–7; serial; a VGA connector |
| `orangecrab-vga` | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | LEDs 3–7; switches 1–7; the display; serial |
| `colorlight-i5` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `step-mxo2` | ● | ● | ● | ● | ● | ● | ○ | ◐ | ● | ◐ | ● | ◐ | switches 4–7; a VGA connector |
| `step-mxo2-vga` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | switches 4–7; the display |
| `machxo3-sk` | ● | ● | ● | ● | ● | ● | ○ | ● | ● | ● | ● | ● | a VGA connector |
| `machxo3-sk-vga` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | the display |
| `crosslink-nx-evn` | ● | ● | ● | ● | ● | ● | ○ | ● | ● | ● | ● | ● | a VGA connector |
| `crosslink-nx-evn-vga` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ✕ | ◐ | ◐ | ◐ | ◐ | ◐ | the display |
| `certus-nx-versa` | ● | ● | ● | ● | ● | ● | ○ | ● | ● | ● | ● | ● | a VGA connector |
| `certus-nx-versa-vga` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | the display |
| `tangnano9k` | ● | ● | ● | ● | ● | ● | ○ | ● | ● | ● | ● | ● | a VGA connector |
| `tangnano9k-vga` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | the display |
| `tangnano20k` | ● | ● | ● | ● | ● | ● | ○ | ● | ● | ● | ● | ● | a VGA connector |
| `tangprimer20k` | ● | ● | ● | ● | ● | ● | ○ | ● | ● | ● | ● | ● | a VGA connector |
| `tangprimer20k-vga` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | the display |
| `tangprimer25k` | ● | ● | ● | ● | ● | ● | ○ | ● | ● | ● | ● | ● | a VGA connector |
| `tangprimer25k-vga` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | the display |
| `tangnano4k` | ● | ● | ● | ● | ● | ● | ○ | ◐ | ◐ | ◐ | ● | ◐ | switches 4–7; serial; a VGA connector |
| `tangnano4k-vga` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | switches 4–7; the display; serial |
| `tangnano1k` | ● | ● | ● | ● | ● | ● | ○ | ◐ | ◐ | ◐ | ● | ◐ | switches 4–7; serial; a VGA connector |
| `tangnano1k-vga` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | LEDs 3–7; switches 4–7; the display; serial |
| `gatemate-evb` | ● | ● | ● | ● | ● | ● | ○ | ● | ● | ● | ● | ● | a VGA connector |
| `gatemate-evb-vga` | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | the display |
| `de10-lite` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `de0-cv` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `de1-soc` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `de10-nano` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `de0-nano` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |
| `de2-115` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | nothing |

**The Tang Primer 20K Dock's switches.** Its 20 pairs that read the board's own DIP switch are ● here and expected to be wrong on
the board. By Sipeed's schematics a switch that is on reads 1; Silinx's description says 0, so the examples would read each
switch reversed (#9770). The emulator follows the description and cannot show it. They are all the examples but `gates-fpga`
and `uart-fpga`, on the board with and without the VGA connector.

**The Spartan-3E Starter Kit's `vga-fpga`.** Its connector has one bit for each colour, and the example drives each colour
fully on or off, so the picture is the whole one.

**`vga-fpga` through a connector.** On boards such as the Arty A7, the Arty Z7 or the Cora Z7 its picture comes out on the
Pmods, for a VGA adapter the user has. It is ● here, because the picture is right there; New Project says that the example
shows nothing on the board alone. It says so no longer on the boards chosen with their VGA
("+ VGA", #10891).

**The Pano Logic G1's `vga-fpga`.** Its description has the connector's synchronism and not its colours, so the picture is
black. New Project says which ports have no pin.

**The display of three digits.** The Mimas V2 and the Elbert V2 have three digits, and the examples use four: they are
marked reduced where the fourth digit matters.

**`vga-fpga`'s frame rate.** Five boards give a picture away from 60 Hz: 57.1 Hz on the OrangeCrab + VGA and 64.3 Hz on the
Tang boards + VGA with a 27 MHz clock. All were counted as working; whether a given monitor takes them was not tried.
Since #11068 their PLL makes the pixels' 25.2 MHz, a picture of 60 Hz; the Tang Nano 4K + VGA alone keeps 64.3 Hz (its PLL, the PLLVR, is not in Silinx's
gowin_pack).

**The boards with no build here.** The Silinx toolchain does not implement the devices of six boards: the Cmod S6, the
Papilio One, the Spartan-3 and Spartan-3A Starter Kits, the Elbert V2 and the Pano Logic G1. Their 72 pairs were only simulated.

## 3. The processor boards

New Project offers 169 pairs on 29 boards, and all work in full, the Arduino Nano's and the Leonardo's with their
corrections. With them, no run gave a warning.

| Board | Pairs run | Result |
|---|---|---|
| Arduino Uno, Uno R4 Minima, Mega 2560, Nano 33 BLE Rev2 | 6 of 6 each | all work |
| Arduino Nano | 6 of 6 | all work with the correction of #10449; none did before |
| Arduino Leonardo | 6 of 6 | all work with the correction of #10917; none did without it, on `7cb2d2ce9` |
| Raspberry Pi Pico, Pico W, Pico 2, Pico 2 W | 6 of 6 each | all work |
| ESP32 DevKitC, ESP32-C3-DevKitM-1, ESP32-S3-DevKitC-1, XIAO ESP32C3, XIAO ESP32S3, ESP32-C3 SuperMini, Arduino Nano ESP32 | 6 of 6 each | all work |
| LOLIN D1 mini, NodeMCU DevKit v1.0 | 6 of 6 each | all work |
| Nucleo-F401RE, Nucleo-F446RE, Blue Pill, Black Pill | 6 of 6 each | all work |
| MSP-EXP430G2ET, MSP-EXP430FR2433 | 6 of 6 each | all work |
| Explorer 16/32, PICDEM 2 Plus, PICDEM 4 | 5, 5 and 3: all they have | all work, by their own tests |
| BBC micro:bit v2 | 6 of 6 | all work, by its own tests |

The last four boards were not run as the others: the audit's checks do not read their benches, and the examples' own tests
press their buttons and read their LEDs and displays. These tests were run for the audit, and pass.

**Two marks of the first runs were the checks', not the examples'.** `blinky` seemed a step late on the Uno and the Picos:
its steps come every 0.4 s or a little more, from when the program starts, and a check fell on the edge of one. `uart`
on the boards in MicroPython that read a line shows the line's end typed after `Hi`, as their console does.

**The Arduino Leonardo.** Its header's SDA and SCL were simulated as the Uno's A4 and A5, and on a Leonardo they are D2 and
D3. So A4, a line of the display, was joined to D2, which is BTN0's: the display stayed dark, and pressing BTN0 gave a short
circuit. It came with the commit `8985a636c`, which the audit's first run of `blinky` there, that passed, did not have. The
six were run again on the correction's commit (`1e3de51d5`), before it was merged. The Mega 2560 had the same fault, which
its six examples do not show. The board was also slow to simulate, corrected too (#10759).

**The Arduino Nano.** New Project made the Uno's example on it by changing the board's type alone. The wires kept the places
of the Uno's pins, which are other pins on a Nano, and nothing said so. The correction puts each wire on the Nano's pin of
the same name, and the six pass with it. A project made before it stays dark: the example must be made again.

## 4. Parts proposed

The maintainer's rule (2026-12-25): where a board lacks what an example uses, parts are added on its free header pins, on
the bench, as far as that restores the example. Pins come from the maker's own document, the board's own parts are used
first, and no pin is shared with something the example uses. These are proposals until their pull requests; the tables above
are the boards' as they were audited:

| Part | Pins | Boards | Issue |
|---|---|---|---|
| A four-digit display | 12 | the boards "+ VGA" with that many free, the UPduino | #10933 |
| Switches 4–7, the serial port | 4 and 2 | ULX3S, STEP-MXO2, Tang Nano 4K, and the Tang Nano 1K where its pins allow | #10932 |
| The missing LEDs and buttons | up to 7 | iCEstick, iCEBreaker, OrangeCrab, as their free pins allow | #10934 |
| Everything | up to 48 | the Papilio One, which has no part of its own | #10935 |
| A VGA connector | 10 | UPduino, Tang Nano 20K, Papilio One: the three have it since | #10936 |

**Added since (#10932).** Switches 4–7 on the ULX3S and the ULX3S + VGA, switches 4–7 and the serial port on the Tang Nano 1K +
VGA, the serial port on the Tang Nano 4K + VGA, on pins that no other part has. `isqrt`, `micro80` and `selftest` have all they
use on the ULX3S; the boards + VGA still lack the display. Not tried on a real board.

**Added since (#10933).** The four-digit display on three boards + VGA, and every example has all its ports there: the Tang Nano 9K,
the Tang Primer 25K and the CrossLink-NX. Not tried on a real board. What the makers' documents say of the twelve pins:

- **CrossLink-NX + VGA** (Lattice's FPGA-EB-02028, 1.7): PMOD2's 3, 4, 7 to 10 and JP5's 26, 35 to 38, 40; nothing else is on them. Bank 7
  is fixed at 3.3 V, banks 0 and 6 are at 3.3 V by their jumpers' default.
- **Tang Nano 9K + VGA** (Sipeed's pinout diagram): 3.3 V. No twelve pins there are free of a connector: 70 to 75 are the HDMI's data
  lines, 70 to 76, 31, 32, 48 and 49 the two LCD connectors', 37 the memory card's. The connectors and the slot stay empty.
- **Tang Primer 25K + VGA** (Sipeed's `pmod_led.cst`, LiteX's file): J3's 7 to 10 and 15 to 22, at 3.3 V; an SDRAM module on J3 has the same
  pins. Sipeed's schematic was not read, so what else is wired to them is not confirmed.

The other boards + VGA are left without a display, their pins too few for its twelve (free ones, by the board's description): the
Tang Nano 4K 10, the ULX3S and the STEP-MXO2 8 each, the OrangeCrab 5, the iCEstick and the MachXO3LF Starter Kit 2 each, the Tang Nano 1K 1,
the iCEBreaker, the Certus-NX Versa, the Tang Primer 20K and the GateMate EVB none. The UPduino is below.

**The UPduino v3 (#10933).** It has the whole display, and every example but `vga` builds. This audit first counted 11 free header pins there, one short of the
point's. That count was wrong: it was made on the board's description, whose header has a place for LD0 to LD2, and the examples have
those three on the board's RGB LED (#9792). J2's 11, 12 and 13 are free in every example with a display, so 14 pins at least are. The segments and
digits are on the 11; the point is on J2's 11, there only while the design leaves it free, as in the next paragraph. The pins are those of the maker's
constraints file and board drawing, already in the board's description. Not tried on a real board.

**Added since (#10934), on free pins.** LEDs 3–7 on the OrangeCrab + VGA: the Feather header's 1, 6, 5, SCL and SDA, after its RGB LED's
three. Every example has its LEDs there; `stopwatch` lacks the display alone. By the maker's schematic and pinout (r0.2, r0.2.1): banks 0, 1
and 8 are noted 3.3 V, no resistor is on SCL or SDA and nothing else is on the five nets. Which supply pin feeds bank 8 (pin 1) was read from
the note alone. An I²C FeatherWing on SCL and SDA would see the LEDs' levels as a bus and could pull SDA against the FPGA: none with them.
Not tried on a real board.

**Added since (#9792).** The board's own LEDs are the examples' first on the Tang Nano 4K, the Tang Nano 1K and the Tang Primer 25K, with
and without VGA, so that every example but `vga` shows something there with no part wired. The 4K's point and the 1K's AN0 to AN2 are on
the header pins this frees. Not tried on a real board: that a design lights the 25K Dock's READY and DONE is not verified.

**On pins another part has (#10932).** Switches 4–7 on the STEP-MXO2 (with and without VGA), the Tang Nano 1K and the Tang Nano 4K, and the
serial port on the Tang Nano 1K, are there only while the design leaves those pins free. Six pairs then have all they use:
`isqrt`, `micro80` and `selftest` on the STEP-MXO2, `isqrt` and `uart` on the Tang Nano 1K, `isqrt` on the Tang Nano 4K. `micro80` and
`selftest` stay reduced on the two Tang Nanos: they use the eight LEDs too. Not tried on a real board.

**On pins another part has (#10934).** The same rule on three more boards. Four pairs then have all they use:

| Board | Part | Pins (whose) | Complete, before → after | Now all they use |
|---|---|---|---|---|
| iCEBreaker | LEDs 5–7 | P1B2–P1B4 (switches 1–3) | 1 → 2 | `uart` |
| OrangeCrab | serial port; buttons 2–3 | 0, 1 (the header's LEDs) | 1 → 3 | `traffic`, `isqrt` |
| | LEDs 3–7 | MISO, 0, 1, 5, SCL (button 1, LEDs, switches 2–3) | | |
| | switches 4–7 | MISO, 0, 1, SDA (buttons, LEDs) | | |
| OrangeCrab + VGA | switches 1–3 | 6, 5, SCL (LEDs 4–6) | 1 → 2 | `gates` |

`stopwatch` gains its LEDs on the iCEBreaker; `pong`, `stopwatch`, `clock`, `lock` and `selftest` their buttons, `uart` its serial port and `micro80`
its switches on the OrangeCrab, where they still lack LEDs 3–7. Not tried on a real board. What the makers' documents say:

- **iCEBreaker** (1BitSquared's schematic, V1.0e): the three pins are the FPGA's 38, 34 and 31, of bank 0, at 3.3 V by the bridge J19, with 33 Ω in series
  and nothing else on them. Button 3 on P1B4 is left out: active high as the board's others, it would float with nothing wired, an iCE40 having no pull-down.
- **OrangeCrab** (its schematic and pinout, r0.2 and r0.2.1): 0, 1 and MISO are in bank 8, 5 and SDA in bank 0, 6 and SCL in bank 1, all noted 3.3 V; no resistor on
  them, SDA and SCL included, and nothing else on their nets. An LED there is an output: on MISO it would fight a selected FeatherWing's, on SCL and SDA an I²C one
  would take it for a bus, and could pull SDA against it. None is plugged in with them.
- **iCEstick**: left as it was. LEDs 5–7 on J1's 8 to 10 (switches 5–7) would complete seven examples, but Lattice's guide could not be read (its page asks for a sign-in), so
  the pins' voltage and what else is on them are not confirmed.

**Added since (#10935).** The Papilio One: every example has every port on a pin, on the wings' 48, given as the Spartan-3E Starter Kit's
headers are, in the order of the design's ports. The pins are those of Gadget Factory's constraints file, already in the board's description; so is their use as
I/O at 3.3 V, which is assumed: a reseller's wiki says that jumpers set each bank to 1.2, 2.5 or 3.3 V, and no document read says how they come. No
schematic of the board was found, so what else is on these pins is not confirmed; by Xilinx's table of the package, none is an input only.
A part is on another pin from one example to the next, which the guide and the board's Part info say. `vga` has its pins, and no connector on the bench yet
(#10936). ISE 14.7 builds `blinky` with no warning and `selftest` with its one known warning (Xst:2677 on `mode_3`, #8431), every port on the pin of the
constraints file and the 32 MHz clock met (8.2 and 7.7 ns of 31.25); the other examples were not built with it. It takes each pin as LVCMOS25, its default, since
the file gives no I/O standard, as every Spartan board's here (#10539). Not tried on a real board.

**Added since (#10936, #11055).** The Papilio One + VGA: a VGA connector on wing B's B0 to B9, which leaves 38 pins, so every example has every port on a pin there
too. The ten pins are those of Gadget Factory's own LogicStart MegaWing, from its Papilio-Schematic-Library (`LogicStart_MegaWing_Pinout.vhd` for the wing's
pins, `papilio_one.ucf` for the package's). `vga` ran 27 % too fast on the board's 32 MHz clock (76 Hz): the FPGA's DCM makes 25.143 MHz now.
ISE 14.7 builds `vga` there with no warning and its timing met (one DCM of the four; the pixels' clock 39.773 ns asked, 9.159 ns needed) and `selftest` with the one
warning known, Xst:2677 on `mode_3` (#8431), every port of both on its pin. Not tried on a real board.

**Added since (#10936).** The UPduino v3 + VGA and the Tang Nano 20K + VGA: `vga` builds on both with no warning, its clock met. On the UPduino the connector is on
ten of the display's eleven pins (J2's 19–24 and J3's 9–12: 34, 43, 36, 42, 38, 28, 12, 21, 13, 19), which by the maker's constraints file nothing else on the board has;
the FPGA's PLL makes the pixels' 25.125 MHz. On the Tang Nano 20K it is on J6's 1–5 and 8–10 and on J5's 5 and 6 (73, 74, 75, 85, 77, 27, 28, 25, 42, 41). Only nine header
pins were free, so the header's LEDs 0–5 are not on this board: its LEDs are the board's own six, then LEDs 6 and 7. By Sipeed's LCD example 77, 27, 28, 42 and 41
are the LCD connector's, and by LiteX's board file 85 is the memory card's and 25 the HDMI's CEC: all three stay empty. Its PLL makes the pixels' 25.2 MHz, as on the
other Tang boards of a 27 MHz clock (#11068). Neither board + VGA has the display. Not tried on a real board.

**The two Tang Nanos do not build an example with a port that has no pin.** nextpnr's Gowin tool places none, and the build
stops with an error. The marks ◐ there are the emulator's alone.

Four boards have no pin for a part: the Mimas V2 and the Elbert V2, whose three digits are their own, and the iCEBreaker + VGA and
the GateMate EVB + VGA, with no free pin.

## 5. What was not checked

- **A real board.** Everything here is the emulator's.
- **The builds, pair by pair.** Only samples were built; the examples' own tests build the pairs of the toolchain's boards.
- **ISE, Vivado and Quartus.** None was run.
- **On the processor boards, the alarm of `lock` at the third wrong code.** It comes after the 10 s a Try it run can last;
  the longer wait after the second wrong code is checked instead.
