// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Language Templates of the sources that are not HDL nor Silinx HLS's C (#6532; those: web/js/editor-templates.js,
// core/c-templates.js): an Arduino sketch's and an AVR's C++, an AVR's C (avr-libc), a PIC24's C (XC16), an AVR's and a
// PIC24's assembly, MicroPython's and CircuitPython's programs, each family's constraints and CircuitPython's
// settings.toml. Each one checked clean by its language's own check (test/source-templates.test.js). `$0`: where the
// cursor goes. Loaded when such a file is opened, not at the page's start. Isomorphic module.
import { editorLangOf } from './editor-langs.js';

const SKETCH = [
  { name: 'sketch (setup and loop)', text: 'void setup() {\n  $0\n}\n\nvoid loop() {\n}\n' },
  { name: 'blink without delay (millis)', text: 'const int LED = LED_BUILTIN;\nunsigned long last = 0;\n\nvoid setup() {\n  pinMode(LED, OUTPUT);\n}\n\nvoid loop() {\n  if (millis() - last >= 500) {   // every half a second, without waiting\n    last = millis();\n    digitalWrite(LED, !digitalRead(LED));\n  }\n  $0\n}\n' },
  { name: 'button (INPUT_PULLUP)', text: 'const int BUTTON = 2;\n\nvoid setup() {\n  pinMode(BUTTON, INPUT_PULLUP);   // LOW while pressed\n  pinMode(LED_BUILTIN, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(LED_BUILTIN, digitalRead(BUTTON) == LOW ? HIGH : LOW);\n  $0\n}\n' },
  { name: 'interrupt (attachInterrupt)', text: 'volatile unsigned int presses = 0;\n\nvoid pressed() {\n  presses++;\n}\n\nvoid setup() {\n  pinMode(2, INPUT_PULLUP);\n  attachInterrupt(digitalPinToInterrupt(2), pressed, FALLING);\n  $0\n}\n\nvoid loop() {\n}\n' },
  { name: 'serial echo', text: 'void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  if (Serial.available()) {\n    Serial.write(Serial.read());\n  }\n  $0\n}\n' },
];
const AVR_C = [
  { name: 'main (avr-libc)', text: '#include <avr/io.h>\n#include <util/delay.h>\n\nint main(void) {\n  DDRB |= _BV(DDB5);   // PB5 (D13, the LED) an output\n  for (;;) {\n    PORTB ^= _BV(PORTB5);\n    _delay_ms(500);\n    $0\n  }\n}\n' },
  { name: 'interrupt (ISR)', text: '#include <avr/io.h>\n#include <avr/interrupt.h>\n\nISR(TIMER1_COMPA_vect) {\n  $0\n}\n' },
];
const PIC_C = [
  { name: 'main (XC16)', text: '#include <xc.h>\n\nint main(void) {\n  TRISA = 0;   // PORTA\'s LEDs outputs\n  LATA = 0;\n  while (1) {\n    $0\n  }\n}\n' },
  { name: 'Timer1 interrupt', text: '#include <xc.h>\n\nvoid __attribute__((interrupt, no_auto_psv)) _T1Interrupt(void) {\n  IFS0bits.T1IF = 0;   // its flag cleared\n  $0\n}\n' },
];
const AVR_ASM = [
  { name: 'program (reset and loop)', text: '.include "m328Pdef.inc"\n\n.org 0\n    rjmp reset\n\nreset:\n    ldi r16, high(RAMEND)\n    out SPH, r16\n    ldi r16, low(RAMEND)\n    out SPL, r16\n    sbi DDRB, DDB5      ; PB5 (D13, the LED) an output\nloop:\n    $0\n    rjmp loop\n' },
  { name: 'delay loop', text: '; about r18 x 256 x 256 x 4 cycles\ndelay:\n    ldi r18, 10\nd1: ldi r19, 0\nd2: ldi r20, 0\nd3: dec r20\n    brne d3\n    dec r19\n    brne d2\n    dec r18\n    brne d1\n    ret\n$0' },
];
const PIC_ASM = [
  { name: 'program (__reset)', text: '    .include "p24FJ1024GB610.inc"\n    config __FWDT, FWDTEN_OFF   ; the watchdog off\n\n    .global __reset\n    .text\n__reset:\n    clr TRISA                   ; PORTA\'s LEDs outputs\nloop:\n    $0\n    bra loop\n' },
];
const MICROPYTHON = [
  { name: 'MicroPython: blink (Pin)', text: 'from machine import Pin\nimport time\n\nled = Pin(25, Pin.OUT)\nwhile True:\n    led.toggle()\n    time.sleep_ms(500)\n    $0\n' },
  { name: 'MicroPython: button (Pin.PULL_UP)', text: 'from machine import Pin\n\nbutton = Pin(14, Pin.IN, Pin.PULL_UP)   # 0 while pressed\nled = Pin(25, Pin.OUT)\nwhile True:\n    led.value(not button.value())\n    $0\n' },
  { name: 'MicroPython: timer (callback)', text: 'from machine import Pin, Timer\n\nled = Pin(25, Pin.OUT)\n\n\ndef tick(timer):\n    led.toggle()\n\n\nTimer(mode=Timer.PERIODIC, period=500, callback=tick)\n$0\n' },
  { name: 'MicroPython: PWM', text: 'from machine import Pin, PWM\n\npwm = PWM(Pin(25), freq=1000)\npwm.duty_u16(32768)   # half on\n$0\n' },
];
const CIRCUITPYTHON = [
  { name: 'CircuitPython: blink (digitalio)', text: 'import board\nimport digitalio\nimport time\n\nled = digitalio.DigitalInOut(board.LED)\nled.direction = digitalio.Direction.OUTPUT\nwhile True:\n    led.value = not led.value\n    time.sleep(0.5)\n    $0\n' },
  { name: 'CircuitPython: button (Pull.UP)', text: 'import board\nimport digitalio\n\nbutton = digitalio.DigitalInOut(board.GP14)\nbutton.switch_to_input(pull=digitalio.Pull.UP)   # False while pressed\nwhile True:\n    print(not button.value)\n    $0\n' },
];
const CONSTRAINTS = {
  ucf: [{ name: 'pin (NET LOC)', text: 'NET "$0" LOC = "" | IOSTANDARD = LVCMOS33;\n' }, { name: 'clock (PERIOD)', text: 'NET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns HIGH 50%;\n$0' }],
  pcf: [{ name: 'pin (set_io)', text: 'set_io $0 \n' }],
  xdc: [{ name: 'pin (PACKAGE_PIN)', text: 'set_property -dict { PACKAGE_PIN  IOSTANDARD LVCMOS33 } [get_ports { $0 }]\n' }, { name: 'clock (create_clock)', text: 'create_clock -period 10.000 -name clk [get_ports clk]\n$0' }],
  lpf: [{ name: 'pin (LOCATE COMP)', text: 'LOCATE COMP "$0" SITE "";\nIOBUF PORT "" IO_TYPE=LVCMOS33;\n' }],
  cst: [{ name: 'pin (IO_LOC)', text: 'IO_LOC "$0" ;\nIO_PORT "" IO_TYPE=LVCMOS33;\n' }],
  ccf: [{ name: 'pin (Net Loc)', text: 'Net "$0" Loc = "";\n' }],
  qsf: [{ name: 'pin (set_location_assignment)', text: 'set_location_assignment PIN_ -to $0\n' }],
  pdc: [{ name: 'pin (ldc_set_location)', text: 'ldc_set_location -site {} [get_ports {$0}]\nldc_set_port -iobuf {IO_TYPE=LVCMOS33} [get_ports {}]\n' }, { name: 'clock (create_clock)', text: 'create_clock -name {clk} -period 83.333 [get_ports clk]\n$0' }],
};
const SETTINGS = [{ name: 'Wi-Fi (CIRCUITPY_WIFI_SSID)', text: 'CIRCUITPY_WIFI_SSID = "$0"\nCIRCUITPY_WIFI_PASSWORD = ""\n' }];

