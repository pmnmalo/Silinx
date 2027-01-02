# Processor boards: Arduino, PIC24, Raspberry Pi Pico, ESP32 and more

[User's guide](README.md)

A project's device can be a processor board instead of an FPGA board: the same problem solved in software, its program
written, built, tried on the drawn board and loaded into the real one. Its examples are the FPGA examples' designs on
the board's own LEDs, buttons and display, so that a class compares the hardware and the software solutions of a
problem. The same boards are the microcontrollers of [a bench of several devices](bench-devices.md).

## The boards

New Project's **Single device** card asks the **Device Type**; each lists its boards:

| Device Type | Boards | Its program | Built by | Run in Silinx by |
|---|---|---|---|---|
| **Arduino** | Arduino Uno, Arduino Nano, Arduino Pro Mini, Arduino Pro Mini 3.3 V, Arduino Mega 2560, Arduino Leonardo, SparkFun Pro Micro | an Arduino sketch (`.ino`, C or C++), or AVR assembly | Silinx's avr-gcc (Arduino's own, downloaded on first use, nothing to install), or arduino-cli when Toolchain Settings name it | avr8js: the ATmega328P at 16 MHz (8 MHz on the Pro Mini 3.3 V), the Mega's ATmega2560, the Leonardo's and the Pro Micro's ATmega32U4 |
| **Arduino** | Arduino Nano 33 BLE Rev2 (nRF52840) | MicroPython (no sketches, no C) | nothing to build | MicroPython in WebAssembly, its `machine`'s pins, UART, SPI and I²C |
| **Arduino** (Uno R4) | Arduino Uno R4 Minima, Arduino Uno R4 WiFi | C (`.c`, with `ra4m1.h`) or assembly; no sketch yet | Silinx's clang (in the browser too) | Silinx's Cortex-M emulator: its RA4M1 at 48 MHz |
| **PIC24** | Explorer 16/32 (PIC24FJ1024GB610) | C or assembly (`.c`, `.s`, `.asm`), or a `.hex` | Silinx's XC16 | Silinx's own PIC24 emulator (the `silinx-pic24` package), with the board's LCD, LEDs, buttons and potentiometer |
| **dsPIC33** | Explorer 16/32 (dsPIC33EP512MU810) | C (`.c`, with `.s` beside it), or a `.hex` | Silinx's XC16 | Silinx's own dsPIC33 emulator (the `silinx-pic24` package), with the board's LCD, LEDs, buttons, potentiometer, temperature sensor and EEPROM |
| **PIC32** | Explorer 16/32 (PIC32MX360F512L) | C (`.c`), or a `.hex` | Silinx's mipsel-elf-gcc (the GNU Project's GCC, in the browser too, downloaded on first use); or Microchip's XC32, outside Silinx | Silinx's own PIC32MX emulator (the `silinx-pic24` package), with the board's LCD, LEDs, buttons, potentiometer, temperature sensor and EEPROM |
| **PIC16** | PICDEM 2 Plus (PIC16F877A), the red board of 2002; PICDEM 4 (PIC16F628A, or a PIC16F627A, PIC16F648A, PIC16F88, PIC16F819, PIC16F818, PIC12F675, PIC12F629, PIC16F676, PIC16F630 or PIC16F684) | C (`.c`), or a `.hex` | Silinx's own PIC16 C compiler (in the browser too, nothing to download); or Microchip's XC8, outside Silinx | Silinx's own PIC16 emulator (the `silinx-pic24` package), with the PICDEM 2 Plus's LCD, LEDs, buttons, potentiometer, buzzer, EEPROM and temperature sensor; the PICDEM 4's LEDs, buttons and potentiometers |
| **Raspberry Pi Pico** | Pico, Pico W, Pico 2, Pico 2 W | MicroPython, or CircuitPython (the Pico and the Pico 2); or C (the Pico and the Pico W) | nothing to build; C: clang (in the browser too), its `.hex` | rp2040js on MicroPython's or CircuitPython's own firmware, or on your C's, its pins, UART, SPI and I²C (the Pico 2's RP2350 on its own emulator, silinx-cortexm) |
| **ESP32** | ESP32 DevKitC, ESP32 DevKit V1, ESP32-C3-DevKitM-1, ESP32-S3-DevKitC-1, XIAO ESP32C3, XIAO ESP32S3, ESP32-C3 SuperMini, Arduino Nano ESP32, LOLIN D1 mini and NodeMCU DevKit v1.0 (ESP8266) | MicroPython; or C (the ESP32-C3) | nothing to build; C: clang (in the browser too), its `.hex` | MicroPython in WebAssembly, its `machine`'s pins, UART, SPI and I²C; the ESP32-C3's C on Silinx's RISC-V emulator, its pins and UARTs |
| **micro:bit** | BBC micro:bit v2 | MicroPython | nothing to build | MicroPython in WebAssembly, its display, its buttons A and B and its touch logo |
| **STM32** | Nucleo-F401RE, Nucleo-F446RE, Blue Pill, Black Pill | C | arm-none-eabi-gcc, or clang in the browser | Silinx's Cortex-M emulator |
| **MSP430 LaunchPad** | MSP-EXP430G2ET, MSP-EXP430FR2433 | C or assembly | TI's msp430-elf-gcc (in the browser too) | Silinx's MSP430 emulator |

The language a new board takes is yours, set once in **Device Languages…** (in the Settings menu): an Arduino's C or
C++, a Pico's MicroPython, CircuitPython or C. A Pico's program in C (its Properties' Base language) uses `pico.h`, with the Pico
SDK's names (`gpio_put`, `sleep_ms`, `printf` on UART0); Implement's Build makes its firmware, a `.hex`, and **Program** gives it to you
as a `.uf2` to copy to the board ([Bench devices](bench-devices.md)). **Try it** and
Simulate run it on the bench, its firmware built first. Its `printf` is on UART0 at 115200 baud, not on the USB cable: to read it,
cable the Pico's UART0 to a **Terminal** and set the baud rate of both to 115200. Breakpoints on its lines, the steps, its registers and its global variables in the
waves work as an STM32's, and its editor's own **Try it** calls one of its functions ([Bench devices](bench-devices.md)). It has no Wi-Fi on the Pico W. A Pico W's, a Pico 2 W's and an ESP32's MicroPython program uses `network` and `umqtt.simple` as on
the real board: on a bench of several devices its MQTT reaches the bench's MQTT broker.

An **ESP32-C3**'s program may be C too (its Properties' Base language). It uses `silinx.h`, which has the Pico's names, and
Implement's Build makes its firmware, a `.hex`. On the ESP32-C3-DevKitM-1 its `printf` shows in the board's own terminal, on the bench's Try it and
in Simulate Bench: it goes out by UART0, the board's USB serial port. Its other UART, UART1, has no pins until the program
gives it some. A cable on the bench joins GPIO10 (TX) and GPIO9 (RX), so write:

