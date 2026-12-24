In short:

- **The Nucleo-F446RE (STM32F446RE):** drawn, on the breadboard and on the bench, programmed in C, with six examples
  (blinky-nucleof446 … uart-nucleof446).

In detail:

- **The Nucleo-F446RE (#10122):** the Nucleo-F401RE's board with an STM32F446RE, from ST's manuals. Its chip runs on Silinx's
  Cortex-M emulator at up to 180 MHz, with its over-drive, its timers TIM8 and TIM12 to TIM14, its USART3, UART4 and UART5, and
  its own `stm32.h`. Its other SPIs, I²Cs and ADCs, its DAC, DMA, CAN and USB are not simulated. Not tried on a real board.
- **The regulator's voltage scale (#10122):** a program that runs the Black Pill or the Nucleo-F446RE faster than the scale set in
  `PWR->CR` allows is told so.
