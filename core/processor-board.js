// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A single device project for a processor board alone (roadmap #5753, its phase 3 #5756): an Arduino (Uno, Nano, Pro Mini, Mega 2560, Leonardo, SparkFun's Pro Micro), the Explorer
// 16/32 (PIC24), a Raspberry Pi Pico (W), an ESP32 or a BBC micro:bit (#6646), its firmware built, emulated and programmed as a System's node is
// (core/bench-*.js), with nothing else in the project. Its System that one microcontroller node, read from its bench
// (bench.circ.json, holding the board's part alone till Add Bench, #6539; no System document since #7735: the machinery's,
// Implement's Build and Program, Emulate Node, the MCP's simulate, read it there) with its board named in silinx.json's
// `board`, which no other multi-device project has (theirs is null): that makes it a single device project (its bench
// holding it alone, core/project-devices.js oneDevice), its Design pane's top row the board (web/js/design-bench.js), no System row.
// It starts with a starter program, a template that is the user's from then on (#7735, #7189 §5 as amended), that blinks the board's LED (the micro:bit's beats a heart on its display; the PIC24's a C program, built by Silinx's XC16, #7896;
// an STM32 board's a main.c, its .hex built by its Build, #6647; an MSP430 LaunchPad's too, #6648).
// Isomorphic module (browser + Node).
import { MCU_BOARDS, boardKind, mcuBoard, mcuType, newSystem, writeSystem, BENCH_PATH } from './bench-doc.js';
import { DEVICE_CLASSES, outsideCompiler } from './device-classes.js';
import { addNode } from './bench-edit.js';
import { withBenchDevices } from './bench-shape.js';
import { systemOnBench } from './project-devices.js';
import { BOARD_SUFFIX } from './examples.js';
import { migrateToBench } from './bench-migrate.js';
import { partLanguage } from './device-languages.js';
import { partDef } from './circuit-parts.js';
import { builtFirmwarePath } from './bench-layout.js';

/** The processor boards a single device project can have: the microcontrollers' (core/bench-doc.js MCU_BOARDS). */
export const PROCESSOR_BOARDS = MCU_BOARDS;
/** The types of board a single device project chooses first (New Project's Board Type): the FPGA boards, then each processor's
 *  (its `type`, else its `arch`, core/bench-doc.js MCU_BOARDS' mcuType: the Pico 2's the Pico's, #6644), its label the
 *  family a student knows it by (core/device-classes.js `type`). */
export const BOARD_TYPES = [{ id: 'fpga', label: DEVICE_CLASSES.fpga.name }, ...Object.entries(DEVICE_CLASSES.mcu.subs).filter(([, r]) => r.type).map(([id, r]) => ({ id, label: r.type }))];
/** The type of the board `id` (BOARD_TYPES' id): a processor board's, else FPGA. */
export const boardType = id => mcuType(mcuBoard(id)) ?? 'fpga';
/** The processor boards of the type `type`. */
export const boardsOfType = type => MCU_BOARDS.filter(b => mcuType(b) === type);
/** Whether a processor board's examples, wired to the board `from`'s pins, run on the board `to` of its type (#6645): its
 *  own; another's, neither board with examples of its own (BOARD_SUFFIX: an Uno R4's C is its RA4M1's, #10124), when every pin of `from` is one of `to`'s (an
 *  Uno's on the Nano, a Pico's on the Pico W and the Pico 2, #6644; not the ESP32 DevKitC's on the C3's or the S3's DevKit,
 *  nor theirs on it). A Pico's GP25, its LED's alone, is on no header: no example is wired to it, and a W has none (#9711). */
export const examplesFit = (from, to) => {
  const a = mcuBoard(from), b = mcuBoard(to);
  return !!a && !!b && mcuType(a) === mcuType(b) && (from === to || (!BOARD_SUFFIX[from] && !BOARD_SUFFIX[to] && a.pins.every(p => p === 'GP25' || b.pins.includes(p))));
};
/** Whether `id` is a processor board's. */
export const isProcessorBoard = id => !!mcuBoard(id);
/** A single device project's System's processor node: its node on a processor board (its board's capability, not its kind's
 *  name, #6051, #6086), or undefined. */