```c
uart_init(uart1, 115200);
uart_set_pins(uart1, 10, 9);
```

Its breakpoints and its editor's **Try it** work as a Pico's. It has no Wi-Fi in C, and Silinx does not write it on the board yet.

The **ESP32 DevKit V1** is DOIT's board of 30 pins, with the same ESP32-WROOM-32 module as the ESP32 DevKitC, in MicroPython.

- **Its pins** have their GPIO's number after a D: D23 is `Pin(23)`. The others are VP (`Pin(36)`), VN (`Pin(39)`), RX2 (`Pin(16)`),
  TX2 (`Pin(17)`), RX0 (`Pin(3)`) and TX0 (`Pin(1)`).
- **Its LED** is on D2 and lights when the pin is at 1.
- **D34, D35, VP and VN** are inputs only.
- **RX0 and TX0** are its console's on the real board: use others for your circuit.
- **5 V:** its pins do not take it. Put a level shifter or a divider before a 5 V signal.
- **Check your board's rows.** Silinx draws them 1 inch (25.4 mm) apart, as on the board we measured. Some copies have them
  22.86 mm apart, and others have more pins.
- **Not simulated:** its EN and BOOT buttons, its pull-ups on D5 and TX0, its pull-down on D2, and its antenna.

We have not tried it on a real board.

The **XIAO ESP32C3** (Seeed Studio) is an ESP32-C3 on a board the size of a stamp, its 14 pads in two rows that straddle a
breadboard's channel. Its program names a pin by its GPIO or as the board does: `Pin(2)`, `Pin('D0')` and `Pin.board.D0` are the
same pad. SPI(1), I2C(0) and UART(0) with no pins given are on the pads its pin map says (SCK D8, MISO D9, MOSI D10; SDA
D4, SCL D5; TX D6, RX D7). In C a pin is its GPIO's number, and `printf` goes out by UART0, which is on D6 and D7 and not on
the USB socket: to read it, cable the board's UART0 to a **Terminal** at 115200 baud. Its pins work at 3.3 V and do not take 5 V: put a level shifter or a divider before a 5 V
signal. It has no LED of its own: its starter program blinks one you wire to D10. Its BOOT and RESET
buttons, its battery and its antenna are not simulated, and its programs have not been tried on a real board yet.