/** The Language Templates of the file `path` (its processor `cpu`: core/cpu-c.js cpuOfSources's, and its `mcu`, mcuOfSources's): [{ name, text }], or
 *  null (none here: an HDL's, Silinx HLS's C, a plain text). */
export function templatesOf(path, cpu = null, mcu = null) {
  const l = templates(path, cpu);
  // (an ATmega2560's LED, D13, is PB7 and its include its own, #10121)
  // (an ATmega32U4's PC7)
  if (mcu === 'ATmega32U4' && cpu === 'avr') return l?.map((x) => ({ ...x, text: x.text.replace('m328Pdef.inc', 'm32u4def.inc').replace(/\b(PB5|DDB5|PORTB5|DDRB|PORTB|PINB)\b/g, (s) => s.replace('5', '7').replace(/B(?=7?$)/, 'C')) }));
  return mcu === 'ATmega2560' && cpu === 'avr' ? l?.map((x) => ({ ...x, text: x.text.replace('m328Pdef.inc', 'm2560def.inc').replace(/PB5|DDB5|PORTB5/g, (s) => s.replace('5', '7')) })) : l;
}
function templates(path, cpu) {
  const lang = editorLangOf(path, { cpu });
  if (lang === 'arduino' || (lang === 'cpp' && cpu === 'avr')) return SKETCH;
  if (lang === 'c' && cpu === 'avr') return AVR_C;
  if ((lang === 'c' || lang === 'cpp') && (cpu === 'pic24' || cpu === 'dspic33')) return PIC_C;
  if (lang === 'asm-avr') return AVR_ASM;
  if (lang === 'asm-pic24') return PIC_ASM;
  if (lang === 'python') return [...MICROPYTHON, ...CIRCUITPYTHON];
  if (lang === 'toml' && /(^|\/)settings\.toml$/i.test(path)) return SETTINGS;
  return CONSTRAINTS[lang] ?? null;
}