export const processorNodeOf = sys => sys?.nodes?.find(n => isProcessorBoard(n.board));
/** The processor board of a single device project for one (its silinx.json), or null. */
export const processorBoardOf = pj => (systemOnBench(pj) && mcuBoard(pj?.board) ? pj.board : null);
/** Whether a project (its silinx.json) is a multi-device one: of a System's profile, not a processor board's single device
 *  project (whose embedded profile is a System's too, #7631: Open Project, list_projects and project_info said so). */
export const isMultiDevice = pj => systemOnBench(pj) && !processorBoardOf(pj);

// its node's id: the board's short name
const NODE_ID = { 'arduino-uno': 'uno', 'arduino-nano': 'nano', 'arduino-mega': 'mega', 'arduino-leonardo': 'leonardo', 'arduino-pro-mini': 'mini', 'arduino-pro-mini-3v3': 'mini', 'pro-micro': 'micro', 'pro-micro-3v3': 'micro', 'explorer-1632': 'pic', 'explorer-1632-dspic33': 'dspic', 'explorer-1632-pic32': 'pic32', picdem2plus: 'pic16', picdem4: 'picdem4', pico: 'pico', 'pico-w': 'picow', pico2: 'pico2', 'pico2-w': 'pico2w', 'esp32-devkitc': 'esp32', 'esp32-c3-devkitm': 'esp32c3', 'esp32-s3-devkitc': 'esp32s3', 'xiao-esp32c3': 'xiaoc3', 'xiao-esp32s3': 'xiaos3', 'esp32c3-supermini': 'supermini', 'nano-esp32': 'nanoesp32', 'd1-mini': 'd1mini', 'nodemcu-v1': 'nodemcu', 'nano-33-ble': 'nano33ble', 'microbit-v2': 'microbit', 'nucleo-f401re': 'nucleo', 'nucleo-f446re': 'nucleof446', bluepill: 'bluepill', blackpill: 'blackpill', 'uno-r4-minima': 'unor4', 'uno-r4-wifi': 'unor4wifi', 'msp-exp430g2et': 'g2et', 'msp-exp430fr2433': 'fr2433' };
/** The node's id of the processor board `id`. */
export const processorNodeId = id => NODE_ID[id] ?? 'mcu';

// the starters: an AVR's LED L (D13, PB5) toggled every quarter second, assembled (its .hex the .asm's, as avra makes it)
const AVR_ASM = `; blink.asm: the starter firmware of an Arduino's project (an ATmega328P at 16 MHz): its LED L (D13, PB5) on and
; off about every quarter second. Its .hex is made from it (avra blink.asm), or write a sketch and Build it.
    ldi r16, 0x20          ; DDRB: D13 an output
    out 0x04, r16
    ldi r18, 0
loop:
    eor r18, r16           ; D13 toggled
    out 0x05, r18          ; PORTB
    ldi r20, 21            ; about 4 million cycles: 21 x 256 x 256 x 3
outer:
    ldi r21, 0
middle:
    ldi r22, 0
inner:
    dec r22
    brne inner
    dec r21
    brne middle
    dec r20
    brne outer
    rjmp loop
`;
// (a Mega 2560's, #10121: its D13 is PB7)
const AVR_MEGA_ASM = AVR_ASM.replace('ATmega328P', 'ATmega2560').replace('PB5', 'PB7').replace('0x20 ', '0x80 ');
// (a Leonardo's: its D13 is PC7)
const AVR_LEONARDO_ASM = AVR_ASM.replace('ATmega328P', 'ATmega32U4').replace('PB5', 'PC7').replace('0x20 ', '0x80 ').replace('DDRB', 'DDRC').replace('0x04', '0x07').replace('0x05', '0x08').replace('PORTB', 'PORTC');
// (a Pro Micro's, #10121: it has no LED on D13: its RX LED, D17, PB0, lit at 0)
const AVR_PRO_MICRO_ASM = AVR_ASM.replace('ATmega328P', 'ATmega32U4').replace('LED L (D13, PB5)', 'RX LED (D17, PB0, lit at 0)').replace('0x20 ', '0x01 ').replaceAll('D13', 'D17');
// (a Pro Mini's and a Pro Micro's at 3.3 V, #10430: the same time at 8 MHz)
const at8MHz = (asm) => asm.replace('16 MHz', '8 MHz').replace('ldi r20, 21            ; about 4 million cycles: 21 x', 'ldi r20, 10            ; about 2 million cycles: 10 x');
const AVR_ASMS = { 'arduino-pro-mini-3v3': at8MHz(AVR_ASM), 'arduino-mega': AVR_MEGA_ASM, 'arduino-leonardo': AVR_LEONARDO_ASM, 'pro-micro': AVR_PRO_MICRO_ASM, 'pro-micro-3v3': at8MHz(AVR_PRO_MICRO_ASM) };
/** The AVR starter's program, as an Intel HEX: what its build makes of AVR_ASM (test/processor-board.test.js assembles it
 *  and runs it; none shipped, #7787). */
