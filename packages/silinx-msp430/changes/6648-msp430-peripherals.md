In detail:

- **The MSP430 emulator's peripherals (#6648, phase 3):** the clocks (the G2553's Basic Clock Module+ with its DCO
  calibration constants, the FR2433's Clock System with its FLL; the low-power modes stopping SMCLK and ACLK; the time in
  seconds), the watchdog (resetting a program that neither holds nor clears it, its interval mode's interrupt), the ports
  (the pins' levels, pull-ups, pin interrupts, PxSEL's peripheral functions from the data sheets' tables, the FR2433's
  LOCKLPM5 and the program told when it never clears it), Timer_A (up, continuous and up/down; compare with the eight
  output modes, PWM on its pins; capture; TAxIV), the UARTs (the G2553's USCI_A0, the FR2433's eUSCI_A0 and eUSCI_A1:
  baud rate, frame, characters sent and received, UCOE, a pin not the UART's told), the ADC (ADC10, ADC: a pin's
  voltage, the temperature sensor, the references, repeated conversions) and the FR2433's RTC counter. Each a module of
  its own counting its clock's ticks only at its events. Tests: msp430-clocks, msp430-ports, msp430-timer-a, msp430-uart,
  msp430-adc (each against the user's guides' formulas and TI's register values), the phase 1 tests with the watchdog
  held where a program never holds it.
