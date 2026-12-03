In detail:

- **The STM32 parts' peripherals in the Cortex-M emulator (#6647, phase 3):** silinx-cortexm's `createStm32` gives
  the Blue Pill's STM32F103C8 and the Nucleo-F401RE's STM32F401RE:
  - the clocks (HSI, HSE, the PLL, the prescalers, the flash's wait states);
  - GPIO with the alternate functions, and EXTI;
  - the USARTs, the timers (PWM, output compare, input capture) and the ADC;
  - a program that forgets a peripheral's clock is told so. No board uses them yet: the System's node comes next.
- **Their tests (#6647):** stm32-rcc-gpio, stm32-usart and stm32-tim-adc. Each runs register-level C built by clang
  on the emulator, and checks it against the reference manuals: the clocks, SysTick's milliseconds, the pins' modes,
  the UART frames decoded from the pin, PWM periods and duties, capture, and the ADC's values and conversion times.