export const AVR_BLINK_HEX = ':1000000000E204B920E0202725B945E150E060E096\n:0E0010006A95F1F75A95D9F74A95C1F7F4CFE2\n:00000001FF\n';
const MICROPYTHON = (board, pin) => `# main.py: the starter program of ${/^[AE]/.test(board) ? 'an' : 'a'} ${board}'s project (MicroPython): its LED on and off every half second.
from machine import Pin
import time

led = Pin(${pin}, Pin.OUT)
while True:
    led.toggle()
    time.sleep(0.5)
`;
// (for a Pin with no toggle(): its level kept by the program)
const keptLevel = (py) => py.replace(/(led = Pin\(.*\)\n)/, '$1on = False\n').replace('    led.toggle()\n', '    on = not on\n    led.value(on)\n');
// (a micro:bit's, #6646: its display's heart beating, as the micro:bit's own first program)
const MICROBIT = `# main.py: the starter program of a BBC micro:bit v2's project (MicroPython): a heart that beats on its display.
from microbit import *

while True:
    display.show(Image.HEART)
    sleep(500)
    display.show(Image.HEART_SMALL)
    sleep(500)
`;
// (the boards' starters that are no blinking LED's, by their architecture: their main.py and what it does)
const OWN_STARTERS = { nrf52: { text: MICROBIT, does: 'beats a heart on its display' } };
const CIRCUITPYTHON = (name) => `# code.py: the starter program of a ${name}'s project (CircuitPython): its LED on and off every half second.
import board
import digitalio
import time

led = digitalio.DigitalInOut(board.LED)
led.direction = digitalio.Direction.OUTPUT
while True:
    led.value = not led.value
    time.sleep(0.5)
`;

// an STM32 board's starter (#6647): its LED blinked every half second by SysTick, at the clock the part starts with (the
// HSI)
/** The starter's main.c of the STM32 board `board`: its LED blinked. */
// an MSP430 LaunchPad's starter (#6648): its LED (P1.0) blinked about every half second, the watchdog an interval timer
// waking the CPU from LPM0 every 32768 SMCLK cycles (the G2553's DCO at its calibrated 1 MHz; the FR2433's DCOCLKDIV
// at its 1.048576 MHz from reset), its pins driven once the FR2433's LOCKLPM5 is cleared
/** The starter's main.c of the MSP430 LaunchPad `board`: its LED blinked. */
export function msp430Starter(board) {
  const b = mcuBoard(board), fr = b.chip === 'msp430fr2433';
  const led = Object.entries(b.leds).find(([, [p]]) => p === b.led), port = b.led.slice(1, 2), bit = b.led.slice(3), pin = b.led.replace('_', '.');
  return `/* main.c: the starter program of an ${b.name} project (its ${b.mcu}). Its LED ${led[0]} (${pin}, ${led[1][1]})
 * blinks about every half second, timed by the watchdog as an interval timer, the CPU asleep (LPM0) in between.
 * Build it (Implement's Build), then try it on its board (Try it) or program the board. */
#include <msp430.h>

static volatile unsigned ticks;

int main(void) {
    WDTCTL = WDT_MDLY_32;   /* the watchdog an interval timer: every 32768 SMCLK cycles, about 32 ms at 1 MHz */
${fr ? '' : '    BCSCTL1 = CALBC1_1MHZ;  /* the DCO at 1 MHz, its calibration */\n    DCOCTL = CALDCO_1MHZ;\n'}    P${port}DIR |= BIT${bit};      /* ${pin}: an output, low */
    P${port}OUT &= ~BIT${bit};
${fr ? '    PM5CTL0 &= ~LOCKLPM5;   /* the pins driven as set (they are held until LOCKLPM5 is cleared) */\n' : ''}    ${fr ? 'SFRIE1' : 'IE1'} |= WDTIE;        /* the watchdog's interrupt */
    for (;;) {
        __bis_SR_register(LPM0_bits | GIE);   /* asleep until the watchdog's interrupt */
        if (++ticks == 15) {                  /* 15 x 32 ms: about half a second */
            ticks = 0;
            P${port}OUT ^= BIT${bit};             /* the LED toggled */
        }
    }
}

__attribute__((interrupt(WDT_VECTOR))) void watchdog(void) {
    __bic_SR_register_on_exit(LPM0_bits);    /* awake after the interrupt */
}
`;
}

