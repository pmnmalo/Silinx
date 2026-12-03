In short:

- The STM32 parts' peripherals (`createStm32`): the clocks, GPIO, EXTI, the USARTs, the timers and the ADC, as ST's
  reference manuals give them.

In detail:

- **The STM32's peripherals (#6647, phase 3):** `src/stm32.js` builds a part with its peripherals, its time in ps
  from HCLK, and its pins (`onChange`, `setInput`, `setAnalog`).
  - `src/stm32-rcc.js`: the RCC and the flash's wait states.
  - `src/stm32-gpio.js`: the GPIO ports and their alternate functions; the F1's JTAG pins.
  - `src/stm32-exti.js`: EXTI, with AFIO's or SYSCFG's line selection.
  - `src/stm32-usart.js`: the USARTs' frames on the pins and from a terminal.
  - `src/stm32-tim.js`: the timers' counting, PWM, output compare and input capture.
  - `src/stm32-adc.js`: the ADC's regular conversions.
  - `src/stm32-maps.js`: the parts' bases, clock enables, interrupts and pins.
  - `src/stm32-periph.js`: what the peripherals share: clock gating, said once; the peripherals not modelled.