The **XIAO ESP32S3** is the same board with an ESP32-S3, in MicroPython alone (C is the ESP32-C3's): `Pin(1)`, `Pin('D0')` and `Pin.board.D0` are its first pad. It has an LED of its
own, `Pin('LED')` (GPIO21), which lights at 0: its starter program blinks it. Its memory chip (PSRAM) and its expansion
connector, with the Sense board's camera, microphone and microSD card, are not simulated. It has not been tried on a real board
either.

The **ESP32-C3 SuperMini** is Nologo Tech's small ESP32-C3 board, in MicroPython or C. Boards sold under the same name by others
may have their pins or parts elsewhere.

- **Its pads** are named by their GPIO's number: 5 is `Pin(5)`. It has no other names for them.
- **Its LED** is on GPIO8 and lights when the pin is at 0.
- **Its buses:** with no pins given, SPI(1) is on GPIO6 (SCK), GPIO7 (MOSI) and GPIO2 (MISO), and I2C(0) on GPIO9 (SCL) and GPIO8
  (SDA). The maker's picture shows SPI on GPIO4 to GPIO7; to use those, give the pins.
- **In C,** `printf` goes out on GPIO21, not on the USB socket: cable the board's UART0 to a **Terminal** at 115200 baud.
- **GPIO20 and GPIO21:** on the real board MicroPython's console uses them too. Prefer UART(1) for your own cable.
- **5 V:** its pins do not take it. Put a level shifter or a divider before a 5 V signal.
- **Not simulated:** its BOOT and RST buttons, its antenna, and its pull-ups on GPIO2, GPIO8 and GPIO9.

We have not tried it on a real board.

The **Arduino Nano ESP32** has the shape of a Nano and an ESP32-S3. In Silinx it runs MicroPython only, so find it under the
ESP32 device type, not Arduino's. Its pins have two numbers, and mixing them up is the usual mistake:

```python
from machine import Pin
led = Pin('D13', Pin.OUT)   # the LED, on at 1; the same pin as Pin(48)
button = Pin('D2', Pin.IN, Pin.PULL_UP)   # the same pin as Pin(5); Pin(2) is A1
```

- **Use the names printed on the board,** `'D2'` or `'A0'`. A plain number in MicroPython is the chip's GPIO, not the D number.
- **Its buses:** with no pins given, SPI(1) is on D13 (SCK), D11 (MOSI) and D12 (MISO), I2C(0) on A5 (SCL) and A4 (SDA), and
  UART(0) on D1 (TX) and D0 (RX).
- **5 V:** its pins do not take it. Put a level shifter or a divider before a 5 V signal.
- **Not simulated:** its RGB LED, its reset button, its extra memory (PSRAM) and its antenna.
- **On a real board,** install MicroPython's build for the Arduino Nano ESP32 first. We have not tried it.

The **LOLIN D1 mini** has an ESP8266, an older chip that many students already own; its maker does not recommend it for new
designs, so buy an ESP32-C3 board instead. Silinx runs it in MicroPython only: no C and no Arduino sketches. A pin is its
GPIO's number, as printed on the board: `Pin(5)`. What differs from an ESP32:

- its LED, `Pin(2)`, lights at 0;
- its pins work at 3.3 V and do not take 5 V;
- PWM has one frequency for all pins, up to 1000 Hz; there is no `PULL_DOWN`;
- its one analog input is `ADC(0)`, the pin A0: 0 to 3.2 V read as 0 to 1024;
- GPIO0, GPIO2 and GPIO15 decide how the chip starts. A circuit that pulls GPIO0 or GPIO2 down, or GPIO15 up, keeps the real
  board from running its program: Check warns you.

The **NodeMCU DevKit v1.0** has the same ESP8266, so all of this holds for it too. Its pins are printed D0 to D8, and a program
needs the GPIO's number instead:

| On the board | D0 | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 | RX | TX |
|---|---|---|---|---|---|---|---|---|---|---|---|
| In the program, `Pin(…)` | 16 | 5 | 4 | 0 | 2 | 14 | 12 | 13 | 15 | 3 | 1 |

Neither board has been tried for real.

The **Arduino Nano 33 BLE Rev2** has the shape of a Nano and another chip, an nRF52840. In Silinx it runs MicroPython only:
no Arduino sketches and no C. A program names its pins as the board does:

```python
from machine import Pin
led = Pin('LED_BUILTIN', Pin.OUT)   # D13's LED, on at 1
button = Pin('D2', Pin.IN, Pin.PULL_UP)
```

What differs from the other Arduinos:

- **Its pins work at 3.3 V, and 5 V can damage them.** Power your circuit from 3V3. Its 5V pin gives nothing until the two VUSB
  pads on the board are soldered, so Silinx leaves it unconnected.
- **Its `machine` is not the ESP32's.** A `PWM`'s duty is a percentage, a `Timer`'s period is in microseconds and the timer runs
  when you call `start()`, and a `Pin` has no `toggle()`.
- **Not simulated:** Bluetooth, the motion sensors, the RGB LED, `Pin.irq`, and the chip's real speed.
- **On a real board,** install MicroPython first. MicroPython has no build named for the Rev2: the closest is the Nano 33 BLE
  Sense's, whose drivers are for that board's sensors. We have not tried it.

The board itself has not been tried for real either.

The **Nucleo-F446RE** is the Nucleo-F401RE with a faster chip, an STM32F446RE. Its connectors, its LD2 and its B1 are the
same, and so are its examples' pins.

- **It starts at 16 MHz.** A program can take it to 180 MHz. Past 168 MHz the chip needs its over-drive on first:

  ```c
  RCC->APB1ENR |= RCC_APB1ENR_PWREN;
  PWR->CR |= PWR_CR_ODEN;                   /* with the clock still the HSI or the HSE */
  while (!(PWR->CSR & PWR_CSR_ODRDY)) { }
  PWR->CR |= PWR_CR_ODSWEN;
  while (!(PWR->CSR & PWR_CSR_ODSWRDY)) { }
  ```

  It also needs 5 flash wait states, APB1 divided by 4 and APB2 by 2.
- **More than the F401RE:** TIM8, TIM12 to TIM14, USART3, UART4 and UART5 are simulated.
- **5 V:** PA4 and PA5 (the Arduino header's A2 and D13) do not take it. The other pins do, but not in analog mode nor with
  their pull-up or pull-down on.
- **Not simulated:** its USB, SPI2 to SPI4, I2C2, I2C3, ADC2, ADC3, the DAC, DMA and CAN.

We have not tried it on a real board.

The **Black Pill** is WeAct Studio's MiniSTM32F4x1 V3.1, with an STM32F411CE. Boards sold under the same name by others may
have their pins or parts elsewhere. It is programmed in C, as the Blue Pill:

- **Its LED** is on PC13 and lights when the pin is at 0.
- **Its KEY button** is on PA0, and the board has no pull-up for it. Turn the pin's own on, then read 0 while it is pressed:

  ```c
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  GPIOA->PUPDR |= 1UL << 0;                 /* PA0's pull-up */
  int pressed = !(GPIOA->IDR & 1UL);
  ```

- **It starts at 16 MHz.** A program can take it to 100 MHz from its 25 MHz crystal, with 3 flash wait states and
  its regulator at scale 1 (`PWR->CR |= 3UL << 14`).
- **5 V:** PA0 and PB5 do not take it. The other pins do, but not in analog mode nor with their pull-up or pull-down on.
- **Not simulated:** its USB, SPI2 to SPI5, I2C2 and I2C3, DMA, and a flash memory soldered under the board.
- **To program a real one,** use an ST-Link on its four-pin header, or a USB-serial adapter on PA9 and PA10: hold BOOT0, press
  NRST, then let BOOT0 go.

We have not tried it on a real board.

An **Arduino Uno R4 Minima** is an Arduino on the outside, with a different processor: a Renesas RA4M1, an ARM Cortex-M4. Its
program in Silinx is C on the part's registers (`#include "ra4m1.h"`), not a sketch. Its pins are at 5 V, as an Uno's.
Its serial port is on D1 and D0, and its terminal on the bench stands for a USB-serial adapter there: the board's own USB is not
simulated. The parts not simulated say so once in the console. D11 and D12 belong
to the debugger after a reset, so a program that uses them first writes 0 to their `PmnPFS`, as `board.c` of its
examples does. Silinx does not write it on the board yet: Build makes its `.hex`.

Its **PWM** comes from its eight GPT timers, on any header pin but A0 to A3. Each timer has two outputs, A and B; the board's pins
say which (D9 is `GTIOC7B`: timer 7, output B). This program gives D9 1 kHz at 25 %, on the Minima and on the WiFi:

```c
#include "ra4m1.h"

int main(void) {
  R_MSTP->MSTPCRD &= ~R_MSTP_MSTPCRD_MSTPD6_Msk;          /* GPT2 to GPT7 on (MSTPD5: GPT0 and GPT1) */
  R_PFS_Unlock();
  R_PFS->PORT[3].PIN[3].PmnPFS = (3UL << R_PFS_PORT_PIN_PmnPFS_PSEL_Pos) | R_PFS_PORT_PIN_PmnPFS_PMR_Msk;   /* D9: P303 */
  R_PFS_Lock();
  R_GPT7->GTPR = 48000 - 1;                               /* the period: 48000 counts of 48 MHz, 1 ms */
  R_GPT7->GTCCR[1] = 12000 - 1;                           /* output B at 1 for 12000 of them */
  R_GPT7->GTIOR = R_GPT0_GTIOR_OBE_Msk | (0x19UL << R_GPT0_GTIOR_GTIOB_Pos);   /* 1 as a period starts, 0 at GTCCR[1] */
  R_GPT7->GTCR = R_GPT0_GTCR_CST_Msk;                     /* it counts */
  for (;;) __WFI();
}
```

`GTCCR[0]` is output A's, `GTCCR[1]` output B's. For 0 % or 100 %, use `GTUDDTYC`. Not simulated in the GPT timers:

- the input capture (measuring a pulse on a pin);
- the dead time between two outputs;
- the output disable (POEG) and the three-phase outputs (GPT_OPS);
- a timer started, stopped, cleared or counted by a pin or by an event: only the program does it.

A program that asks for one of them is told so in the console, once. How long an output stays at 1, one count more than `GTCCR`,
is Renesas's manual's; no real board has confirmed it yet.

Its **analog inputs** are A0 to A5, and D4 and D5 on the Minima, D10 and D13 on the WiFi. Its 14-bit ADC reads 0 to 5 V as 0 to
16383 (0 to 4095 in 12 bits): wire a potentiometer to A0 on the bench and turn it. Each pin is a channel of the ADC (A0 is
`AN009`); the board's pins say which. This program puts D9 at 1 while A0 is over 2.5 V, on both boards:

```c
#include "ra4m1.h"

int main(void) {
  R_MSTP->MSTPCRD &= ~R_MSTP_MSTPCRD_MSTPD16_Msk;         /* the ADC on */
  R_PFS_Unlock();
  R_PFS->PORT[0].PIN[14].PmnPFS = R_PFS_PORT_PIN_PmnPFS_ASEL_Msk;   /* A0: P014, an analog pin */
  R_PFS_Lock();
  R_PORT3->PDR |= 1U << 3;                                /* D9: P303, an output */
  R_ADC0->ADCER = 3U << R_ADC0_ADCER_ADPRC_Pos;           /* 14 bits */
  R_ADC0->ADANSA[0] = 1U << 9;                            /* AN009 alone */
  for (;;) {
    R_ADC0->ADCSR = R_ADC0_ADCSR_ADST_Msk;                /* one conversion */
    while (R_ADC0->ADCSR & R_ADC0_ADCSR_ADST_Msk) { }
    if (R_ADC0->ADDR[9] > 8191) R_PORT3->POSR = 1U << 3; else R_PORT3->PORR = 1U << 3;
  }
}
```

On the bench the ADC has no noise and no error: on a real board the last bits move. Not simulated in it, each said once:

- a scan started by a timer or by a pin (the triggers), the group scan and the double trigger;
- the comparison with a window;
- the disconnection detection.

A voltage on AREF is not simulated either: the reference is the board's 5 V.

Its **SPI** is on D13 (SCK), D11 (MOSI) and D12 (MISO), with D10 for the slave select. **+ SPI** on the board's part gives it the
interface, for a cable to another board. This program, for the Minima, sends three bytes at 125 kHz in mode 0 and keeps the answers:

```c
#include "ra4m1.h"

#define PIN(port, n) R_PFS->PORT[port].PIN[n].PmnPFS
#define SPI_PIN ((6UL << R_PFS_PORT_PIN_PmnPFS_PSEL_Pos) | R_PFS_PORT_PIN_PmnPFS_PMR_Msk)

volatile uint8_t got[3];

static uint8_t transfer(uint8_t byte) {
  R_SPI1->SPDR_BY = byte;
  while (!(R_SPI1->SPSR & R_SPI0_SPSR_SPRF_Msk)) { }      /* until the answer is in */
  return R_SPI1->SPDR_BY;
}

int main(void) {
  R_MSTP->MSTPCRB &= ~R_MSTP_MSTPCRB_MSTPB18_Msk;         /* SPI1 on */
  R_PORT1->PODR |= 1U << 12;                              /* D10: P112, an output at 1 */
  R_PORT1->PDR |= 1U << 12;
  R_PFS_Unlock();
  PIN(1, 9) = 0;                                          /* D11 and D12 taken from the debugger */
  PIN(1, 10) = 0;
  PIN(1, 9) = SPI_PIN;                                    /* D11: MOSI */
  PIN(1, 10) = SPI_PIN;                                   /* D12: MISO */
  PIN(1, 11) = SPI_PIN;                                   /* D13: SCK */
  R_PFS_Lock();
  R_SPI1->SPBR = 192 - 1;                                 /* 48 MHz / 2 / 192: 125 kHz */
  R_SPI1->SPDCR = R_SPI0_SPDCR_SPBYT_Msk;                 /* SPDR by bytes */
  R_SPI1->SPCMD0 = 7U << R_SPI0_SPCMD0_SPB_Pos;           /* 8 bits, the most significant first, mode 0 */
  R_SPI1->SPCR = R_SPI0_SPCR_MSTR_Msk | R_SPI0_SPCR_SPMS_Msk | R_SPI0_SPCR_SPE_Msk;   /* a master, D10 the program's */
  R_PORT1->PORR = 1U << 12;                               /* D10 at 0: the slave is selected */
  for (int i = 0; i < 3; i++) got[i] = transfer(0x41 + i);
  R_PORT1->POSR = 1U << 12;
  for (;;) __WFI();
}
```

A program that keeps the SPI or the I²C busy, or computes without a pause, runs slower than real time; the bench's status line says how fast it goes.

On the WiFi the same header pins are SPI0's: write `R_SPI0` for `R_SPI1` and `MSTPB19` for `MSTPB18`; D10 is P103, D11 is P411,
D12 is P410 and D13 is P102. The SPI can drive D10 by itself too (its `SSL0`), and be a slave. A byte written before the last one has
left the buffer is lost, and the console says so once. A 3.3 V board's output on D12 may not be read: use a level shifter
(Check Bench warns). Not simulated: its transfers by DMA. We have not tried it on a real board.

Its **I²C** is on A4 (SDA) and A5 (SCL), or SDA and SCL beside AREF, the same pins. **+ I²C** on the board's part gives it the interface.
It is `IIC1` on both boards. This program writes a byte to the device at the address 0x42, then reads one from it, at 100 kHz:

```c
#include "ra4m1.h"

#define PIN(port, n) R_PFS->PORT[port].PIN[n].PmnPFS
#define I2C_PIN ((7UL << R_PFS_PORT_PIN_PmnPFS_PSEL_Pos) | R_PFS_PORT_PIN_PmnPFS_PMR_Msk)
#define ADDRESS 0x42

volatile uint8_t got;

static void until(uint8_t flag) { while (!(R_IIC1->ICSR2 & (flag | R_IIC0_ICSR2_NACKF_Msk))) { } }   /* or no answer */

static void start(uint8_t byte) {
  while (R_IIC1->ICCR2 & R_IIC0_ICCR2_BBSY_Msk) { }
  R_IIC1->ICCR2 |= R_IIC0_ICCR2_ST_Msk;
  until(R_IIC0_ICSR2_TDRE_Msk);
  R_IIC1->ICDRT = byte;                                   /* the address, then 0 to write or 1 to read */
}

static void stop(void) {
  R_IIC1->ICSR2 &= ~R_IIC0_ICSR2_STOP_Msk;
  R_IIC1->ICCR2 |= R_IIC0_ICCR2_SP_Msk;
}

static void stopped(void) {
  while (!(R_IIC1->ICSR2 & R_IIC0_ICSR2_STOP_Msk)) { }
  R_IIC1->ICSR2 &= ~(R_IIC0_ICSR2_STOP_Msk | R_IIC0_ICSR2_NACKF_Msk);
}

int main(void) {
  R_MSTP->MSTPCRB &= ~R_MSTP_MSTPCRB_MSTPB8_Msk;          /* IIC1 on */
  R_PFS_Unlock();
  PIN(1, 0) = I2C_PIN;                                    /* A5: P100, SCL */
  PIN(1, 1) = I2C_PIN;                                    /* A4: P101, SDA */
  R_PFS_Lock();
  R_IIC1->ICCR1 |= R_IIC0_ICCR1_IICRST_Msk;               /* reset, then set up while it is held in it */
  R_IIC1->ICCR1 |= R_IIC0_ICCR1_ICE_Msk;
  R_IIC1->ICMR1 = R_IIC0_ICMR1_BCWP_Msk | (2U << R_IIC0_ICMR1_CKS_Pos);   /* counts at 24 MHz / 4: 6 MHz */
  R_IIC1->ICBRL = 0xE0 | 27;                              /* SCL low, then high: 27 + 3 counts each */
  R_IIC1->ICBRH = 0xE0 | 27;
  R_IIC1->ICCR1 &= ~R_IIC0_ICCR1_IICRST_Msk;

  start(ADDRESS << 1);
  until(R_IIC0_ICSR2_TDRE_Msk);
  R_IIC1->ICDRT = 0x07;
  until(R_IIC0_ICSR2_TEND_Msk);
  stop();
  stopped();

  start(ADDRESS << 1 | 1);
  until(R_IIC0_ICSR2_RDRF_Msk);
  R_IIC1->ICMR3 |= R_IIC0_ICMR3_WAIT_Msk | R_IIC0_ICMR3_ACKWP_Msk;   /* one byte alone: the last, not acknowledged */
  R_IIC1->ICMR3 |= R_IIC0_ICMR3_ACKBT_Msk;
  (void) R_IIC1->ICDRR;                                   /* this first read starts the byte's clock */
  until(R_IIC0_ICSR2_RDRF_Msk);
  stop();
  got = R_IIC1->ICDRR;                                    /* the byte; the stop goes out after this read */
  stopped();
  for (;;) __WFI();
}
```

Each line of the bus needs a pull-up resistor. A cable has them; in a circuit, wire one from SDA and one from SCL to the supply. Without them the console
says the line does not rise. On a real board SCL is a little slower than here, by the time its lines take to rise. Not simulated:
waking from standby, and transfers by DMA. We have not tried it on a real board.

An **Arduino Uno R4 WiFi** has the same RA4M1, programmed the same way, with different pins of it on the header: L is P102, and D11
and D12 need nothing first. `board.c` of its examples has them all. Three things are its own:

- **Its LED matrix**, 12 x 8, lights on the bench as your program scans it: eleven pins, each LED on while one of them is at 1 and
  another at 0, the rest inputs. Lit in turn, one LED at a time, each is fully lit; lit for less of its turn, it is dimmer.
- **Its serial port** is its USB's: the UART SCI9, on P109 and P110. Its terminal on the bench is that port. D1 and D0 are a second
  one, SCI2, free for a cable to another board.
- **Its ESP32-S3 is not simulated**: no Wi-Fi and no Bluetooth. Silinx takes it as the wire between SCI9 and the USB. The Qwiic
  connector, the battery pin and OFF are drawn, not simulated.

On the real board the Qwiic connector and the ESP header are at 3.3 V: do not wire 5 V to them. Silinx's Uno R4 WiFi was made from
Arduino's and Renesas's documents and has not been tried on a real board. Silinx does not write its program on the board yet.

## A project

- **New Project ▸ Single device**, its Device Type, then the board. The project starts with the board alone on its
  bench and a program that blinks the board's LED, yours to change or delete; the PIC24 starts with none: its row's
  **Add Source** makes its `main.c` (XC16's starter), an assembly `.s` or a header, or imports a `.c`, `.h`, `.s`,
  `.asm` or `.hex`.
- **Or an example** of its Device Type, the FPGA examples' designs on the board, named with the board's suffix
  ([the examples](examples.md)): blinky, traffic, stopwatch, clock, lock and uart on every board but a few (the Explorer 16/32 has
  no uart): blinky-arduino … uart-arduino, blinky-pic24 … lock-pic24, blinky-dspic33 … lock-dspic33, blinky-pico … uart-pico, blinky-esp32 …
  uart-esp32 (and the ESP32 DevKit V1's, blinky-devkitv1 …; the ESP32-S3's, the C3's and the XIAOs', blinky-esp32s3 …, blinky-esp32c3 …, blinky-xiaoc3 …, blinky-xiaos3 …, the ESP32-C3 SuperMini's, blinky-supermini …; the Arduino Nano ESP32's, blinky-nanoesp32 …; the D1 mini's and the NodeMCU's, blinky-d1mini …, blinky-nodemcu …, with one chip more for its buttons and switches), blinky-nano33ble … uart-nano33ble, blinky-microbit … uart-microbit,
  blinky-nucleo … uart-nucleo, blinky-nucleof446 … uart-nucleof446, blinky-bluepill … uart-bluepill, blinky-blackpill … uart-blackpill, blinky-g2et … uart-g2et, blinky-fr2433 … uart-fr2433,
  blinky-unor4 … uart-unor4, blinky-unor4wifi … uart-unor4wifi;
  the PICDEM 2 Plus blinky-picdem2plus … lock-picdem2plus (no uart), the PICDEM 4 blinky-picdem4, traffic-picdem4 and lock-picdem4.
  The Explorer 16/32's buttons S3..S6 stand for the FPGA boards' buttons and switches (each program's first lines say
  which), its LCD for their display, and lock-pic24's and lock-dspic33's code is set with the potentiometer R6.
- **Every device has one top**: a processor board's is its program, a file you write (`main.py`, a sketch's `.ino`, the
  PIC24's `main.c`, an assembly program), set by **Set as Top Module** in the Files page. A drawing in the board's folder
  (a state diagram, a truth table…) gets its C, C++ or MicroPython with two functions, `<module>_init()` and
  `<module>_tick()`, which your program calls ([what a project starts with](modes.md#the-benchs-devices-their-settings-languages-and-tops)).

## The bench around a board

An Arduino, a Pico or an ESP32 has no buttons, switches or display of its own. Its row's menu's **Add Bench** (a
right-click on the board's row in the Design pane) puts a bench around it, the project's `bench.circ.json`: a
breadboard, its supply and the board, where buttons, switches, LEDs, 7-segment displays and an LCD are wired to its
pins as a student builds it ([circuits](circuits.md)), or a shield placed on it (the Multi-function Shield on an Uno).
The examples' benches carry the FPGA boards' parts: LEDs LD0..LD7, buttons BTN0..BTN3, switches SW0..SW3 and a 16×2
LCD for their display (the Uno's LEDs on a 74HC595, its pins too few for them all).

![The blinky-pico example's bench tried: a Raspberry Pi Pico wired to eight LEDs, four buttons, four switches and an LCD, its knight rider running](../../images/pico-bench.webp)

## Running it

Select the board's row in the Design pane for its processes ([the four steps](designing.md#the-steps-try-it-simulate-implement)):

- **Try it** draws the board (and its bench) and runs its program in real time: press its buttons, turn its
  potentiometer, watch its LEDs and its LCD, type in its terminal. An Arduino's `Serial` and the Explorer's USB-UART are
  a terminal of their own; a Pico's, an ESP32's and a micro:bit's console is their REPL. The emulators run the real
  program: the AVR's, the PIC24's, the Cortex-M's and the MSP430's machine code instruction by instruction, the Pico's
  MicroPython or CircuitPython on its own firmware.

  ![Try it on the traffic-pic24 example's Explorer 16/32: its program running, the cars' green on its LEDs and its LCD](../../images/pic24-board.webp)
- **Simulate Device** runs it for a time in the simulation view: its terminal, its pins' waves (an MSP430's registers and
  globals too).
- **A `.hex` made elsewhere** (in the Arduino IDE, MPLAB X, STM32CubeIDE…; an `.elf` too, for a board that takes one) can be the
  board's **Firmware**, in its Properties, even with a program of yours in its folder. Silinx never writes over it: Try it, Simulate, Program and Build All use
  it as it is. The board's own **Build** makes another `.hex` in the folder's `build/`, makes that one the Firmware and says so
  in the console. To run the first one again, choose it in Properties.
- **Build**, on the Design side panel's Implementation tab, builds its program into its `.hex` (its **View Memory Report**: its flash and RAM
  against the device's), and **Program** loads it into the real board: an Arduino by arduino-cli's upload, or from the
  browser over Web Serial (Chrome and Edge); an Explorer 16/32 by its on-board PKOB4 debugger, through Microchip's MPLAB
  IPE (its command line, `ipecmd`, which you install with MPLAB X; with the local server only, its `.hex` offered for MPLAB
  IPE otherwise); a Pico's and an ESP32's `.py` files over
  their REPL (CircuitPython's copied to its CIRCUITPY drive), a micro:bit's onto its MICROBIT drive; an STM32 by its ST-Link; an MSP430 LaunchPad by mspdebug or
  MSP430Flasher with the local server, or its `.hex` offered for UniFlash ([on the real boards](bench-devices.md#on-the-real-boards)).

### What an Arduino's emulation follows

The ATmega328P's timers, sleep modes and watchdog run as its datasheet describes them. Four points often surprise a program:

- **Fast PWM at 0 is not off**: with OCRnx 0 the output is still high for one timer clock in 256 (`analogWrite(pin, 0)`
  turns the pin off instead).
- **`sleep` stops the program** until an enabled interrupt wakes it. From power-down, only a low level on D2 or D3, or a
  pin change interrupt, does; an edge does not, and the console says so. On a Mega 2560 an edge on D18 to D21 wakes it
  too; on D2 and D3 only a low level does.
- **The watchdog resets a program that hangs**: with `wdt_enable(WDTO_1S)`, a program that does not call `wdt_reset()` in
  time starts again: its variables initialised anew, its pins inputs meanwhile. The console says it once, however often it happens.
- **A sketch cannot read why it started**: on an Uno and a Nano the bootloader runs first, clears `MCUSR` and turns the
  watchdog off, so `MCUSR` reads 0 after every reset, `WDRF` never set, as on the real board. To tell a restart, keep a
  mark in a variable the reset does not clear (`__attribute__((section(".noinit")))`). An ATmega328P chip placed on its own
  has no bootloader: there `MCUSR` has its `WDRF` bit set and the watchdog is still on, at 16 ms, so start `setup()` with
  `MCUSR = 0; wdt_disable();`, or the program is reset again and again.

**The Arduino Mega 2560** has an ATmega2560: more pins (D0 to D53, A0 to A15), four serial ports (`Serial` to `Serial3`) and
more timers. A sketch for the Uno runs on it as it is when it uses the pins by their names (`LED_BUILTIN`, `digitalWrite`). What
moves is the hardware behind them: D13 is PB7, not PB5; SPI is on D50 to D53 and `Wire` on D20 (SDA) and D21 (SCL). A program
that writes `PORTB` or `TCCR1A` itself, or in assembly, is rewritten for its chip. After a watchdog reset its bootloader takes 0.84 s
before the program starts again.

**The Arduino Leonardo** has an ATmega32U4, whose own USB is its `Serial`: no other chip stands between it and the computer. On the
bench the computer is there from the start with the port open, so `while (!Serial)` goes on after some 40 ms, and what the sketch
prints shows in the board's *Serial (USB)* terminal; it has no baud. D0 and D1 are another port, `Serial1`. Its SPI is on the ICSP
header alone (MISO, SCK, MOSI: the six pins on its right edge), its `Wire` on D2 (SDA) and D3 (SCL), and D4, D6, D8, D9, D10 and D12
are analog inputs too (`A6` to `A11`). Its LED L is PC7, for a program that writes the ports itself. `Keyboard` and `Mouse` are not
simulated: nothing reads what they send.

**The Arduino Pro Mini**, the one at 5 V and 16 MHz, has the Uno's ATmega328P, so a sketch for the Uno runs on it as it is; it has two more
analog inputs, A6 and A7. Its A4 to A7 are holes inside the board: on a breadboard a wire goes to each. Three things are its own:

- **It has no USB**: a USB-serial adapter on its serial header programs it and carries its `Serial` (the bench's *Serial (USB)* terminal).
  Silinx sees the adapter, not what is on it: it takes the board for the project's, so look that it is this one.
- **After a watchdog reset it does not start again.** Its bootloader leaves the watchdog on at 16 ms and takes longer than that, so the
  board is reset again and again until its power is cut. The bench does so too, and the console says it. `wdt_disable()` at the start of
  the sketch does not help: the sketch never gets there. On the real board, cut its power, then load a sketch that calls `wdt_reset()`
  in time.
- **A sketch can read why it started**: `MCUSR` keeps its bits.

**The Arduino Pro Mini 3.3 V is another board**, at 8 MHz, though it looks the same: choose the one you have. Read what is written on yours, or
measure its VCC. Its pins are at 3.3 V: 5 V on one may damage it, so its adapter is a 3.3 V one too. Its first build takes a little
longer: the Arduino core is compiled for its clock.

A program built for one and loaded on the other runs, at the wrong speed: the 5 V board's on the 3.3 V one takes twice the time (a `delay(500)`
lasts a second), the 3.3 V board's on the 5 V one half, and the *Serial* terminal shows garbage, as the baud rate is halved or doubled
too. Build it again for the board you have.

Not simulated on either: RAW (its regulator) and RST. Programming it was not tried on a real board, neither from the
browser nor with arduino-cli.

**The SparkFun Pro Micro**, the one at 5 V and 16 MHz, has the Leonardo's ATmega32U4 and its own USB as `Serial`, on a board of 24 pins: D0 to
D10, D14 to D16 (its SPI: MISO, SCK, MOSI) and A0 to A3. A sketch is built for it as for a Leonardo. Mind two things:

- **`LED_BUILTIN` lights nothing**: there is no LED on D13. Use its RX LED: `pinMode(17, OUTPUT); digitalWrite(17, LOW);` lights it,
  `HIGH` turns it off. What comes by USB lights it too. The Language Templates blink the Leonardo's LED: change it there too.
- **D11, D12, D13, A4 and A5 are on no pin**: a sketch for the Uno that uses them needs other pins, the examples' too, which are not
  offered on it.

**The SparkFun Pro Micro 3.3 V is another board**, at 8 MHz, though it looks the same: choose the one you have. Measure its VCC if you are not
sure. Its pins are at 3.3 V: 5 V on one may damage it. A program built for one Pro Micro and loaded on the other runs at the wrong speed
(twice the time, or half), and **its USB does not work**: the computer does not see the board, so there is no *Serial* terminal and no
port to load the next program by. The bench's console says it. The real board needs the program built for it.

Not simulated on either: RAW (its regulator), RST and the TX LED. Their bootloader is SparkFun's own; what it does after a watchdog
reset is taken from Arduino's, for the Leonardo. The real boards are programmed by the local server, through arduino-cli, as a
Leonardo; this was not tried on a real board.

The watchdog also wakes a sleeping program by its interrupt (`WDIE`, `ISR(WDT_vect)`), from power-down too.

### The Explorer 16/32 with a PIC24: C variables above 0x7FFF

A C program's ordinary variables are below 0x8000 and need nothing. The PIC24FJ1024GB610's last 2 KB of RAM, 0x8000 to 0x87FF,
are reached through a page register, for a variable declared `__eds__`. Its initial value is written before `main` starts.

### The Explorer 16/32 with a dsPIC33

The Explorer 16/32 takes its processor on a plug-in module. Silinx has three of them as boards: the PIC24FJ1024GB610's
(**Explorer 16/32**), the dsPIC33EP512MU810's (**Explorer 16/32 (dsPIC33EP512MU810)**, module MA330025-1) and the
PIC32MX360F512L's (**Explorer 16/32 (PIC32MX360F512L)**, [below](#the-explorer-1632-with-a-pic32)). The board around them is the same, but the
device's pins on the headers J46 and J48 are not: hole P25 is RB10 with the PIC24 and RB0 with the dsPIC33 and the PIC32.

Its C is built by Silinx's XC16, as the PIC24's: **Build**, **Try it** and **Simulate** work the same, and its examples are
blinky-dspic33, traffic-dspic33, stopwatch-dspic33, clock-dspic33 and lock-dspic33. Assembly (`.s`) is built by XC16 too: its program starts
at `_main`. A drawing in the board's folder (a state diagram, an ASM chart, a Petri net or a truth table) gets its C, as on the PIC24: its
inputs go on the buttons and its outputs on the LEDs D3 to D10, unless you give its ports other pins. A `.hex` made in MPLAB X runs too: import it into the board's
folder (**Import Source…**) and choose it as its **Firmware**, in its Properties. To load a program into the real board, use
MPLAB IPE and the board's own debugger (PKOB4): Silinx does not program it.

**Memory:** the variables, the heap and the stack share about 28 KB of the chip's 52, and a stack that grows past 0x7FF0 is a Stack
error. (With Microchip's own XC16 the stack may go on to the RAM's end.) A large array goes in the other 24 KB, declared like this
and used by its name or through an `__eds__` pointer:

```c
__eds__ int samples[10000] __attribute__((eds, space(eds)));
```

With this module the mikroBUS sockets have **no I²C** (their SCL and SDA are on RG2 and RG3, which are inputs only) and socket B
has **no SPI** (its MISO is on VBUS, not a port): Check Bench gives an error for either. Socket A's SPI works.

LED D10 is on the same pin as button S5 (RA7), whose pull-up shows it lit while the program leaves the pin an input. That is no
fault of the program; on the real board the pull-up gives it so little current that it is almost dark.

### The Explorer 16/32 with a PIC32

Write its C in the board's folder: **Build** (in Implement) compiles every `.c` file there with the GNU Project's GCC, its errors in the
console by file and line, and **Try it** and **Simulate** build it first when it has changed. The first Build downloads the compiler
(10 MB, once). Start with `#include <xc.h>`: it has the registers and their bits by the data sheet's names (`LATAbits.LATA0`, `LATACLR`)
and `#pragma config`; an interrupt function is written with `<sys/attribs.h>`'s `__ISR`. Its examples are blinky-pic32, traffic-pic32,
stopwatch-pic32, clock-pic32 and lock-pic32.

A program that uses Microchip's own libraries (`<plib.h>`, Harmony) needs XC32: build it in MPLAB X, import the `.hex` into the board's
folder (**Import Source…**) and choose it as its **Firmware**, in its Properties. To load a program into the real board, use MPLAB
IPE and the board's own debugger (PKOB4): Silinx does not program it.

Assembly files (`.s`, or `.S` with `#define` and `#include`) are built with the C, or alone: a program all in assembly starts at its
`main`. Use the registers by their names (`sw $t0, LATASET`). The chip's settings are read in the C
files only: beside a program all in assembly, put a `config.c` with the line `#pragma config FWDTEN = OFF`, or the watchdog resets a
program that does not clear it after some 17 minutes.

**Try it** in an assembly file's editor calls one of its routines ([Try it a routine](bench-devices.md#try-it-a-routine)).
A drawing makes no C for this chip yet, Try it does not run a single C function yet, and the debugger does not show the C's lines and
variables yet.

LEDs D3, D4, D7 and D8 stay dark until the program turns the JTAG port off, because it holds their pins (RA0, RA1, RA4, RA5)
after a reset: `DDPCONbits.JTAGEN = 0;`. The pins of port B are analog after a reset: `AD1PCFG` makes them digital.

The SPI of both mikroBUS sockets works. **I²C is not emulated yet**: Check Bench gives an error for it, though it works on the
real board. A program for a fast clock (up to 80 MHz) runs slower than real time.

### The PICDEMs' program

Write it in C, in the board's folder: **Build** (in Implement) compiles every `.c` file there with Silinx's own compiler, its errors
in the console by file and line, and **Try it** and **Simulate** build it first when it has changed. Start with `#include <xc.h>`: it
has the registers and their bits by the data sheet's names, `#pragma config`, `__delay_ms` and `__delay_us` (with
`#define _XTAL_FREQ` before them), one interrupt function (`void __interrupt() name(void)`) and the data EEPROM's functions.

`printf` and `sprintf` (`#include <stdio.h>`) write whole numbers and text. `printf` sends each character by a function of yours, `putch`:
for the serial port, once it is set up, `void putch(char c) { while (!TRMT) ; TXREG = c; }`. The format is written in the call,
and each value is what it says: `%d` for an `int`, `%ld` for a `long`. Two things follow the C standard and not the Arduino's
library: `%hhd` cuts its value to a `char`, and `%.0d` of a 0 writes nothing. The first `printf("%d", n)` takes about 80 words of the
program memory and 16 bytes of the data; a width or a `long` takes more. When the program does not fit, Build says which memory is
full and what has no room in it, with its line when it is the program's own.

It is not XC8: it has no `float`, no recursion, no pointers to functions and no assembly, and says so on the line that
uses one. The debugger does not show the C's lines yet.

**If you have XC8,** build in MPLAB X, import the `.hex` into the board's folder (**Import Source…**) and choose it as its
**Firmware**, in its Properties. Try it, Simulate and Build All leave it as it is, even with C beside it. The
board's own **Build** does too: it makes its own `.hex` in the folder's `build/`, makes that one the Firmware and says so in the
console. To run XC8's again, choose it in Properties.

To load it into the real board, use MPLAB IPE with a PICkit on the board's ICD connector: Silinx does not program it.

In **Try it** on the PICDEM 2 Plus, hold S1 (the reset), S2 (RA4) and S3 (RB0), turn the potentiometer (RA0) and set the
temperature by their − and +; the buzzer shows the frequency on RC2.

### The PICDEM 2 Plus's LCD

Silinx's PICDEM 2 Plus is the older board, of 2002: "©2002" on its silkscreen, a header for each port (RA to RE). The
newer one has two connectors, J3 and J4, instead of those headers, and its LCD on other pins: a program written for one
shows nothing on the other's LCD. On the older one the LCD's data lines D4 to D7 are RD0 to RD3, E is RA1, R/W is RA2 and
RS is RA3.

RA1 to RA3 are **analog inputs after a reset**, and an analog pin reads as 0. `BSF PORTA,1` reads the whole port, changes
one bit and writes it back, so it puts RS and R/W at 0 too, and the LCD takes a character for a command. Make them digital
first: `ADCON1` = `0x06` (all digital), or `0x0E` when the program also reads the potentiometer on RA0.

### The PICDEM 4

Silinx's PICDEM 4 has a PIC16F628A in its socket of 18 pins, or another chip you choose (below). **Its LCD and its RS-232 port do nothing yet**: the LCD stays
blank whatever the program sends, and the port is not joined to the device. Its other parts are live in **Try it**:

| Part | Pins |
| --- | --- |
| LEDs D9, D11, D13, D15 (named RA0 to RA3 on the board) | RA0 to RA3, lit by a 1 |
| LEDs D8, D10, D12, D14 (named RB4 to RB7) | RB4 to RB7, lit by a 1 |
| S1, S3 | RA4, RB0: 0 while pressed |
| S2 (RESET) | RA5, the reset when the configuration word's MCLRE bit is 1 |
| Potentiometers R33, R34, R15, R12 | RA0 to RA3, 0 to 5 V, for the comparators (the PIC16F628A has no A/D converter; the PIC16F88 has) |

RA0 to RA3 are **the comparators' inputs after a reset** and read as 0: `CMCON` = `0x07` makes them digital. The program's
clock is its configuration word's choice (the data sheet's register 14-1, the bits FOSC2 to FOSC0): the device's own
oscillator, 4 MHz (`100`, RA6 and RA7 then pins of the program), or the board's RC one, about 2 MHz (`110`, RA6 a pin). The
bench's wires go to the prototype area's column J15, where RA6 is named OSC2 and RA7 OSC1. A serial terminal's cable is the
device's USART, on RB2 (TX) and RB1 (RX).

**Another chip in the socket**: select the board on the bench and choose **Chip** in its Properties. It takes a PIC16F627A (half the
program memory), a PIC16F648A (twice it), a PIC16F88, a PIC16F819 or PIC16F818, an 8-pin PIC12F675 or PIC12F629, or a 14-pin PIC16F676, PIC16F630 or PIC16F684. Your program stays as you wrote it, and the next Build makes it
for the new chip: what that chip does not have is an error on its line. A `.hex` made elsewhere is used as it is, so it must be
the new chip's. The run says how much of the `.hex` lies outside the chip's memories, if any does. One that fits in them runs with no
message, as the PIC16F628A's `.hex` on a PIC16F88, and may not work as it should. An exercise is graded on the PIC16F628A alone. Three things differ on the PIC16F88:

- **its analog pins** are chosen by `ANSEL`, not `CMCON`: `ANSEL` = `0` makes them all digital. After a reset RA0 to RA4,
  RB6 and RB7 are analog, and read as 0. The A/D converter reads the potentiometers on RA0 to RA3;
- **its own oscillator** starts at 31.25 kHz: `OSCCON` = `0x60` makes it 4 MHz, `0x70` 8 MHz. Without it, a program written for
  4 MHz runs 128 times slower;
- **its USART** is on RB5 (TX) and RB2 (RX), and CCP1's PWM on RB0 or RB3 (the setting `CCPMX`).

**The PIC16F819** (2048 words of program, 256 bytes of data) **and the PIC16F818** (1024 and 128) go where the PIC16F628A does, and
reach the same parts. They have no serial port and no comparators, but an A/D converter on RA0 to RA4: those pins are analog after a reset,
and `ADCON1` = `0x06` makes them digital. The internal oscillator starts at 31.25 kHz: `OSCCON` = `0x60` makes it 4 MHz. Their PWM
is on RB2, or on RB3 by the setting `CCPMX`.

**The PIC12F675 and the PIC12F629** go in the other socket, U5, and reach fewer parts:

| Pin | On the board | Hole of J15 |
| --- | --- | --- |
| GP0, GP1, GP2 | the LEDs D9, D11, D13, and the potentiometers R33, R34, R15 | RA0, RA1, RA2 |
| GP3 (an input only) | S2 (RESET) | RA5 |
| GP4 | | OSC2 |
| GP5 | the board's RC oscillator, when the configuration word asks for it | OSC1 |

They have no serial port. The other LEDs, S1, S3 and R12 do nothing, and Check Bench warns of a wire in another hole of J15. The
PIC12F675 has an A/D converter (GP0, GP1, GP2 and GP4, chosen by `ANSEL`); the PIC12F629 has none, only a comparator on GP0
and GP1. On both, `CMCON` = `0x07` turns the comparator off and, on the PIC12F675, `ANSEL` = `0` makes the pins digital. The board's own
documents disagree on what else reaches this socket: Silinx follows its schematic, not yet checked on a real board.

**The PIC16F676, the PIC16F630 and the PIC16F684** go in U5 too, and reach more of it:

| Pin | On the board | Hole of J15 |
| --- | --- | --- |
| RA0, RA1, RA2 | the LEDs D9, D11, D13, and the potentiometers R33, R34, R15 | RA0, RA1, RA2 |
| RA3 (an input only) | S2 (RESET) | RA5 |
| RA4 | | OSC2 |
| RA5 | the board's RC oscillator, when the configuration word asks for it | OSC1 |
| RC0 | S3 | RB0 |
| RC1, RC2, RC3 | | RB1, RB2, RB3 |
| RC4, RC5 | the LEDs D8, D10 | RB4, RB5 |

None has a serial port. The PIC16F676 has an A/D converter of eight channels (RA0, RA1, RA2, RA4 and RC0 to RC3, chosen by
`ANSEL`: `ANSEL` = `0` makes them digital); the PIC16F630 has only the comparator on RA0 and RA1 (`CMCON` = `0x07` turns it off).

The PIC16F684 has twice the program memory (2048 words) and 128 bytes of data, the PIC16F676's A/D channels, two comparators
(`CMCON0` = `0x07` turns them off), an internal oscillator that starts at 4 MHz (`OSCCON`) and a PWM on RC5, the LED D10. The PWM on
two or four outputs is not simulated, and a program that asks for it is told so.

## For an AI assistant

The MCP server does the same ([Silinx for an AI assistant](ai-mcp.md)): `new_project` with `start single` and a
processor board as its `board`, `new_project_from_example` (a processor board's example on another board of its type
with `board`), `run_process` (`add_bench`, `build`), `try_it`, `simulate`, `program_board` and `serial_terminal`.