// the Explorer 16/32's starter (#7896): its LED D3 (RA0) blinked every half second by <libpic30.h>'s __delay_ms, at the
// Fcy the part starts with (its FRC, 8 MHz, divided by 2: Fosc 4 MHz, Fcy 2 MHz), built by Silinx's XC16 (#7813)
/** The starter's main.c of the PIC24 board `board`: its LED blinked. */
function pic24Starter(board) {
  const b = mcuBoard(board);
  return `/* main.c: the starter program of an ${b.name} project (its ${b.mcu}). Its LED D3 (RA0) blinks every half
 * second, timed by <libpic30.h>'s __delay_ms at the Fcy the part starts with (its FRC, 8 MHz, divided by 2: 2 MHz).
 * Build it (Implement's Build), then try it on its board (Try it) or program the board. */
#define FCY 2000000UL         /* the instruction clock, for __delay_ms */
#include <xc.h>
#include <libpic30.h>

#pragma config JTAGEN = OFF   /* the JTAG port off: RA0 free for the LED D3 */
#pragma config FWDTEN = OFF   /* the watchdog off */

int main(void) {
    ANSA = 0;                 /* port A digital */
    TRISAbits.TRISA0 = 0;     /* RA0: an output, the LED D3 */
    for (;;) {
        LATAbits.LATA0 ^= 1;  /* the LED toggled */
        __delay_ms(500);
    }
}
`;
}

// the PICDEMs' starter (#5506, #10068), for Silinx's PIC16 C compiler (#10325) and XC8 alike: a LED blinked every half second, the PICDEM 2 Plus's D3 (RB1; RB0, D2's, is
// its button S3's too), the PICDEM 4's D10 (RB5; RA0 to RA3's LEDs share their pins with its potentiometers)
const PIC16_STARTS = {
  picdem2plus: { led: 'D3', bit: 1, clock: "the board's oscillator", fosc: 'XT', lvp: 'RB3 free for the LED D5' },
  picdem4: { led: 'D10', bit: 5, clock: "the device's own oscillator", fosc: 'INTOSCIO', named: "its own oscillator's name in XC8's programs", lvp: 'RB4 free for the LED D8' },
};
const pic16Starter = (b, s = PIC16_STARTS[b.id]) => `/* main.c: the starter program of a ${b.name} project (its ${b.mcu}). Its LED ${s.led} (RB${s.bit}) blinks
 * every half second. It is written as Microchip's XC8 reads it too. Build it (Implement ▸ Build), then try it on its board
 * (Try it). */
#define _XTAL_FREQ 4000000UL   /* ${s.clock}, for __delay_ms */
#include <xc.h>

${s.named ? `/* ${s.fosc}: ${s.named} */
` : ''}#pragma config FOSC = ${s.fosc}, WDTE = OFF, PWRTE = ON, BOREN = ON
#pragma config LVP = OFF       /* no low-voltage programming: ${s.lvp} */

void main(void) {
    TRISBbits.TRISB${s.bit} = 0;      /* RB${s.bit}: an output, the LED ${s.led} */
    for (;;) {
        PORTBbits.RB${s.bit} ^= 1;    /* the LED toggled */
        __delay_ms(500);
    }
}
`;

