In short:

- **A driven pin's level on a UART's RX:** a pin the program drives to 0 no longer reads 1 because it is also a UART's RX
  (a Pico's GP1 and GP5, the PIC24, STM32 and MSP430 boards' RX): a stimulus file's `expect` reads it right, and the bench
  draws a Pico's right.

In detail:

- **A pin the program drives reads what it drives (#9642):** the bench holds a UART's RX at 1 from outside (idle, or its USB
  serial port's), and the scheduler's adapter of a node of the contract (`NodeEngine`, `core/bench-contract.js`) said that
  1 for good, whatever the program drove on the pin. It asks the node now; a pin the node only pulls up or down still
  reads what reaches it. The Picos, the Explorer 16/32, the STM32 and the MSP430 boards were wrong; the Arduinos, the
  ESP32s and the micro:bit were right.
- **A Pico's pin driven to the level it was pulled to is said (#9642):** its reset pulls its pins down, so driving one to 0
  was no change, and the bench went on drawing the 1 the pin was held at. Both engines (the Pico's, the Pico 2's) report it
  for a pin held from outside.