// the Explorer 16/32's with a dsPIC33 (#5506), for XC16: its LED D3 (RA0) blinked every half second, at the FRC's Fcy
const dspic33Starter = (b) => `/* main.c: the starter program of an ${b.name} project, for Microchip's XC16. Its LED D3 (RA0)
 * blinks every half second. Silinx has no compiler for it: build it in MPLAB X with XC16, import the .hex into this folder and
 * make it the device's Firmware (its Properties), then try it on its board (Try it). */
#define FCY 3685000UL         /* the instruction clock, for __delay_ms: the FRC, 7.37 MHz, divided by 2 */
#include <xc.h>
#include <libpic30.h>

#pragma config FNOSC = FRC    /* the device's own oscillator */
#pragma config FWDTEN = OFF   /* the watchdog off */
#pragma config JTAGEN = OFF   /* the JTAG port off: RA0 free for the LED D3 */

int main(void) {
    TRISAbits.TRISA0 = 0;     /* RA0: an output, the LED D3 */
    for (;;) {
        LATAbits.LATA0 ^= 1;  /* the LED toggled */
        __delay_ms(500);
    }
}
`;
// the Explorer 16/32's with a PIC32 (#5506), for XC32: its LED D3 (RA0) blinked every half second, by the core's timer
const pic32Starter = (b) => `/* main.c: the starter program of an ${b.name} project, for Microchip's XC32. Its LED D3 (RA0)
 * blinks every half second. Silinx has no compiler for it: build it in MPLAB X with XC32, import the .hex into this folder and
 * make it the device's Firmware (its Properties), then try it on its board (Try it). */
#include <xc.h>

#pragma config FNOSC = FRC    /* the device's own oscillator, 8 MHz */
#pragma config FPBDIV = DIV_1 /* the peripherals at the same clock */
#pragma config FWDTEN = OFF   /* the watchdog off */

#define HALF_SECOND 2000000UL /* of the core's timer: one count every two clocks */

int main(void) {
    DDPCONbits.JTAGEN = 0;    /* the JTAG port off: RA0 free for the LED D3 */
    TRISACLR = 1;             /* RA0: an output, the LED D3 */
    for (;;) {
        LATAINV = 1;          /* the LED toggled */
        _CP0_SET_COUNT(0);
        while (_CP0_GET_COUNT() < HALF_SECOND) { }
    }
}
`;
// (the starters of the boards whose C is built outside Silinx, by their architecture)
const OUTSIDE_STARTERS = { dspic33: dspic33Starter, pic32: pic32Starter };

// (the boards' C starters by their architecture, but the STM32's and the MSP430's, by their build, below)
const C_STARTERS = { pic24: pic24Starter };

/** A Raspberry Pi Pico's C starter (#9231): its LED (GP25) blinked every half second by Silinx's library (pico.h, the Pico
 *  SDK's names), "Hello" on UART0 (GP0); the Pico W's LED is its wireless chip's, so an LED on GP15 there. */
export function picoCStarter(board) {
  const b = mcuBoard(board), led = b.network ? null : 25;
  return `/* main.c: the starter program of a ${b.name} project in C (its ${b.mcu}).
 * ${led == null ? 'An LED on GP15 (the board\'s own LED is its wireless chip\'s)' : 'Its LED (GP25)'} blinks every half second, and it says hello on
 * UART0 (GP0, 115200 baud). Silinx's library, pico.h, has the Pico SDK's names. Build it (Implement's Build). */
#include <stdio.h>
#include "pico.h"

#define LED ${led == null ? '15' : 'PICO_DEFAULT_LED_PIN'}

int main(void) {
  stdio_init_all();
  printf("Hello from the ${b.name}\\n");
  gpio_init(LED);
  gpio_set_dir(LED, GPIO_OUT);
  for (;;) {
    gpio_put(LED, 1);
    sleep_ms(500);
    gpio_put(LED, 0);
    sleep_ms(500);
  }
}
`;
}

/** An ESP32-C3's C starter (#9232): an LED on GPIO2 (its own is an addressable RGB one), or on its board's `starterLed`,
 *  blinked every half second by Silinx's library (silinx.h), "Hello" on UART0 (GPIO21: its USB serial port, or, on a
 *  board with no `cConsole`, a pin alone, #10123). */
function esp32c3CStarter(board) {
  const b = mcuBoard(board), led = b.starterLed, port = b.cConsole ? 'the board\'s USB serial port' : 'a pin, not the board\'s USB';
  const [a, own] = led ? ['a', 'the board has none of its own'] : ['an', 'the board\'s own is an addressable RGB LED'];
  return `/* main.c: the starter program of ${a} ${b.name} project in C (its ${b.mcu}).
 * An LED on ${led ?? 'GPIO2'} (${own}) blinks every half second, and it says hello on UART0
 * (GPIO21, 115200 baud: ${port}). Silinx's library, silinx.h, has the Raspberry Pi Pico's names.
 * Build it (Implement's Build). */
#include <stdio.h>
#include "silinx.h"

#define LED ${Number((led ?? 'GPIO2').slice(4))}

int main(void) {
  stdio_init_all();
  printf("Hello from the ${b.name}\\n");
  gpio_init(LED);
  gpio_set_dir(LED, GPIO_OUT);
  for (;;) {
    gpio_put(LED, 1);
    sleep_ms(500);
    gpio_put(LED, 0);
    sleep_ms(500);
  }
}
`;
}

// (the C starters of the boards that run MicroPython too, by their kind)
const C_BY_CHOICE = { rp2040: picoCStarter, esp32c3: esp32c3CStarter };
const cByChoice = b => C_BY_CHOICE[boardKind(b)];

export function stm32Starter(board) {
  const b = mcuBoard(board), f1 = b.chip === 'stm32f103c8';
  const port = b.led.slice(1, 2), bit = Number(b.led.slice(2)), hz = f1 ? 8 : 16;
  const enable = f1 ? `RCC->APB2ENR |= RCC_APB2ENR_IOP${port}EN;` : `RCC->AHB1ENR |= RCC_AHB1ENR_GPIO${port}EN;`;
  const output = f1
    ? `GPIO${port}->CR${bit < 8 ? 'L' : 'H'} = (GPIO${port}->CR${bit < 8 ? 'L' : 'H'} & ~(0xFUL << ${(bit % 8) * 4})) | (0x2UL << ${(bit % 8) * 4});   /* ${b.led}: an output, push-pull, 2 MHz */`
    : `GPIO${port}->MODER = (GPIO${port}->MODER & ~(3UL << ${bit * 2})) | (1UL << ${bit * 2});   /* ${b.led}: an output */`;
  return `/* main.c: the starter program of a ${b.name} project (its ${b.mcu}). Its LED (${b.led}${b.ledOn === 0 ? ', on at 0' : ''}) blinks
 * every half second, timed by SysTick at the ${hz} MHz the part starts with (its internal oscillator, the HSI).
 * Build it (Implement's Build), then try it on its board (Try it) or program the board. */
#include "stm32.h"

static volatile uint32_t ms;

void SysTick_Handler(void) { ms++; }

static void wait(uint32_t n) {
  uint32_t start = ms;
  while (ms - start < n) __WFI();   /* asleep until SysTick's next interrupt */
}

int main(void) {
  ${enable}
  ${output}
  SysTick_Config(${hz}000000 / 1000);   /* an interrupt every millisecond */
  for (;;) {
    GPIO${port}->ODR ^= 1UL << ${bit};   /* the LED toggled */
    wait(500);
  }
}
`;
}

// an Arduino Uno R4's starter (#10124): its LED L, on D13 (`bit` of port 1: the Minima's P111, the WiFi's P102)
const UNO_R4_C = (name, bit = 11) => `/* main.c: the starter program of a project for the ${name} (its RA4M1). Its LED L (D13, P1${String(bit).padStart(2, '0')}) blinks every half
 * second, timed by SysTick at the 48 MHz Silinx's start-up code sets (its internal oscillator, the HOCO).
 * Build it (Implement's Build), then try it on its board (Try it). */
#include "ra4m1.h"

static volatile uint32_t ms;

void SysTick_Handler(void) { ms++; }

static void wait(uint32_t n) {
  uint32_t start = ms;
  while (ms - start < n) __WFI();   /* asleep until SysTick's next interrupt */
}

int main(void) {
  R_PORT1->PDR |= 1U << ${bit};                /* P1${String(bit).padStart(2, '0')}: an output */
  SysTick_Config(SystemCoreClock / 1000);  /* an interrupt every millisecond */
  for (;;) {
    R_PORT1->PODR ^= 1U << ${bit};             /* the LED toggled */
    wait(500);
  }
}
`;

/** A processor board's starter files ([{ path, text }]) and its firmware (its node's, or null), in its node's folder `id`;
 *  `runtime` a Pico's Python firmware, `lang` its node's language (a Pico's C, #9231, an ESP32-C3's, #9232). */
export function starterFiles(board, id, runtime = null, lang = null) {
  const b = mcuBoard(board);
  // (a Pico's C, #9231, an ESP32-C3's, #9232: its firmware the .hex its Build makes)
  if (lang === 'c' && cByChoice(b)) return { firmware: builtFirmwarePath(id, id), files: [{ path: `${id}/main.c`, text: cByChoice(b)(board) }] };
  // (an AVR's assembly, its .hex built when it runs or by its Build into the project's build/, #7787: none shipped)
  if (b.arch === 'avr') return { firmware: builtFirmwarePath(id, 'blink'), files: [{ path: `${id}/blink.asm`, text: AVR_ASMS[board] ?? AVR_ASM }] };
  if ((runtime ?? b.runtimes?.[0]) === 'circuitpython' && b.runtimes?.includes('circuitpython')) return { firmware: `${id}/code.py`, files: [{ path: `${id}/code.py`, text: CIRCUITPYTHON(b.name) }] };
  if (b.arch === 'rp2040') return { firmware: `${id}/main.py`, files: [{ path: `${id}/main.py`, text: MICROPYTHON(b.name, board === 'pico-w' ? '"LED"' : 25) }] };
  // (a Pico 2's, #6644: its MicroPython's port the RP2's, #7038 its own firmware's; its LED GP25, "LED" there)
  if (b.port === 'rp2') return { firmware: `${id}/main.py`, files: [{ path: `${id}/main.py`, text: MICROPYTHON(b.name, '"LED"') }] };
  // (an ESP32's Pin has no toggle(), MicroPython's RP2040's only: its level kept by the program, #5875)
  // (on GPIO2, or where its maker's own first program has it: `starterLed`, #10123)
  const gpio = Number((b.starterLed ?? 'GPIO2').slice(4));
  if (b.port === 'nrf') return { firmware: `${id}/main.py`, files: [{ path: `${id}/main.py`, text: keptLevel(MICROPYTHON(b.name, `'${b.starterLed}'`)) }] };
  if (b.arch === 'esp32') return { firmware: `${id}/main.py`, files: [{ path: `${id}/main.py`, text: keptLevel(MICROPYTHON(b.name, gpio).replace('its LED on', `${b.led ? 'its' : 'an'} LED on GPIO${gpio} on`)) }] };
  // (an STM32 board's C, #6647: its firmware the .hex its Build makes)
  if (b.build === 'stm32') return { firmware: builtFirmwarePath(id, id), files: [{ path: `${id}/main.c`, text: stm32Starter(board) }] };
  // (a PIC16 board's C, #5506: its firmware the .hex its Build makes, by Silinx's own compiler, #10325)
  if (b.build === 'pic16') return { firmware: builtFirmwarePath(id, id), files: [{ path: `${id}/main.c`, text: pic16Starter(b) }] };
  if (b.build === 'ra4m1') return { firmware: builtFirmwarePath(id, id), files: [{ path: `${id}/main.c`, text: UNO_R4_C(b.name, b.id === 'uno-r4-wifi' ? 2 : 11) }] };
  // (a dsPIC33's or a PIC32's board's C, #5506: built outside Silinx, no firmware till its .hex is given)
  if (outsideCompiler(boardKind(b))) return { firmware: null, files: [{ path: `${id}/main.c`, text: OUTSIDE_STARTERS[b.arch](b) }] };
  // (a PIC24 board's C, #7896: its firmware the .hex its Build makes, by Silinx's XC16)
  if (C_STARTERS[b.arch]) return { firmware: builtFirmwarePath(id, id), files: [{ path: `${id}/main.c`, text: C_STARTERS[b.arch](board) }] };
  // (an MSP430 LaunchPad's C, #6648: its firmware the .hex its Build makes)
  if (b.build === 'msp430') return { firmware: builtFirmwarePath(id, id), files: [{ path: `${id}/main.c`, text: msp430Starter(board) }] };
  if (OWN_STARTERS[b.arch]) return { firmware: `${id}/main.py`, files: [{ path: `${id}/main.py`, text: OWN_STARTERS[b.arch].text }] };
  return { firmware: null, files: [] };
}

/**
 * A new project `pj` (its silinx.json, as a new empty project's) made a single device project for the processor board `board`:
 * { project (its silinx.json), node (its node's id), writes ([{ path, text }]: its bench, holding its board alone, then
 * its starter files), firmware (its path, or null) } or { error }. Bench only (#7735): no System document, its board's
 * part its node; its starter a template, the user's from then on (#7189 §5 as amended). `runtime`: a Pico's Python
 * firmware (micropython or circuitpython); none: `languages`' (the preferences' devices' default languages, #7192:
 * core/device-languages.js), as a C board's C or C++.
 */
export function processorProject(pj, board, { runtime = null, languages = null } = {}) {
  const b = mcuBoard(board);
  if (!b) return { error: `no processor board '${board}' (the processor boards: ${MCU_BOARDS.map(x => x.id).join(', ')})` };
  const id = processorNodeId(board);
  // (its language the preferences' default for its kind, as a board placed on a bench, #7192: a C board's C or C++, a
  // Python board's firmware or its C, #9231; one chosen, `runtime`, wins)
  const def = partLanguage(languages, { type: board }, partDef(board) ?? { board });
  // (a default its board does not take left out: C++ on a board of C alone, an STM32's, an MSP430's)
  const rt = runtime ?? def.runtime ?? null, lang = def.lang && !(runtime && b.runtimes) && (!b.langs || b.langs.includes(def.lang)) ? def.lang : null;
  const r = addNode(newSystem(pj.name), { kind: 'mcu', id, board, runtime: rt, ...(lang ? { lang } : {}) });
  if (r.error) return { error: r.error };
  const start = starterFiles(board, id, rt, lang);
  const system = { ...r.system, nodes: r.system.nodes.map(n => ({ ...n, firmware: start.firmware })) };
  // (its System written as its bench at once, #7735, as a project of before is when it opens: no .sys.json)
  const doc = `${pj.name}.sys.json`, made = migrateToBench([doc], { [doc]: writeSystem(system) });
  if (made?.error || !made?.writes?.length) return { error: `the ${b.name}: ${made?.error ?? 'no bench made'}` };
  // (its bench's devices with it, as a project read: a processor board's, #7925 A3)
  const project = withBenchDevices({ ...pj, board, constraints: null, top: '' }, made.writes.find((w) => w.path === BENCH_PATH)?.text);
  return { project, node: id, firmware: start.firmware, writes: [...made.writes, ...start.files] };
}

// (the starter's program, its .hex built from it: Implement's Build, or a run's first, #7787)
// (a Pico's and an ESP32-C3's by its firmware, #9231, #9232: its C's a .hex, its MicroPython's a .py)
const programOf = (board, firmware) => {
  const lang = cByChoice(mcuBoard(board)) && /\.hex$/i.test(firmware ?? '') ? 'c' : null;
  const start = starterFiles(board, processorNodeId(board), null, lang);
  return /\.hex$/.test(start.firmware ?? '') ? start.files[0]?.path ?? null : null;
};

/** What a new processor board's project is, said (New Project's console line, the MCP's new_project's text). */
export const processorProjectText = (name, board, firmware) => (outsideCompiler(boardKind(mcuBoard(board))) ? outsideProjectText(name, board) : `Project '${name}' made for the ${mcuBoard(board).name}: ${programOf(board, firmware) ? `its program ${programOf(board, firmware)}, which blinks its LED: Implement's Build makes its firmware ${firmware}` : `its firmware ${firmware}, which ${OWN_STARTERS[mcuBoard(board).arch]?.does ?? 'blinks its LED'}`}.`);
// (its C not built by Silinx, #5506)
const outsideProjectText = (name, board) => `Project '${name}' made for the ${mcuBoard(board).name}: its program ${processorNodeId(board)}/main.c, which blinks its LED: build it with ${outsideCompiler(boardKind(mcuBoard(board)))} (in MPLAB X) and give the .hex as its Firmware.`;

/** What a new project from a processor board's example is, said (New Project's console line, the MCP's
 *  new_project_from_example's text, #5874). */
export const processorExampleText = (name, example, board, firmware) => `Project '${name}' made from the example ${example} for the ${mcuBoard(board).name}: its firmware ${firmware}.`;
